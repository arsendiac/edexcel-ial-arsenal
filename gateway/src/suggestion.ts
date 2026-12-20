/* Turns what the form sent into the post for the queue. It runs the form's own code (src/lib/), so the gateway and the
   site can't disagree about what's allowed, and the post is the same one a student with a GitHub account would make.
   pipeline/contribute.py still checks every fact against the registry later. */
import { CONTRIBUTIONS, contributionPost, type ContributionKind } from '../../src/lib/contribute.ts';
import { makeCorrectionDraft } from '../../src/lib/correctionDraft.ts';
import { makeSuggestionDraft, type RecallQuestion } from '../../src/lib/suggestionDraft.ts';

/** Something the student can fix. Its message is shown to them. */
export class Invalid extends Error {}

export interface Suggestion { kind: ContributionKind; receipt: string; token: string; fields: Record<string, string>; questions: RecallQuestion[] }

const RECEIPT = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
// Invisible characters and text-direction overrides, which can make a post read differently from what it says.
const INVISIBLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/;
// Markup GitHub would hide or fold away, so a maintainer might approve something they never saw.
// Kept narrow: "x<a and y>b" is ordinary maths.
const HIDING = /<!--|<\/?(details|summary|picture|img)\b|<a\s+href/i;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function text(value: unknown): string {
  if (typeof value !== 'string') throw new Invalid('Something in the form is missing. Reload the page and try again.');
  if (INVISIBLE.test(value)) throw new Invalid('There are hidden characters in one of your answers. Try typing it instead of pasting it.');
  if (HIDING.test(value)) throw new Invalid('Please take the HTML code out of your answers.');
  return value;
}

/** Checks the shape of a request before anything is trusted or looked up. */
export function readSuggestion(data: unknown): Suggestion {
  const bad = () => new Invalid('Something in the form is missing. Reload the page and try again.');
  if (!isObject(data) || !isObject(data.fields)) throw bad();
  const kind = CONTRIBUTIONS.find((c) => c.kind === data.kind)?.kind;
  const { receipt, token, questions = [] } = data;
  if (!kind || typeof receipt !== 'string' || !RECEIPT.test(receipt) || typeof token !== 'string' || !token || token.length > 2048) throw bad();
  if (!Array.isArray(questions) || questions.length > 10 || Object.keys(data.fields).length > 30) throw bad();
  return {
    kind, receipt, token,
    fields: Object.fromEntries(Object.entries(data.fields).map(([k, v]) => [k, text(v)])),
    questions: questions.map((q) => {
      if (!isObject(q) || !Array.isArray(q.options) || q.options.length > 5) throw bad();
      return { kind: text(q.kind), q: text(q.q), answer: text(q.answer), options: q.options.map(text), correct: Number(q.correct), why: text(q.why) };
    }),
  };
}

export const receiptLine = (receipt: string) => `<!-- arsenal-submission: ${receipt} -->`;
const POST = /^<!-- arsenal-form: [a-z-]+ -->\r?\n(<!-- arsenal-submission: [0-9a-f-]{36} -->)\r?\n/;
/** The receipt line of a post the gateway made, or undefined for anything else in the queue. */
export const receiptIn = (body: string | null) => POST.exec(body ?? '')?.[1];

export function writePost({ kind, receipt, fields, questions }: Suggestion) {
  if (fields.credit === 'My GitHub username') throw new Invalid("Choose another credit option: we can't check a GitHub username without you signing in.");
  let draft;
  try {
    const f = (name: string) => fields[name] ?? '';
    draft = kind === 'correction'
      ? makeCorrectionDraft({ paper: f('paper'), part: f('part'), what: f('what'), answer: f('answer'), topics: f('topics'), details: f('details'), credit: f('credit'), name: f('name') })
      : makeSuggestionDraft(kind, fields, questions);
  } catch (error) {
    throw new Invalid(error instanceof Error ? error.message : 'Check your answers.');
  }
  // The form's marker has to stay the first line: the public repo's workflow reads the kind from it.
  const [marker, ...rest] = contributionPost(kind, draft).body.split('\n');
  return {
    title: draft.title,
    body: [marker, receiptLine(receipt), ...rest].join('\n'),
    labels: kind === 'feedback' ? ['feedback'] : ['contribution', kind],
  };
}
