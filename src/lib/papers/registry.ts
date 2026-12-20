/* The past-paper registry, read at build time: every registry/<subject>/papers/*.json the pipeline wrote, and each
   subject's topic list. Pages built from it are fully static; the question images come from the data repo
   (see crops.ts). */
import type { Paper, PaperNotes, Question, Subject, TopicList, TopicPoint } from './types';
import type { Credit } from '../contribute';

const PAPER_FILES = import.meta.glob<Paper>('/registry/*/papers/*.json', { eager: true, import: 'default' });
const TOPIC_FILES = import.meta.glob<TopicList>('/registry/*/topics.json', { eager: true, import: 'default' });
/* Student-facing reasons for MCQ keys: registry/<subject>/mcq-why/<paper>.json, keyed by part label. */
export type McqWhy = { idea?: string; right: string; wrong: Partial<Record<'A' | 'B' | 'C' | 'D', string>>; by?: Credit };
const WHY_FILES = import.meta.glob<{ paper: string; parts: Record<string, McqWhy> }>('/registry/*/mcq-why/*.json', { eager: true, import: 'default' });
export function mcqWhy(p: Paper, label: string): McqWhy | undefined {
  return WHY_FILES[`/registry/${p.subject}/mcq-why/${p.id}.json`]?.parts[label];
}
/* Community resources (videos, notes…) for spec points: registry/<subject>/resources.json, added from approved
   suggestions by pipeline/contribute.py. `points` holds spec point ids, or a unit code (WPH14) for something that
   covers a whole unit, such as a revision guide: resourcesFor(subject, 'WPH14') finds those. */
export interface Resource {
  id: string; title: string; url: string; type: 'video' | 'lecture' | 'notes' | 'examples' | 'interactive' | 'other';
  creator: string; points: string[]; time?: string; why: string; issue: number; added: string; by?: Credit;
  /** a reviewed PDF whose server allowed embedding at approval time; not a malware guarantee */
  preview?: boolean;
}
const RESOURCE_FILES = import.meta.glob<{ resources: Resource[] }>('/registry/*/resources.json', { eager: true, import: 'default' });
/* A hand edit to resources.json skips pipeline checks. Reject unsafe-looking addresses at build time, too.
   DNS and redirects are checked only by the pipeline's network probe; a syntactically public domain can change. */
for (const [file, { resources }] of Object.entries(RESOURCE_FILES)) {
  for (const r of resources) {
    let ok = false;
    try {
      const u = new URL(r.url);
      const labels = u.hostname.toLowerCase().split('.');
      const last = labels.at(-1) ?? '';
      ok = ['http:', 'https:'].includes(u.protocol) && /^https?:\/\//i.test(r.url) &&
        !u.username && !u.password && !u.port && !/^https?:\/\/[^/?#]*@/i.test(r.url) &&
        r.url.length <= 500 && !/[\s\\\x00-\x1f\x7f-\x9f]/u.test(r.url) &&
        u.hostname.length <= 253 && labels.length >= 2 && /^[a-z][a-z0-9-]*$/i.test(last) &&
        !['localhost','local','internal','lan','home','test','invalid','onion'].includes(last) &&
        labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
    } catch { /* not a full URL */ }
    if (!ok) throw new Error(`${file}: resource ${r.id} has an invalid public HTTP(S) resource URL`);
  }
}
export function resourcesFor(subject: Subject, point?: string): Resource[] {
  const all = RESOURCE_FILES[`/registry/${subject}/resources.json`]?.resources ?? [];
  return point ? all.filter((r) => r.points.includes(point)) : all;
}
/** What each resource type is called on the site. */
export const RESOURCE_TYPES: Record<Resource['type'], string> = { video: 'Video', lecture: 'Lecture', notes: 'Notes', examples: 'Worked examples', interactive: 'Interactive', other: 'Resource' };
/** A resource's start time ('2:15', '1:02:15') in seconds, or 0. */
export const resourceStart = (r: Resource) => (r.time ? r.time.split(':').reduce((n, x) => n * 60 + Number(x), 0) : 0);
/** A resource's link, opening a video at its start time where the site knows how (YouTube). */
export function resourceHref(r: Resource): string {
  if (!r.time || !youtubeId(r.url)) return r.url;
  try { const u = new URL(r.url); u.searchParams.set('t', `${resourceStart(r)}s`); return u.toString(); } catch { return r.url; }
}
/** The video id of a YouTube link (watch, youtu.be, shorts, embed, live), or undefined. Playlists aren't embedded. */
export function youtubeId(url: string): string | undefined {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^(www\.|m\.)/, '');
    const id = host === 'youtu.be' ? u.pathname.slice(1)
      : host === 'youtube.com' || host === 'youtube-nocookie.com'
        ? (u.pathname === '/watch' ? u.searchParams.get('v') : /^\/(shorts|embed|live)\/([^/]+)/.exec(u.pathname)?.[2])
        : undefined;
    return id && /^[\w-]{11}$/.test(id) ? id : undefined;
  } catch { return undefined; }
}
/** Where a resource can be previewed in a frame on the page, or undefined. A Google Drive file always can, through
    Drive's own viewer (which works on phones too); a HTTPS PDF only if its site allowed it when approved. */
export function previewOf(r: Resource): { src: string; drive: boolean } | undefined {
  try {
    const u = new URL(r.url);
    const drive = u.hostname === 'drive.google.com' && /^\/file\/d\/([\w-]+)/.exec(u.pathname)?.[1];
    if (drive) return { src: `https://drive.google.com/file/d/${drive}/preview`, drive: true };
    if (r.preview && u.protocol === 'https:' && /\.pdf$/i.test(u.pathname)) return { src: r.url, drive: false };
  } catch { /* not a URL: no preview */ }
  return undefined;
}
/** The site a link is on, for "on example.com": 'youtube.com', 'savemyexams.com'. */
export const siteOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
/* Recall questions students wrote for a resource (registry/<subject>/recall.json, keyed by resource id), to check
   what they took away from it. A flashcard has an answer to reveal; an mcq's `answer` is its right option's index. */
