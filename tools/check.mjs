// check.mjs — does the site follow BUILDING-A-PAGE.md's rules? `npm run check` builds the site, then runs this.
// Every line it prints starts with the file to fix. Nothing printed but the last line means every rule holds.
// Needs the yaml and puppeteer-core packages (here already) and Chrome.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import puppeteer from 'puppeteer-core';
import * as chromeLauncher from 'chrome-launcher';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (f) => readFileSync(path.join(ROOT, f), 'utf8');
const files = (dir, end) => existsSync(path.join(ROOT, dir))
  ? readdirSync(path.join(ROOT, dir)).sort().flatMap((n) => { const f = `${dir}/${n}`; return statSync(path.join(ROOT, f)).isDirectory() ? files(f, end) : f.endsWith(end) ? [f] : []; })
  : [];
const problems = [], notes = [];
const bad = (where, what) => problems.push(`${where}: ${what}`);

// Comments become spaces, so line numbers stay right.
const blank = (s, re) => s.replace(re, (m) => m.replace(/[^\n]/g, ' '));
const cssOf = (f) => blank(read(f), /\/\*[\s\S]*?\*\//g);
const line = (s, i) => s.slice(0, i).split('\n').length;

// ---------- Styles: three levels, each in its layer; every colour in tokens.css ----------
const pageCss = files('src/styles/pages', '.css'), componentCss = files('src/components', '.css');
const siteCss = files('src/styles', '.css').filter((f) => !pageCss.includes(f));
const level = new Map([...siteCss.map((f) => [f, 'site']), ...componentCss.map((f) => [f, 'component']), ...pageCss.map((f) => [f, 'page'])]);
const COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\(\s*\d[^)]*\)/gi;
const neutral = (c) => /^#(0{3,8}|f{3,8})$/i.test(c) || /^rgba?\(\s*(0\s*,\s*0\s*,\s*0|255\s*,\s*255\s*,\s*255)\b/i.test(c);

// A style file's rules: each selector with its declarations, and where it starts.
function rules(css) {
  const out = [];
  (function walk(from, to, inside) {
    let start = from;
    for (let i = from; i < to; i++) {
      if (css[i] === ';') start = i + 1;
      if (css[i] !== '{') continue;
      let depth = 1, j = i + 1;
      for (; j < to && depth; j++) depth += css[j] === '{' ? 1 : css[j] === '}' ? -1 : 0;
      const head = css.slice(start, i).trim().replace(/\s+/g, ' '), body = css.slice(i + 1, j - 1);
      if (head.startsWith('@') && body.includes('{') && !head.startsWith('@keyframes')) walk(i + 1, j - 1, head.startsWith('@layer') ? inside : `${inside} ${head}`.trim());
      else if (!head.startsWith('@')) out.push({ head, inside, body, at: start + css.slice(start).search(/\S/) });
      i = j - 1; start = j;
    }
  })(0, css.length, '');
  return out;
}
// The class a selector starts from: ".c3 .ic" → "c3". Script-added state on <html> doesn't count.
const roots = (selector) => selector.split(/,(?![^(]*\))/).map((s) => {
  const parts = s.trim().split(/\s*[>+~]\s*|\s+/).filter((p) => !/^(\.js|\.reduce|:root)/.test(p));
  return (parts[0]?.match(/^[a-z0-9]*\.([\w-]+)/) ?? [])[1];
}).filter(Boolean);

