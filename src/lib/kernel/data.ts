/* The site's data as Kernel reads it: static files built with the site, fetched only when Kernel needs them and kept
   for the rest of the visit. Used by its tools (tools.ts) and by what it's told about the open page (view.ts). */
import type { KContext } from './store.svelte';
import { getLayout, mapHrefToLayout } from '../layoutChoice';

export interface Index {
  papers: { id: string; subject: string; unit: string; series: string; year: number; href: string; questions: number; checked: number; marks: number; minutes?: number; noMs?: true }[];
  topics: { subject: string; id: string; unit: string; group: string; short: string; text: string; href: string | null; parts: number; recent: string[] }[];
  units: { subject: string; code: string; badge: string; title: string }[];
  tools: { title: string; subject: string; kind: string; blurb: string; href: string; units: string[]; topics: string[] }[];
  resources: { subject: string; title: string; type: string; creator: string; href: string; time?: string; points: string[]; why: string }[];
}
export interface PaperQ {
  number: number; marks: number; checked: boolean; note?: string;
  parts: { label: string; marks: number; kind: string; topics: string[]; text?: string }[];
  context: KContext | null;
}
export interface PaperFile {
  id: string; unit: string; unitTitle?: string; series: string; totalMarks: number; durationMin: number;
  note?: string;
  source: { qp: string; ms?: string; credit: string };
  questions: PaperQ[];
}

const cache = new Map<string, Promise<unknown>>();
export function getJson<T>(url: string, missing: string): Promise<T> {
  if (!cache.has(url)) {
    cache.set(url, fetch(url).then((r) => {
      if (!r.ok) throw new Error(missing);
      return r.json();
    }).catch((e) => { cache.delete(url); throw e; }));
  }
  return cache.get(url) as Promise<T>;
}

export const getIndex = () => getJson<Index>('/kernel/index.json', 'could not load the site index');
export const getPaper = (id: string) => getJson<PaperFile>(`/kernel/paper/${id}.json`, `no paper called ${id}`);

/** A link in the design the student is using: the data files hold Classic links. */
export const here = (href: string) => mapHrefToLayout(href, getLayout());

/** A part's text from the PDF, on one line. */
export const oneLine = (s = '') => s.replace(/\s+/g, ' ').trim();

/** One question in words, from the PDF's text. */
export const questionText = (q: PaperQ) =>
  `Q${q.number} (${q.marks} mark${q.marks === 1 ? '' : 's'})${q.note ? ` [note to students: ${q.note}]` : ''}\n`
  + q.parts.map((x) => `  ${x.label} [${x.marks}, ${x.kind}${x.topics.length ? `, spec ${x.topics.join('/')}` : ''}] ${oneLine(x.text)}`).join('\n');

/** Said wherever that text is given: it must never be taken for the question as printed. */
export const TEXT_WARNING = 'This text was pulled out of the PDF by a program: equations, tables and diagrams are garbled or missing, and so is the lead-in printed before the first part. Open the question to see it as printed before you work it out, quote it or mark it.';
