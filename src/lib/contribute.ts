/* Community contributions: one route for every Suggest button. A button's link points at the Contribute page with
   what it already knows (?do=correction&paper=…&part=…). A normal click opens the form on the page the student is on
   (ContributionDialog.astro, in both layouts); opening the link in a new tab opens the same form on the Contribute
   page. The last step is an ordinary GitHub post that's already written, so no one has to fill in a form on GitHub.
   The bot and the maintainers take it from there: see /contribute/ and CONTRIBUTING.md. No server of ours is involved. */

export const REPO = 'https://github.com/TheCodeHeist/edexcel-ial-arsenal';
export const SITE = 'https://ial-arsenal.thecodeheist.is-a.dev';

export const isContributionProduction = (origin: string) =>
  origin === SITE || origin === 'https://edexcel-ial-arsenal.vercel.app';

export type ContributionKind = 'correction' | 'mcq-explanation' | 'resource' | 'recall' | 'feedback';

/** The choices, in the order and words students see everywhere: the Contribute page's cards and the form's own list. */
export const CONTRIBUTIONS: { kind: ContributionKind; label: string; hint: string }[] = [
  { kind: 'correction', label: 'Fix a mistake', hint: "A wrong MCQ answer, wrong topic tags, a cut-off picture, or a mark scheme that doesn't match." },
  { kind: 'mcq-explanation', label: 'Explain an MCQ', hint: 'Why the answer is right and why each wrong option is wrong, in plain words.' },
  { kind: 'resource', label: 'Share a video or notes', hint: 'A link to a video, lecture, notes or worked examples that explain a topic well.' },
  { kind: 'recall', label: 'Write recall questions', hint: 'A few quick questions to go with a video or notes already on the site.' },
  { kind: 'feedback', label: 'Idea or problem', hint: "Something broken or confusing, or something you'd like the site to do." },
];

export function suggestUrl(kind: ContributionKind, fields: Record<string, string | undefined> = {}): string {
  const q = new URLSearchParams({ do: kind });
  for (const [k, v] of Object.entries(fields)) if (v) q.set(k, v);
  return `/contribute/?${q}`;
}

/** Reads a suggestUrl() link back, on either layout's Contribute page. Anything else is null. */
export function readSuggestUrl(href: string, origin: string): { kind: ContributionKind; context: Record<string, string> } | null {
  let url: URL;
  try { url = new URL(href, origin); } catch { return null; }
  if (url.origin !== origin || !/^\/(next\/)?contribute\/?$/.test(url.pathname)) return null;
  const { do: kind, ...context } = Object.fromEntries(url.searchParams);
  const known = CONTRIBUTIONS.find((c) => c.kind === kind);
  return known ? { kind: known.kind, context } : null;
}

/** What a student sends: the post's title and its answers, as [field label, value]. The labels are the ones
 *  pipeline/contribute.py reads (FIELDS). */
export interface ContributionDraft { title: string; fields: [label: string, value: string][] }

/** A problem with one answer: the form shows it beside that field (its `name`), or beside the numbered question. */
export interface DraftProblem extends Error { field?: string; question?: number }

/* Someone who isn't signed in is sent to GitHub's sign-in page with this whole link inside its address. Above about
   6,700 characters that page fails or forgets the post (measured 2026-12-17), so longer posts are copied instead. */
const LONGEST_SIGN_IN = 6400;

/** The finished GitHub post for a draft. The first line is hidden on GitHub and tells the bot which kind it is
 *  (form_kind in pipeline/contribution_guard.py); the rest is the `### Label` sections contribute.py reads. */
export function contributionPost(kind: ContributionKind, draft: ContributionDraft) {
  const marker = `<!-- arsenal-form: ${kind} -->`;
  // a line of the student's own that starts with ### would read as the start of another answer
  const safe = (v: string) => v.replace(/\r\n?/g, '\n').replace(/^(\s*)(#{1,6}\s)/gm, '$1\\$2');
  const body = [marker, ...draft.fields.map(([label, value]) => `### ${label}\n\n${safe(value) || '_No response_'}`)].join('\n\n') + '\n';
  const link = (text: string) => `${REPO}/issues/new?${new URLSearchParams({ title: draft.title, body: text })}`;
  const full = link(body);
  const long = `https://github.com/login?return_to=${encodeURIComponent(full)}`.length > LONGEST_SIGN_IN;
  return { body, long, url: long ? link(`${marker}\n\nDelete this line and paste your suggestion here.\n`) : full };
}

/** A real paper id (not a mock's key), e.g. WPH11_2019_01 or WPH14_2025_10_A. */
export const isPaperId = (id: string) => /^W[A-Z]{2}\d{2}_\d{4}_\d{2}(_[A-Z])?$/.test(id);

export const subjectOfPaper = (id: string) =>
  (id.startsWith('WPH') ? 'physics' : id.startsWith('WCH') ? 'chemistry' : id.startsWith('WBI') ? 'biology' : 'maths');

export const paperPage = (id: string, q?: number | string) =>
  `${SITE}/papers/${subjectOfPaper(id)}/${id.toLowerCase()}/${q !== undefined ? `#q${q}` : ''}`;

export function fixUrl(paper: string, label: string) {
  return suggestUrl('correction', { paper, part: label });
}

export function explainUrl(paper: string, label: string) {
  return suggestUrl('mcq-explanation', { paper, part: label });
}

export function resourceUrl(subject: string, point: string) {
  return suggestUrl('resource', { subject: subject[0].toUpperCase() + subject.slice(1), points: point });
}

export function recallUrl(resource: string) {
  return suggestUrl('recall', { resource });
}

/** Who to thank for something a contributor added: {name, github?} as written by pipeline/contribute.py. */
export interface Credit { name: string; github?: string }