const owner = new Map();   // a component's own class → the component's file
for (const f of componentCss) for (const r of rules(cssOf(f))) for (const c of roots(r.head)) {
  if (owner.has(c) && owner.get(c) !== f) bad(f, `.${c} already belongs to ${owner.get(c)}`);
  else owner.set(c, f);
}
for (const [f, layer] of level) {
  const css = cssOf(f);
  const open = css.match(/^\s*@layer ([\w-]+) \{/);
  let depth = 0, closes = -1;
  for (let i = 0; i < css.length; i++) { if (css[i] === '{') depth++; if (css[i] === '}' && --depth === 0) { closes = i; break; } }
  if (!/fonts\.css$/.test(f) && (open?.[1] !== layer || css.slice(closes + 1).trim())) bad(f, `everything in it belongs inside one "@layer ${layer} { … }"`);
  if (!f.endsWith('tokens.css')) for (const m of css.matchAll(/:[^;{}]*[;}]/g)) for (const c of m[0].matchAll(COLOUR)) {
    if (!neutral(c[0])) bad(`${f}:${line(css, m.index + c.index)}`, `${c[0]} is a colour of its own. Use one from src/styles/tokens.css, or add one there`);
  }
}
const seen = new Map();
for (const f of pageCss) {
  const css = cssOf(f);
  for (const r of rules(css)) {
    for (const c of roots(r.head)) if (owner.has(c)) bad(`${f}:${line(css, r.at)}`, `"${r.head}" changes a shared component everywhere on the page. Change ${owner.get(c)}, or start from the page's own section`);
    const body = r.body.split(';').map((d) => d.trim().replace(/\s+/g, ' ')).filter(Boolean).sort();
    if (body.length < 2) continue;
    const key = `${r.inside} ${r.head} { ${body.join('; ')} }`, first = seen.get(key);
    if (first && first !== f) bad(`${f}:${line(css, r.at)}`, `"${r.head}" is the same in ${first}. Move it up a level`);
    seen.set(key, f);
  }
}

// ---------- Pages and components ----------
const astro = [...files('src/pages', '.astro'), ...files('src/components', '.astro'), ...files('src/layouts', '.astro')].filter((f) => !f.endsWith('/Sprite.astro'));
for (const f of astro) {
  const whole = read(f), fence = whole.startsWith('---') ? whole.indexOf('\n---', 3) + 4 : 0;
  const src = blank(blank(whole, /<!--[\s\S]*?-->/g), /\{\/\*[\s\S]*?\*\/\}/g), page = f.startsWith('src/pages/');
  const each = (re, say, keep = () => true) => { for (const m of src.matchAll(re)) if (m.index >= fence && keep(m)) bad(`${f}:${line(src, m.index)}`, say(m)); };
  each(/<style\b[^>]*>([^<]*)/g, () => 'styles go in a .css file beside the component, or the page\'s own in src/styles/pages/', (m) => !/^\s*@layer [\w, -]+;\s*$/.test(m[1]));
  each(/\bstyle=(?:"([^"]*)"|\{`([^`]*)`\})/g, () => 'styles go in a .css file, not on the tag', (m) => !/^\s*(--[\w-]+\s*:[^;]*;?\s*)+$/.test(m[1] ?? m[2]));
  each(/\b(?:fill|stroke|stop-color)="(#[0-9a-f]{3,8}|rgba?\([^"]*)"/gi, (m) => `${m[1]} is a colour of its own. Use one from src/styles/tokens.css`);
  each(/<a\b[^>]*\bhref="(?:https:\/\/sfi\.ca|\/)/g, () => 'links to sfi.ca\'s pages go through link() or href(), so they work before the page is built here');
  if (!page) continue;
  each(/<(img|Image|Picture)\b/g, () => 'photos go through <Photo>');
  each(/<svg\b/g, () => 'pictures go in src/components/pictures/, icons through <Icon>');
  each(/\bclass="([^"]*)"/g, (m) => `class "${m[1]}" is a shared component's. Use the component`, (m) => m[1].split(/\s+/).some((c) => owner.has(c) && !/^(cols)$/.test(c)));
  const imports = [...whole.slice(0, fence).matchAll(/^import .*?['"]([^'"]+)['"];?/gm)].map((m) => m[1]), css = imports.findIndex((i) => /styles\/pages\//.test(i));
  if (css >= 0 && css !== imports.length - 1) bad(f, 'its own stylesheet must be its last import');
}

