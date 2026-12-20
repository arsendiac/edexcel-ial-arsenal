/* Commands that take details: "mock p1 45 min", "quiz me on moments", "timer 25", "wph11 jan 2019 q3", "ask why is the
   sky blue". Each one is read into an ordinary entry that says exactly what it will do, so a student sees how it was
   understood before pressing Enter. Details it can't place are named in the entry, never quietly dropped. */
import { PAPER_SUBJECTS, type PaperSubject, type PaperUnit } from '../../data/paperSubjects';
import { newSeed, toQuery } from '../papers/mock';
import { getPaper } from '../kernel/data';
import type { CmdAction, CmdItem, SearchIndex } from '../searchIndex';
import { clock, pauseTimer, startTimer, stopTimer, timerState } from './timer';
import { goToQuestion, questionNumbers } from './page';

type Where = { s: PaperSubject; u: PaperUnit };
const UNITS: Where[] = PAPER_SUBJECTS.flatMap((s) => s.units.map((u) => ({ s, u })));
const SUBJECT: [RegExp, string][] = [[/\b(?:physics|phys|phy)\b/i, 'physics'], [/\b(?:chemistry|chem)\b/i, 'chemistry'], [/\b(?:biology|bio)\b/i, 'biology'], [/\b(?:mathematics|maths|math)\b/i, 'maths']];
export const unitName = ({ s, u }: Where) => (/^\d$/.test(u.badge) ? `${s.name} Unit ${u.badge}` : `${u.badge} (${u.code})`);

/** The units meant by "wph11", "p1", "unit 4 chem" or "physics 2", and the words left over. "unit 1" on its own means
    the open subject's; on a page of no subject, every subject's. */
export function readUnit(text: string, here?: string): { found: Where[]; subject?: string; rest: string } {
  let rest = text, subject: string | undefined;
  for (const [re, id] of SUBJECT) if (re.test(rest)) { subject = id; rest = rest.replace(re, ' '); break; }
  let m = /\bw[a-z]{2}\d{2}\b/i.exec(rest);
  if (m) {
    const hit = UNITS.filter((x) => x.u.code === m![0].toUpperCase());
    if (hit.length) return { found: hit, subject: hit[0].s.id, rest: rest.replace(m[0], ' ') };
  }
  m = /\b(?:fp[1-3]|p[1-4]|m[1-3]|s[1-3]|d1|c12|c34)\b/i.exec(rest);
  if (m && (!subject || subject === 'maths')) {
    const hit = UNITS.filter((x) => x.s.id === 'maths' && x.u.badge.toUpperCase() === m![0].toUpperCase()).slice(0, 1);
    if (hit.length) return { found: hit, subject: 'maths', rest: rest.replace(m[0], ' ') };
  }
  m = /\b(?:unit\s*|u)([1-6])\b/i.exec(rest) ?? (subject ? /(?:^|\s)([1-6])(?=\s|$)(?!\s*(?:h|hours?|hrs?|m|mins?|minutes?|marks?|questions?)\b)/i.exec(rest) : null);
  if (m) {
    const all = UNITS.filter((x) => x.u.badge === m![1]);
    const hit = all.filter((x) => x.s.id === (subject ?? here));
    return { found: hit.length ? hit : subject ? [] : all, subject: subject ?? hit[0]?.s.id, rest: rest.replace(m[0], ' ') };
  }
  return { found: [], subject, rest };
}

/** "45 min", "1h 30", "1.5 hours": in minutes. */
function readTime(text: string): { min: number; rest: string } | null {
  const h = /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b(?:\s*(?:and\s*)?(\d+)\s*(?:minutes?|mins?|m)?\b)?/i.exec(text) ?? /(\d+)h(\d+)(?:m(?:in)?)?\b/i.exec(text);
  if (h) return { min: Number(h[1]) * 60 + Number(h[2] ?? 0), rest: text.replace(h[0], ' ') };
  const m = /(\d+(?:\.\d+)?)\s*(?:minutes?|mins?|m)\b/i.exec(text);
  if (m) return { min: Number(m[1]), rest: text.replace(m[0], ' ') };
  const s = /(\d+)\s*(?:seconds?|secs?|s)\b/i.exec(text);
  return s ? { min: Number(s[1]) / 60, rest: text.replace(s[0], ' ') } : null;
}

