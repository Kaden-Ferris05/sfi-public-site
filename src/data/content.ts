// content.ts — turns links written in a content file into the links the site uses. Editors write sfi.ca's own addresses
// ("/contact/"); link() sends one to the live sfi.ca until its page is built here (BUILD-GUIDE §11, point 9).
import { link } from './site';

export const href = (address: string): string => {
  // Editors paste an address every way there is: "https://sfi.ca/contact/", "www.sfi.ca/contact", "/contact".
  const path = address.trim().replace(/^(https?:\/\/)?(www\.)?sfi\.ca(\/|(?=[?#])|$)/i, '/');
  if (!/^\/(?!\/)/.test(path)) return path;   // another site's
  const here = link(path.replace(/^(\/[^?#.]*[^?#./])(?=[?#]|$)/, '$1/'));   // a page built here, its last slash typed or not
  return here.startsWith('/') ? here : link(path);
};

// The same, for every link inside a piece of rich text.
export const html = (text: string): string => text.replace(/href="([^"]+)"/g, (_, address) => `href="${href(address)}"`);
