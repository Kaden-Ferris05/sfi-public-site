// content.config.ts — the content files CloudCannon edits, and what each must hold. A file that breaks these rules (a
// heading left blank, say) fails the build, so the mistake never reaches the live site.
import { defineCollection, type SchemaContext } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const words = z.string().trim().min(1);
const address = z.string().regex(/^(\/(?!\/)|https?:\/\/|mailto:|tel:)/, 'A link starts with "/" (a page on this site) or "https://"');
const button = z.object({ label: words, link: address });

// A photo in src/assets/images/photos/, which the build makes into small, fast versions; alt is its description.
const photoOf = (image: SchemaContext['image']) => z.object({ src: image(), alt: words });

// Sections that more than one page has. A page names the ones it uses, and spells out the rest of its own.
const seo = z.object({ title: words, description: words });
const hero = z.object({ heading: words, subheading: words.optional(), intro: words.optional(), buttons: z.array(button).optional() });
const trust = z.object({ text: words });
const closing = z.object({ heading: words, paragraphs: z.array(z.object({ text: words })).optional(), button: button.optional() });
const faq = z.object({ heading: words, questions: z.array(z.object({ question: words, answer: words })) });

// One page: its content file in src/content/pages/, and what that must hold.
const page = <S extends z.ZodRawShape>(file: string, sections: (photo: ReturnType<typeof photoOf>) => S) =>
  defineCollection({
    loader: glob({ pattern: `${file}.md`, base: './src/content/pages' }),
    schema: ({ image }) => z.object({ seo, ...sections(photoOf(image)) }),
  });

const customsBroker = page('customs-broker', (photo) => ({
  hero,
  trust,
  why: z.object({
    heading: words, lede: words, text: words, photo, list_intro: words,
    reasons: z.array(z.object({ point: words })), after_list: words, button,
  }),
  what: z.object({
    heading: words, lede: words, duties: z.array(z.object({ icon: words, point: words })), text: words, text_2: words,
  }),
  services: z.object({
    heading: words, lede: words,
    cards: z.array(z.object({ icon: words, heading: words, text: words, links: z.array(button).default([]) })),
  }),
  systems: z.object({ heading: words, lede: words, text: words, text_2: words }),
  who: z.object({ heading: words, lede: words, audiences: z.array(z.object({ photo, name: words, text: words })) }),
  industries: z.object({
    heading: words, text: words, before_pills: words,
    pills: z.array(button).min(1).max(8),   // the map has eight routes, one for each
    after_pills: words, text_2: words,
  }),
  notice: z.object({ heading: words, text: words, text_2: words }),
  closing,
  faq,
}));

const home = page('index', (photo) => ({
  hero: z.object({ eyebrow: words, heading: words, intro: words, button, link_label: words }),
  news: z.object({
    show_card: z.boolean(), wide_card: z.boolean(), show_banner: z.boolean(),
    badge: words, heading: words, subheading: words, text: words, button, banner_tag: words, banner_button: words,
  }),
  since: z.object({ big_heading: words, subheading: words, photo, caption: words }),
  services: z.object({
    heading: words, linked_cards: z.array(z.object({ icon: words, heading: words, point: words, link: address })), button,
  }),
  awards: z.object({ heading: words }),
  difference: z.object({ big_heading: words }),
  why: z.object({ heading: words, list_intro: words, points: z.array(z.object({ text: words })), years: words }),
  promise: z.object({ quote: words, signature: words, button }),
  fulfilment: z.object({ heading: words, text: words, benefits: z.array(z.object({ point: words })), button }),
  switching: z.object({ heading: words, text: words, text_2: words, button }),
  closing: closing.extend({ intro: words, panels: z.array(z.object({ heading: words, text: words })) }),
}));

// The blog's list, /blogs/, and the words every post ends with.
const blogs = page('blogs', () => ({ hero, recent: z.object({ heading: words }), closing }));

