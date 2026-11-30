r"""Ports /customs-broker/ from the mock-ups into this repository, generating the shared components, the kit
(src/scenes/site.js) and the page from the mock-up's own files, so the markup stays identical (BUILD-GUIDE §17).
Fails loudly on any replacement that does not match exactly once. Python 3 with the standard library only.

  python -X utf8 tools/port-customs-broker.py C:\dev\HM\SFI-Prototype-public C:\dev\HM\sfi-public-site <mock-up commit>

Re-run when the mock-up changes, then run tools/bake-lights.mjs and rebuild. ⚠ It overwrites every file it writes,
including the kit's production changes, which it re-applies itself. Pass one: written for this one page; the next
page's port generalises it."""
import re, sys, os, pathlib

MOCK, PROD = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
COMMIT = sys.argv[3]

def rd(p): return (MOCK / p).read_text(encoding='utf-8')
def wr(p, s):
    f = PROD / p; f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(s, encoding='utf-8', newline='\n'); print('wrote', p, len(s.splitlines()), 'lines')
def once(s, old, new):
    n = s.count(old)
    if n != 1: raise SystemExit(f'expected 1 match, found {n}: {old[:80]!r}')
    return s.replace(old, new)

SRC = f'`sfi-prototype-public` at `{COMMIT}`'

# ---------- links: every sfi.ca address goes through link(), which keeps it here once its page is built ----------
def linkify(s, current=False):
    def rep(m):
        path = m.group(2)
        return f"href={{link('{path}')}}" + (f" aria-current={{cur('{path}')}}" if current else '')
    s = re.sub(r'href="(https://sfi\.ca)?(/[^"]*)"', rep, s)
    s = re.sub(r'href="\.\./([^"]*)"', lambda m: f"href={{link('/{m.group(1)}')}}", s)
    return s

# ---------- global.css: the fonts, their fallbacks, then the mock-ups' site.css ----------
css = rd('public/assets/site.css')
css = once(css, "font-family: 'Space Grotesk', system-ui,", "font-family: 'Space Grotesk', 'Space Grotesk Fallback', system-ui,")
css = once(css, "font-family: 'IBM Plex Mono', ui-monospace,", "font-family: 'IBM Plex Mono', 'IBM Plex Mono Fallback', ui-monospace,")
LATIN = ('U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,'
         'U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD')
faces = []
for fam, file, weights in [('Space Grotesk', 'space-grotesk', (400, 500, 600, 700)), ('IBM Plex Mono', 'ibm-plex-mono', (400, 500))]:
    for w in weights:
        faces.append(f"@font-face {{\n  font-family: '{fam}';\n  font-style: normal;\n  font-weight: {w};\n  font-display: swap;\n"
                     f"  src: url('../assets/fonts/{file}-latin-{w}-normal.woff2') format('woff2');\n  unicode-range: {LATIN};\n}}")
head = f"""/* global.css — the fonts (self-hosted, Latin subset, BUILD-GUIDE §6), their fallback faces, and the shared styles.
   The font files sit in src/assets/fonts/, so the build gives them versioned names under /_astro/, cached for a year;
   BaseLayout.astro preloads the H1's file through the same import, so the two addresses match.
   The fallback faces stretch a local font to each web font's measurements, so the swap when the web font arrives
   moves almost nothing (CLS). Values from @capsizecss/metrics 4.5.0, against Arial and Courier New.
   Below them: the mock-ups' site.css, from {SRC}, with the fallback faces added to the two font stacks.
   ⚠ Pass one: site.css arrives whole. Moving each component's styles into its own component (BUILD-GUIDE §4) is pass two. */

""" + '\n'.join(faces) + """
@font-face {
  font-family: 'Space Grotesk Fallback';
  src: local('Arial'), local('ArialMT');
  ascent-override: 89.7072%;
  descent-override: 26.6204%;
  line-gap-override: 0%;
  size-adjust: 109.6903%;
}
@font-face {
  font-family: 'IBM Plex Mono Fallback';
  src: local('Courier New'), local('CourierNewPSMT');
  ascent-override: 102.5167%;
  descent-override: 27.5045%;
  line-gap-override: 0%;
  size-adjust: 99.9837%;
}

"""
wr('src/styles/global.css', head + css)

