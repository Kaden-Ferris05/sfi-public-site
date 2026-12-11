// site.ts — what every page needs to know about the site as a whole.

export const SITE = 'https://sfi.ca';

// The theme is fixed when the site is built (BUILD-GUIDE §4): dark until SFI chooses. `PUBLIC_THEME=light npm run build`
// makes the light version.
export const THEME: 'dark' | 'light' = import.meta.env.PUBLIC_THEME === 'light' ? 'light' : 'dark';

// The addresses this site builds so far. A link to any other sfi.ca address goes to the live sfi.ca until its page is
// built here (BUILD-GUIDE §11, point 9). Add a page's address here when the page is accepted.
export const BUILT = new Set<string>(['/', '/customs-broker/', '/blogs/']);

// The blog's posts, which add themselves: every file in src/content/blog/ that isn't a draft.
const posts = import.meta.glob<string>('../content/blog/*.md', { query: '?raw', import: 'default', eager: true });
const POSTS = new Set<string>();
for (const [file, words] of Object.entries(posts)) {
  if (!/^draft: true\b/m.test(words.split(/^---$/m)[1])) POSTS.add(`/blog/${file.split('/').at(-1)!.slice(0, -3)}/`);
}

export function link(path: string): string {
  const page = path.replace(/[?#].*/, '');
  return BUILT.has(page) || POSTS.has(page) ? path : SITE + path;
}
