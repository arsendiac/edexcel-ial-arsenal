/* "Quiz me": real multiple-choice questions from past papers, one at a time, in a Kernel chat. The site runs it, not
   the AI: the questions are the printed ones and every answer is the key from Pearson's mark scheme, so nothing here is
   made up, and it works without signing in or using any allowance. The AI only explains, when asked.
   Questions come from the same files as the mock papers (lib/papers/mock.ts), which hold checked questions only. */
import type { MockCrop, MockPool } from '../papers/mock';
import { CROPS_BASE } from '../papers/crops';
import { getIndex, getJson } from './data';
import type { KContext } from './store.svelte';

export interface QuizItem {
  id: string;             // 'WPH11_2019_01_3', the part it is
  source: string;         // 'WPH11 Jan 2019'
  label: string;          // '3' or '1(b)(i)'
  href: string;           // Classic link to it
  marks: number;
  answer: string;         // the mark scheme's key
  qp: string[];           // crop paths, in reading order
  ms: string[];
  note?: string;
  pick?: string;
}
export interface Quiz { unit: string; subject: string; topic?: string; at: number; items: QuizItem[] }

export const QUIZ_SIZES = [5, 10, 20];
export const LETTERS = ['A', 'B', 'C', 'D'];

const paths = (c: MockCrop[] = []) => c.map((x) => x.src);
const uniq = (a: string[]) => [...new Set(a)];

/** Every multiple-choice question of a unit that has a key, with its spec points. Not the ones on Biology Unit 5's
    article: those need pages of reading first. */
export async function quizPool(subject: string, unit: string): Promise<(QuizItem & { topics: string[] })[]> {
  const pool = await getJson<MockPool>(`/papers/${subject}/mock/${unit}.json`, `there are no checked questions for ${unit} yet`);
  return pool.questions.flatMap((q) => q.noMs || q.article ? [] : q.parts
    .filter((x) => x.kind === 'mcq' && LETTERS.includes(x.answer ?? ''))
    .map((x) => ({
      id: `${q.paper}_${x.label}`, source: q.source, label: x.label, href: `/papers/${subject}/${q.slug}/#q${q.number}`,
      marks: x.marks, answer: x.answer!, topics: x.topics,
      qp: uniq([...paths(q.stem), ...paths(x.intro), ...paths(x.qp)]), ms: uniq(paths(x.ms)),
      ...(q.note ? { note: q.note } : {}),
    })));
}

/** Makes a quiz. `seen`: questions already asked in this chat, used again only when the rest run out. */
export async function makeQuiz(o: { subject: string; unit: string; topics?: string[]; topic?: string; n: number; seen?: Set<string> }): Promise<Quiz | null> {
  const all = (await quizPool(o.subject, o.unit)).filter((x) => !o.topics?.length || x.topics.some((t) => o.topics!.includes(t)));
  const mixed = all.map((x) => ({ x, k: Math.random() + (o.seen?.has(x.id) ? 1 : 0) })).sort((a, b) => a.k - b.k).slice(0, o.n);
  if (!mixed.length) return null;
  return { unit: o.unit, subject: o.subject, at: 0, ...(o.topic ? { topic: o.topic } : {}), items: mixed.map(({ x: { topics: _, ...x } }) => x) };
}

/** The topics of a unit that have multiple-choice questions, in spec order, with how many. */
export async function quizTopics(subject: string, unit: string): Promise<{ id: string; short: string; n: number }[]> {
  const [idx, pool] = await Promise.all([getIndex(), quizPool(subject, unit)]);
  const n = new Map<string, number>();
  for (const q of pool) for (const t of q.topics) n.set(t, (n.get(t) ?? 0) + 1);
  return idx.topics.filter((t) => t.subject === subject && n.has(t.id)).map((t) => ({ id: t.id, short: t.short, n: n.get(t.id)! }));
}

export const quizScore = (q: Quiz) => ({ right: q.items.filter((x) => x.pick === x.answer).length, done: q.items.filter((x) => x.pick).length });
export const cropSrc = (path: string) => `${CROPS_BASE}/${path}`;

/** The question for Kernel to look at. Before it's answered the key and mark scheme are left out, so a hint can't give them away. */
export function quizContext(x: QuizItem): KContext {
  return {
    id: x.id, title: `${x.source} · ${x.label}`, href: x.href, marks: x.marks, qp: x.qp.map(cropSrc),
    ms: x.pick ? x.ms.map(cropSrc) : [], ...(x.pick ? { answer: `${x.label}: ${x.answer}` } : { unanswered: true }),
  };
}

/** The quiz in words, for the AI and for other AI apps. Keys of questions not answered yet are never in it. */
export function quizWords(q: Quiz): string {
  const { right, done } = quizScore(q);
  const name = (x: QuizItem) => `${x.source} Q${x.label}`;
  return [`[A quiz of ${q.items.length} real multiple-choice questions on ${q.unit}${q.topic ? `, ${q.topic}` : ''}. The site ran it and marked it with the official keys: ${right} right of ${done} answered.`,
    ...q.items.filter((x) => x.pick).map((x) => `${name(x)}: chose ${x.pick}, key ${x.answer}${x.pick === x.answer ? '' : ' (wrong)'}.`),
    q.items[q.at] && !q.items[q.at].pick ? `On screen now, not answered yet: ${name(q.items[q.at])}. Don't give its answer unless asked; a hint is fine.` : ''].filter(Boolean).join(' ') + ']';
}
