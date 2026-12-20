/* Solving a past paper on its page: the "Solve" switch, the student's answers, and their marks. One shared store
   for every island on the page (each part's answer area, the top switch, the bottom marking bar).

   Answers are kept per paper in this browser only (IndexedDB, see answerDb.ts; older answers in localStorage are
   moved over on first load); nothing leaves it except what the student sends to their own AI when they ask Kernel
   to mark, or a copy they save themselves (exportAnswers) to carry to another device. Each part's answer area registers
   itself here, so the bottom bar can mark the whole paper without the page passing every part to it twice. */
import { SvelteMap } from 'svelte/reactivity';
import type { PartKind } from './types';
import type { KContext } from '../kernel/store.svelte';
import type { BgCrop, Ink } from './ink';
import { store } from '../util';
import { dbDel, dbGet, dbSet, keepStorage } from './answerDb';

export type Letter = 'A' | 'B' | 'C' | 'D';
export type AnswerMode = 'type' | 'write';

export interface Result {
  got: number;
  max: number;
  by: 'auto' | 'kernel' | 'self';   // the MCQ key, Kernel, or the student with the mark scheme
  feedback?: string;                // Kernel's, Markdown with LaTeX
  rev: number;                      // the answer's revision it marked; an edit since makes it stale
  noMs?: boolean;                   // marked without an official mark scheme (Kernel's own working)
  at: number;
}

export interface Answer {
  pick?: Letter;
  text?: string;
  ink?: Ink;
  photos?: string[];                // photos of working done on paper, as JPEG data URLs (photo.ts)
  mode?: AnswerMode;
  rev: number;                      // bumped on every edit
  result?: Result;
}

/** What a part's answer area tells the store about itself. */
export interface PartInfo {
  key: string;          // where its answer is kept: the label on a paper page ('13(b)(ii)'), paper and label in a
                        // mock, where two questions from different papers can share a label
  label: string;        // the part's label as printed, which Kernel is told
  q: string;            // which question it belongs to: parts of one question are marked in one request
  order: number;        // position on the page, for marking in order
  kind: PartKind;
  marks: number;
  answer?: Letter;      // MCQ key
  ctx: KContext;        // the question's crops and mark scheme, as Kernel sees them
  over: BgCrop[];       // the crops a student can write on (the part's lead-in and the part itself)
}

const KEY = (paper: string) => `solve-${paper}`;

/* Ink is big (every point of every stroke) and only ever replaced whole, never changed in place, so it is kept out of
   Svelte's deep proxies: Svelte leaves alone an object whose prototype isn't the plain one. Without this, a long pad
   made every save and every read walk thousands of proxied numbers. */
const RAW: object = Object.create(Object.prototype);
export const rawInk = (ink: Ink): Ink => (Object.getPrototypeOf(ink) === RAW ? ink : Object.setPrototypeOf(ink, RAW));
function rawAll(answers: Record<string, Answer>) {
  for (const a of Object.values(answers)) if (a && typeof a === 'object' && a.ink && typeof a.ink === 'object') rawInk(a.ink);
  return answers;
}
/** The answers as plain data, for storing: everything copied out of the proxies except the ink, which already is. */
function plain(all: Record<string, Answer>): Record<string, Answer> {
  const out: Record<string, Answer> = {};
  for (const [k, a] of Object.entries(all)) {
    const { ink, ...rest } = a;
    out[k] = { ...$state.snapshot(rest), ...(ink ? { ink } : {}) } as Answer;
  }
  return out;
}

export const solve = $state({
  on: false,
  paper: '',
  loaded: false,                            // this paper's saved answers have been read (IndexedDB is async)
  answers: {} as Record<string, Answer>,
  busy: {} as Record<string, 'prep' | 'read' | 'write'>,   // parts Kernel is marking now, and how far it's got
  errors: {} as Record<string, string>,     // the last marking error, by part
  saveError: false,                         // the browser refused to store more (quota)
  marking: null as null | { done: number; total: number; stop: () => void },
  online: true,                             // the browser thinks it is online
  queued: {} as Record<string, true>,       // parts to mark once back online (asked for while offline)
});

export const parts = new SvelteMap<string, PartInfo>();

let ready = false;
/* The Solve switch is remembered for papers and for mocks apart: choosing to answer a mock on the page shouldn't put
   answer boxes on every paper opened afterwards. Until a mock has its own choice it follows the papers'. */
let mock = false;
const savedOn = () => (store.get<boolean | null>(mock ? 'solve-mock-on' : 'solve-on', null) ?? store.get<boolean>('solve-on', false)) === true;
const MOCKS_KEPT = 10;

