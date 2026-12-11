// content.ts — turns links written in a content file into the links the site uses. Editors write sfi.ca's own addresses
// ("/contact/"); link() sends one to the live sfi.ca until its page is built here (BUILD-GUIDE §11, point 9).
import { link } from './site';

export const href = (address: string): string => {
  const path = address.replace(/^https?:\/\/(www\.)?sfi\.ca(?=\/|$)/, '') || '/';   // the whole address works too, as editors paste it
  return path.startsWith('/') ? link(path) : path;
};

// The same, for every link inside a piece of rich text.
export const html = (text: string): string => text.replace(/href="([^"]+)"/g, (_, address) => `href="${href(address)}"`);
