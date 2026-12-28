import { getCollection } from 'astro:content';
import { writing as external } from '../data/profile.js';

const showDrafts = import.meta.env.DEV;
const month = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export const formatDate = (date) => month.format(date);

export const getPosts = () => getCollection('writing', ({ data }) => showDrafts || !data.draft);

/** Posts on this site and articles published elsewhere, newest first. */
export async function getWriting() {
  const posts = (await getPosts()).map(({ id, data }) => ({ ...data, id, href: `/writing/${id}/` }));
  return [...posts, ...external.map((w) => ({ ...w, date: new Date(w.date) }))].sort((a, b) => b.date - a.date);
}
