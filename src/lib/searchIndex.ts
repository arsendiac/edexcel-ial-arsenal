/* The command palette's search: turning the static index (src/pages/search.json.ts) into entries, and ranking them.
   Every word typed has to match something; a match in the title counts most, then in the entry's keywords, then in a
   spec point's full statement. */
import { PAPER_SUBJECTS } from '../data/paperSubjects';

export interface SearchIndex {
  papers: [subject: string, unit: string, slug: string, series: string, questions: number][];
  topics: [subject: string, unit: string, id: string, short: string, text: string][];
  resources: [subject: string, title: string, creator: string, points: string[]][];
  /** what a mock or a quiz can be made from: a full paper's marks, Pearson's minutes per mark, multiple-choice parts */
  units: [code: string, marks: number, minutesPerMark: number, mcqs: number][];
}

/** Something else an entry can do, under its "more" button. */
export interface CmdAction { title: string; sub?: string; href?: string; newTab?: boolean; run?: () => unknown; keep?: boolean }

export interface CmdItem {
  id: string;
  title: string;
  sub: string;
  tag: string;
  keywords: string;
  /** long text worth matching, but only as a last resort (a spec point's statement) */
  text?: string;
  subject?: string;
  /** nudges whole kinds up or down when words match equally well */
  boost?: number;
  href?: string;
  /** what Enter does, when it isn't a link. A promise is waited for; an Error it throws is shown to the student.
      `want` is set when they typed "on" or "off". */
  run?: (want?: boolean) => unknown;
  /** the heading it sits under before anything is typed */
  group?: string;
  /** a switch (or one of a set): whether it's on now */
  on?: () => boolean;
  /** running it changes something, so it's never what Enter does before anything is typed */
  changes?: boolean;
  /** the control centre stays open after it */
  keep?: boolean;
  /** picking it puts these words in the box, to be finished */
  fill?: string;
  /** an answer, shown large */
  big?: string;
  /** asks for a second press, with these words, before it runs */
  danger?: string;
  more?: () => CmdAction[];
}

const LONG: Record<string, string> = { Jan: 'january', Jun: 'june', Oct: 'october' };

export function indexItems(ix: SearchIndex): CmdItem[] {
  const units = new Map(PAPER_SUBJECTS.flatMap((s) => s.units.map((u) => [u.code, { s, u }] as const)));
  const unitWords = (code: string) => {
    const x = units.get(code);
    return x ? `${code} unit ${x.u.badge} ${x.u.title} ${x.s.name} ${x.s.short}` : code;
  };
  const name = (subject: string) => PAPER_SUBJECTS.find((s) => s.id === subject)?.name ?? subject;
  return [
    // newest first, so "wph11" lists this year's papers before 2019's
    ...[...ix.papers].reverse().map(([subject, unit, slug, series]) => {
      const short = series.slice(0, 3);
      return { id: `p-${slug}`, title: `${unit} ${series}`, sub: units.get(unit)?.u.title ?? name(subject), tag: 'Paper', subject, boost: 0.5,
        keywords: `${unitWords(unit)} ${short} ${LONG[short] ?? ''} past paper question paper qp mark scheme ms`, href: `/papers/${subject}/${slug}/` };
    }),
    ...ix.topics.map(([subject, unit, id, short, text]) => ({
      id: `t-${subject}-${id}`, title: short, sub: `${unit} · ${id} · ${text}`, tag: 'Topic', subject, text,
      keywords: `${id} ${unitWords(unit)} topic spec point questions`, href: `/papers/${subject}/topics/${encodeURIComponent(id)}/`,
    })),
    ...ix.resources.map(([subject, title, creator, points], i) => ({
      id: `r-${subject}-${i}`, title, sub: `${name(subject)} resource${creator ? ` by ${creator}` : ''}`, tag: 'Resource', subject,
      keywords: `${creator} ${name(subject)} ${points.join(' ')} resource video notes guide`,
      href: `/papers/${subject}/resources/${units.has(points[0]) ? `#${points[0]}` : points[0] ? `#p-${points[0]}` : ''}`,
    })),
  ];
}

const words = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ’']/g, '').split(/[^a-z0-9.]+/).filter(Boolean);
/* each entry's words, split once */
const cache = new WeakMap<CmdItem, { title: string[]; key: string[]; text: string[] }>();
function wordsOf(it: CmdItem) {
  let w = cache.get(it);
  if (!w) cache.set(it, (w = { title: words(it.title), key: words(`${it.tag} ${it.keywords}`), text: words(it.text ?? it.sub) }));
  return w;
}
const inWords = (list: string[], term: string) => {
  let best = 0;
  for (const w of list) {
    if (w === term) return 3;
    if (w.startsWith(term)) best = Math.max(best, 2);
    else if (term.length > 3 && w.includes(term)) best = Math.max(best, 1);
  }
  return best;
};

/** The best matches for what was typed, best first. `here` is the subject of the page, which wins ties. */
export function rank(items: CmdItem[], q: string, here: string | undefined, max: number): CmdItem[] {
  const terms = words(q);
  if (!terms.length) return [];
  const hits: { it: CmdItem; score: number; i: number }[] = [];
  items.forEach((it, i) => {
    const w = wordsOf(it);
    let score = 0;
    for (const t of terms) {
      const s = Math.max(inWords(w.title, t) * 4, inWords(w.key, t) * 2, inWords(w.text, t) * 0.7);
      if (!s) return;
      score += s;
    }
    score /= terms.length;
    // a title that is just what was typed beats a longer one that contains it
    score += 2 * Math.min(1, terms.length / w.title.length);
    score += (it.boost ?? 0) + (here && it.subject === here ? 1 : 0);
    hits.push({ it, score, i });
  });
  return hits.sort((a, b) => b.score - a.score || a.i - b.i).slice(0, max).map((h) => h.it);
}
