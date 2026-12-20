/* Every resource on the site, for the contribution form: picking one to write recall questions for, and noticing a
   link that's already here. */
import type { APIRoute } from 'astro';
import { PAPER_SUBJECTS } from '../../data/paperSubjects';
import { resourcesFor } from '../../lib/papers/registry';
import type { SuggestResource } from '../../lib/suggestionData';

export const GET: APIRoute = () => {
  const all: SuggestResource[] = PAPER_SUBJECTS.flatMap((s) => resourcesFor(s.id)
    .map((r) => ({ id: r.id, subject: s.name, title: r.title, creator: r.creator, url: r.url })));
  return new Response(JSON.stringify(all), { headers: { 'Content-Type': 'application/json' } });
};
