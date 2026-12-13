# SFI public site — production build guide (Astro)

**v0.6 — 13 December 2026.** Lives at the root of `sfi-public-site`; its `CLAUDE.md` points every build session here
first. Changes are listed at the end. **How a page is put together, step by step, is in `BUILDING-A-PAGE.md`.**

**Who reads it:** every Claude Code session that builds a production page, and anyone on the team who wants to know
why the code is shaped the way it is.

**Where it comes from.** The engineering rules are adapted from Kaden's own Astro playbook (v2.16), which he wrote for
single landing pages and which has scored 100 on PageSpeed performance. That playbook builds one page for paid ads.
This site has about 85 pages that people find through search, with its words fixed by SFI. So the rules are restated
here for SFI, and the playbook itself is not copied in. Where this guide departs from the playbook, it says so and why.

---

## 1. What is already decided

- **Astro, static output.** Every page is plain HTML built ahead of time. No WordPress.
- **The target, for every page: PageSpeed Insights 90 or above in all four categories** (Performance, Accessibility,
  Best Practices, SEO), **on mobile**. Desktop usually follows; mobile is the harder test and the one Google ranks on.
- **The design comes from the mock-ups** in `sfi-prototype-public`, page by page, as each is accepted. **Once a page is
  built here, this repository is its master copy:** changes to it are made here. After that the mock-ups are for options
  SFI is still comparing.
- **SFI's editors change words and photos in CloudCannon.** Layouts are fixed (`BUILDING-A-PAGE.md`). While we test,
  CloudCannon reads this GitHub repository, as the site "Prototype Testing" (`sound-xylophone.cloudvent.net`); SFI's
  own GitLab repository comes later (Scott and Kaden, 11 Dec 2026). Kaden imported this repository into SFI's GitLab on
  13 Dec 2026; no CloudCannon site reads that copy yet.
  **CloudCannon saves its edits straight to the branch it reads, so pull before starting any work.**
- **SEO+ practise on a separate copy** (Kaden, 13 Dec 2026): `Kaden-Ferris05/sandbox-for-seo-plus`, a private
  repository made from this one at `3e1fd29`, with its own CloudCannon site, "sandbox-for-seo-plus"
  (`humane-ski.cloudvent.net`). It holds the site only: this guide, `BUILDING-A-PAGE.md`, `CLAUDE.md` and `tools/` were
  taken out of it. **Nothing flows between the two.** A change here doesn't reach the sandbox, and SEO+'s saves there
  don't reach here. Never push this repository to the sandbox: it would overwrite their saves. A change meant for
  the sandbox too is made in a clone of the sandbox, on Kaden's word.
- **The words do not change.** Every page keeps sfi.ca's address, title, description, headings in their order, body
  text, the links inside the text, alt text and structured data, word for word. SFI's SEO team may rewrite copy later;
  we don't.
- **Both a dark and a light version exist** until SFI chooses one.
- **The order** (Kaden, 11 Dec 2026): the shared pieces and `/customs-broker/`, tested in CloudCannon; then the homepage,
  whose fly-over needs a loading plan of its own (§14); then the blog, so SFI's SEO team can start adding posts. After
  those, the 12 office pages and every page with no undecided options, then the pages with options once SFI has chosen.

## 2. Where each thing comes from

A value comes from exactly one of these places. **If none of them states it, it does not exist: ask, don't guess.**

| What | Where it comes from |
|---|---|
| Layout, spacing, colours, type sizes, every picture and how it moves, hover and focus states | **The accepted mock-up** — the page in `sfi-prototype-public`, at the commit named when the page is ported |
| Words, headings and their levels, links in the text, alt text, `<title>`, meta description, canonical address, robots directive, Open Graph tags, structured data (JSON-LD, breadcrumbs) | **sfi.ca's live page, read again when the page is ported.** It changes: `/customs-broker/` carried FAQ structured data on 26 Nov and none on 29 Nov. The mock-up carries the same words, and the copy check (§3) proves it |
| Engineering choices: fonts, images, scripts, caching, redirects, headers | **This guide** |
| Business facts: phone numbers, addresses, figures, the business's age | **sfi.ca**, as it stands. Where sfi.ca disagrees with itself (the age is 65, 70 or "since 1953" on different pages), the page keeps its own words and the clash goes to SFI |

**Where the words are kept:** each page's content file, `src/content/pages/<address>.md`, which the editors change. Once
SFI is editing there, that file is right and the old site is history. What every page repeats, the menu and the footer, is
in `src/content/site/`.

**When two sources disagree:** on words, sfi.ca wins. On an engineering point, this guide wins over the mock-up — for
example, the mock-ups fade the main heading in, and production never does (§8). Either way, **the difference is written
down in the page's notes**, never fixed silently.

## 3. When a page is done

A page is accepted only when all of these hold. Each is measured, not judged by eye.

1. **PageSpeed, mobile: 90 or above in all four categories.**
2. **Google's three speed targets, in the lab:**
   - **Largest Contentful Paint (LCP) under 2.5 s** — when the biggest heading or image has appeared;
   - **Cumulative Layout Shift (CLS) under 0.1** — how much the page jumps while loading;
   - **Total Blocking Time under 200 ms** — how long the phone is too busy to respond. This stands in for
     Interaction to Next Paint (INP, under 200 ms), which only real visitors can measure.

   ⚠ **A score in the 90s does not mean these pass.** On 30 Nov the mock-ups of `/customs-broker/`, `/logistics/` and
   `/ecommerce-fulfillment/` scored 93–96 with LCP at 2.7–2.8 s.
3. **The copy check passes:** the page's title, description, canonical, robots, headings, words, links, alt text and
   structured data match sfi.ca's live page. The scripts used for the mock-ups (an outline of the page and a word
   comparison) are ported into `tools/`.
