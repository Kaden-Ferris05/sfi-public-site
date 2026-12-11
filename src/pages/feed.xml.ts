// The blog's feed: the ten newest posts, for feed readers. sfi.ca's is at /feed/, and public/_redirects answers there with this.
import { addressOf, getPosts, topics } from '../data/blog';
import { SITE } from '../data/site';

const text = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function GET() {
  const items = (await getPosts()).slice(0, 10).map((post) => `
<item>
<title>${text(post.data.heading)}</title>
<link>${SITE}${addressOf(post)}</link>
<guid>${SITE}${addressOf(post)}</guid>
<dc:creator>${text(post.data.author)}</dc:creator>
<pubDate>${post.data.date.toUTCString()}</pubDate>${topics(post).map((topic) => `
<category>${text(topic)}</category>`).join('')}
<description>${text(post.data.seo.description)}</description>
</item>`);
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>Strader-Ferris International</title>
<link>${SITE}/</link>
<description>Easy International Logistics</description>
<language>en-US</language>
<atom:link href="${SITE}/feed/" rel="self" type="application/rss+xml" />${items.join('')}
</channel>
</rss>
`, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
