import rss from '@astrojs/rss';
import { getWriting } from '../lib/writing.js';
import { categories, tagName } from '../data/topics.js';

export async function GET(context) {
  return rss({
    title: 'Shaharuk Shaikh',
    description: 'Notes on AI engineering, databases and performance.',
    site: context.site,
    items: (await getWriting()).map((w) => ({ title: w.title, description: w.summary, pubDate: w.date, link: w.href, categories: [categories[w.category].name, ...w.tags.map(tagName)] })),
  });
}
