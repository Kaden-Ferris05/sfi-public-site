# Building a page

How every page of this site is put together, so that all of them follow the same rules. `npm run check` tests most of
them. `BUILD-GUIDE.md` covers the rest: where words come from, speed, accessibility, and when a page counts as done.

**`/customs-broker/` is the pattern.** Open `src/pages/customs-broker/index.astro` beside this.

## Three levels of styling

| Level | Where | What goes there |
|---|---|---|
| 1. Site | `src/styles/` | Colours and fonts (`tokens.css`), plain text (`base.css`), sections and columns (`layout.css`), how pictures are drawn (`drawing.css`) |
| 2. Component | Beside the component: `Card.css` beside `Card.astro` | How that one piece looks, on every page that uses it |
| 3. Page | `src/styles/pages/<page>.css` | Only what no other page has |

- **If two pages need the same style, it moves up a level.** Never copy a style from one page to another.
- **A colour is written in `tokens.css` and nowhere else.** Everything else names it: `var(--red)`.
- **A page may place a component, not redesign it.** Start from the page's own section: `.why .photo { aspect-ratio: 4 / 3 }`
  is fine, `.photo { … }` is not.
- **No `<style>` in an `.astro` file, and no `style="…"` on a tag** (a `--variable` for a picture is fine).
- **Each file wraps its styles in its level's layer:** `@layer site`, `@layer component` or `@layer page`. That is what
  makes a page's styles beat a component's, and a component's beat the site's, whatever order the files load in. So
  `!important` is never needed.
- **Write for a phone first**, then add wider screens with `min-width`. Two columns start at 980 px (`class="cols"`).

## The pieces there are

Use these before writing anything. Each file's first lines say what to give it.

| Piece | What it is |
|---|---|
| `sections/PageHero` | The top of a page: breadcrumbs, title, introduction, buttons, and the picture |
| `sections/TrustBadges` | The three customs logos and their sentence |
| `sections/TickPanel` | A card with a ticked list |
| `sections/StopCards` | Up to four cards on a line that draws itself |
| `sections/Notice` | A card with a red edge, for dated news |
| `sections/ClosingBand` | The last "talk to us" |
| `sections/AwardBadges` | The award badges. Which ones is in `src/content/site/awards.yml` |
| `sections/LargeQuote` | A quote set large |
| `sections/Faq` | Questions that open and close |
| `sections/PostBody` | The words of a blog post, made safe and fast |
| `ui/Section`, `ui/SectionHeading` | Every section, and its number, heading and opening paragraph |
| `ui/Text` | Any words an editor can change |
| `ui/Button`, `ui/Card`, `ui/Icon`, `ui/Photo` | As named |
| `ui/TickPills` | A short ticked list, as pills |
| `ui/PostCard` | A blog post as a card that opens it |
| `ui/OfficeMap` | Google's map of an SFI office |
| `pictures/PictureBox` | The small map a moving picture sits on |
| `pictures/RouteBand`, `pictures/MarkBackground` | The route under a heading; the large SFI mark behind a section |
| `pictures/RoutePanel`, `pictures/TwoRouteMap` | A framed picture whose routes draw themselves; the two ways to fulfil Canadian orders, in one |

**In the mock-ups but not built here yet:** the contact form (23 pages) and the office maps (2 pages). The first page that needs one builds it as a component.

**When a page needs something these don't do**, take the first that fits:

1. A piece here nearly does it: give that piece another option. Don't make a second version.
2. More than one mock-up page has it: make it a component. Search the mock-ups to find out.
3. Only this page has it: it goes in this page's file and this page's styles.

## The steps

1. **Check the page is ready.** Leave these 11 until SFI chooses between their options: about, contact, logistics,
   warehousing, e-commerce fulfillment, Section 321 fulfillment, Canada customs brokerage, NRI, both shipping guides, and
   the customs broker page's own options.
2. **Write its content file**, `src/content/pages/<address>.md`, from sfi.ca's live page, read that day
   (`BUILD-GUIDE.md` §2). Sections go in the order they appear on the page.
3. **Say what the file must hold**, in `src/content.config.ts`. Sections other pages share are at its top.
4. **Give any new field a label for editors**, in `cloudcannon.config.yml`. A name means the same thing on every page:
   `heading`, `lede` (opening paragraph), `text`, `text_2`, `photo`, `button`.
