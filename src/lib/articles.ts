import { getCollection, type CollectionEntry } from 'astro:content';

/** Articles, newest first. Drafts appear in `npm run dev` but are never built. */
export async function getArticles(): Promise<CollectionEntry<'articles'>[]> {
  const articles = await getCollection('articles', ({ data }) => import.meta.env.DEV || !data.draft);
  return articles.toSorted((a, b) => b.data.date.valueOf() - a.data.date.valueOf());
}