// ---------- The content files, and CloudCannon's labels for them ----------
const config = YAML.parse(read('cloudcannon.config.yml'));
const content = (f) => { const s = read(f); return YAML.parse(f.endsWith('.md') ? s.split(/^---$/m)[1] : s); };
const labels = new Set([config, ...Object.values(config.collections_config)].flatMap((c) => Object.keys(c._inputs ?? {})));
for (const f of [...files('src/content', '.md'), ...files('src/content', '.yml')]) (function walk(o) {
  if (Array.isArray(o)) o.forEach(walk);
  else if (o && typeof o === 'object') for (const k in o) { if (k !== '_schema' && !labels.has(k)) bad(f, `"${k}" has no label for editors. Add it to _inputs in cloudcannon.config.yml`); walk(o[k]); }
})(content(f));
const icons = new Set([...read('src/components/site/Sprite.astro').matchAll(/<symbol id="i-([\w-]+)"/g)].map((m) => m[1]));
for (const i of config._inputs.icon?.options?.values ?? []) if (!icons.has(i)) bad('cloudcannon.config.yml', `it offers editors an icon that isn't drawn: "${i}"`);

// ---------- The pages as built ----------
const BUILT = [...(read('src/data/site.ts').match(/BUILT = new Set<string>\(\[([\s\S]*?)\]\)/)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
const made = files('dist', '/index.html').map((f) => f.slice('dist'.length, -'index.html'.length));
// The blog's posts, and its list's second page onwards, make themselves: they need no line in BUILT.
const itself = (p) => /^\/blog\/[^/]+\/$|^\/blogs\/page\/\d+\/$/.test(p);
for (const p of made) if (!BUILT.includes(p) && !itself(p)) bad('src/data/site.ts', `${p} is built, but isn't in BUILT, so links to it still go to the live sfi.ca`);
for (const p of BUILT) if (!made.includes(p)) bad('src/data/site.ts', `BUILT names ${p}, but nothing builds it, so links to it are broken`);

const unclicked = [], clickedElsewhere = new Set();   // words that show on another page than their own file's
const browser = await puppeteer.launch({ executablePath: chromeLauncher.Launcher.getInstallations()[0], headless: true });
try {
  const tab = await browser.newPage();
  await tab.setJavaScriptEnabled(false);
  for (const p of made) {
    const post = p.startsWith('/blog/');
    const file = post ? `src/content${p.slice(0, -1)}.md` : `src/content/pages${p.replace(/page\/\d+\/$/, '').slice(0, -1) || '/index'}.md`;
    const words = existsSync(path.join(ROOT, file)) ? content(file) : null;
    if (!words) bad(p, `its words aren't in a content file (${file})`);
    const html = read(`dist${p}index.html`), canonical = html.match(/<link rel="canonical" href="https:\/\/sfi\.ca([^"]*)"/)?.[1];
    if (canonical !== p) bad(p, `its <BaseLayout> says its address is ${canonical}`);
    await tab.setContent(html);
    // Words the page takes from another page's content file: data-prop="@file[/src/content/pages/blogs.md].closing"
    const others = Object.fromEntries([...html.matchAll(/data-prop="@file\[\/([^\]]+)\]/g)].map((m) => [m[1], content(m[1])]));
    const found = await tab.evaluate((words, others) => {
      const errors = [], unclicked = [], used = new Set(), all = (s, from = document) => [...from.querySelectorAll(s)];
      const ids = all('[id]').map((e) => e.id);
      if (all('h1').length !== 1) errors.push(`it has ${all('h1').length} h1 headings; a page has one`);
      for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) errors.push(`the id "${id}" is used twice`);
      for (const e of all('[aria-labelledby]')) if (!ids.includes(e.getAttribute('aria-labelledby'))) errors.push(`aria-labelledby="${e.getAttribute('aria-labelledby')}" names nothing`);
      for (const e of all('use')) if (!ids.includes(e.getAttribute('href').slice(1))) errors.push(`no icon is called "${e.getAttribute('href').replace(/^#(i-)?/, '')}"`);
      for (const e of all('img:not([alt])')) errors.push(`a photo has no alt text: ${e.getAttribute('src')}`);
      if (!words) return { errors, unclicked, used: [], locked: [] };

      const plain = (s) => s.replace(/\s+/g, ' ').trim();
      const value = (at) => {
        const [, other, rest] = at.match(/^@file\[\/([^\]]+)\]\.(.*)$/) ?? [];
        return (rest ?? at).split('.').reduce((v, k) => v?.[k], other ? others[other] : words);
      };
      const items = (e) => [...e.children].filter((c) => c.dataset.editable === 'array-item');
      const where = (e) => {   // the mark's full path in the content file, through the lists it sits in
        if (!e || e === document.body) return '';
        if (!e.dataset.editable) return where(e.parentElement);
        const up = where(e.parentElement.closest('[data-editable]'));
        return e.dataset.editable === 'array-item' ? `${up}.${items(e.parentElement).indexOf(e)}` : (up ? `${up}.` : '') + e.dataset.prop;
      };
      for (const e of all('[data-editable]')) {
        if (e.dataset.prop === '@content') continue;   // a post's own words, which the page dresses up
        const kind = e.dataset.editable, at = where(e), v = value(at), say = (what) => errors.push(`the editable ${kind} "${at}" ${what}`);
        if (kind === 'text') {
          used.add(at);
          if (typeof v !== 'string') say('isn\'t in the content file');
          else if (plain(e.textContent) !== plain(new DOMParser().parseFromString(v, 'text/html').body.textContent)) say('doesn\'t show the content file\'s words');
          if (e.querySelector('[data-editable]')) say('has another editable inside it');
        } else if (kind === 'image') {
          used.add(`${at}.src`).add(`${at}.alt`);
          if (!v?.src) say('isn\'t a photo in the content file');
          else if (!v.src.startsWith('/src/')) say(`is at "${v.src}". Start it with /src/, or CloudCannon's editor can't show it`);
        } else if (kind === 'array') {
          if (!Array.isArray(v)) say('isn\'t a list in the content file');
          else if (v.length !== items(e).length) say(`shows ${items(e).length} of its ${v.length} items`);
        } else if (kind === 'array-item' && e.parentElement.dataset.editable !== 'array') say('isn\'t directly inside its list');
      }
      if (words.faq && !words.faq.questions?.length) delete words.faq;   // a post with no questions yet shows no heading for them
      (function walk(o, at) {
        if (typeof o === 'string') { if (!used.has(at) && !/(^seo\.|(^|\.)(link|icon|src|alt)$|^(_schema|page_name|author|date|updated|categories\.\d+)$)/.test(at)) unclicked.push(at); }
        else if (o && typeof o === 'object') for (const k in o) walk(o[k], at ? `${at}.${k}` : k);
      })(words, '');

      const locked = new Set(), text = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
      for (let n = text.nextNode(); n; n = text.nextNode()) if (/\p{L}{3}/u.test(n.data) && !n.parentElement.closest('[data-editable="text"], [aria-hidden="true"], [data-prop="@content"], .post-card, .crumbs, noscript, script, style')) locked.add(plain(n.data));
      return { errors, unclicked, used: [...used], locked: [...locked] };
    }, words, others);
    for (const e of found.errors) bad(p, e);
    for (const at of found.unclicked) unclicked.push([p, file, at]);
    for (const at of found.used) if (at.startsWith('@file[/')) clickedElsewhere.add(at.slice('@file[/'.length).replace('].', ' '));
    if (!post) for (const w of found.locked) notes.push(`${p}: editors can't change "${w.length > 70 ? w.slice(0, 70) + '…' : w}"`);
  }
} finally {
  await browser.close();
}
for (const [p, file, at] of unclicked) if (!clickedElsewhere.has(`${file} ${at}`)) bad(p, `"${at}" in the content file can't be clicked on the page`);

for (const x of problems) console.log(`✗ ${x}`);
for (const x of notes) console.log(`· ${x}`);
console.log(problems.length ? `\n${problems.length} to fix. The rules: BUILDING-A-PAGE.md` : `\n✓ Every rule holds (${made.length} page${made.length === 1 ? '' : 's'}).`);
process.exit(problems.length ? 1 : 0);
