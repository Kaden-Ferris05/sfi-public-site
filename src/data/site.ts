// site.ts — what every page needs to know about the site as a whole.

export const SITE = 'https://sfi.ca';

// The theme is fixed when the site is built (BUILD-GUIDE §4): dark until SFI chooses. `PUBLIC_THEME=light npm run build`
// makes the light version.
export const THEME: 'dark' | 'light' = import.meta.env.PUBLIC_THEME === 'light' ? 'light' : 'dark';

// The addresses this site builds so far. A link to any other sfi.ca address goes to the live sfi.ca until its page is
// built here (BUILD-GUIDE §11, point 9). Add a page's address here when the page is accepted.
export const BUILT = new Set<string>(['/', '/customs-broker/']);

export function link(path: string): string {
  return BUILT.has(path) ? path : SITE + path;
}