const FILLER = new Set('a an the on about of for in with from and to me my some please make start give do paper papers question questions topic topics mark marks minutes real past exam practice long'.split(' '));
const words = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9.-]+/g, ' ').split(' ').filter((w) => w && !FILLER.has(w));
/** the same word, or its plural: moments is not momentum */
const same = (w: string, h: string) => { const bare = (x: string) => x.replace(/(?:es|s)$/, ''); return h === w || bare(h) === bare(w); };
/** one a form of the other (integrate and integration), or the start of it. Tried only when no word is the same. */
const alike = (w: string, h: string) => same(w, h) || (w.length > 2 && h.startsWith(w)) || (Math.min(w.length, h.length) >= 4 && (w.startsWith(h) || w.slice(0, 6) === h.slice(0, 6)));
type Topic = SearchIndex['topics'][number];
/** The spec points that have every word: in their short name if any do, else in the full statement. */
function readTopics(ix: SearchIndex, ws: string[], ok: (t: Topic) => boolean): Topic[] {
  if (!ws.length) return [];
  const of = ix.topics.filter(ok), exact = of.filter((t) => t[2].toLowerCase() === ws.join(' '));
  if (exact.length) return exact;
  for (const like of [same, alike]) for (const at of [3, 4] as const) {
    const hit = of.filter((t) => { const hs = words(t[at]); return ws.every((w) => hs.some((h) => like(w, h))); });
    if (hit.length) return hit.slice(0, 12);
  }
  return [];
}

const bySubject = (id?: string) => PAPER_SUBJECTS.find((s) => s.id === id);
const hm = (min: number) => { const m = Math.round(min); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };

/* ---------- a mock, or a quiz ---------- */

/** Works out which units and topics are meant, for the two commands that take them. */
function aim(ix: SearchIndex, text: string, here: string | undefined, has: (code: string) => boolean) {
  const { found, subject, rest } = readUnit(text, here);
  const ws = words(rest);
  let units = found.filter((x) => has(x.u.code));
  let topics = readTopics(ix, ws, (t) => (units.length ? units.some((x) => x.u.code === t[1]) : !subject || t[0] === subject));
  // no unit named: the topic's own, the open subject's first
  if (!units.length && topics.length) {
    const codes = [...new Set([...topics.filter((t) => t[0] === here), ...topics].map((t) => t[1]))];
    units = codes.map((c) => UNITS.find((x) => x.u.code === c)).filter((x): x is Where => !!x && has(x.u.code)).slice(0, 4);
  }
  return { units, topics, subject, said: ws.join(' '), lost: ws.length && !topics.length ? ws.join(' ') : '', noUnit: found.length > 0 && !units.length ? found[0] : null };
}
const unitRows = (ix: SearchIndex, here: string | undefined, verb: string, sub: (x: Where, row: SearchIndex['units'][number]) => string, ok: (row: SearchIndex['units'][number]) => boolean): CmdItem[] => {
  const all = UNITS.flatMap((x) => { const row = ix.units.find((r) => r[0] === x.u.code); return row && ok(row) ? [{ x, row }] : []; });
  const mine = all.filter(({ x }) => x.s.id === here);
  return (mine.length ? mine : all).slice(0, 14).map(({ x, row }) => ({ id: `fill-${verb}-${x.u.code}`, title: `${verb[0].toUpperCase()}${verb.slice(1)}: ${unitName(x)}`, sub: sub(x, row), tag: 'Command', keywords: '', fill: `${verb} ${x.u.code.toLowerCase()} ` }));
};

