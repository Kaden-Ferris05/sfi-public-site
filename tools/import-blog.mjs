// import-blog.mjs — copies sfi.ca's blog posts into src/content/blog/, and their pictures into src/assets/images/blog/.
//   node tools/import-blog.mjs                     every post sfi.ca has
//   node tools/import-blog.mjs types-of-logistics  only the ones named
// It never overwrites: a post or a picture that is already here is left exactly as it is, so running it again only adds
// what is missing. It asks sfi.ca for one thing at a time, with a pause between.
// Needs the yaml, sharp and puppeteer-core packages (here already) and Chrome, which reads sfi.ca's HTML for it.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import sharp from 'sharp';
import puppeteer from 'puppeteer-core';
import * as chromeLauncher from 'chrome-launcher';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const POSTS = path.join(ROOT, 'src/content/blog'), PICTURES = path.join(ROOT, 'src/assets/images/blog');
const SITE = 'https://sfi.ca';
// On sfi.ca, but only forwards to another page, so it isn't a post (BUILD-GUIDE §17).
const NOT_POSTS = new Set(['e-commerce-fulfillment-definition-process-selection']);

const pause = () => new Promise((done) => setTimeout(done, 700));
async function ask(address) {
  for (let tries = 1; ; tries++) {
    await pause();
    const answer = await fetch(address, { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh) blog-import' } });
    if (answer.ok) return answer;
    if (tries === 3) throw new Error(`${address} answered ${answer.status}`);
    await new Promise((done) => setTimeout(done, 5000));
  }
}

// ---------- A post's HTML into Markdown. This runs inside Chrome, so it has a real page to read ----------
// Anything it doesn't recognise is reported rather than dropped.
function toMarkdown(source, hasQuestions) {
  const doc = new DOMParser().parseFromString(source, 'text/html');
  const images = [], problems = [];
  let map = false;

  const tidy = (s) => s.replace(/[\u200b\u2060\ufeff]/g, '').replace(/[\s\u00a0]+/g, ' ');   // the first are invisible, and have no width
  // Characters Markdown would read as instructions.
  const escape = (s) => s.replace(/([\\`*_[\]<>])/g, '\\$1').replace(/&(?=[a-z#0-9]+;)/gi, '\\&').replace(/~~/g, '\\~~');
  const address = (href) => {
    let a = href.trim().replace(/^https?:\/\/(www\.)?sfi\.ca(?=\/|$)/i, '') || '/';
    if (/^\/[^?#.]*[^/?#.]$/.test(a)) a += '/';
    return /[\s()]/.test(a) ? `<${a}>` : a;
  };
  // Bold, italics and links can't start or end with a space in Markdown: the spaces move outside.
  const wrap = (mark, inner, end = mark) => {
    const [, before, words, after] = inner.match(/^(\s*)([\s\S]*?)(\s*)$/);
    return words ? before + mark + words + end + after : before;
  };
  const picture = (img) => {
    if (img.src.startsWith('blob:')) { problems.push('a picture nobody can see: its file was only ever on its author\'s computer. Left out'); return ''; }
    images.push({ src: img.getAttribute('src'), alt: img.getAttribute('alt') ?? '' });
    return `![${escape(tidy(img.getAttribute('alt') ?? '').trim())}](PICTURE-${images.length - 1})`;
  };

  function inline(node, plain = false) {
    let out = '';
    for (const n of node.childNodes) {
      if (n.nodeType === 8) continue;
      if (n.nodeType === 3) { out += escape(tidy(n.textContent)); continue; }
      const tag = n.localName;
      if (tag === 'strong' || tag === 'b') out += plain ? inline(n, plain) : wrap('**', inline(n, true));
      else if (tag === 'em' || tag === 'i') out += wrap('*', inline(n, plain));
      else if (tag === 'a') {
        const href = n.getAttribute('href');
        out += href ? wrap('[', inline(n, plain), `](${address(href)})`) : inline(n, plain);
      }
      else if (tag === 'br') out = out.replace(/ +$/, '') + '\\\n';
      else if (tag === 'img') out += picture(n);
      else if (['span', 'u', 'font'].includes(tag)) out += inline(n, plain);
      else { problems.push(`<${tag}> inside a paragraph`); out += inline(n, plain); }
    }
    // Two bold pieces side by side are one; spaces after a line break are nothing.
    return out.replace(/\*\*\*\*(?!\*)/g, '').replace(/\\\n +/g, '\\\n').replace(/ {2,}/g, ' ');
  }
  const trim = (s) => s.replace(/^(\\\n|\s)+|(\\\n|\s)+$/g, '');
  const line = (node) => {
    const s = trim(inline(node));
    return s.replace(/^(\d+)([.)])(?=\s)/, '$1\\$2').replace(/^([#+-])(?=\s)/, '\\$1');
  };

  function list(node, indent) {
    let n = Number(node.getAttribute('start') ?? 1), out = [];
    for (const li of node.children) {
      if (li.localName !== 'li') { problems.push(`<${li.localName}> inside a list`); continue; }
      const mark = node.localName === 'ol' ? `${n++}. ` : '- ';
      const holder = document.createElement('div');
      const inner = [];
      for (const c of li.childNodes) {
        if (['UL', 'OL'].includes(c.nodeName)) inner.push(c);
        else holder.append(c.cloneNode(true));
      }
      const paragraphs = [...holder.children].filter((c) => c.localName === 'p');
      const words = paragraphs.length ? paragraphs.map((p) => line(p)).filter(Boolean).join('\\\n') : line(holder);
      const deeper = indent + ' '.repeat(mark.length);
      out.push(indent + mark + words.replace(/\n/g, '\n' + deeper));
      for (const c of inner) out.push(list(c, deeper));
    }
    return out.join('\n');
  }

  function table(node) {
    const rows = [...node.querySelectorAll('tr')].map((tr) => [...tr.children].map((cell) => {
      if (cell.colSpan > 1 || cell.rowSpan > 1) problems.push('a table cell across several rows or columns');
      return line(cell).replace(/\\\n/g, '<br>').replace(/\|/g, '\\|') || ' ';
    }));
    const wide = Math.max(...rows.map((r) => r.length));
    const row = (cells) => `| ${[...cells, ...Array(wide - cells.length).fill(' ')].join(' | ')} |`;
    return [row(rows[0]), `|${' --- |'.repeat(wide)}`, ...rows.slice(1).map(row)].join('\n');
  }

  // A table of one cell is a box on sfi.ca, and a quote here.
  const quote = (words) => words.split('\n').map((l) => `> ${l}`.trimEnd()).join('\n');

  // sfi.ca's boxes: "Ready to Simplify Your Logistics?" and a button.
  const callOut = (node) => {
    const words = tidy(node.querySelector('.blog-cta__text').textContent).trim(), a = node.querySelector('.blog-cta__link');
    return `> **${escape(words)}** [${escape(tidy(a.textContent).trim())}](${address(a.getAttribute('href'))})`;   // PostBody.astro makes the box
  };

  function blocks(node) {
    const out = [];
    for (const n of node.childNodes) {
      if (n.nodeType === 8) continue;
      if (n.nodeType === 3) {
        const words = tidy(n.textContent).trim();
        if (words) { problems.push(`loose words: "${words.slice(0, 60)}"`); out.push(escape(words)); }
        continue;
      }
      const tag = n.localName, box = n.matches('.blog-cta__div') ? n : n.querySelector('.blog-cta__div');
      if (tag === 'script') continue;
      if (box && tidy(box.textContent).trim() === tidy(n.textContent).trim()) out.push(callOut(box));
      else if (tag === 'p') out.push(line(n));
      else if (/^h[2-6]$/.test(tag)) {
        const words = trim(inline(n.querySelector('.wp-block-accordion-heading__toggle-title') ?? n, true));
        if (words) out.push(`${'#'.repeat(Number(tag[1]))} ${words}`);
      }
      else if (tag === 'ul' || tag === 'ol') out.push(list(n, ''));
      else if (tag === 'table' && n.querySelectorAll('td, th').length === 1) out.push(quote(line(n.querySelector('td, th')).replace(/(\\\n){2,}/g, '\n\n')));
      else if (tag === 'table') out.push(table(n));
      else if (tag === 'blockquote') out.push(quote(blocks(n).join('\n\n')));
      else if (tag === 'img') out.push(picture(n));
      else if (tag === 'hr') out.push(out.length ? '---' : '');   // not as the first thing: see PostBody.astro
      else if (tag === 'iframe' && n.src.includes('google.com/maps')) map = true;
      else if (['div', 'figure', 'section', 'strong', 'a', 'span'].includes(tag)) out.push(...blocks(n));
      else if (tag !== 'br') problems.push(`<${tag}>`);
    }
    // Lists sfi.ca has one after another are one list.
    const bullets = (s, mark) => s?.split('\n').every((l) => mark.test(l));
    return out.filter(Boolean).reduce((all, b) => {
      const same = [/^ *- /, /^ *\d+\. /].some((mark) => bullets(all.at(-1), mark) && bullets(b, mark));
      return same ? [...all.slice(0, -1), `${all.at(-1)}\n${b}`] : [...all, b];
    }, []);
  }

  // The questions at the end of a post become a list of their own, which the page opens and closes, and Google is told of. Only
  // when they are on sfi.ca, and are the last thing in the post: each a heading, then its answer.
  let faq = null;
  const plainWords = (n) => tidy(n.textContent).trim();
  const flat = [];   // the post's own pieces, with the boxes round them taken away
  (function walk(node) {
    for (const n of node.children) {
      if (['div', 'section'].includes(n.localName) && !n.matches('.blog-cta__div')) walk(n);
      else flat.push(n);
    }
  })(doc.body);
  const start = flat.findIndex((n) => n.localName === 'h2' && /^(frequently asked questions|faqs?)$/i.test(plainWords(n)));
  const after = flat.slice(start + 1).filter((n) => n.localName !== 'script' && (plainWords(n) || n.querySelector('img')));
  if (hasQuestions && start >= 0 && after[0]?.localName === 'h3' && after.every((n) => ['h3', 'p', 'ul', 'ol'].includes(n.localName))) {
    const answerHtml = (n) => {   // the same few tags the site's other answers use
      const copy = n.cloneNode(true);
      for (const e of [copy, ...copy.querySelectorAll('*')]) {
        for (const a of [...e.attributes]) if (!(e.localName === 'a' && a.name === 'href')) e.removeAttribute(a.name);
        if (e.localName === 'a') e.setAttribute('href', address(e.getAttribute('href')).replace(/^<|>$/g, ''));
      }
      for (const e of [...copy.querySelectorAll('span, button')]) e.replaceWith(...e.childNodes);
      return tidy(copy.outerHTML).replace(/> </g, '><').replace(/<(p|li)> /g, '<$1>').replace(/ <\/(p|li)>/g, '</$1>').trim();
    };
    faq = { heading: plainWords(flat[start]), questions: [] };
    for (const n of after) {
      if (n.localName === 'h3') faq.questions.push({ question: plainWords(n.querySelector('.wp-block-accordion-heading__toggle-title') ?? n), answer: '' });
      else faq.questions.at(-1).answer += answerHtml(n);
    }
    for (const n of [flat[start], ...after]) n.remove();
  }

  return { markdown: blocks(doc.body).join('\n\n'), images, map, faq, problems };
}

// A post's pictures, at the size an upload in CloudCannon is given. sfi.ca files them by month, and has used the same name in
// more than one month, so the month starts the file's name: 2024-07-shutterstock-2402088505.webp
const fileName = (src) => decodeURIComponent(new URL(src, SITE).pathname).replace(/^.*\/uploads\//, '')
  .replace(/\.\w+$/, '').replace(/-\d+x\d+$/, '').replace(/-scaled$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.webp';
async function keepPicture(src, post, number) {
  // A picture kept somewhere other than sfi.ca has no month, so it is named for its post.
  const name = src.includes('/uploads/') ? fileName(src) : `${post.date.slice(0, 7)}-${post.slug}-${number}.webp`, file = path.join(PICTURES, name);
  if (existsSync(file)) return name;
  // The picture as it was uploaded, before WordPress made small copies of it; if that is gone, the copy the post shows.
  const full = new URL(src.replace(/-\d+x\d+(?=\.\w+$)/, ''), SITE).href;
  const answer = await ask(full).catch(() => ask(new URL(src, SITE).href));
  const small = sharp(Buffer.from(await answer.arrayBuffer())).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true });
  await small.webp({ quality: 86 }).toFile(file);
  return name;
}

mkdirSync(POSTS, { recursive: true });
mkdirSync(PICTURES, { recursive: true });
const wanted = process.argv.slice(2);
const posts = [];
if (wanted.length) {
  for (const name of wanted) posts.push(...await (await ask(`${SITE}/wp-json/wp/v2/posts?slug=${name}&_embed=wp:featuredmedia,wp:term`)).json());
} else {
  for (let page = 1; ; page++) {
    const some = await (await ask(`${SITE}/wp-json/wp/v2/posts?per_page=20&page=${page}&_embed=wp:featuredmedia,wp:term`)).json();
    posts.push(...some);
    if (some.length < 20) break;
  }
}

const browser = await puppeteer.launch({ executablePath: chromeLauncher.Launcher.getInstallations()[0], headless: true });
const reader = await browser.newPage();
const decode = (s) => reader.evaluate((x) => new DOMParser().parseFromString(x, 'text/html').documentElement.textContent.trim(), s);
let added = 0, kept = 0;
for (const post of posts) {
  if (NOT_POSTS.has(post.slug)) continue;
  const file = path.join(POSTS, `${post.slug}.md`);
  if (existsSync(file)) { kept++; console.log(`already here, left alone: ${post.slug}`); continue; }

  const page = await (await ask(post.link)).text();
  const { author, ...seo } = await reader.evaluate((x) => {
    const d = new DOMParser().parseFromString(x, 'text/html');
    return { author: d.querySelector('[itemprop="author"] [itemprop="name"]')?.content.trim(), title: d.title.trim(), description: d.querySelector('meta[name="description"]')?.content.trim() ?? '' };
  }, page);
  const body = await reader.evaluate(toMarkdown, post.content.rendered, /FAQPage|wp-block-accordion/.test(page));
  for (const p of body.problems) console.log(`  ${post.slug}: look at ${p}`);

  const main = post._embedded['wp:featuredmedia']?.[0];
  let { markdown } = body;
  for (const [i, image] of body.images.entries()) {
    const name = await keepPicture(image.src, post, i + 1);
    markdown = markdown.replace(`(PICTURE-${i})`, `(../../assets/images/blog/${name})`);
  }
  // Every box of CloudCannon's template, in its order (.cloudcannon/schemas/post.md), so opening a post there changes nothing.
  const front = {
    _schema: 'default',
    heading: await decode(post.title.rendered),
    draft: false,
    date: post.date.slice(0, 10),
    updated: post.modified.slice(0, 10) === post.date.slice(0, 10) ? null : post.modified.slice(0, 10),
    author,
    categories: await Promise.all(post._embedded['wp:term'].flat().filter((t) => t.taxonomy === 'category').map((t) => decode(t.name))),
    photo: { src: `../../assets/images/blog/${await keepPicture(main.source_url, post)}`, alt: main.alt_text ?? '' },
    seo,
    faq: body.faq ?? { heading: 'Frequently Asked Questions', questions: [] },
    map: body.map,
  };
  writeFileSync(file, `---\n${YAML.stringify(front, { lineWidth: 0 })}---\n\n${markdown}\n`);
  added++;
  console.log(`added: ${post.slug}`);
}
await browser.close();
console.log(`${added} added, ${kept} already here.`);