export type RecallItem = { id: string; q: string; why?: string; issue: number; by?: Credit }
  & ({ kind: 'card'; a: string } | { kind: 'mcq'; options: string[]; answer: number });
const RECALL_FILES = import.meta.glob<{ resources: Record<string, RecallItem[]> }>('/registry/*/recall.json', { eager: true, import: 'default' });
export function recallFor(subject: Subject, resource: string): RecallItem[] {
  return RECALL_FILES[`/registry/${subject}/recall.json`]?.resources[resource] ?? [];
}
/* Everyone credited for an approved suggestion: registry/contributors.json. */
const CONTRIB_FILES = import.meta.glob<{ contributions: (Credit & { issue: number; kind: string; at: string })[] }>('/registry/contributors.json', { eager: true, import: 'default' });
export function contributors() {
  return Object.values(CONTRIB_FILES)[0]?.contributions ?? [];
}
const NOTE_FILES = import.meta.glob<Record<string, PaperNotes>>('/registry/*/notes.json', { eager: true, import: 'default' });

const MONTHS: Record<string, string> = { '01': 'January', '06': 'June', '10': 'October' };
const SHORT_MONTHS: Record<string, string> = { '01': 'Jan', '06': 'Jun', '10': 'Oct' };

/** Every paper of a subject, oldest first; a series' A paper right after its main one. */
export function papersFor(subject: Subject): Paper[] {
  return Object.values(PAPER_FILES)
    .filter((p) => p.subject === subject)
    .sort((a, b) => a.series.localeCompare(b.series) || a.unit.localeCompare(b.unit)
      || (a.variant ?? '').localeCompare(b.variant ?? ''));
}

export function papersForUnit(subject: Subject, unit: string): Paper[] {
  return papersFor(subject).filter((p) => p.unit === unit);
}

/** Has Pearson's mark scheme for this paper been published (and added)? New papers go out without one. */
export function hasMarkScheme(p: Paper): boolean {
  return !!p.source.ms;
}

/** What a student sees where a mark scheme would be, while it isn't out yet. */
export const NO_MS_YET = "Pearson hasn't published this paper's mark scheme yet. We'll add it as soon as it's out.";

/** A question is shown once its crops have been checked, by a person or by the AI reader with no risk found. */
export function isPublished(q: Question): boolean {
  return q.check === 'human' || q.check === 'machine';
}

/** 'June 2026', 'June 2026 (A)' */
export function seriesName(p: Paper, short = false): string {
  const [year, month] = p.series.split('-');
  const name = `${(short ? SHORT_MONTHS : MONTHS)[month] ?? month} ${year}`;
  return p.variant ? `${name} (${p.variant})` : name;
}

/** URL slug of a paper page: lower-case id, e.g. wph14_2026_06_a */
export function paperSlug(p: Paper): string {
  return p.id.toLowerCase();
}

/** Tag id → topic point, for chips. */
export function topicIndex(subject: Subject): Map<string, TopicPoint> {
  const list = Object.values(TOPIC_FILES).find((t) => t.subject === subject);
  const out = new Map<string, TopicPoint>();
  for (const u of list?.units ?? []) for (const g of u.groups) for (const p of g.points) out.set(p.id, p);
  return out;
}

/** Source PDF links can carry raw spaces (PaperLords file names); make them valid URLs. */
export function safeUrl(url: string): string {
  return encodeURI(decodeURI(url));
}

/** The subject's topic list (units → groups → points), or undefined if it has none yet. */
export function topicList(subject: Subject): TopicList | undefined {
  return Object.values(TOPIC_FILES).find((t) => t.subject === subject);
}

/** One tagged part, with what's needed to show it on its own: its paper, its question, and the part. */
export interface TaggedPart {
  paper: Paper;
  question: Question;
  part: Question['parts'][number];
  /** the part's position in its question (its lead-in is shown only when it differs from the part before) */
  index: number;
}

/** Every published part tagged with each topic id, newest paper first. */
export function partsByTopic(subject: Subject): Map<string, TaggedPart[]> {
  const out = new Map<string, TaggedPart[]>();
  for (const paper of [...papersFor(subject)].reverse()) {
    for (const question of paper.questions) {
      if (!isPublished(question)) continue;
      question.parts.forEach((part, index) => {
        for (const t of part.topics) {
          if (!out.has(t)) out.set(t, []);
          out.get(t)!.push({ paper, question, part, index });
        }
      });
    }
  }
  return out;
}

/** Notes for students on a paper (registry/<subject>/notes.json): where Pearson's own papers disagree, or
    something is missing. Shown with a '!'. */
export function notesFor(p: Paper): PaperNotes {
  return NOTE_FILES[`/registry/${p.subject}/notes.json`]?.[p.id] ?? {};
}

export function questionNote(p: Paper, q: Question): string | undefined {
  return notesFor(p).questions?.[String(q.number)];
}

let withMcqs: Set<string> | undefined;
/** Units whose papers have multiple-choice questions (no Maths or practical paper does). */
export function mcqUnits(): Set<string> {
  return withMcqs ??= new Set(Object.values(PAPER_FILES).filter((p) => p.questions.some((q) => q.parts.some((x) => x.kind === 'mcq'))).map((p) => p.unit));
}
