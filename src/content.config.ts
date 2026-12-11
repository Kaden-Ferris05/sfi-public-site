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
  industries: z.object({ heading: words, text: words, text_2: words }),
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

// The award badges, on the pages that show them.
const awards = defineCollection({
  loader: shared('awards.yml'),
  schema: ({ image }) => z.object({
    award_badges: z.array(z.object({ name: words, link: address, photo: photoOf(image) })),
  }),
});

// A page's collection is named for its address, with a dash for each slash: /customs-broker/nri/ is customs-broker-nri.
// The homepage, /, is home.
export const collections = { 'customs-broker': customsBroker, home, menu, footer, awards };