# ---------- the drawing kit: site.js, less the mock-up's theme switch ----------
js = rd('public/assets/site.js')
js = once(js, "   1. The mock-up's theme switch (?theme=dark|light; dark by default).",
              "   1. (The mock-up's theme switch — removed here: the theme is fixed when the site is built, BUILD-GUIDE §4.)")
start = js.index('  /* 1. Theme */'); end = js.index("  setTheme(start, false);\n") + len("  setTheme(start, false);\n")
js = js[:start] + js[end:]
js = once(js, """    setTheme(root.getAttribute('data-theme'), false);
    document.querySelectorAll('.mockbar button').forEach(function (b) {
      b.addEventListener('click', function () { setTheme(b.getAttribute('data-theme-set'), true); });
    });
""", '')
if 'setTheme' in js or 'mockbar' in js: raise SystemExit('theme code left in site.js')
js = once(js, """    boxes.forEach(function (b) {
      b._t = 0; b._on = false; b._vis = false; b._intro = true;
      make(b);
      if (!still) { b._steps.forEach(function (s) { s.f(0); }); if (b._loop) b._loop(-1); }
    });
    function redraw(b) {""", """    /* Production change: the pictures are built a few at a time, in page order (the hero's first), yielding to the
       browser between batches. The mock-up built them all in one task (BUILD-GUIDE §8, checkpoint (a), 30 Nov 2026).
       The rest of the start-up runs once every picture is built. */
    var built = 0;
    (function buildSome() {
      var t0 = performance.now();
      do {
        var b = boxes[built++];
        b._t = 0; b._on = false; b._vis = false; b._intro = true;
        make(b);
        if (!still) { b._steps.forEach(function (s) { s.f(0); }); if (b._loop) b._loop(-1); }
      } while (built < boxes.length && performance.now() - t0 < 30);
      if (built < boxes.length) setTimeout(buildSome, 0); else rest();
    })();
    function rest() {
    function redraw(b) {""")
js = once(js, """      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  /* 8. Two sections""", """      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
    } // rest()
  }

  /* 8. Two sections""")
js = once(js, """  function lights(g, seed, extra) {
    if (!g) return;""", """  function lights(g, seed, extra) {
    /* Production change: a group the build has already filled (data-baked, from tools/bake-lights.mjs) is left as it
       is. Placing ~650 specks clear of the river took ~0.6 s of main thread at load (BUILD-GUIDE §8). */
    if (!g || g.hasAttribute('data-baked')) return;""")
js = once(js, """    var cw = parseFloat(getComputedStyle(svg).getPropertyValue('--cw')) || 1.6;""",
"""    /* Production change: read once per picture. Asked again after each route's paths are added, it made the browser
       recompute the page's styles every time (BUILD-GUIDE §8). */
    if (!CW.has(svg)) CW.set(svg, parseFloat(getComputedStyle(svg).getPropertyValue('--cw')) || 1.6);
    var cw = CW.get(svg);""")
js = once(js, """  function route(p) {""", """  var CW = new WeakMap();
  function route(p) {""")
js = once(js, """      var best = 0, bd = Infinity, step = Math.max(1, len / 400);
      for (var s = 0; s <= len; s += step) { var q = p.getPointAtLength(s), d = (q.x - x) * (q.x - x) + (q.y - y) * (q.y - y); if (d < bd) { bd = d; best = s; } }
      return best / len;""", """      /* Production change: coarse to fine — every 8th of the mock-up's 400 samples, then the original step either side
         of the nearest. About 66 samples instead of 400; the same answer on these short, smooth routes (checked on
         /customs-broker/, BUILD-GUIDE §17). */
      var best = 0, bd = Infinity, step = Math.max(1, len / 400), s, q, d;
      function at(s) { q = p.getPointAtLength(s); d = (q.x - x) * (q.x - x) + (q.y - y) * (q.y - y); if (d < bd) { bd = d; best = s; } }
      for (s = 0; s <= len; s += step * 8) at(s);
      var c = best;
      for (s = Math.max(0, c - step * 8); s <= Math.min(len, c + step * 8); s += step) at(s);
      return best / len;""")