4. **It looks like the accepted mock-up** at 390 px and 1440 px wide, in both themes, with every picture checked at a
   held moment and once in real time.
5. **Reduced motion** (§8), keyboard focus visible on every control, contrast computed for both themes (§10), no
   console errors, no sideways scroll at any width.
6. **`npm run check` finds nothing to fix** (`BUILDING-A-PAGE.md`).
7. **`dist/` holds every page after a build.** A build can exit cleanly and still write no pages (§15).

### How it's measured

- **Locally, on every change:** `npm run build`, then `node tools/serve.mjs 5199` (serves `dist/` compressed, as
  Cloudflare does), then `node tools/lighthouse.mjs http://127.0.0.1:5199 3 /customs-broker/` — Lighthouse in its
  mobile setting (a mid-range phone on slowed 4G), three runs, the median taken, each run saved to `reports/`. The
  local server sends no "hide from search" header, so all four categories, SEO included, are real here.
  ⚠ **Blocking time measured locally is only as steady as the machine.** On a laptop busy with other work it swung from
  281 ms to 1,280 ms between identical runs on 30 Nov. Check each run's `benchmarkIndex` in its report. Local numbers
  find problems; staging's numbers decide.
  *From PowerShell, not Git Bash:* Git Bash turns `/customs-broker/` into a Windows path.
- **On staging, before acceptance:** pagespeed.web.dev against the Cloudflare staging address. Staging is hidden from
  search on purpose (§12), so its SEO score shows *"Page is blocked from indexing"*. That one failure is expected there;
  Performance, Accessibility and Best Practices must still be 90+.

### Checkpoints — each passes before the next stage starts

- **(a) After the shared layout and the pilot page's hero**, before anything else: the baseline. Also check that the
  preloaded font file is the one the page actually uses, and whether the stylesheet delays the first paint (§5, §6).
- **(b) After each page** is ported.
- **(c) After any third-party script or embed** is added: a map, a form widget, a video.
- **(d) At the end, with SFI's real tracking tags in place** (§13), measured from a browser with no ad or tracker
  blocker. A blocked tag manager makes a page look faster than it is.

## 4. Architecture

- **Static output, no server adapter.** In `astro.config.mjs`: `site: 'https://sfi.ca'`, `trailingSlash: 'always'`
  (every sfi.ca address ends in a slash), `build.format: 'directory'`. These make each canonical tag match the address
  actually served.
- **Folders:**

  ```
  src/
    layouts/BaseLayout.astro    ← the <head>, the header, the footer
    components/site/            ← Header, Footer, Sprite (the icons)
    components/ui/              ← small building blocks: Section, Text, Button, Card, Photo …
    components/sections/        ← section shapes used on more than one page: PageHero, Faq, ClosingBand …
    components/pictures/        ← moving pictures: the shared frame, and a folder of each page's own
    pages/                      ← one folder per address: pages/customs-broker/index.astro → /customs-broker/
    content/pages/              ← each page's words and photos, which SFI edits in CloudCannon
    content/site/               ← the menu and the footer
    scenes/                     ← the drawing kit, the shared pictures, each page's own pictures (§8)
    styles/                     ← site-wide styles; pages/ holds each page's own
    assets/images/              ← raster images Astro optimises (§7)
    assets/fonts/               ← the woff2 files; the build gives them versioned names (§6)
  public/                       ← copied as is: icons/, _headers, _redirects, robots.txt
  tools/                        ← the rule check, the Lighthouse run
  ```

- **Three levels of styling: site, component, page** (`BUILDING-A-PAGE.md`), each in a CSS cascade layer:
  `@layer site, component, page;`, declared once in `BaseLayout.astro`'s `<head>`. **Why layers:** Astro bundles styles per
  page, and the order the bundles load in can change as pages are added. Layers fix who wins whatever that order is.
  Between two components there is no order, so a component's rule that another may need to change is written in `:where()`.
- **Plain `.css` files, not Astro's scoped `<style>`.** This replaces the first plan. About a third of these rules react to
  classes the scripts add (`js`, `in`, `on`, `lit`, `reduce`), to the theme on `<html>`, or to shapes the scripts draw. A
  scoped style can't match any of those.
- **Mobile-first CSS.** The base styles are the phone layout; wider screens add to them with `min-width` queries.
- **Shared components get their words as props** and hold none of their own. A section only one page has stays as markup in
  that page's file.
- **The theme is fixed when the site is built.** Both colour sets ship in `tokens.css`. `<html data-theme="…">` comes
  from one setting (dark until SFI chooses). No switch, no script. The mock-ups' dark/light switch and `?theme=` are not
  ported; a light build can be made for SFI to compare.

## 5. The `<head>`, in this order

1. `<meta charset="utf-8">`
2. `<meta name="viewport" content="width=device-width, initial-scale=1">`
3. `<title>` — sfi.ca's, word for word. Never Astro's default.
4. The stylesheet.
5. Preloads: the woff2 file the H1 uses (`as="font" type="font/woff2" crossorigin` — without `crossorigin` the browser
   downloads it twice), and the hero image only where the hero is a raster image. Most heroes here are drawn in SVG and
   need none.