function mock(ix: SearchIndex, text: string, here?: string): CmdItem[] {
  let rest = text, mins = 0, marks = 0, size = '';
  const t = readTime(rest);
  if (t) { mins = t.min; rest = t.rest; }
  const k = /(\d+)\s*marks?\b/i.exec(rest);
  if (k) { marks = Number(k[1]); rest = rest.replace(k[0], ' '); }
  const z = /\b(quick|short|half|full|whole)\b/i.exec(rest);
  if (z) { size = z[1].toLowerCase(); rest = rest.replace(z[0], ' '); }
  const mcq = /\b(?:mcqs?|multiple[- ]choice)\b/i.exec(rest);
  if (mcq) rest = rest.replace(mcq[0], ' ');
  const info = (code: string) => ix.units.find((u) => u[0] === code);
  const a = aim(ix, rest.replace(/(?:^|\s)\d{2,3}(?=\s|$)/, (d) => { if (mins || marks) return d; mins = Number(d); return ' '; }), here, (c) => !!info(c) && (!mcq || info(c)![3] > 0));
  if (a.noUnit) return [{ id: 'mock-none', title: `No ${mcq ? 'multiple-choice ' : ''}mocks for ${unitName(a.noUnit)} yet`, sub: 'See every mock you can make', tag: 'Mock', keywords: '', href: `/papers/${a.noUnit.s.id}/mock/` }];
  if (!a.units.length) return [
    ...(a.lost ? [{ id: 'mock-lost', title: `No topic called “${a.lost}”`, sub: 'Pick a unit, or choose topics on the mock page', tag: 'Mock', keywords: '', href: `/papers/${a.subject ?? here ?? 'physics'}/mock/` }] : []),
    ...unitRows(ix, a.subject ?? here, 'mock', (x, r) => `${x.u.title} · a full paper is ${r[1]} marks, ${hm(r[1] * r[2])}`, () => true),
  ];
  return a.units.map((x) => {
    const [code, full, perMark] = info(x.u.code)!;
    const want = marks || (mins ? Math.round(mins / perMark) : /full|whole/.test(size) ? full : /quick|short/.test(size) ? Math.min(20, full) : Math.round(full / 2));
    const n = Math.max(1, Math.min(200, want));
    const on = a.topics.filter((p) => p[1] === code);
    const q = toQuery({ unit: code, marks: n, topics: on.map((p) => p[2]), mcq: true, ...(mcq ? { kinds: ['mcq'] } : {}), seed: newSeed() });
    return { id: `mock-${code}`, title: `Make a mock: ${unitName(x)}`, tag: 'Mock', keywords: '', href: `/papers/${x.s.id}/mock/?${q}`,
      sub: [`About ${n} marks, ${hm(n * perMark)}`, mcq ? 'multiple choice only' : '', on.length ? `on ${on.slice(0, 2).map((p) => p[3]).join(', ')}${on.length > 2 ? ` and ${on.length - 2} more` : ''}` : '', a.lost ? `no topic called “${a.lost}”, so all of them` : ''].filter(Boolean).join(' · ') };
  });
}