js = once(js, """    runScenes();
    joinGrids();""", """    /* Production change: the pictures start in a task of their own, after the rest of the start-up (BUILD-GUIDE §8). */
    setTimeout(function () { runScenes(); joinGrids(); }, 0);""")
wr('src/scenes/site.js', f"/* Production copy of the mock-ups' public/assets/site.js, from {SRC}. Loaded as a module, after the page\n"
                         f"   is read (BUILD-GUIDE §8); it starts every picture on DOMContentLoaded, as before.\n"
                         f"   Changes from the mock-up, each marked \"Production change\": the theme switch removed; the pictures start\n"
                         f"   in a task of their own and are built in batches; light specks the build has already placed\n"
                         f"   (tools/bake-lights.mjs) are not placed again; route() reads --cw once per picture; near() searches\n"
                         f"   coarse to fine. */\n" + js)

# ---------- shared pieces ----------
def comp(name, body, front=''):
    wr(f'src/components/site/{name}.astro', f'---\n// {name}.astro — from the mock-ups\' partial, {SRC}.\n{front}---\n{body}')

comp('Sprite', rd('partials/sprite.html'))
comp('MarkBackground', rd('partials/mark-bg.html'))
comp('ClosingArcs', rd('partials/closing-arcs.html'))
# the footer's flags: served from this site (src/assets/images/flags/, downloaded from sfi.ca on Kaden's word, 30 Nov)
ftr = rd('partials/footer.html')
def swap(s, old, new, n):
    if s.count(old) != n: raise SystemExit(f'expected {n} of {old[:70]!r}, found {s.count(old)}')
    return s.replace(old, new)
ftr = swap(ftr, '<img src="https://sfi.ca/wp-content/uploads/2018/09/flag-icon_canada.png" alt="" width="35" height="20">',
           '<Image src={flagCa} alt="" width={35} height={20} />', 2)
ftr = swap(ftr, '<img src="https://sfi.ca/wp-content/uploads/2018/09/flag-icon_us.png" alt="" width="35" height="20">',
           '<Image src={flagUs} alt="" width={35} height={20} />', 1)
comp('Footer', linkify(ftr), """import { Image } from 'astro:assets';
import { link } from '../../data/site';
import flagCa from '../../assets/images/flags/flag-canada.png';
import flagUs from '../../assets/images/flags/flag-us.png';
""")

hdr = rd('partials/header.html')
logo_old = """      <img class="on-dark" src="{{base}}assets/sfi-logo-dark.png" width="500" height="109" alt="Strader-Ferris International">
      <img class="on-light" src="{{base}}assets/sfi-logo-light.png" width="500" height="109" alt="Strader-Ferris International">"""
logo_new = """      <Image class="on-dark" src={logoDark} widths={[200, 400]} sizes="200px" loading="eager" alt="Strader-Ferris International" />
      <Image class="on-light" src={logoLight} widths={[200, 400]} sizes="200px" loading="eager" alt="Strader-Ferris International" />"""
hdr = once(hdr, logo_old, logo_new)
hdr = linkify(hdr, current=True)
# the top-level items: "current" on the one holding this page
lines, out, i = hdr.split('\n'), [], 0
while i < len(lines):
    ln = lines[i]
    if re.match(r'^ {8}<li>', ln):
        j = i
        if not ln.rstrip().endswith('</li>'):
            while not re.match(r'^ {8}</li>', lines[j]): j += 1
        paths = re.findall(r"link\('([^']*)'\)", '\n'.join(lines[i:j + 1]))
        lines[i] = ln.replace('<li>', '<li class={within([' + ', '.join(f"'{p}'" for p in paths) + "]) ? 'current' : undefined}>", 1)
    out.append(lines[i]); i += 1
