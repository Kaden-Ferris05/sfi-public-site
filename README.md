# sfi.ca — production build

**sfi.ca, Strader-Ferris International's public website, rebuilt in Astro** from the accepted mock-ups in
`sfi-prototype-public`. Static HTML, no WordPress. Every page keeps sfi.ca's address and words; the target is
PageSpeed Insights 90 or above in all four categories on mobile, for every page.

**Read `BUILD-GUIDE.md` first.** It says where every value comes from, when a page is done, and why the code is shaped
the way it is. **`BUILDING-A-PAGE.md`** is the steps and the rules for each page.

## Pages

| Address | State |
|---|---|
| `/customs-broker/` | Built from shared components, matching the mock-up at `25f864a`; its options wait on SFI. Not pushed yet |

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
src/components/                the shared pieces, each with its styles beside it
src/pages/                     one folder per address
src/content/                   the words and photos, which SFI edits in CloudCannon
src/scenes/                    the pictures' movement: the shared kit (site.js) and each page's own
src/styles/                    site-wide styles, and each page's own in pages/
src/data/                      the site's settings (site.ts) and each page's pre-placed city lights
src/assets/                    images and fonts the build optimises and versions
public/                        SFI's icon, _headers, robots.txt — copied as they are
tools/                         checking the rules, serving and measuring, pre-placing city lights
cloudcannon.config.yml         what editors see in CloudCannon
```

## Deploying

Cloudflare Pages: build command `npm run build`, output `dist`, `NODE_VERSION` set in the dashboard. The `pages.dev`
addresses are kept out of search by `public/_headers`; the same build served at sfi.ca is not.