// One blog post: a file in src/content/blog/. The file's name is its address: types-of-logistics.md is /blog/types-of-logistics/.
// The SEO team adds these without us, so each message says what to do in CloudCannon, which saves an empty box as null.
const needed = (message: string) => z.string({ error: message }).trim().min(1, message);
const box = <T extends z.ZodType>(type: T) => z.preprocess((v) => (v === null || v === '' ? undefined : v), type);
const noPicture = 'This post has no main picture. Open it in CloudCannon and add one under "Main picture".';
const halfQuestion = 'One of the questions at the end of this post is missing its question or its answer. Open it in CloudCannon and fill in both, or delete it.';
const noListing = 'This post has no Google listing. Open it in CloudCannon and fill in both boxes under "Google listing".';
const blog = defineCollection({
  loader: glob({
    pattern: '*.md', base: './src/content/blog',
    generateId: ({ entry }) => {
      if (/^[a-z0-9-]+\.md$/.test(entry)) return entry.slice(0, -3);
      throw new Error(`The blog post "${entry}" needs another file name, because its name is its address. Rename it in CloudCannon with small letters, numbers and dashes only, like types-of-logistics.md.`);
    },
  }),
  schema: ({ image }) => z.discriminatedUnion('draft', [z.object({ draft: z.literal(true) }), z.object({   // a draft can be half-written
    draft: z.literal([false, null]).optional(),   // not a draft: it's on the site
    heading: needed('This post has no title. Open it in CloudCannon and fill in the "Title" box.'),
    date: box(z.coerce.date({ error: 'This post has no date. Open it in CloudCannon and fill in the "Date" box.' })),
    updated: box(z.coerce.date().optional()),
    author: needed('This post has no author. Open it in CloudCannon and choose one in the "Author" box.'),
    categories: box(z.array(words).default([])),
    photo: z.object({
      src: needed(noPicture).pipe(image()),
      alt: box(z.string().trim().default('')),   // sfi.ca's older ones have no description
    }, { error: noPicture }),
    seo: z.object({ title: needed(noListing), description: needed(noListing) }, { error: noListing }),
    map: box(z.boolean().default(false)),     // ends with the map of SFI's office in Prescott
    // The questions at the end. None yet is the same as no list.
    faq: z.preprocess((v) => ((v as { questions?: unknown[] } | null)?.questions?.length ? v : undefined), z.object({
      heading: needed('The questions at the end of this post have no heading. Open it in CloudCannon and fill in the "Heading" box above them.'),
      questions: z.array(z.object({ question: needed(halfQuestion), answer: needed(halfQuestion) })),
    }).optional()),
  })]),
});

// What every page shows: the menu, and the footer's offices and legal line. One file each, so one edit changes every page.
const shared = (file: string) => glob({ pattern: file, base: './src/content/site' });

const menu = defineCollection({
  loader: shared('menu.yml'),
  schema: z.object({
    small_links: z.array(button), login: button, button,
    // A menu item with no link only opens its submenu.
    menu: z.array(z.object({ label: words, link: address.optional(), submenu: z.array(button).default([]) })),
  }),
});

const footer = defineCollection({
  loader: shared('footer.yml'),
  schema: z.object({
    offices: z.array(z.object({
      name: words, link: address, country: z.enum(['Canada', 'United States']), address: words,
      phone: words, fax: words, hours_heading: words, hours: words,
    })),
    copyright: words, rights: words, legal_links: z.array(button),
  }),
});

// Who writes the blog.
const authors = defineCollection({
  loader: shared('authors.yml'),
  schema: z.object({ authors: z.array(z.object({ name: words, role: words, bio: words })) }),
});

// The award badges, on the pages that show them.
const awards = defineCollection({
  loader: shared('awards.yml'),
  schema: ({ image }) => z.object({
    award_badges: z.array(z.object({ name: words, link: address, photo: photoOf(image) })),
  }),
});

// A page's collection is named for its address, with a dash for each slash: /customs-broker/nri/ is customs-broker-nri.
// The homepage, /, is home.
export const collections = { 'customs-broker': customsBroker, home, blogs, blog, authors, menu, footer, awards };