function quiz(ix: SearchIndex, text: string, here?: string): CmdItem[] {
  let rest = text, n = 10;
  const k = /(?:^|\s)(\d{1,2})\s*(?:questions?|mcqs?|q)\b/i.exec(rest) ?? /(?:^|\s)(5|10|20)(?=\s|$)/.exec(rest);
  if (k) { n = Math.max(1, Math.min(20, Number(k[1]))); rest = rest.replace(k[0], ' '); }
  rest = rest.replace(/\b(?:mcqs?|multiple[- ]choice)\b/gi, ' ');
  const mcqs = (c: string) => ix.units.find((u) => u[0] === c)?.[3] ?? 0;
  const a = aim(ix, rest, here, (c) => mcqs(c) > 0);
  if (a.noUnit) return [{ id: 'quiz-none', title: `${unitName(a.noUnit)} has no multiple-choice questions`, sub: 'Make a mock of it instead', tag: 'Quiz', keywords: '', fill: `mock ${a.noUnit.u.code.toLowerCase()} ` }];
  if (!a.units.length) return [
    ...(a.lost ? [{ id: 'quiz-lost', title: `No topic called “${a.lost}”`, sub: 'Pick a unit below, or try another word', tag: 'Quiz', keywords: '', fill: 'quiz ' }] : []),
    ...unitRows(ix, a.subject ?? here, 'quiz', (x, r) => `${x.u.title} · ${r[3]} multiple-choice questions`, (r) => r[3] > 0),
  ];
  return a.units.map((x) => {
    const on = a.topics.filter((p) => p[1] === x.u.code), topic = on.length === 1 ? on[0][3] : on.length ? a.said : '';
    return { id: `quiz-${x.u.code}`, title: `Quiz me: ${unitName(x)}`, tag: 'Quiz', keywords: '',
      sub: [`Up to ${n} real multiple-choice questions`, on.length ? `on ${on.slice(0, 2).map((p) => p[3]).join(', ')}${on.length > 2 ? ` and ${on.length - 2} more` : ''}` : '', a.lost ? `no topic called “${a.lost}”, so all of them` : ''].filter(Boolean).join(' · '),
      run: () => runQuiz(x.s.id, x.u.code, n, on.map((p) => p[2]), topic) };
  });
}
export async function runQuiz(subject: string, unit: string, n: number, topics: string[] = [], topic = '') {
  const k = await import('../kernel/store.svelte');
  k.newChat();
  await k.startQuiz({ subject, unit, n, ...(topics.length ? { topics } : {}), ...(topic ? { topic } : {}) });
  k.openKernel('chat');
}

/* ---------- a question of a paper ---------- */

const MONTH: [RegExp, string][] = [[/\bjan(?:uary)?\b/i, 'Jan'], [/\b(?:may|june?)\b/i, 'Jun'], [/\b(?:oct(?:ober)?|nov(?:ember)?)\b/i, 'Oct']];
const asked = (text: string) => Number(/(?:^|\s)(?:q|question|qu)\s*(\d{1,2})(?:\s*\(?[a-h]\)?)?(?:\s*\(?[ivx]+\)?)?(?=\s|$)/i.exec(text)?.[1]) || 0;

