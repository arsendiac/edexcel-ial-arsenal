/* One paper for Kernel: each question's parts with their text from the PDF (so Kernel can read a whole paper and find
   its way round it) and, for checked questions, the images Kernel needs to see it as printed (the same payload as an
   "Ask Kernel" button). Fetched only when Kernel needs the paper. */
import type { APIRoute } from 'astro';
import { PAPER_SUBJECTS } from '../../../data/paperSubjects';
import { papersFor, isPublished, seriesName, notesFor, questionNote } from '../../../lib/papers/registry';
import { questionContext } from '../../../lib/kernel/context';
import type { Paper } from '../../../lib/papers/types';

export function getStaticPaths() {
  return PAPER_SUBJECTS.flatMap((s) => papersFor(s.id).map((p) => ({ params: { id: p.id }, props: { p } })));
}

export const GET: APIRoute = ({ props }) => {
  const p = (props as { p: Paper }).p;
  const s = PAPER_SUBJECTS.find((x) => x.id === p.subject)!;
  const unitTitle = s.units.find((u) => u.code === p.unit)?.title;
  const body = {
    id: p.id, unit: p.unit, unitTitle, series: seriesName(p), totalMarks: p.totalMarks, durationMin: p.durationMin,
    ...(notesFor(p).paper ? { note: notesFor(p).paper } : {}),
    source: { qp: p.source.qp.url, ...(p.source.ms ? { ms: p.source.ms.url } : {}), credit: `${p.source.qp.via.name} (${p.source.qp.via.url})` },
    questions: p.questions.map((q) => ({
      number: q.number, marks: q.marks, checked: isPublished(q),
      ...(questionNote(p, q) ? { note: questionNote(p, q) } : {}),
      parts: q.parts.map((x) => ({ label: x.label, marks: x.marks, kind: x.kind, topics: x.topics,
        ...(isPublished(q) && x.text ? { text: x.text.replace(/\s+/g, ' ').trim() } : {}) })),
      context: isPublished(q) ? JSON.parse(questionContext(p, q, s.id, unitTitle)) : null,
    })),
  };
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
};