/** Load a paper's answers (or a mock's: its key starts 'mock-'). Called by every island; the first call wires up
    the page. A mock page calls it again with another key when it makes new questions: the old answers are saved
    first. Only the last few mocks' answers are kept, so they don't fill the browser's storage. */
export function initSolve(paper: string) {
  if (ready && solve.paper === paper) return;
  if (ready) flush();
  if (!ready) {
    ready = true;
    mock = paper.startsWith('mock-');
    solve.on = savedOn();
    // pagehide is the last chance on desktop; iOS often skips it, but always fires visibilitychange first
    addEventListener('pagehide', () => flush());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
    // another tab of the same paper saved: take its answers unless we have unsaved edits of our own
    try {
      channel = new BroadcastChannel('arsenal-solve');
      channel.onmessage = (e) => { if (e.data === solve.paper && !timer) void load(solve.paper); };
    } catch { /* old browser: tabs don't sync */ }
    document.documentElement.toggleAttribute('data-solving', solve.on);
    solve.online = navigator.onLine !== false;
    addEventListener('offline', () => { solve.online = false; });
    addEventListener('online', () => { solve.online = true; for (const f of onlineHooks) f(); });
  }
  solve.paper = paper;
  solve.queued = {};
  solve.answers = {};
  solve.loaded = false;
  solve.busy = {};
  solve.errors = {};
  void load(paper);
  if (paper.startsWith('mock-')) {
    const recent = store.get<string[]>('solve-mocks', []).filter((k) => k !== paper);
    recent.unshift(paper);
    for (const old of recent.splice(MOCKS_KEPT)) void dbDel(KEY(old));
    store.set('solve-mocks', recent);
  }
}

let channel: BroadcastChannel | null = null;
const onlineHooks: (() => void)[] = [];
/** Run when the connection comes back (the marker uses it to mark what was queued). */
export const whenOnline = (f: () => void) => { if (!onlineHooks.includes(f)) onlineHooks.push(f); };

async function load(paper: string) {
  let saved = await dbGet<Record<string, Answer>>(KEY(paper));
  // answers saved before IndexedDB: move them over (and out of localStorage, which is small)
  const legacy = store.get<Record<string, Answer> | null>(KEY(paper), null);
  if (!saved && legacy && typeof legacy === 'object') {
    saved = legacy;
    try { await dbSet(KEY(paper), legacy); localStorage.removeItem('arsenal-' + KEY(paper)); } catch { /* keep it where it is */ }
  }
  if (solve.paper !== paper) return;      // the page moved on to another mock meanwhile
  solve.answers = saved && typeof saved === 'object' ? rawAll(saved) : {};
  solve.loaded = true;
}

/** The Solve switch as last left, for a page that shows it before any answers load (the mock setup). */
export function readSolveOn() {
  mock = true;
  if (!ready) solve.on = savedOn();
}

export function setSolveOn(on: boolean) {
  solve.on = on;
  store.set(mock ? 'solve-mock-on' : 'solve-on', on);
  document.documentElement.toggleAttribute('data-solving', on);
}

let timer: ReturnType<typeof setTimeout> | null = null;
function flush() {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!solve.paper || !solve.loaded) return;
  // taken now, synchronously: the write itself finishes later, maybe after the page has moved to another mock
  const paper = solve.paper, answers = plain(solve.answers);
  const write = Object.keys(answers).length ? dbSet(KEY(paper), answers) : dbDel(KEY(paper));
  write.then(() => { solve.saveError = false; channel?.postMessage(paper); }, () => { solve.saveError = true; });
}
export function save(now = false) {
  if (timer) clearTimeout(timer);
  timer = null;
  if (now) flush(); else timer = setTimeout(flush, 500);
}

/** The answer for a part, created on first use (the reactive copy, so edits show everywhere). */
export function answerFor(key: string): Answer {
  return (solve.answers[key] ??= { rev: 0 });
}

/** Record an edit: bumps the revision (so a mark for the old answer shows as out of date) and saves. */
export function edited(key: string, change: (a: Answer) => void) {
  const a = answerFor(key);
  change(a);
  a.rev++;
  save();
  void keepStorage();
}

export function setResult(key: string, r: Omit<Result, 'rev' | 'at'>, rev?: number) {
  const a = answerFor(key);
  a.result = { ...r, rev: rev ?? a.rev, at: Date.now() };
  save();
}

export function clearAnswers() {
  solve.answers = {};
  solve.errors = {};
  save(true);
}

/** Has the student written anything for this part? */
export function answered(a: Answer | undefined, kind: PartKind): boolean {
  if (!a) return false;
  if (kind === 'mcq') return !!a.pick;
  return !!(a.text?.trim() || a.ink?.strokes.length || a.photos?.length);
}

