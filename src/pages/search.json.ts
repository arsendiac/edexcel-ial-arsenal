/* What the control centre (CommandPalette.svelte, lib/control/) searches besides its own list: every past paper, every
   spec point that has questions, the community resources, and what each unit's mocks and quizzes can be made from. Built once as a static file and fetched the first time a student
   opens search, so no page carries it. Keys are short because there are well over a thousand entries. */
import type { APIRoute } from 'astro';
import { PAPER_SUBJECTS } from '../data/paperSubjects';
import { papersFor, paperSlug, seriesName, topicList, partsByTopic, resourcesFor } from '../lib/papers/registry';
import { pool } from '../lib/papers/mockPool';
import type { SearchIndex } from '../lib/searchIndex';

export const GET: APIRoute = () => {
  const out: SearchIndex = { papers: [], topics: [], resources: [], units: [] };
  for (const s of PAPER_SUBJECTS) {
    for (const p of papersFor(s.id)) out.papers.push([s.id, p.unit, paperSlug(p), seriesName(p), p.questions.length]);
    for (const u of s.units) {
      const m = pool(s.id, u.code);
      if (!m.questions.length) continue;
      const mcqs = m.questions.filter((q) => !q.noMs && !q.article).flatMap((q) => q.parts).filter((x) => x.kind === 'mcq' && /^[A-D]$/.test(x.answer ?? '')).length;
      out.units.push([u.code, m.paperMarks, Math.round(m.minutesPerMark * 1e4) / 1e4, mcqs]);
    }
    const asked = partsByTopic(s.id);
    for (const u of topicList(s.id)?.units ?? []) for (const g of u.groups) for (const t of g.points) {
      if (asked.has(t.id)) out.topics.push([s.id, u.code, t.id, t.short, t.text]);
    }
    for (const r of resourcesFor(s.id)) out.resources.push([s.id, r.title, r.creator ?? '', r.points]);
  }
  return new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json' } });
};
