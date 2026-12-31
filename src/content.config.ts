import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

/** Add a topic here before using it in an article. Anything else fails the build. */
const TOPICS = ['Computing', 'Geography', 'Mathematics', 'Space'] as const;

const articles = defineCollection({
  // One folder per article. The folder name becomes the URL.
  loader: glob({ base: './src/articles', pattern: '*/index.{md,mdx}' }),
  schema: z.object({
    question: z.string().min(1),
    summary: z.string().min(1),
    date: z.coerce.date(),
    topics: z.array(z.enum(TOPICS)).min(1),
    draft: z.boolean().default(false),
  }),
});

export const collections = { articles };