export const stale = (a: Answer | undefined) => !!a?.result && a.result.rev !== a.rev;

/** Totals for the bar: parts answered, and marks scored out of the marks of the parts that have a current mark. */
export function totals() {
  let answeredN = 0, got = 0, max = 0, marked = 0;
  for (const p of parts.values()) {
    const a = solve.answers[p.key];
    if (answered(a, p.kind)) answeredN++;
    if (a?.result && !stale(a)) { got += a.result.got; max += a.result.max; marked++; }
  }
  return { answered: answeredN, parts: parts.size, got, max, marked };
}

/* ---------- a copy to carry: another device, or a backup ---------- */

interface Copy { app: 'ial-arsenal'; v: 1; paper: string; title: string; href: string; at: number; answers: Record<string, Answer> }

/** Why a copy couldn't load, and the page it belongs to (a mock's link makes the same questions again). */
export class CopyError extends Error { constructor(m: string, public href?: string) { super(m); } }

/** This paper's answers as a file the student keeps (or shares to their other device). */
export function exportAnswers(title: string): File {
  const copy: Copy = { app: 'ial-arsenal', v: 1, paper: solve.paper, title, href: location.href, at: Date.now(), answers: plain(solve.answers) };
  const name = `answers-${title.replace(/[^\w.-]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || solve.paper}.json`;
  return new File([JSON.stringify(copy)], name, { type: 'application/json' });
}

/** Reads a saved copy. Answers in it replace this browser's answers to the same parts; other parts are kept.
    Returns how many parts it brought, or throws a message for the student. */
export async function importAnswers(file: File, confirmReplace: (n: number) => boolean): Promise<number> {
  let copy: Partial<Copy>;
  const bad = "That file isn't a saved copy of answers.";
  try { copy = JSON.parse(await file.text()); } catch { throw new CopyError(bad); }
  if (copy?.app !== 'ial-arsenal' || !copy.answers || typeof copy.answers !== 'object') throw new CopyError(bad);
  if (copy.paper !== solve.paper) {
    let href: string | undefined;
    try { const u = new URL(String(copy.href)); if (u.origin === location.origin) href = u.pathname + u.search; } catch { /* no link */ }
    throw new CopyError(`That copy is for ${copy.paper?.startsWith('mock-') ? 'a different mock' : copy.title || 'another paper'}.${href ? ' Open it, then load the copy there:' : ''}`, href);
  }
  const incoming = Object.entries(copy.answers).filter(([, a]) => a && typeof a === 'object' && typeof a.rev === 'number');
  const clash = incoming.filter(([k]) => answered(solve.answers[k], parts.get(k)?.kind ?? 'short')).length;
  if (clash && !confirmReplace(clash)) return 0;
  // a new object, so every pad remounts with the ink it now holds
  solve.answers = rawAll({ ...plain(solve.answers), ...Object.fromEntries(incoming) });
  save(true);
  return incoming.length;
}

/* ---------- the pen: one set of choices for every pad on the page, remembered ---------- */

export type PadTool = 'pen' | 'hi' | 'line' | 'arrow' | 'rect' | 'ellipse' | 'erase' | 'lasso';
interface InkPrefs { tool: PadTool; color: number; hi: number; size: number; width: number; eraserW: number; penOnly: boolean; penSeen: boolean; penTipShut: boolean; eraser: 'area' | 'stroke'; bar: BarSide }
/** Where the pad's toolbar sits: above the sheet (as it always did), below it, or down either side. */
export type BarSide = 'top' | 'bottom' | 'left' | 'right';
/** width / eraserW: the pen's thickness and the eraser's radius in pad units (the sliders); size: the old three-step choice, kept for saved prefs. */
const PREFS_DEFAULT: InkPrefs = { tool: 'pen', color: 0, hi: 0, size: 1, width: 2.5, eraserW: 18, penOnly: false, penSeen: false, penTipShut: false, eraser: 'area', bar: 'top' };
export const inkPrefs = $state<InkPrefs>({ ...PREFS_DEFAULT });
let prefsLoaded = false;
export function loadInkPrefs() {
  if (prefsLoaded) return;
  prefsLoaded = true;
  const s = store.get<Partial<InkPrefs>>('ink', {});
  Object.assign(inkPrefs, PREFS_DEFAULT, s && typeof s === 'object' ? s : {});
}
export function setInkPrefs(patch: Partial<InkPrefs>) {
  Object.assign(inkPrefs, patch);
  store.set('ink', { ...inkPrefs });
}