hdr = '\n'.join(out)
comp('Header', hdr, """import { Image } from 'astro:assets';
import { link } from '../../data/site';
import logoDark from '../../assets/images/brand/sfi-logo-dark.png';
import logoLight from '../../assets/images/brand/sfi-logo-light.png';
const here = Astro.url.pathname;
const cur = (p: string) => (p === here ? 'page' : undefined);
const within = (ps: string[]) => ps.includes(here);
""")

# ---------- /customs-broker/ ----------
page = rd('public/customs-broker/index.html')
style = page[page.index('<style>\n') + 8: page.index('</style>')]
if '../assets' in style or 'url(' in style and 'url(#' not in style: print('⚠ page CSS has url():', re.findall(r'url\([^)]*\)', style)[:5])
wr('src/styles/pages/customs-broker.css', f"/* /customs-broker/'s own styles, from the mock-up page's <style>, {SRC}. Loaded on this page only. */\n" + style)

script = page[page.index('<script>\n/* This page') + 9: page.rindex('</script>')]
wr('src/scenes/pages/customs-broker.js', f"/* /customs-broker/'s own pictures, from the mock-up page's script, {SRC}. Imported after the kit (site.js). */\n" + script)

main = page[page.index('<main id="main">'): page.index('</main>') + len('</main>')]
main = re.sub(r'<!-- partial:mark-bg -->.*?<!-- /partial:mark-bg -->', '<MarkBackground />', main, flags=re.S)
main = re.sub(r'<!-- partial:closing-arcs -->.*?<!-- /partial:closing-arcs -->', '<ClosingArcs />', main, flags=re.S)
if 'partial:' in main: raise SystemExit('a partial is left in main')
# BUILD-GUIDE §8: the breadcrumb, the H1 and the hero's text are never hidden at load
main = once(main, '<nav class="crumbs mono" aria-label="breadcrumb" data-reveal="fade">', '<nav class="crumbs mono" aria-label="breadcrumb">')
main = once(main, '<div data-reveal="stagger">\n        <h1>', '<div>\n        <h1>')
main = linkify(main)
if '{{' in main or re.search(r'(src|href)="\.\./', main): raise SystemExit('a relative path is left in main')
if re.search(r'[{}]', re.sub(r"\{link\('[^']*'\)\}", '', main)): raise SystemExit('a brace is left in main')
# the trust row's badges: served from this site through Astro's pipeline, AVIF and WebP (BUILD-GUIDE §7); the alt text
# and sizes are the mock-up's, which are sfi.ca's
BADGE = ('<Picture src={{{v}}} formats={{["avif", "webp"]}} widths={{[150, 200, 300, 400]}} width={{400}} '
         'sizes="(min-width: 640px) 200px, 28vw" alt="{alt}" />')
for v, alt, old in [
    ('badgeCtpat', 'CTPAT', '<img src="https://sfi.ca/wp-content/uploads/2020/05/ctpat-300x70.jpg" srcset="https://sfi.ca/wp-content/uploads/2020/05/ctpat-300x70.jpg 300w, https://sfi.ca/wp-content/uploads/2020/05/ctpat.jpg 1685w" sizes="(min-width: 640px) 200px, 28vw" alt="CTPAT" width="300" height="70">'),
    ('badgeNcbfaa', 'NCBFAA', '<img src="https://sfi.ca/wp-content/uploads/2020/05/ncbfaa-300x88.jpg" srcset="https://sfi.ca/wp-content/uploads/2020/05/ncbfaa-300x88.jpg 300w, https://sfi.ca/wp-content/uploads/2020/05/ncbfaa.jpg 723w" sizes="(min-width: 640px) 200px, 28vw" alt="NCBFAA" width="300" height="88">'),
    # sfi.ca's file is named cbsa-logo.jpg, but the badge is CSCB / SCCD (the Canadian Society of Customs Brokers):
    # renamed on intake, alt text kept empty as sfi.ca has it
    ('badgeCscb', '', '<img src="https://sfi.ca/wp-content/uploads/2020/05/cbsa-logo-300x117.jpg" srcset="https://sfi.ca/wp-content/uploads/2020/05/cbsa-logo-300x117.jpg 300w, https://sfi.ca/wp-content/uploads/2020/05/cbsa-logo.jpg 864w" sizes="(min-width: 640px) 200px, 28vw" alt="" width="300" height="117">')]:
    main = once(main, old, BADGE.format(v=v, alt=alt))
