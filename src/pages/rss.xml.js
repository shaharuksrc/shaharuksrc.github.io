import rss from '@astrojs/rss';
import { getWriting } from '../lib/writing.js';

export async function GET(context) {
  return rss({
    title: 'Shaharuk Shaikh',
    description: 'Notes on database performance, benchmarking and vector search.',
    site: context.site,
    items: (await getWriting()).map((w) => ({ title: w.title, description: w.summary, pubDate: w.date, link: w.href })),
  });
}
