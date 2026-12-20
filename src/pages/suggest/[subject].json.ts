/* What the contribution form's pickers need for one subject (src/lib/suggestionData.ts): its papers and their parts,
   and its spec points. Kernel's index holds the same facts but is many times the size, so the form has its own. */
import type { APIRoute } from 'astro';
import { PAPER_SUBJECTS } from '../../data/paperSubjects';
import { hasMarkScheme, isPublished, papersFor, seriesName, topicList } from '../../lib/papers/registry';
import type { SubjectData, SuggestPart } from '../../lib/suggestionData';

export const getStaticPaths = () => PAPER_SUBJECTS.map((s) => ({ params: { subject: s.id } }));

export const GET: APIRoute = ({ params }) => {
  const s = PAPER_SUBJECTS.find((x) => x.id === params.subject)!;
  const data: SubjectData = {
    // newest first: that's the one a student is most likely to have open
    papers: papersFor(s.id).reverse().map((p) => ({
      id: p.id, unit: p.unit, name: seriesName(p), ...(hasMarkScheme(p) ? {} : { noMs: true as const }),
      questions: p.questions.filter(isPublished).map((q) => [q.number,
        q.parts.map((x): SuggestPart => (x.kind === 'mcq' ? [x.label, x.answer ?? ''] : [x.label]))]),
    })),
    groups: (topicList(s.id)?.units ?? []).flatMap((u) => u.groups.map((g) => ({ unit: u.code, points: g.points.map((p) => p.id) }))),
  };
  return new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
};
