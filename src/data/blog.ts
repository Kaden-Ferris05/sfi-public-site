// blog.ts — the blog's posts, as its two pages need them.
import { getCollection, type CollectionEntry } from 'astro:content';

type Entry = CollectionEntry<'blog'>;
export type Post = Entry & { data: Exclude<Entry['data'], { draft: true }> };

// Every post that isn't a draft, the newest first.
export const getPosts = async (): Promise<Post[]> =>
  (await getCollection('blog', (entry: Entry): entry is Post => !entry.data.draft))
    .sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf() || a.id.localeCompare(b.id));

export const addressOf = (post: Post): string => `/blog/${post.id}/`;

// "November 16, 2026". A post's date is a day, not a moment, so it must not move with the time zone.
export const day = (date: Date): string => date.toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });
export const isoDay = (date: Date): string => date.toISOString().slice(0, 10);

// sfi.ca files some posts under "Blog" and "Uncategorized", which tell a reader nothing, so they aren't shown.
export const topics = (post: Post): string[] => post.data.categories.filter((c) => !['Blog', 'Uncategorized'].includes(c));

// The newest posts on the same subject; where there are too few, the newest of the rest.
export function related(post: Post, posts: Post[], count = 3): Post[] {
  const others = posts.filter((p) => p.id !== post.id), same = others.filter((p) => topics(p).some((t) => topics(post).includes(t)));
  return [...same, ...others.filter((p) => !same.includes(p))].slice(0, count);
}