/** Papers named by unit, year and month. */
function readPapers(ix: SearchIndex, text: string, here?: string): SearchIndex['papers'] {
  const { found, rest } = readUnit(text.replace(/_/g, ' '), here);
  if (!found.length) return [];
  const month = MONTH.find(([re]) => re.test(rest))?.[1];
  const y = /\b(20[12]\d)\b/.exec(rest)?.[1] ?? (month ? /(?:^|\s)['’]?([12]\d)(?=\s|$)/.exec(rest.replace(/(?:^|\s)(?:q|question)\s*\d+/i, ' '))?.[1] : undefined);
  if (!y) return [];
  const year = y.length === 2 ? `20${y}` : y;
  const all = ix.papers.filter((p) => found.some((x) => x.u.code === p[1]) && p[2].includes(`_${year}_`) && (!month || p[3].startsWith(month)));
  // the second paper of a series only if it was asked for
  const second = /(?:^|\s|\()a\)?(?=\s|$)/i.test(rest), main = all.filter((p) => /_a$/.test(p[2]) === second);
  return main.length ? main : all;
}
const paperHref = (p: SearchIndex['papers'][number]) => `/papers/${p[0]}/${p[2]}/`;

async function openPdf(slug: string, which: 'qp' | 'ms') {
  const f = await getPaper(slug.toUpperCase());
  const url = f.source[which];
  if (!url) throw new Error('Pearson hasn’t published this mark scheme yet.');
  location.assign(url);
}
/** What else a paper can do. */
export function paperMore(slug: string, href: string): CmdAction[] {
  return [
    { title: 'Question paper PDF', sub: 'The original, from where it was shared', run: () => openPdf(slug, 'qp') },
    { title: 'Mark scheme PDF', sub: 'The original, from where it was shared', run: () => openPdf(slug, 'ms') },
    { title: 'Ask Kernel about this paper', run: () => askKernel(`Tell me about ${slug.toUpperCase()}: what's in it, how the marks are split, and what to start with.`) },
    { title: 'Open in a new tab', href, newTab: true },
  ];
}

function question(ix: SearchIndex, text: string, here?: string): CmdItem[] {
  const n = asked(text), pdf = /\b(?:ms|mark\s*scheme|qp|pdf)\b/i.exec(text)?.[0];
  if (!n && !pdf) return [];
  return readPapers(ix, text, here).slice(0, 4).map((p) => {
    const name = `${p[1]} ${p[3]}`, href = paperHref(p);
    if (n > p[4]) return { id: `pq-${p[2]}`, title: `${name} has ${p[4]} questions`, sub: `There is no question ${n}. Open the paper`, tag: 'Paper', keywords: '', href, more: () => paperMore(p[2], href) };
    if (n) return { id: `pq-${p[2]}-${n}`, title: `${name}, question ${n}`, sub: 'As printed, with its mark scheme', tag: 'Question', keywords: '', href: `${href}#q${n}`, more: () => paperMore(p[2], `${href}#q${n}`) };
    const which = /^(?:qp|pdf)$/i.test(pdf!) ? 'qp' as const : 'ms' as const;
    return { id: `pdf-${which}-${p[2]}`, title: `${name}: ${which === 'qp' ? 'question paper' : 'mark scheme'} PDF`, sub: 'The original, from where it was shared', tag: 'PDF', keywords: '', run: () => openPdf(p[2], which) };
  });
}

/* ---------- the rest ---------- */

export const askKernel = (text: string) => { setTimeout(() => dispatchEvent(new CustomEvent('arsenal-kernel-ask', { detail: text })), 0); };
export const kernelRow = (text: string, boost = 0): CmdItem =>
  ({ id: 'ask-kernel', title: `Ask Kernel: “${text}”`, sub: 'The AI helper, in a new chat', tag: 'AI', keywords: '', boost, run: () => askKernel(text) });

function timer(text: string): CmdItem[] {
  const now = timerState();
  const t = readTime(text) ?? (/^\s*\d+(?:\.\d+)?\s*$/.test(text) ? { min: Number(text), rest: '' } : null);
  const running: CmdItem[] = now.state === 'off' ? [] : [
    ...(now.state === 'done' ? [] : [{ id: 'timer-pause', title: now.state === 'paused' ? 'Carry on with the timer' : 'Pause the timer', sub: `${now.left} left`, tag: 'Timer', keywords: '', run: pauseTimer }]),
    { id: 'timer-stop', title: 'Stop the timer', sub: 'And take it off the page', tag: 'Timer', keywords: '', run: stopTimer },
  ];
  if (/\b(?:stop|cancel|end|clear|close)\b/i.test(text)) return running.length ? running.slice().reverse() : [{ id: 'timer-none', title: 'No timer is running', sub: 'Start one', tag: 'Timer', keywords: '', fill: 'timer ' }];
  if (t && t.min > 0 && t.min <= 600) return [{ id: 'timer-go', title: `Start a timer: ${hm(t.min) === '0 min' || t.min % 1 ? clock(t.min * 60_000) : hm(t.min)}`, sub: 'It stays in the corner as you move around the site', tag: 'Timer', keywords: '', run: () => startTimer(t.min * 60_000) }, ...running];
  return [...running, ...[25, 45, 60, 90].map((m) => ({ id: `timer-${m}`, title: `Timer: ${hm(m)}`, sub: 'Or type any time, like “timer 12 min”', tag: 'Timer', keywords: '', run: () => startTimer(m * 60_000) }))];
}

function random(ix: SearchIndex, text: string, here?: string): CmdItem[] {
  const { found, subject } = readUnit(text, here);
  const from = ix.papers.filter((p) => (found.length ? found.some((x) => x.u.code === p[1]) : !(subject ?? here) || p[0] === (subject ?? here)));
  if (!from.length) return [];
  const p = from[Math.floor(Math.random() * from.length)];
  return [{ id: 'random', title: `Surprise me: a random ${found.length === 1 ? unitName(found[0]) : bySubject(subject ?? here)?.name ?? 'past'} paper`, sub: `One of ${from.length}`, tag: 'Paper', keywords: '', href: paperHref(p) }];
}

/** A unit on its own ("unit 4", "wch14", "maths p3 papers"): its papers, and the two things to do with it. */
function unit(ix: SearchIndex, text: string, here?: string): CmdItem[] {
  const { found, rest } = readUnit(text, here);
  if (!found.length || words(rest).length) return [];
  const [one] = found, row = ix.units.find((u) => u[0] === one.u.code);
  const papers = found.map((x) => ({ id: `unit-${x.u.code}`, title: `${unitName(x)} papers`, sub: `${x.u.title} · ${ix.papers.filter((p) => p[1] === x.u.code).length} papers`, tag: 'Unit', subject: x.s.id, keywords: '', href: `/papers/${x.s.id}/#${x.u.code}` }));
  return found.length > 1 ? papers : [...papers, ...(row ? mock(ix, one.u.code) : []), ...(row && row[3] ? quiz(ix, one.u.code) : [])];
}

/** What typed words mean as a command, best first. `only`: nothing else needs searching for. */
export function commands(q: string, ix: SearchIndex | null, here?: string): { items: CmdItem[]; only?: boolean } {
  let m = /^(ask(?:\s+kernel)?|kernel|ai)[\s,:]+(.{2,})$/i.exec(q);
  // "kernel settings" and "kernel hint only" are things to open or switch, not questions
  if (m && (/^ask/i.test(m[1]) || !/^(?:chat|setting|hint|full|step|mark)/i.test(m[2]))) return { items: [kernelRow(m[2].trim())], only: /^ask/i.test(q) };
  m = /^(?:(?:set|start|stop|pause|cancel|resume)\s+)?(?:an?\s+|the\s+|my\s+)?(?:timer|countdown|stopwatch)\b\s*(?:for|of)?(.*)$/i.exec(q) ?? /^(.*\S)\s+timer$/i.exec(q);
  if (m && (!m[1].trim() || readTime(m[1]) || /^\s*[\d.]+\s*$/.test(m[1]))) return { items: timer(/^(?:stop|cancel)/i.test(q) ? 'stop' : m[1]), only: true };
  const n = /^(?:go\s*to\s+)?(?:q|question)\s*(\d{1,2})$/i.exec(q);
  if (n && questionNumbers().includes(Number(n[1]))) return { items: [{ id: 'goto-q', title: `Go to question ${n[1]}`, sub: 'On this page', tag: 'This page', keywords: '', run: () => goToQuestion(Number(n[1])) }] };
  if (!ix) return { items: [] };
  m = /^(?:(?:make|start|give|do|create)\s+(?:me\s+)?)?(?:an?\s+)?(?:(\d+\s*min(?:ute)?s?|quick|short|half|full)\s+)?(?:mock|practice\s+(?=paper|exam))(?:\s*(?:paper|exam))?\b(.*)$/i.exec(q);
  if (m) return { items: mock(ix, `${m[1] ?? ''} ${m[2]}`, here) };
  m = /^(?:(?:start|give|do)\s+(?:me\s+)?)?(?:an?\s+)?(?:quiz|mcqs?)(?:\s+me)?\b(.*)$/i.exec(q);
  if (m) return { items: quiz(ix, m[1], here) };
  m = /^(?:random|surprise(?:\s+me)?)\b(.*)$/i.exec(q);
  if (m) return { items: random(ix, m[1], here) };
  const t = /\d/.test(q) ? readTime(q) : null;
  return { items: [...question(ix, q, here), ...unit(ix, q, here), ...(t && !t.rest.trim() && t.min >= 1 ? timer(q).slice(0, 1) : [])] };
}
