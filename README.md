# sfi.ca — production build

**sfi.ca, Strader-Ferris International's public website, rebuilt in Astro** from the accepted mock-ups in
`sfi-prototype-public`. Static HTML, no WordPress. Every page keeps sfi.ca's address and words; the target is
PageSpeed Insights 90 or above in all four categories on mobile, for every page.

**Read `BUILD-GUIDE.md` first.** It says where every value comes from, when a page is done, and why the code is shaped
the way it is.

## Pages

| Address | State |
|---|---|
| `/customs-broker/` | Pass one, 30 Nov 2026: ported from the mock-up at `6bea5f3`; not yet measured on staging |

Every other link goes to the live sfi.ca until its page is built here (`src/data/site.ts`).

## Running it (PowerShell, Node 22.23.4 or later)

```
npm.cmd --prefix C:\dev\HM\sfi-public-site ci
npm.cmd --prefix C:\dev\HM\sfi-public-site run dev
```

The dev server runs at http://127.0.0.1:5190/customs-broker/. To build and measure:

```
npm.cmd --prefix C:\dev\HM\sfi-public-site run build
node C:\dev\HM\sfi-public-site\tools\serve.mjs 5199
node C:\dev\HM\sfi-public-site\tools\lighthouse.mjs http://127.0.0.1:5199 3 /customs-broker/
```

## Layout

```
src/layouts/BaseLayout.astro   the <head> and the pieces every page shares
src/components/site/           header, footer, icon sprite, the SFI mark, the closing band's arcs
src/pages/                     one folder per address
src/scenes/                    the pictures: the shared kit (site.js) and each page's own
src/styles/                    global.css (fonts, tokens, shared styles) and each page's own
src/data/                      the site's settings (site.ts) and each page's pre-placed city lights
src/assets/                    images and fonts the build optimises and versions
public/                        SFI's icon, _headers, robots.txt — copied as they are
tools/                         serving and measuring, pre-placing city lights, porting a page from its mock-up
```

## Deploying

Cloudflare Pages: build command `npm run build`, output `dist`, `NODE_VERSION` set in the dashboard. The `pages.dev`
addresses are kept out of search by `public/_headers`; the same build served at sfi.ca is not.