6. `<meta name="description">`, Open Graph tags, `<link rel="canonical">`, `<meta name="robots">`, all sfi.ca's. On
   30 Nov sfi.ca's robots directive was `index, follow, max-snippet:-1, max-image-preview:large,
   max-video-preview:-1`; read it again at port time.
7. Structured data (`<script type="application/ld+json">`).

`<html lang>` is sfi.ca's: `en-US` on 30 Nov (the mock-ups say `en-CA`; production follows sfi.ca, §2). **No script
in the head.** No Google Fonts link (§6).

**The stylesheet: linked, not inlined.** The playbook's default is one linked stylesheet, inlining a small critical part
only if checkpoint (a) shows the stylesheet delaying the first paint. ⚠ **A departure to decide at checkpoint (a):** the
playbook writes its stylesheet as a hand-made `<link>` in `public/`, so it can't be cached long. On a site where
visitors move between pages, letting Astro bundle it (a fingerprinted file under `/_astro/`, cached for a year) is
worth more. The cost: Astro places a bundled stylesheet at the end of the head, after the preloads. Measure both and
keep the faster one.

## 6. Fonts

- **Space Grotesk** (400, 500, 600, 700) and **IBM Plex Mono** (400, 500), as in the mock-ups. Both are under the SIL
  Open Font License, which allows self-hosting and subsetting.
- **Served from our own site, woff2 only**, from `src/assets/fonts/`, which `fonts.css` points at with relative
  `url()`s. The build gives each file a versioned name under `/_astro/`, so it can be cached for a year (§12); a file
  in `public/` keeps its name and can't be. No Google Fonts: their stylesheet blocks the first
  paint and costs two extra connections. On the mock-ups, render-blocking requests (that stylesheet, the CSS and the
  script) were PageSpeed's biggest flagged saving, 590–950 ms a page.
- **Latin subset**, with a `unicode-range` on each `@font-face`. Self-hosting loses the automatic subsetting Google
  does, so subset on purpose. Check every character the copy uses is in it (accented town names, dashes, curly quotes).
- **Preload one file:** the Space Grotesk weight the H1 uses (600). `BaseLayout.astro` imports it with `?url`, so the
  preload carries the same versioned name the stylesheet asks for. **After every build, check the two match** and that
  the browser fetches the file once: a preload that misses downloads the font twice.
- **`font-display: swap`, plus fallback metric overrides.** `swap` shows text at once in a fallback font, but the swap
  to the real font moves the text, and that movement counts against CLS. A fallback `@font-face` with `size-adjust`,
  `ascent-override`, `descent-override` and `line-gap-override` set to match each font keeps the movement near zero.
  Compute the values with a tool, and record them in this guide (§17) once found.

## 7. Images

- **Raster images go through Astro** (`src/assets/images/`, `<Picture>`; an editable photo, `<Photo>`). Images left in `public/` are not optimised.
- **State the formats:** `formats={['avif', 'webp']}`. `<Picture>` makes WebP only unless told otherwise, and nothing
  in the build looks wrong when AVIF is missing.
- **Size to the slot:** state `widths` and `sizes` for each image, the largest no more than twice its widest shown
  width. Every image gets a width and height (Astro sets them), `loading="lazy"` below the fold.
- **Bring every hot-linked image in.** The mock-ups load the CTPAT, NCBFAA and CBSA logos and the two flags straight
  from sfi.ca's WordPress. Production serves its own copies.
- **The SFI logo:** an SVG if SFI has one (to ask). Otherwise the PNG, through `<Picture>`.
- **Favicons:** `favicon.svg`, `favicon.ico` (16/32/48) and `apple-touch-icon.png` (180×180), in `public/`.
- **Pictures drawn in SVG stay inline SVG**, as in the mock-ups.

## 8. Scripts, motion and the pictures

**Nothing the reader needs depends on a script.** Every word is in the HTML. A page with scripts off, or a script that
fails, shows everything at rest.

- **No script blocks the first paint.** The mock-ups load `site.js` in the head; production loads every script after
  the page is read.
- **The drawing kit and the shared pictures** (the mock-ups' `site.js`: `SFI.fx`, the clock, the shared scenes, the
  header's scroll behaviour) **become one shared module**, and **each page's own pictures its own module**. A page
  downloads only its own pictures. ⚠ **A departure from the playbook**, which ships one plain script from `public/`.
  Here, Astro bundles them, so they are fingerprinted, cached for a year and shared between pages.
- **The H1, the hero's text and the breadcrumb are never hidden at load.** They render at rest; only the hero's picture
  animates in. ⚠ The mock-ups wrap the H1 in a `data-reveal="stagger"` block that starts at opacity 0. That fade is part
  of why their LCP is 2.7–2.8 s, and it does not carry over.
- **The hidden starting state applies only once the script runs** (the `js` class on `<html>`), as in the mock-ups.
- **Entrances move only `opacity` and `transform`**, using the separate `translate` and `scale` properties so a reveal
  and a hover never overwrite each other. Each observer stops watching an element once it has fired.
- **Pictures keep a slow loop after their entrance** (a design rule on every page). To keep that cheap:
  - one clock runs every picture on the page;
  - a picture runs only while it is on screen (the mock-ups' clock already does this, and browsers stop animation
    frames in a hidden tab);
  - **no layout reads inside the frame loop.** Measure sizes once, and again on resize. PageSpeed flagged "forced
    reflow" on all four mock-ups;
  - scroll listeners are passive and throttled to one per frame.
- **Reduced motion** (`prefers-reduced-motion: reduce`): no entrances, no loops, no hover movement. Every picture is
  shown complete and still, and anchor jumps are instant.
- **The kit (`src/scenes/site.js`) is the mock-ups' `site.js` with seven changes,** each marked *Production change*. It is
  kept by hand now: the script that copied it across is gone (§17).
  - the mouse effects are off in CloudCannon's editor, where a tilting card is hard to type in;
  - the theme switch removed;
  - the pictures start in a task of their own, after the rest of the start-up;
  - they are built a few at a time (about 30 ms a batch), yielding between, instead of all in one task;
  - a light group the build has already filled is left alone;
  - `route()` reads the picture's `--cw` once, not after each route's paths are added (that forced a style recalc each
    time);
  - `near()` searches coarse to fine, about 66 samples instead of 400. Checked on `/customs-broker/`: identical answers
    on all 159 route-and-point pairs.
- **`tools/profile-start.mjs`** shows what keeps the main thread busy at start-up, with the CPU slowed 4×, by function
  and with the forced layout inside each. Use it to find a long task; use Lighthouse to score.
- **City lights are placed at build time.** A picture's specks are seeded, but placing each one clear of the river
  costs a slow geometry test. On `/customs-broker/` that was about 0.6 s at load for the hero alone, nearly all of its
  cost. `tools/bake-lights.mjs` runs each picture's own code in a real browser and saves the specks to
  `src/data/lights/<page>.json`; the page writes them into its groups with `data-baked`. **Run it again whenever a
  page's pictures change.**
- **Long tasks hide before the first paint.** In the mock-ups, the pictures were built before the page first painted,
  so PageSpeed never counted that work. Once the page paints earlier, any heavy start-up lands inside the measured
  window. Measure a page's start-up after every change that makes it paint sooner.

## 9. Overflow and fixed elements

- `overflow: hidden` on each section's outer element. Where a section must let a decoration spill over one edge, use
  `overflow-x: clip; overflow-y: visible;` together. `clip` alone, beside a `hidden`, quietly turns into `hidden`.
- Something that stays on screen (the header once scrolled, a "Get a quote" bar if one comes) uses
  `position: fixed`. A `sticky` element is trapped by any ancestor with `overflow: hidden`.
- Neither `hidden` nor `clip` is safe over anything a keyboard can reach: focusable content inside can receive focus
  without scrolling into view.

## 10. Accessibility

- **Contrast is computed, not judged:** every text-on-background and control pairing, in both themes, against WCAG AA
  (4.5:1 for body text, 3:1 for large text and controls). Record the table here (§17). A pairing that fails is
  reported, not quietly recoloured.
- **Touch targets** at least 24×24 px (WCAG 2.2 AA), checked at phone width, icon-only controls especially. Links
  inside a sentence are exempt.
- **Every control shows keyboard focus** (`:focus-visible`). Icon-only controls carry an `aria-label`; decorative
  icons and pictures carry `aria-hidden="true"`.
- **The heading outline is sfi.ca's.** PageSpeed flags headings out of order on three of the mock-ups, and
  "Learn More" links with no description on `/logistics/`. Where that comes from sfi.ca's own copy, it is **reported
  to SFI's SEO team, not fixed by changing the words or levels.** Where it comes from the mock-up, fix it.

## 11. What the rebuild must carry over for search

1. **Every address that answers today**, at the same address with its trailing slash.
2. **Every redirect, as a real 301 in `public/_redirects`** — sfi.ca's inventory lists 49, plus one two-hop chain to
   flatten into a single redirect. ⚠ **Not Astro's `redirects` setting:** on a static site it writes a page that
   forwards the browser, which search engines treat less well than a real redirect.
3. **Titles, descriptions, headings and words** (§2).
4. **Structured data as sfi.ca has it when the page is ported:** FAQ data where present, LocalBusiness on the homepage
   and the Prescott, Ogdensburg and Brockville pages, BreadcrumbList on every inner page.
5. **Canonical tags and robots directives as sfi.ca has them.** Two look unintended; they go to the SEO team rather
   than being changed here.
6. **A sitemap of the indexable pages only** (`@astrojs/sitemap`, filtered).
7. **`robots.txt`** blocks nothing a search engine needs, and never names `AdsBot-Google` (sfi.ca carries Google Ads
   tags today).
8. **A 404 page.**
9. **Links while the site is half-built:** a link to a page not yet in production goes to the live sfi.ca page, as the
   mock-ups do. At launch, every internal link is the site's own.

## 12. Staging and deployment

- **Staging is a Cloudflare Pages project**, like the mock-ups. Build command `npm run build`, output `dist`.
  Production hosting and who controls sfi.ca's DNS are **not decided** (§16).
- **Pin Node and Astro.** On Cloudflare Pages, set `NODE_VERSION` in the dashboard for production and for previews;
  the dashboard value wins over a `.node-version` file. Read the version in each environment's first build log.
  `engines` in `package.json` is a floor, not a pin.
- **`public/_headers`:**
  - `/_astro/*` → `Cache-Control: public, max-age=31536000, immutable`: everything the build fingerprints, the fonts
    included. Files in `public/` keep their names, so they are never marked `immutable`, except the fly-over's, whose
    folder's number changes when they do;
  - pages: Pages already serves HTML with `Cache-Control: public, max-age=0, must-revalidate`, so no rule;
  - `/*` → the security headers:
    - `X-Frame-Options: SAMEORIGIN` stops other sites framing the page. `SAMEORIGIN` rather than `DENY`, because the
      mock-up homepage frames its own fly-over;
    - `Cross-Origin-Opener-Policy: same-origin` keeps a window this site opens from reaching back into it;
    - `X-Content-Type-Options: nosniff` stops browsers guessing file types;
    - `Referrer-Policy: strict-origin-when-cross-origin` sends other sites only the origin.
  - **Not yet, each for a reason:**
    - `Strict-Transport-Security` comes at launch, decided with whoever controls sfi.ca's DNS, because browsers keep
      enforcing it once they've seen it;
    - a full `Content-Security-Policy` waits until SFI's tracking tags are decided, because it has to allow them.
  - **No two rules may set the same header:** Cloudflare joins the two values with a comma.
- **Staging is hidden from search by a header scoped to the staging hosts only**, `X-Robots-Tag: noindex` on
  `https://:project.pages.dev/*` and the preview addresses. The same build served at sfi.ca is then indexable, and the
  HTML tested is the HTML that ships. **Confirm the header on both hosts at the first deploy.**
- **Previews are open to anyone with the link**, as the mock-ups are. Whether to put Cloudflare Access in front is open
  (§16).

## 13. Third parties

- **Staging carries none.**
- **Every embed** (a map, a video, a form widget) **gets a box of fixed size before it loads, and loads only as it
  nears the screen.** Its real height is measured once it is in, and the box set to match, so nothing jumps.
- **SFI's tracking** — on 20 Nov sfi.ca ran two Google Tag Manager containers, two GA4 tags, Google Ads and Hotjar — is
  **SFI's SEO team's decision.** Each tag that comes back is added on its own and measured in place (checkpoints c and
  d). On a phone, tags like these can cost more than everything else on the page.
- **The contact form, when the first page that has one is built:** our own HTML form posting to a small Cloudflare Pages
  Function that checks it and passes it on, instead of Ninja Forms and reCAPTCHA. ⚠ **If CloudCannon hosts the site, there
  is no Cloudflare Pages Function**, so what the form posts to has to be decided again (§16).
  - Spam is stopped with a hidden trap field and a minimum time to submit. A bot that fails either gets the same
    "thank you" as a person, and its message is not passed on.
  - A missing setting or a provider that is down is treated as a failure, with a fallback (the phone number) and an
    alert. A lead is never dropped silently.
  - Where leads go is **not known yet** (§16).

## 14. The homepage fly-over

The playbook has nothing on a 3D hero, so this is planned here, and refined when the homepage's turn comes:

- **The hero is a still frame first:** an AVIF of the fly-over's opening frame, sized for each screen. It is what
  PageSpeed measures as LCP. The headline is in the HTML, at rest.
- **Preload the still with `imagesrcset` and `imagesizes` matching the `<img>`, and no `href`**, both made from the
  same `getImage()` call. A plain `href` preload can fetch a file the `<img>` never asks for: two downloads, worse than
  no preload. The `<img>` carries `fetchpriority="high"`.
- **The 3D loads after the page is idle**, behind the still, in a box of fixed size so nothing shifts. The fly-over was
  designed desktop-first; phones keep the still until a phone version is designed.
- **Everything self-hosted:** three.js (today from jsDelivr), the map data and the textures (today from Amazon's
  elevation tiles).
- On 30 Nov the mock-up homepage scored 69, with 7.8 s of main-thread work, 4.6 s of it running JavaScript, and an
  11.6 MB download.

## 15. Astro traps (from the playbook, observed on Astro 6.4.8 — ⚠ this site is on 7.4.13, and none is re-checked yet)

- **`class` is not passed on automatically.** A component must accept a `class` prop and apply it.
- **A top-level `await` in any module a page imports can stop the build writing pages**, with exit code 0 and no
  error. Keep `await` inside functions, and check `dist/` after every build.
- **Import paths are case-sensitive** on Cloudflare's Linux build machines, though not on Windows or macOS.
- **A `<script>` inserted with `set:html` never runs.**
- **Every `.astro` file needs its `---` fence**, even one holding only a `<style>`.
- **Transition durations: write them out in component styles** rather than through a CSS variable. The playbook found
  that one case unreliable.

## 16. Open, with who decides

| Question | Who |
|---|---|
| Dark or light | SFI |
| Whether CloudCannon or Cloudflare serves the live site; who controls sfi.ca's DNS | Scott, Kaden and Mike (SFI) |
| What the contact form posts to, if CloudCannon serves the site (§13) | Kaden |
| The photos on `/customs-broker/`: three are placeholders, and the team photo needs clearing | SFI |
| Which tracking tags come back | SFI's SEO team |
| Where contact-form leads go | SFI |
| Headings out of order, "Learn More" links, the business's age, and the other faults found on sfi.ca | SFI's SEO team |
| An SVG of the SFI logo, and a square icon | SFI |
| The CSCB badge's empty alt text (the badge carries meaning; sfi.ca's file calls it CBSA) | SFI's SEO team |
| The blog's platform, and whether a first phase ships before 5 January 2027 | Scott and Kaden |
| Cloudflare Access in front of staging | Kaden |

## 17. Records — filled in as the build goes

- **Font fallback metric overrides** (§6), from `@capsizecss/metrics` 4.5.0, in `src/styles/fonts.css`:
  - Space Grotesk on Arial: ascent 89.7072%, descent 26.6204%, line gap 0%, size-adjust 109.6903%;
  - IBM Plex Mono on Courier New: ascent 102.5167%, descent 27.5045%, line gap 0%, size-adjust 99.9837%.
- **Contrast table, both themes** (§10): *not yet computed.*
- **Pinned versions** (§12): Astro **7.4.13**, `@astrojs/sitemap` 3.7.6, fonts from Fontsource 5.3.0, every
  dependency exact in `package.json`. Astro 7.4.13 needs **Node 22.23.4 or later** (`engines`); built locally on Node
  24.18.0. `NODE_VERSION` in Cloudflare: *not set yet.*

### `/` (the homepage) — 11 Dec 2026

- **Ported from** `sfi-prototype-public` at `25f864a`, its words from sfi.ca's live homepage. The hero's eyebrow, heading and
  paragraph are the mock-up's, and sfi.ca's H1 is the next section's heading (an H2): one page, one H1. For SFI's SEO team.
- **Every section is in a content file for CloudCannon,** except the credit under the map. The news card and the notice across
  the top have switches there; they take effect once the change is saved and the site rebuilt.
- **New shared pieces:** `AwardBadges`, `LargeQuote`, `TickPills`, `RoutePanel`, `TwoRouteMap`. **Changed:** `ClosingBand` (its
  number can be left out; an opening paragraph, and a heading on each card; `large`), `TickPanel`, `Photo` (a caption),
  `BaseLayout` (`overDark`: the header over a picture). `/customs-broker/` is pixel-identical to `a2a873e`; in its HTML, two
  links to the homepage now stay on this site and the stylesheets' names have changed.
- **Differences from the mock-up, each on purpose:**
  - the two Get Started cards follow sfi.ca's order. The mock-up shows them swapped by accident (its `.team` photo class also
    hits one of the cards);
  - no loading screen, and the hero's words don't rise in (§8);
  - links to `/customs/` go to `/customs-broker/`, where sfi.ca redirects them;
  - on a phone the hero's picture is darker and its small words lighter, so they can be read (§10). In the light theme, the
    header turns solid sooner, for the same reason;
  - two columns start at 980 px, as on the rest of the site (the mock-up: 900).
- **The moving fly-over** (`src/scenes/fly-over/`) takes the still's place once its first view is complete, about 6 s after
  the page has loaded. It is the mock-up's: held frames differ by under 1% (2.4 in 255 at most).
  - *Who gets it:* a computer with a graphics card and a window at least 1,100 px wide. Phones, less motion, data saver and
    CloudCannon's editor keep the still, and so does anyone whose download or graphics card fails.
  - *What it loads:* nothing from other sites. 3.4 MB of pictures before it starts, 20 MB after a minute, 37 MB for the whole
    2½-minute lap (the mock-up: 166 MB), and nothing while it is scrolled out of sight.
  - *Its pictures:* 44 MB in `public/fly-over/1/`, made by `tools/fly-over.mjs` from 197 MB of originals, which are not kept
    here. Git keeps every version for good, so change them rarely; when you do, raise the tool's `VERSION` and the folder's
    number in `scene.js`, since browsers hold them for a year.
  - *How it runs:* 60 frames a second on an Apple M4; in a whole lap, 5 frames of 8,808 were late. Starting it takes a few
    stretches of 60–160 ms, after the page is idle. It gives the still back if a computer can't keep up.
  - ⚠ *Contrast:* the hero's words pass over the map nearly all the time, but where a bright road, a place name or a city's
    lights slide behind them, some letters drop below AA for a moment: as low as 1.3:1 for the small blue line above the
    heading, and 2.1:1 for the paragraph. So do some of the menu's words, at 3.7:1. The mock-up's design; not changed.
  - *Its pause button* is in the hero's bottom right corner, there only while the map is (Kaden, 11 Dec 2026; not in the
    mock-up). WCAG 2.2.2 asks for one on anything that moves by itself for more than 5 seconds. The next visit starts moving
    again. ⚠ The small looping pictures on every page (§8) have no such button yet.
- **Speed:** local Lighthouse, three runs: median **100 in all four categories**, FCP and LCP 0.92 s, blocking time 0 ms,
  CLS 0.001, Speed Index 0.92 s (`benchmarkIndex` 4,144 to 4,198), with the moving fly-over in place.
- **Checked:** no sideways scroll from 320 to 1920 px; no console errors; reduced motion; a visible focus on every control;
  contrast computed in both themes; section positions as the mock-up's.
- **For SFI's SEO team to put right, as sfi.ca has it:** the business's data gives its closing time as 05:00; "U.S. customs
  brokerage partners" reads oddly. sfi.ca's homepage also carries two Google verification tags, for launch.
- **Not tested yet:** editing in CloudCannon itself; staging.

### `/customs-broker/` — pass one, 30 Nov 2026

- **Ported from** `sfi-prototype-public` at `6bea5f3`, by `tools/port-customs-broker.py`, which copies the mock-up's
  markup, styles and pictures rather than retyping them.
- **Head strings** from sfi.ca's live page, read 30 Nov ~12:50 AEST.
- **Copy check against the mock-up:** 1,361 words, 21 headings, 22 links, all identical. Three links point to live
  sfi.ca until their pages are built here (`/` and, twice, `/logistics/`).
- **Looks:** screenshots of this build against the live mock-up, every picture held at 7 s, are identical at 390 and
  1440 px apart from the mock-up's theme switch. The page heights match to the pixel; no sideways scroll; no console
  errors.
- **Differences from the mock-up, each on purpose:**
  - no FAQ structured data: sfi.ca served it on 26 Nov and none on 29–30 Nov; production follows today's sfi.ca (§16);
  - `lang="en-US"`, sfi.ca's (§5);
  - the breadcrumb, the H1 and the hero's text no longer fade in (§8);
  - the logo served as WebP at 200 and 400 px;
  - no theme switch;
  - light specks placed at build time (§8);
  - **nothing loads from sfi.ca's WordPress.** The three trust badges, the two flags and SFI's icon were downloaded from
    sfi.ca on Kaden's word (30 Nov): the badges from their full-size originals, through `<Picture>` as AVIF and WebP
    at 150–400 px (1–5 KB each in AVIF, against 26–95 KB originals); the flags through `<Image>`;
    `public/icons/sfi-icon.png` (sfi.ca's `blue-logo-favcon.png`, 312×401) as the icon, the Apple touch icon and the
    Open Graph image, as sfi.ca uses it;
  - ⚠ **sfi.ca's `cbsa-logo.jpg` is not the CBSA logo:** it shows **CSCB / SCCD**, the Canadian Society of Customs
    Brokers. It was renamed `badge-cscb.jpg` on intake. Its alt text is empty on sfi.ca and stays empty here (§2), and
    that goes to SFI (§16).
- **Not done in pass one:**
  - `site.css` arrives whole in `global.css`, not split into components (§4) — *done 11 Dec, below*;
  - no `favicon.ico`, and no square icon: sfi.ca's icon is 312×401.
- **After the start-up fixes (§8), 30 Nov ~13:25:**
  - `profile-start.mjs` at 4×: blocking after first paint **672 → 231 ms**; the `DOMContentLoaded` handler 546 → 36 ms.
    What remains is mostly one task building the hero picture (223 ms at 4×);
  - local Lighthouse, three runs: median **Performance 90, Accessibility, Best Practices and SEO 100, LCP 1.26 s,
    CLS 0** — all four 90+. Blocking time 94 ms (Performance 99) on the steadiest run, 406 and 656 ms on the others,
    with the machine's `benchmarkIndex` at 1,600, 1,760 and 608. **Staging decides.**
- **Staging, PageSpeed Insights, 30 Nov ~13:55** (`sfi-public-site.pages.dev` at `5c9e0b9`; the served HTML
  byte-identical to the local build):

  | | Performance | Accessibility | Best Practices | SEO | FCP | LCP | TBT | CLS | Speed Index |
  |---|---|---|---|---|---|---|---|---|---|
  | Mobile | **100** | **100** | **100** | 69 | 1.0 s | 1.0 s | 0 ms | 0.004 | 1.0 s |
  | Desktop | **100** | **100** | **100** | 69 | 0.3 s | 0.3 s | 0 ms | 0.001 | 0.6 s |

  - **SEO's only failure is "Page is blocked from indexing"**, the staging header (§12), which was confirmed on the
    `pages.dev` host the same day. Measured locally without it, SEO is 100.
  - Still flagged, none scored as failing:
    - render-blocking: the two stylesheets, 9.9 and 3.5 KB (est. 400 ms);
    - cache lifetimes: the five fonts, 7 days (est. 7 KB on a repeat visit);
    - layout shift 0.004: one paragraph, when the fonts swap in;
    - forced reflow: about 50 ms in total;
    - 57 animations on properties the GPU can't run alone (informational);
    - no security headers (CSP, HSTS, COOP, frame protection; informational);
    - Baseline: `font-metric-overrides` has limited support, so older Safari ignores the fallback overrides.
  - The mock-up scored 93 / 100 / 100 / 69 with LCP 2.8 s on the same test this morning.
- **Then, on Kaden's word (~14:00), two of the flags fixed:**
  - the fonts moved into the build, so they're versioned and cached for a year (§6, §12). Checked: the preload and the
    stylesheet ask for the same file, the browser fetches it once, the page height is unchanged and the console is clean;
  - four security headers added (§12).
  - **Pushed as `9ca7e28`, staging re-measured ~14:10:**
    - mobile **100 / 100 / 100 / 69** (FCP and LCP 1.0 s, TBT 0 ms, CLS 0.004);
    - desktop **100 / 100 / 100 / 69** (LCP 0.3 s);
    - the cache-lifetime, clickjacking and origin-isolation flags are gone. All four headers are confirmed on the page,
      and the fonts are served `immutable` for a year;
    - the only security notes left are the ones deliberately deferred: HSTS, CSP and Trusted Types (§12);
    - the old `/fonts/` addresses still answer from Cloudflare's edge cache of the previous build. Nothing links to
      them, and the cache entries expire within a week.
- **Committed first as `1ead96a`, before these fixes.** The local Lighthouse runs on that build, kept for the record
  (the machine was busy, so read these as a range):
  - Accessibility 100, Best Practices 100 and SEO 100, as the median of both three-run sets after the favicon was
    added;
  - LCP 1.24–1.76 s (the mock-up on PageSpeed: 2.8 s), CLS 0;
  - Performance 74–94 and blocking time 281–1,280 ms between identical runs.
  - The remaining long tasks are the HTML itself (about 750 inline specks now) and the start-up of the rest of the
    pictures.
  - **Not yet measured on staging.**

### `/customs-broker/` — pass two, 11 Dec 2026

- **Brought up to the mock-up at `25f864a`**, with its words and photos in a content file for CloudCannon. The options the
  mock-up offers SFI are left out until SFI chooses.
- **Rebuilt from shared components** on three levels of styling (§4), its look unchanged. The page's own file went from 401
  lines to 156, its own styles to 92.
- **How "unchanged" was measured:** every element's position, size and computed style, before and after, in both themes: at
  18 widths from 320 to 1920 px, with scripts on and off; and at four of them, hovered and focused. Nothing a visitor can see moved; one
  invisible wrapper in section 02 is 4 px taller. Screenshots at 390, 820 and 1440 px match, apart from a photo's faint
  resampling noise at some widths. All 109 pieces of text match the mock-up's.
- **What changed on purpose:** the hero is labelled by the H1, not the H2; two heading ids are named for their sections
  (`h-section-321`, `h-talk`); the plus icons in the FAQ are hidden from screen readers.
- **`tools/port-customs-broker.py` is deleted.** It overwrote the page with the mock-up's markup, which would now undo all
  of this. Changes to the page are made here (§1).
- **Speed:** local Lighthouse, three runs: median **100 in all four categories**, LCP 1.12 s, blocking time 6 ms, CLS 0
  (`benchmarkIndex` 2,842, 1,547 and 1,506).
- **Photos:** three on this page are Unsplash placeholders, and SFI has to clear the team photo. Neither goes live as is (§16).
- **Not tested yet:** editing in CloudCannon itself; staging.

### The blog — 11 Dec 2026

- **What it is:** the list at `/blogs/`, 24 to a page; 43 posts; a feed. SFI's SEO team runs it in CloudCannon
  (`BUILDING-A-PAGE.md`, "The blog").
- **Brought over by** `tools/import-blog.mjs`, from sfi.ca on 11 Dec.
- **Nothing was lost.** Each built post was compared with sfi.ca's, curly quotes and dashes aside: all 68,010 words, 786
  headings and 304 links in the posts match, in order, as do the titles, descriptions, dates, authors, categories, and pictures
  with their alt text, apart from the differences below.
- **Differences from sfi.ca, each on purpose:**
  - six pictures in `keeping-up-with-demand-strategies-for-scaling-operations-in-the-u-s-and-canada` are left out. They show as
    broken on sfi.ca, because their files never left their author's computer;
  - two pictures in `from-packages-to-pallets-unraveling-logistics` that sfi.ca loads from Google are our own copies;
  - two boxes that are one-cell tables on sfi.ca are quotes; a line across the very top of one post is gone; lists one after
    another are one list;
  - **the questions at the end of a post:** sfi.ca's data for Google is broken on four posts (line breaks inside its text) and
    empty on one, `what-is-a-3pl-warehouse`. Ours is right on all of them. `the-complete-guide-to-e-commerce-fulfillment` has
    it here and not on sfi.ca;
  - "Blog" and "Uncategorized" are kept in the posts' files, and not shown;
  - `/blogs/page/2/` shows the older posts. sfi.ca's repeats the newest 24.
- **Speed:** local Lighthouse, three runs each, the median, all 100 for Accessibility, Best Practices and SEO:

  | | Performance | FCP | LCP | TBT | CLS |
  |---|---|---|---|---|---|
  | `/blogs/` | 99 | 0.91 s | 1.96 s | 0 ms | 0 |
  | The longest post, `the-complete-guide-to-e-commerce-fulfillment` | 99 | 1.08 s | 1.94 s | 0 ms | 0 |
  | A post with the map, `types-of-logistics` | 100 | 0.94 s | 1.57 s | 0 ms | 0 |

  `benchmarkIndex` 4,100–4,200.
- **Checked:** every page at 320, 390, 768 and 1440 px, and a phone on its side: nothing slides sideways, every picture loads
  with its size written in, everything fades in, no console errors, no dead links between the site's own pages.
- **`src/scenes/site.js` changed:** something too tall for 18% of it to be on the screen at once now fades in as soon as it's
  reached. Before, it never did: on a phone, the whole list of posts and the longest posts' questions were blank.
- **`/customs-broker/` is unchanged,** pixel for pixel, at seven widths from 320 to 1920 px. In its HTML, links to the blog now
  stay on this site, and its styles are split between more files.
- **For launch:**
  - `/blog/e-commerce-fulfillment-definition-process-selection/` is in sfi.ca's sitemap but only forwards to
    `/ecommerce-fulfillment/`. It needs a redirect;
  - sfi.ca's category pages (`/blog/category/…`, hidden from search) have no page here. Redirect them to `/blogs/`;
  - `/feed/` answers through `public/_redirects`, which is Cloudflare's. If CloudCannon serves the site (§16), it needs
    CloudCannon's own way.
- **For SFI's SEO team to put right, all of it as sfi.ca has it:**
  - two main pictures (`new-foreign-importer-…`, `the-impact-of-location-…`) and 21 pictures inside posts have no alt text;
  - four main pictures are square, so their tops and bottoms are trimmed. On `navigating-the-end-of-section-321-…` that
    cuts into words in the picture;
  - the description for Google on `9-industries-…` is cut off with "…";
  - "Fulfilment" and "E-commerce fulfillment" are both categories;
  - `mastering-section-321` and `maximizing-section-321` still describe Section 321 as open. It ended on 29 August 2025.
- **Not tested yet:** CloudCannon itself, which needs this on the branch it reads; staging, `/feed/` included.

### Baseline — the mock-ups on PageSpeed, mobile, 30 Nov 2026 (one run each, `sfi-prototype-public` at `c2e5a1b`)

| Page | Performance | Accessibility | Best Practices | SEO | LCP | Total Blocking Time | CLS |
|---|---|---|---|---|---|---|---|
| `/` | 69 | 98 | 100 | 69 | 1.8 s | 2,680 ms | 0 |
| `/customs-broker/` | 93 | 100 | 100 | 69 | 2.8 s | 70 ms | 0 |
| `/logistics/` | 95 | 98 | 100 | 61 | 2.7 s | 0 ms | 0 |
| `/ecommerce-fulfillment/` | 96 | 99 | 100 | 69 | 2.7 s | 60 ms | 0 |

SEO is low on every page because the mock-ups are hidden from search on purpose.

---

**Changes:**
- v0.6, 13 Dec 2026 — the CloudCannon site that reads this repository, by name; the GitLab import; SEO+'s sandbox,
  a separate copy (§1).
- v0.5, 11 Dec 2026 — three levels of styling and plain CSS files in place of scoped styles (§4); content files and
  CloudCannon (§1, §2); the new order (§1); this repository as a built page's master copy (§1); `BUILDING-A-PAGE.md` and
  `npm run check` (§3); the `/customs-broker/` records (§17).
- v0.4, 30 Nov 2026 — the staging result; fonts through the build, cached for a year (§6); the security headers,
  and why HSTS and a full CSP wait (§12).
- v0.3, 30 Nov 2026 — the kit's six changes and `profile-start.mjs` (§8); the images served from this site, the CSCB
  badge, the icon (§17); the start-up results (§17).
- v0.2, 30 Nov 2026 — moved into the repository; `lang` follows sfi.ca; the kit's three changes and the light-baking
  tool (§8); local measuring, and how noisy it is (§3); the headers file as built (§12); the Astro version (§15);
  records for fonts, versions and `/customs-broker/` pass one (§17).
- v0.1, 30 Nov 2026 — first draft, before the repository existed.