5. **Write the page**, `src/pages/<address>/index.astro`, from the pieces above. Its own stylesheet is the last import.
   It starts `<BaseLayout address="/customs-broker/" seo={page.seo}>`, which fills in everything search engines and social
   networks read. Where sfi.ca's page has something different there, pass just that: `og={{ … }}` or `robots="…"`.
6. **Its pictures:** shapes in `src/components/pictures/<page>/`, movement in `src/scenes/pages/<page>.js`.
7. **Add its address to `BUILT`** in `src/data/site.ts`, so links to it stop going to the live sfi.ca.
8. **Run `npm run check`** until every rule holds, then compare it with its mock-up at 390 and 1440 pixels wide, dark and light,
   and measure it (`BUILD-GUIDE.md` §3).
9. **Record it** in `BUILD-GUIDE.md` §17, and tell Kaden. A push deploys, so nothing is committed or pushed without
   Kaden's word.

**The 12 office pages are one layout** with a small content file each. Build that layout once. The industry pages look alike
but aren't: each is its own page.

## What SFI's editors can change

Layouts are fixed. In CloudCannon, editors change words and photos, and add, remove or reorder a list's items. They can't
add a new kind of section.

- **Words:** `<Text prop="why.heading" text={page.why.heading} as="h2" />`. `prop` is where the words are in the content file.
- **A photo:** `<Photo photo={page.why.photo} prop="why.photo" sizes="…" />`. In the content file, write its location from
  the top of the project, `/src/assets/images/photos/…`. CloudCannon's editor can't show one written as `../../`.
- **A button:** `<Button button={page.why.button} prop="why.button" />`
- **A list:** mark the list and each item, and name the words inside an item by the item's own field:

  ```astro
  <ul data-editable="array" data-prop="why.reasons">
    {page.why.reasons.map((item) => (
      <li data-editable="array-item"><Text as="span" prop="point" text={item.point} /></li>
    ))}
  </ul>
  ```

- **Links** always go through `href()` (in a content file) or `link()` (in the code).
- **The menu, offices and legal line** are in `src/content/site/`. One edit there changes every page.

Lock words only when changing them would break something, and say why in a comment. If only the number of them matters,
limit that instead: the customs broker page's map has eight routes, so its industries list takes eight buttons at most.
`npm run check` lists what's locked.

## The blog

**SFI's SEO team writes the posts in CloudCannon, and no post needs a change to the code.** Each is one file,
`src/content/blog/<name>.md`. Adding one adds its page, its card on `/blogs/`, its line in the sitemap and, while it's one of
the ten newest, its place in the feed. It doesn't go in `BUILT`.

| To | In CloudCannon |
|---|---|
| Add a post | **Blog posts**, then **Add a blog post**. The first save asks for its address |
| Keep it off the site | Leave **Draft** on. A draft can be half-written |
| Publish it | Turn **Draft** off, and save. A date in the future doesn't hold it back |
| Add a picture or a table | The buttons above the words |
| Add a box with a red button | A quote holding only **bold words**, then a link |
| Add questions that open and close | **Questions at the end** |
| Change or remove a post | Open it, or delete it. Other posts' links to a deleted one then go to the live sfi.ca |

**The build looks after the rest:** pictures are shrunk, given a size and loaded late; links to sfi.ca's pages go where every
other link goes; wide tables slide in their own box; styles pasted in from Word come off.

**Only these stop the build,** and the site stays as it was until they're put right. The message names the post and what to do:
- a post that isn't a draft has no title, date, author, main picture or Google listing;
- a link or a picture in a post goes nowhere, or a question at the end has no answer;
- a post starts with a line across the page;
- a post's file name couldn't be an address.

A post's boxes are in three places, so a new one goes in all three: `.cloudcannon/schemas/post.md` (what a new post starts
with), `cloudcannon.config.yml` (what editors see) and `src/content.config.ts` (what a post must have).

**Until launch, SFI's new posts still appear on sfi.ca.** `node tools/import-blog.mjs` brings over any that aren't here. It
never changes one that is.

## Don't rename

The scripts in `src/scenes/` find things by these names: `.c3`, `.btn-action`, `.ticks[data-rail]`, `.duties`, `.dutyrail`,
`.closing .arcs`, `.section.grid.flush`, `.site-header`, `.talk`, `.menu-btn`, `.v2s` and what's inside it, `[data-scene]`,
`[data-reveal]`, `[data-spots]`, and `.chips` on the customs broker page.

**The hero's words never fade in** (`BUILD-GUIDE.md` §8). Anything else can, with `data-reveal="fade"`, for a group
`data-reveal="stagger"` or, for a large heading, `data-reveal="words"`.
