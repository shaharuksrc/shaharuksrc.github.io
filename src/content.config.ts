import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { categories } from './data/topics.js';

export const collections = {
  writing: defineCollection({
    loader: glob({ pattern: '**/*.md', base: './src/content/writing' }),
    schema: z.object({
      title: z.string(),
      label: z.string().max(26), // short name shown in the hero
      summary: z.string(),
      date: z.coerce.date(),
      category: z.enum(Object.keys(categories) as [string, ...string[]]),
      tags: z.array(z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)).min(1),
      draft: z.boolean().default(false),
    }),
  }),
};