if 'wp-content' in main: raise SystemExit('an image is still loaded from sfi.ca in main')
# the light groups: filled at build time from src/data/lights/customs-broker.json (tools/bake-lights.mjs)
parts, scene, count = re.split(r'(data-scene="[^"]+"|<g class="lights")', main), None, {}
for i, t in enumerate(parts):
    m = re.match(r'data-scene="([^"]+)"', t)
    if m: scene = m.group(1); continue
    if t == '<g class="lights"':
        k = count.get(scene, 0); count[scene] = k + 1
        parts[i] = f'<g class="lights" data-baked set:html={{L.{scene}[{k}]}}'
main = ''.join(parts)
print('light groups:', count)
wr('src/pages/customs-broker/index.astro', f"""---
// /customs-broker/ — ported from the mock-up page, {SRC}.
// Head strings: sfi.ca's live /customs-broker/, read 2026-11-30 ~12:50 AEST (BUILD-GUIDE §2). sfi.ca serves no structured
// data on this page today (it carried FAQPage on 26 Nov, which the mock-up kept); production follows today's sfi.ca.
// Differences from the mock-up: the breadcrumb and the hero's text no longer fade in (§8); lang is sfi.ca's en-US.
import BaseLayout from '../../layouts/BaseLayout.astro';
import MarkBackground from '../../components/site/MarkBackground.astro';
import ClosingArcs from '../../components/site/ClosingArcs.astro';
import {{ link }} from '../../data/site';
import L from '../../data/lights/customs-broker.json';
import {{ Picture }} from 'astro:assets';
import badgeCtpat from '../../assets/images/badges/badge-ctpat.jpg';
import badgeNcbfaa from '../../assets/images/badges/badge-ncbfaa.jpg';
import badgeCscb from '../../assets/images/badges/badge-cscb.jpg';
import '../../styles/pages/customs-broker.css';

const head = {{
  title: 'International Customs Broker | Strader-Ferris International',
  description: "Trusted Canada and US customs broker with over 70 years of experience, simplifying cross-border logistics for your business. Let's talk!",
  canonical: 'https://sfi.ca/customs-broker/',
  robots: 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1',
  og: {{
    'og:locale': 'en_US',
    'og:type': 'website',
    'og:title': 'International Customs Broker | Strader-Ferris International',
    'og:description': "Trusted Canada and US customs broker with over 70 years of experience, simplifying cross-border logistics for your business. Let's talk!",
    'og:url': 'https://sfi.ca/customs-broker/',
    'og:site_name': 'Strader-Ferris International',
    'og:image': 'https://sfi.ca/icons/sfi-icon.png',
    'og:image:secure_url': 'https://sfi.ca/icons/sfi-icon.png',
    'og:image:width': '312',
    'og:image:height': '401',
    'og:image:alt': 'blue logo favicon SFI',
    'twitter:card': 'summary',
    'twitter:title': 'International Customs Broker | Strader-Ferris International',
    'twitter:description': "Trusted Canada and US customs broker with over 70 years of experience, simplifying cross-border logistics for your business. Let's talk!",
  }},
}};
---
<BaseLayout {{...head}}>
{main}
<script>
  import '../../scenes/site.js';
  import '../../scenes/pages/customs-broker.js';
</script>
</BaseLayout>
""")
