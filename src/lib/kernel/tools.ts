/* Kernel's tools: what it can do on the site beyond talking. A small, MCP-style registry: each tool has a name, a
   description the model reads, a JSON Schema for its arguments, and a handler that runs in the browser.
   To add one, add an entry to TOOLS; the model is told about it automatically, and CAPABILITIES (shown to the
   model and to students who ask "what can you do?") lists it by its `label`.

   Data comes from static files built with the site (data.ts): /kernel/index.json (every paper, topic, unit, lab and
   resource), /kernel/paper/<id>.json (one paper's questions, their text, and the images Kernel needs to see them), and
   the question bank's own files for searching every question's words. What the student has on screen comes from
   view.ts. Links in those files are Classic ones: pass each through here() before giving it to the model. */

import type { ToolDef, ToolResult } from '../ai';
import type { KContext } from './store.svelte';
import { liveTools, findLiveTool, runLiveTool } from './live';
import { pick, toQuery, newSeed, type MockPool } from '../papers/mock';
import type { Bank, BankText } from '../papers/bank';
import { getIndex, getPaper, getJson, here, questionText, TEXT_WARNING, type Index } from './data';
import { makeQuiz, QUIZ_SIZES, type Quiz } from './quiz';
import { onScreen, openPaper, pageView, wordsInView } from './view';

/** What a tool may do to Kernel and the page. Supplied by the store for each answer. */
export interface ToolHost {
  /** put a question in front of Kernel: it becomes the chat's question, with its images */
  setContext(c: KContext): void;
  /** go to a page on the site once the answer has finished; `then` is work Kernel carries on with once it has loaded */
  navigate(path: string, then?: string): void;
  /** show a quiz in the chat, which the site runs and marks */
  quiz(q: Quiz): void;
  /** a short line shown in the chat, so the student can see what Kernel did */
  note(label: string): void;
  /** the AI is not Kernel but one in the student's browser (webmcp.ts): it can't be sent pictures, and a page opens
      straight after the tool has answered */
  outside?: true;
}

interface Tool extends ToolDef {
  label: string; // what it lets Kernel do, for the capabilities list
  run(args: Record<string, unknown>, host: ToolHost): Promise<ToolResult>;
}

/* ---------- helpers ---------- */

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const words = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9.]+/g, ' ').split(' ').filter((w) => w.length > 1);
/** a query word matches a word in the text: the same, or one a form of the other (quadratic/quadratics, integrate/integration) */
const hit = (q: string, h: string) => h === q || (Math.min(q.length, h.length) >= 4 && (h.startsWith(q) || q.startsWith(h) || h.slice(0, 6) === q.slice(0, 6)));
const MONTH: Record<string, string> = { jan: 'January', january: 'January', jun: 'June', june: 'June', may: 'June', oct: 'October', october: 'October', nov: 'October' };
/* words that say nothing about which question is meant */
const STOP = new Set('the and for with from that this are was were is in on of to an it its by as at be or question questions paper about which what one student'.split(' '));
const SUBJECT = { type: 'string', enum: ['physics', 'chemistry', 'biology', 'maths'], description: 'Subject, if known' };

/** A unit from what a student calls it: "WPH11", "unit 1", "U4", "P3", "s1". Several when subjects share a number. */
function matchUnits(idx: Index, said: string, subject: string): string[] {
  const u = said.toUpperCase().replace(/UNIT|\bU(?=\s*\d)|\s+/g, '');
  if (!u) return [];
  const units = idx.units.filter((x) => !subject || x.subject === subject);
  const exact = idx.units.filter((x) => x.code === u);
  return (exact.length ? exact : units.filter((x) => x.badge.toUpperCase().replace(/UNIT|\s+/g, '') === u || x.code.endsWith(u))).map((x) => x.code);
}

/** Finds papers by any of subject, unit, year, series month and variant, newest first. */
function matchPapers(idx: Index, a: Record<string, unknown>) {
  const subject = str(a.subject).toLowerCase();
  const units = matchUnits(idx, str(a.unit), subject);
  const year = parseInt(str(a.year), 10);
  const month = MONTH[str(a.month).toLowerCase().slice(0, 3)] ?? '';
  return idx.papers
    .filter((p) => (!subject || p.subject === subject)
      && (!str(a.unit) || units.includes(p.unit))
      && (!year || p.year === year)
      && (!month || p.series.startsWith(month)))
    .sort((x, y) => y.id.slice(6, 13).localeCompare(x.id.slice(6, 13)) || x.id.localeCompare(y.id));
}

/** The paper meant by an id or loose words ("WPH11_2019_01", "WPH11 Jan 2019", "wch14 june 2023 A"); nothing said
    means the one on screen. Says what is wrong when it isn't clear, rather than picking a paper that wasn't asked for. */
function findPaper(idx: Index, said: string): { id: string } | { problem: string } {
  if (!said) {
    const id = openPaper() ?? onScreen()?.paper;
    return id ? { id } : { problem: 'No past paper is open on screen. Give a paper_id, from find_papers.' };
  }
  const id = said.toUpperCase().replace(/[\s-]+/g, '_');
  if (idx.papers.some((p) => p.id === id)) return { id };
  const unit = /W[A-Z]{2}\d{2}/.exec(id)?.[0];
  const year = /(?:19|20)\d{2}/.exec(id)?.[0];
  const month = /JAN|JUN|MAY|OCT|NOV/.exec(id)?.[0];
  if (!unit || !year) return { problem: `There is no paper ${said}. Use find_papers to get the right id.` };
  let found = matchPapers(idx, { unit, year, month });
  const num = /_(\d{2})(?:_|$)/.exec(id.replace(unit, ''))?.[1];
  if (!month && num) found = found.filter((p) => p.id.slice(11, 13) === num);
  // the A paper only if it was asked for: the other one is what "Jan 2019" means
  const wantA = /(?:_|\()A\)?$/.test(id);
  const main = found.filter((p) => /_A$/.test(p.id) === wantA);
  if (main.length) found = main;
  if (found.length === 1) return { id: found[0].id };
  if (found.length) return { problem: `"${said}" could be ${found.map((p) => `${p.id} (${p.series})`).join(', ')}. Use the one the student means.` };
  const near = matchPapers(idx, { unit });
  return { problem: near.length ? `The site has no ${said}. It has these ${unit} papers: ${near.map((p) => p.id).join(', ')}.` : `There is no unit ${unit} on the site.` };
}

/* ---------- the tools ---------- */

export const TOOLS: Tool[] = [
  {
    name: 'current_page',
    label: 'see which page you are on, and which question, paper, topic or lab is in front of you',
    description: 'What the student has on screen right now: the page, the past paper and the question in front of them with its words, or the text in view. You were told this at the start of the message; call it only if the page may have changed since.',
    parameters: { type: 'object', properties: {} },
    async run() { return { text: await pageView(4000) }; },
  },
  {
    name: 'find_papers',
    label: 'find past papers by subject, unit, year and series',
    description: 'List the site\'s Edexcel IAL past papers: every one of them, or those matching the filters (all optional). Returns paper ids (for read_paper and open_question), marks, length and links. Use it for any question about which papers exist.',
    parameters: {
      type: 'object',
      properties: {
        subject: SUBJECT,
        unit: { type: 'string', description: 'Unit code (WPH11, WCH14, WMA11), or number/badge with the subject (1, P3, S1)' },
        year: { type: 'integer', description: 'e.g. 2019' },
        month: { type: 'string', description: 'Series month: January, June or October' },
      },
    },
    async run(a, host) {
      const idx = await getIndex();
      const found = matchPapers(idx, a);
      host.note(`Searched past papers${a.unit ? ` · ${str(a.unit).toUpperCase()}` : ''}${a.year ? ` · ${str(a.year)}` : ''}`);
      if (!found.length) return { text: `No papers match. Units available: ${[...new Set(idx.papers.map((p) => p.unit))].join(', ')}.` };
      if (found.length <= 30) return {
        text: `${found.length} paper(s), newest first:\n` + found.map((p) => `- ${p.id}: ${p.unit} ${p.series}, ${p.questions} questions, ${p.marks} marks${p.minutes ? `, ${p.minutes} min` : ''}${p.checked < p.questions ? `, ${p.questions - p.checked} still being checked` : ''}${p.noMs ? ', mark scheme not published yet' : ''}, ${here(p.href)}`).join('\n'),
      };
      // too many for a line each: every id, by unit, so nothing is left out
      const units = [...new Set(found.map((p) => p.unit))].sort();
      const link = here(found[0].href).replace(found[0].id.toLowerCase(), '<id in lower case>');
      return {
        text: `${found.length} papers. An id is unit_year_month, with _A for Pearson's second paper of a series. Each one's page is like ${link} (with its own subject).\n`
          + units.map((u) => { const t = idx.units.find((x) => x.code === u); const ps = found.filter((p) => p.unit === u); return `- ${u}${t ? ` (${t.subject} ${t.badge}: ${t.title})` : ''}, ${ps.length}: ${ps.map((p) => p.id.slice(6)).join(', ')}`; }).join('\n'),
      };
    },
  },
  {
    name: 'read_paper',
    label: 'read a whole past paper: every question, its marks and its topics',
    description: 'Read a past paper in words: its marks, time, sources, and every question\'s parts with their marks, type, spec points and text. Use it to answer anything about a paper as a whole (what is in it, which question is about something, how the marks split, what to start with), or to read several questions at once. The text comes from the PDF without diagrams, and there is no mark scheme in it: use open_question to see one question as printed with its mark scheme.',
    parameters: {
      type: 'object',
      properties: {
        paper_id: { type: 'string', description: 'Paper id, e.g. WPH11_2019_01. Leave out for the paper on screen.' },
        questions: { type: 'array', items: { type: 'integer' }, description: 'Only these question numbers, optional' },
      },
    },
    async run(a, host) {
      const idx = await getIndex();
      const f = findPaper(idx, str(a.paper_id));
      if ('problem' in f) return { text: f.problem };
      const p = await getPaper(f.id);
      const row = idx.papers.find((x) => x.id === f.id);
      const only = (Array.isArray(a.questions) ? a.questions : str(a.questions).split(/[\s,]+/)).map(Number).filter((n) => n > 0);
      const qs = only.length ? p.questions.filter((q) => only.includes(q.number)) : p.questions;
      host.note(`Read ${p.unit} ${p.series}${only.length ? ` · Q${only.join(', Q')}` : ''}`);
      if (!qs.length) return { text: `${p.id} has questions ${p.questions[0]?.number} to ${p.questions.at(-1)?.number}.` };
      const ids = [...new Set(qs.flatMap((q) => q.parts.flatMap((x) => x.topics)))];
      const spec = ids.map((id) => idx.topics.find((t) => t.subject === row?.subject && t.id === id)).filter((t) => !!t);
      return {
        text: [
          `${p.id}: ${p.unit} ${p.unitTitle ?? ''}, ${p.series}. ${p.totalMarks} marks${p.durationMin ? `, ${p.durationMin} minutes` : ''}, ${p.questions.length} questions. Page: ${here(row?.href ?? '')} (add #q3 for question 3).`,
          `Original question paper: ${p.source.qp}. ${p.source.ms ? `Mark scheme: ${p.source.ms}.` : 'Pearson has not published its mark scheme yet.'} Shared by ${p.source.credit}.`,
          p.note ? `Note to students: ${p.note}` : '',
          TEXT_WARNING,
          ...qs.map((q) => q.checked ? questionText(q) : `Q${q.number} (${q.marks} marks): still being checked, so not on the site yet.`),
          spec.length ? `Spec points: ${spec.map((t) => `${t.id} ${t.short}`).join('; ')}` : '',
        ].filter(Boolean).join('\n'),
      };
    },
  },
  {
    name: 'search_questions',
    label: 'search the words of every past-paper question',
    description: 'Search the text of every past-paper question in a subject for words ("trolley ramp light gate", "copper sulfate titration"). Use it when the student remembers what a question said or was about but not which paper it is from, or wants questions with a particular setting. For a syllabus topic use find_topic_questions instead.',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Words the question is likely to contain' }, subject: SUBJECT, unit: { type: 'string', description: 'Unit code or number, optional' } },
      required: ['query', 'subject'],
    },
    async run(a, host) {
      const subject = str(a.subject).toLowerCase();
      if (!['physics', 'chemistry', 'biology', 'maths'].includes(subject)) return { text: 'Say which subject: physics, chemistry, biology or maths.' };
      const q = [...new Set(words(str(a.query)).filter((w) => !STOP.has(w)))];
      if (!q.length) return { text: 'Give some words from the question.' };
      const gone = 'could not load the question bank';
      const [idx, bank, text] = await Promise.all([getIndex(), getJson<Bank>(`/papers/${subject}/bank/data.json`, gone), getJson<BankText>(`/papers/${subject}/bank/text.json`, gone)]);
      const units = matchUnits(idx, str(a.unit), subject);
      host.note(`Searched every ${subject} question: “${str(a.query)}”`);
      const low = text.map((ps) => ps.join(' ').toLowerCase());
      // a rare word says more about which question it is than a common one
      const weight = q.map((w) => Math.log(1 + low.length / (1 + low.filter((t) => t.includes(w)).length)));
      const hits = bank.questions
        .map((x, i) => ({ x, i, got: q.filter((w) => low[i].includes(w)), score: q.reduce((n, w, k) => n + (low[i].includes(w) ? weight[k] : 0), 0) }))
        .filter((h) => h.score > 0 && (!units.length || units.includes(bank.papers[h.x.p].unit)))
        .sort((m, n) => n.score - m.score || bank.papers[n.x.p].series.localeCompare(bank.papers[m.x.p].series))
        .slice(0, 8);
      if (!hits.length) return { text: 'No question contains those words. Try other words, or find_topic_questions.' };
      return {
        text: `Best matches first. ${TEXT_WARNING}\n` + hits.map(({ x, i, got }) => {
          const p = bank.papers[x.p];
          const at = Math.max(0, low[i].indexOf(got[0]) - 120);
          return `- ${p.id} Q${x.n} (${p.source}, ${x.m} marks; has ${got.join(', ')}): …${text[i].join(' ').slice(at, at + 320)}… ${here(`/papers/${subject}/${p.id.toLowerCase()}/#q${x.n}`)}`;
        }).join('\n'),
      };
    },
  },
  {
    name: 'open_question',
    label: 'open any past-paper question (with its mark scheme) and read it',
    description: 'See one question of a past paper as printed, with its official mark scheme, as images, and show it to the student in the chat. Always do this before you explain, work out or mark a question whose images you don\'t already have. Leave out both arguments for the question on screen. To compare questions, call it once for each in the same step.',
    parameters: {
      type: 'object',
      properties: {
        paper_id: { type: 'string', description: 'Paper id, e.g. WPH11_2019_01. Leave out for the paper on screen.' },
        question: { type: 'integer', description: 'Question number. Leave out for the question on screen.' },
      },
    },
    async run(a, host) {
      const idx = await getIndex();
      const f = findPaper(idx, str(a.paper_id));
      if ('problem' in f) return { text: f.problem };
      const { id } = f;
      const seen = onScreen();
      const n = parseInt(str(a.question), 10) || (seen?.paper === id ? seen.question : NaN);
      if (!n) return { text: `Say which question of ${id}.` };
      const paper = await getPaper(id);
      const q = paper.questions.find((x) => x.number === n);
      if (!q) return { text: `${id} has questions ${paper.questions[0]?.number} to ${paper.questions.at(-1)?.number}; there is no question ${n}.` };
      const href = here(idx.papers.find((p) => p.id === id)?.href ?? '');
      if (!q.checked || !q.context) {
        host.note(`${paper.unit} ${paper.series} Q${n} isn't on the site yet`);
        return { text: `Question ${n} of ${id} is still being checked, so it isn't on the site yet. The student can read it in the original paper linked from ${href}.` };
      }
      host.setContext(q.context);
      host.note(`Opened ${q.context.title}`);
      const { qp, ms, answer } = q.context;
      if (host.outside) {
        // already in front of them, perhaps in a mock they are sitting: leave the page alone
        const there = seen?.paper === id && seen.question === n;
        if (!there) host.navigate(`${href}#q${n}`);
        const at = (urls: string[]) => urls.map((u) => new URL(u, location.origin).href).join(' ');
        return {
          text: `${q.context.title} is ${there ? 'on screen already' : 'opening on screen'}: ${href}#q${n}. Look at the page to see it as printed.\nPictures of the question: ${at(qp)}\n${ms.length ? `Pictures of its official mark scheme: ${at(ms)}` : 'Pearson has not published its mark scheme yet, so say your answer is your own working.'}${answer ? `\nMultiple-choice key from the mark scheme: ${answer}.` : ''}\n${questionText(q)}\n${TEXT_WARNING}`,
        };
      }
      return {
        text: `Loaded ${q.context.title}. Its images: ${qp.length} of the question, then ${ms.length ? `${ms.length} of its official mark scheme` : 'none of a mark scheme, because Pearson has not published it yet (say your answer is your own working)'}.${answer ? ` Multiple-choice key from the mark scheme: ${answer}.` : ''} Link: ${href}#q${n}\n${questionText(q)}\n${TEXT_WARNING}`,
        images: [...qp, ...ms],
      };
    },
  },
  {
    name: 'find_topic_questions',
    label: 'find past-paper questions on any spec topic',
    description: 'Find specification topics matching some words (e.g. "moments", "Hess cycle", "integration by parts") and the past-paper questions tagged with them. Returns topic page links and recent question references like "WPH11_2019_01 Q3 3(b)" (open one with open_question).',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: 'What the topic is about' }, subject: SUBJECT },
      required: ['query'],
    },
    async run(a, host) {
      const idx = await getIndex();
      const q = words(str(a.query));
      const subject = str(a.subject).toLowerCase();
      const scored = idx.topics
        .filter((t) => !subject || t.subject === subject)
        .map((t) => {
          const hay = words(`${t.short} ${t.text} ${t.group}`), short = words(t.short);
          const score = q.reduce((n, w) => n + (short.some((h) => hit(w, h)) ? 3 : hay.some((h) => hit(w, h)) ? 1 : 0), 0);
          return { t, score };
        })
        .filter((x) => x.score > 0)
        .sort((x, y) => y.score - x.score || y.t.parts - x.t.parts)
        .slice(0, 6);
      host.note(`Looked up topics: “${str(a.query)}”`);
      if (!scored.length) return { text: 'No topic matches those words. Try other words for it.' };
      return {
        text: scored.map(({ t }) => `- ${t.subject} ${t.unit} · ${t.short} (spec ${t.id}): ${t.text}\n  ${t.parts} question part(s)${t.href ? `, all at ${here(t.href)}` : ''}${t.recent.length ? `\n  recent: ${t.recent.join('; ')}` : ''}`).join('\n'),
      };
    },
  },
  {
    name: 'find_resources',
    label: 'point you to a video, lecture or notes for a spec topic',
    description: 'Find videos, lectures and notes that students have suggested and the site has checked, for spec points (ids from open_question or find_topic_questions, e.g. "12") or matching some words. Use it when the student wants to learn or revise a topic, or has lost marks on a question: recommend the one that fits what they got wrong, with its link (it opens at the right time in a video when there is one). Only recommend resources this tool returns; never invent videos or links.',
    parameters: {
      type: 'object',
      properties: {
        spec_points: { type: 'array', items: { type: 'string' }, description: 'Spec point ids, e.g. ["12", "13"]' },
        query: { type: 'string', description: 'What the topic is about, if there are no spec point ids' },
        subject: SUBJECT,
      },
    },
    async run(a, host) {
      const idx = await getIndex();
      const subject = str(a.subject).toLowerCase();
      const ids = new Set((Array.isArray(a.spec_points) ? a.spec_points : str(a.spec_points).split(/[\s,/]+/)).map(str).filter(Boolean));
      const q = words(str(a.query));
      // words pick the spec points they match, so "moments" finds resources tagged with the moments point
      if (!ids.size && q.length) {
        for (const t of idx.topics) {
          if (subject && t.subject !== subject) continue;
          const hay = words(`${t.short} ${t.text}`);
          if (q.filter((w) => hay.some((h) => hit(w, h))).length >= Math.min(2, q.length)) ids.add(t.id);
        }
      }
      // a guide for a point's whole unit helps with that point too: resources tagged with a unit code count
      for (const t of idx.topics) if (ids.has(t.id) && (!subject || t.subject === subject)) ids.add(t.unit);
      const name = (sub: string, id: string) => idx.topics.find((t) => t.subject === sub && t.id === id);
      const found = (idx.resources ?? [])
        .filter((r) => (!subject || r.subject === subject) && (ids.size ? r.points.some((p) => ids.has(p)) : q.some((w) => words(`${r.title} ${r.why}`).some((h) => hit(w, h)))))
        .slice(0, 8);
      host.note(`Looked for videos and notes${ids.size ? ` · spec ${[...ids].slice(0, 4).join(', ')}` : a.query ? `: “${str(a.query)}”` : ''}`);
      const pages = (subject ? [subject] : ['physics', 'chemistry', 'biology', 'maths']).map((x) => here(`/papers/${x}/resources/`)).join(', ');
      if (!found.length) return { text: `The site has no checked resources for that yet (they are suggested by students, and the list is still growing). Say so plainly and explain it yourself instead; do not make up a video or link. The student can suggest one, or browse ${pages}.` };
      return {
        text: found.map((r) => `- ${r.title} (${r.type} by ${r.creator}${r.time ? `, from ${r.time}` : ''}): ${r.href}\n  on: ${r.points.map((p) => { const t = name(r.subject, p); return t ? `${t.short} (spec ${p})` : /^W[A-Z]{2}\d{2}$/.test(p) ? `the whole of unit ${p}` : `spec ${p}`; }).join(', ')}\n  why it's good: ${r.why}`).join('\n') +
          `\nThese open on other sites: link them as they are. All ${found[0].subject} resources: ${here(`/papers/${found[0].subject}/resources/`)}`,
      };
    },
  },
  {
    name: 'find_labs',
    label: 'suggest the site\'s interactive labs, simulations and drills',
    description: 'List the site\'s interactive tools (simulations, drills, references), optionally for a subject or matching some words. Recommend one when it would help the student understand something.',
    parameters: { type: 'object', properties: { subject: SUBJECT, query: { type: 'string', description: 'Words to match, optional' } } },
    async run(a, host) {
      const idx = await getIndex();
      const subject = str(a.subject).toLowerCase();
      const q = words(str(a.query));
      const list = idx.tools
        .filter((t) => !subject || t.subject === subject)
        .map((t) => ({ t, score: q.length ? q.filter((w) => words(`${t.title} ${t.blurb} ${t.topics.join(' ')}`).some((h) => h.startsWith(w))).length : 1 }))
        .filter((x) => x.score > 0)
        .sort((x, y) => y.score - x.score);
      host.note('Looked through the labs');
      if (!list.length) return { text: 'No lab matches. All labs: ' + idx.tools.map((t) => t.title).join(', ') };
      return { text: list.map(({ t }) => `- ${t.title} (${t.subject} ${t.kind}, ${t.units.join('/')}): ${t.blurb} ${t.href}`).join('\n') };
    },
  },
  {
    name: 'build_mock',
    label: 'build a mock paper (any unit, length and topics) and open it',
    description: 'Build a timed mock paper from real past-paper questions with the site\'s own mock builder, and open it for the student (it opens when your answer finishes). Use this whenever the student asks for a mock, practice paper or set of questions to sit. Unit can be a code (WPH14) or a unit number/badge with the subject (subject physics, unit "4"; maths "P1"–"P4", "S1", "M1", "D1", "FP1"). The result says which unit was built: tell the student that, and never say you built a mock unless this tool returned "Built".',
    parameters: {
      type: 'object',
      properties: {
        subject: SUBJECT,
        unit: { type: 'string', description: 'Unit code like WPH14, or its number/badge like 4, P1, S2' },
        length: { type: 'string', enum: ['quick', 'half', 'full'], description: 'quick ≈ 20 marks, half = half a paper, full = a whole paper. Default half.' },
        marks: { type: 'integer', description: 'Exact number of marks instead of length, optional' },
        topics: { type: 'array', items: { type: 'string' }, description: 'Optional topics to focus on, in words ("moments", "electric fields") or spec ids' },
        include_mcq: { type: 'boolean', description: 'Include multiple-choice questions (default true)' },
      },
      required: ['unit'],
    },
    async run(a, host) {
      const idx = await getIndex();
      const said = str(a.unit).toLowerCase();
      const subject = str(a.subject).toLowerCase() || (/math|pure|stat|mechanic|decision|further/.test(said) ? 'maths' : /physics/.test(said) ? 'physics' : /chem/.test(said) ? 'chemistry' : '');
      // "Maths P4", "Physics unit 4", "U4" → "P4", "4"
      const u = str(a.unit).toUpperCase().replace(/\b(PURE\s+)?MATH(S|EMATICS)?\b|\bFURTHER\b|\bPHYSICS\b|\bCHEMISTRY\b|\bSTAT(S|ISTICS)?\b|\bMECHANICS\b|\bDECISION\b/g, '')
        .replace(/^\s*(UNIT|U)\s*/, '').replace(/\s+/g, '');
      if (!u) return { text: 'Say which unit: a code like WMA14, or the subject and unit, e.g. subject maths, unit "P4".' };
      // an exact code wins; then a badge (P4, S1, 4) in the subject given, then in any subject if that was wrong (P4 is
      // only ever maths); a bare number shared by several subjects is asked about rather than guessed
      const by = (list: typeof idx.units) => list.filter((x) => x.badge.toUpperCase() === u || x.code.endsWith(u));
      const inSub = idx.units.filter((x) => !subject || x.subject === subject);
      const exact = idx.units.find((x) => x.code === u);
      const cands = exact ? [exact] : by(inSub).length ? by(inSub) : by(idx.units);
      if (cands.length > 1) return { text: `"${str(a.unit)}" could be ${cands.map((x) => `${x.code} (${x.subject} ${x.badge}: ${x.title})`).join(', ')}. Call build_mock again with the unit code the student means, or ask them.` };
      const unit = cands[0];
      if (!unit) return { text: `No unit "${str(a.unit)}"${subject ? ` in ${subject}` : ''}. Units: ${idx.units.filter((x) => !subject || x.subject === subject).map((x) => `${x.code} (${x.badge}: ${x.title})`).join(', ')}.` };
      const res = await fetch(`/papers/${unit.subject}/mock/${unit.code}.json`);
      if (!res.ok) return { text: `There are no checked questions for ${unit.code} yet, so no mock can be made for it.` };
      const pool = (await res.json()) as MockPool;
      const len = str(a.length) || 'half';
      const marks = Math.max(1, Math.round(Number(a.marks) || (len === 'quick' ? Math.min(20, pool.paperMarks) : len === 'full' ? pool.paperMarks : pool.paperMarks / 2)));
      // topics: spec ids as given, or the best-matching spec point for each phrase
      const topics: string[] = [];
      const unmatched: string[] = [];
      for (const t of Array.isArray(a.topics) ? a.topics.map(str).filter(Boolean) : []) {
        const own = idx.topics.filter((x) => x.subject === unit.subject);
        const exact = own.find((x) => x.id === t);
        if (exact) { topics.push(exact.id); continue; }
        const w = words(t);
        const score = (x: (typeof own)[number]) => w.reduce((n, q) => n + (words(x.short).some((h) => hit(q, h)) ? 3 : words(`${x.text} ${x.group}`).some((h) => hit(q, h)) ? 1 : 0), 0);
        // the chosen unit's own topics first; other units' only if none of its own match
        const rank = (list: typeof own) => list.map((x) => ({ x, score: score(x) })).filter((m) => m.score >= 1).sort((p, q) => q.score - p.score)[0];
        const best = rank(own.filter((x) => x.unit === unit.code)) ?? rank(own);
        if (best) topics.push(best.x.id); else unmatched.push(t);
      }
      const o = { unit: unit.code, marks, topics: [...new Set(topics)], mcq: a.include_mcq !== false, seed: newSeed() };
      const qs = pick(pool, o);
      if (!qs.length) return { text: `No checked ${unit.code} questions match those topics yet.${unmatched.length ? ` (No topic matched: ${unmatched.join(', ')}.)` : ''} Try fewer or broader topics.` };
      const path = here(`/papers/${unit.subject}/mock/?${toQuery(o)}`);
      const total = qs.reduce((n, q) => n + q.marks, 0);
      host.navigate(path);
      host.note(`Built a ${unit.code} mock · ${total} marks`);
      return {
        text: `Built a ${unit.code} (${unit.title}) mock: ${qs.length} questions, ${total} marks, about ${Math.round(total * pool.minutesPerMark)} minutes. It opens at ${path} ${host.outside ? 'now' : 'when you finish'}, with a timer and the mark schemes at the end.\n` +
          qs.map((q) => `- ${q.source} Q${q.number} (${q.marks} marks)`).join('\n') +
          (o.topics.length ? `\nTopics: ${o.topics.map((id) => idx.topics.find((x) => x.subject === unit.subject && x.id === id)?.short ?? id).join(', ')}` : '') +
          (unmatched.length ? `\nNo topic matched: ${unmatched.join(', ')}` : '') +
          (host.outside ? '' : '\nKeep your answer short: say what you built and wish them luck. Don\'t list the questions again.'),
      };
    },
  },
  {
    name: 'start_quiz',
    label: 'quiz you with real multiple-choice questions, marked with the official keys',
    description: 'Start a quiz of real past-paper multiple-choice questions in this chat. The site shows them one at a time and marks them with the official mark scheme. Use this whenever the student asks to be quizzed or tested. Never write quiz questions of your own. Physics, Chemistry and Biology units 1, 2, 4 and 5 have them; maths papers and units 3 and 6 have no multiple choice (offer build_mock).',
    parameters: {
      type: 'object',
      properties: {
        subject: SUBJECT,
        unit: { type: 'string', description: 'Unit code like WPH11, or its number with the subject' },
        topic: { type: 'string', description: 'A topic in words ("moments") or a spec id, optional' },
        count: { type: 'integer', description: `How many questions, 1 to ${QUIZ_SIZES.at(-1)}. Default 5.` },
      },
      required: ['unit'],
    },
    async run(a, host) {
      const idx = await getIndex();
      const codes = matchUnits(idx, str(a.unit), str(a.subject).toLowerCase());
      if (codes.length !== 1) return { text: codes.length ? `"${str(a.unit)}" could be ${codes.join(', ')}. Ask which subject they mean.` : `There is no unit "${str(a.unit)}".` };
      const unit = idx.units.find((u) => u.code === codes[0])!;
      const said = str(a.topic), w = words(said);
      const own = idx.topics.filter((t) => t.subject === unit.subject && t.unit === unit.code);
      const scored = own.map((t) => ({ t, n: w.reduce((n, q) => n + (words(t.short).some((h) => hit(q, h)) ? 3 : words(`${t.text} ${t.group}`).some((h) => hit(q, h)) ? 1 : 0), 0) })).filter((x) => x.n > 0);
      const top = Math.max(0, ...scored.map((x) => x.n));
      const exact = own.filter((t) => t.id === said);
      const topics = exact.length ? exact : scored.filter((x) => x.n === top).map((x) => x.t);
      if (said && !topics.length) return { text: `No ${unit.code} topic matches "${said}". Try other words, or leave the topic out.` };
      const n = Math.max(1, Math.min(QUIZ_SIZES.at(-1)!, Math.round(Number(a.count)) || 5));
      const quiz = await makeQuiz({ subject: unit.subject, unit: unit.code, topics: topics.map((t) => t.id), topic: topics.length === 1 ? topics[0].short : said, n }).catch(() => null);
      if (!quiz) return { text: `${unit.code} has no multiple-choice questions${said ? ` on ${said}` : ''} on the site. Say so, and offer a mock paper (build_mock) instead. Don't make any up.` };
      host.quiz(quiz);
      host.note(`Started a ${unit.code} quiz · ${quiz.items.length} question${quiz.items.length === 1 ? '' : 's'}`);
      return { text: `The quiz is on screen in the chat now: ${quiz.items.length} real questions from ${unit.code}${said ? ` on ${topics.map((t) => t.short).join(', ')}` : ''}. The student answers with the buttons and the site marks it. Say one short friendly line. Don't write out questions or answers.` };
    },
  },
  {
    name: 'open_page',
    label: 'take you to a page: a paper, a topic, a lab',
    description: 'Take the student to a page on this site (a path starting with /, from another tool\'s results). Not for mock papers: use build_mock. It opens when your answer finishes, and the chat stays open. Only do this when the student wants to go there. If the student also wants something done on that page (build a circuit in the lab, add a reagent, run a simulation), say what in `then`: once the page has loaded you carry on automatically with that page\'s own tools, so the student does not have to ask again.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'e.g. /papers/physics/wph11_2019_01/#q3' },
        then: { type: 'string', description: 'Optional: what you will still do on that page once it opens, in full, e.g. "build a full-wave bridge rectifier with a 470 µF smoothing capacitor and a 100 Ω load". Leave out if just opening it is all they asked.' },
      },
      required: ['path'],
    },
    async run(a, host) {
      const path = here(str(a.path));
      if (!/^\/(?!\/)[\w\-./#%?=&]*$/.test(path)) return { text: 'That is not a page on this site. Use a path from another tool, starting with /.' };
      // a mock is only real when build_mock picked its questions; a hand-made mock link opens some other paper
      if (/\/mock\/?(?:[?#]|$)/.test(path)) return { text: 'Do not open mock pages directly: nothing has been built yet. Call build_mock with the unit (e.g. "WMA14" or subject maths, unit "P4"), the length and any topics; it builds the mock and opens it.' };
      const then = str(a.then);
      host.navigate(path, then || undefined);
      host.note(`Opening ${path}`);
      if (host.outside) return { text: `Opening ${path} now.` };
      return {
        text: then
          ? `The page ${path} opens when you finish this answer, and then you automatically carry on with: ${then}. So end now with one short line such as "Opening it now…"; do not explain how to do it by hand and do not ask the student to ask again.`
          : `The page ${path} will open when you finish this answer. Keep your answer short.`,
      };
    },
  },
  {
    name: 'open_formula_booklet',
    label: 'open the formula booklet and data tables',
    description: 'Open the site\'s formula and data booklet over the page (the IAL physics/chemistry data booklet, or the maths formula book and statistical tables).',
    parameters: { type: 'object', properties: { subject: SUBJECT } },
    async run(a, host) {
      window.dispatchEvent(new CustomEvent('arsenal-booklet', str(a.subject).toLowerCase() === 'maths' ? { detail: 'maths' } : undefined));
      host.note('Opened the formula booklet');
      return { text: 'The booklet is now open over the page.' };
    },
  },
];

/* ---------- driving the page like a person would ---------- */

/* read_screen numbers the controls it reports (data-kx-ref); click and set_value act on those numbers. Kernel's own
   window is never included, and nothing outside this site can be reached. */
const SKIP = '#kernel-panel, .kx-fab, .kx-scrim, [aria-hidden="true"], [inert]';
const CONTROLS = 'button, a[href], input, select, textarea, summary, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="slider"], [role="option"], [role="menuitem"], [tabindex]:not([tabindex="-1"])';
const RISKY = /\b(delete|reset|clear|erase|remove all|wipe|sign out|log ?out)\b/i;
let refs = new Map<number, Element>();

function visible(el: Element) {
  if (el.closest(SKIP)) return false;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05;
}
function nameOf(el: Element): string {
  const h = el as HTMLElement;
  const label = el.getAttribute('aria-label') || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent)
    || el.closest('label')?.textContent || h.innerText || el.getAttribute('title') || el.getAttribute('placeholder') || el.getAttribute('alt') || '';
  return label.replace(/\s+/g, ' ').trim().slice(0, 80);
}
function describe(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const role = el.getAttribute('role') || (tag === 'a' ? 'link' : tag === 'select' ? 'dropdown' : tag === 'input' ? `${(el as HTMLInputElement).type || 'text'} input` : tag === 'summary' ? 'expander' : tag === 'textarea' ? 'text box' : 'button');
  const bits: string[] = [];
  for (const a of ['aria-pressed', 'aria-selected', 'aria-checked', 'aria-expanded']) {
    const v = el.getAttribute(a);
    if (v === 'true') bits.push(a.slice(5));
  }
  if ((el as HTMLInputElement).disabled || el.getAttribute('aria-disabled') === 'true') bits.push('disabled');
  if (el instanceof HTMLInputElement) {
    if (el.type === 'checkbox' || el.type === 'radio') { if (el.checked) bits.push('checked'); }
    else bits.push(`value=${JSON.stringify(el.value)}${el.type === 'range' || el.type === 'number' ? ` (min ${el.min || '?'}, max ${el.max || '?'}, step ${el.step || 'any'})` : ''}`);
  }
  if (el instanceof HTMLSelectElement) bits.push(`value=${JSON.stringify(el.value)}; options: ${[...el.options].map((o) => o.text.trim()).slice(0, 25).join(' | ')}`);
  if (el.getAttribute('role') === 'slider') bits.push(`value=${el.getAttribute('aria-valuenow') ?? '?'} (min ${el.getAttribute('aria-valuemin') ?? '?'}, max ${el.getAttribute('aria-valuemax') ?? '?'})`);
  if (el instanceof HTMLAnchorElement) bits.push(`→ ${el.getAttribute('href')}`);
  const r = el.getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight) bits.push('off screen');
  return `${role} "${nameOf(el)}"${bits.length ? ` (${bits.join(', ')})` : ''}`;
}
function byRef(a: Record<string, unknown>): HTMLElement {
  const n = parseInt(str(a.ref), 10);
  const el = refs.get(n);
  if (!el || !el.isConnected) throw new Error(`No control [${str(a.ref)}] on screen any more. Call read_screen again to get fresh numbers.`);
  return el as HTMLElement;
}
const settle = (ms = 350) => new Promise((r) => setTimeout(r, ms));

const DOM_TOOLS: Tool[] = [
  {
    name: 'read_screen',
    label: 'see what is on the page and use its buttons, tabs, sliders and menus',
    description: 'Read the page the student has open: its headings, the words in view, any status text, and every visible control (buttons, tabs, links, sliders, inputs, dropdowns) numbered like [12]. Use the numbers with click and set_value. Call it again after acting, since the page changes. Use the lab-specific tools instead when the page offers them.',
    parameters: { type: 'object', properties: { contains: { type: 'string', description: 'Optional: only list controls whose label contains this text' } } },
    async run(a, host) {
      refs = new Map();
      const filter = str(a.contains).toLowerCase();
      const lines = [`Page: ${document.title} (${location.pathname})`];
      const heads = [...document.querySelectorAll('h1, h2, h3, [role="status"], [aria-live], .statusbar .sb-l')]
        .filter(visible).map((h) => (h as HTMLElement).innerText.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 25);
      if (heads.length) lines.push('Headings and status:', ...heads.map((h) => `  ${h}`));
      const text = wordsInView(5000);
      if (text && !filter) lines.push(`Words in view: ${text}`);
      lines.push('Controls:');
      let n = 0;
      for (const el of document.querySelectorAll(CONTROLS)) {
        if (!visible(el)) continue;
        const d = describe(el);
        if (filter && !d.toLowerCase().includes(filter)) continue;
        refs.set(++n, el);
        el.setAttribute('data-kx-ref', String(n));
        lines.push(`  [${n}] ${d}`);
        if (n >= 220) { lines.push('  … (more; pass `contains` to narrow it down)'); break; }
      }
      host.note('Read the screen');
      return { text: lines.join('\n') };
    },
  },
  {
    name: 'click',
    label: '',
    description: 'Click a control from read_screen by its number, exactly as the student would. Controls that delete, reset or clear things need confirm: true, and only when the student explicitly asked for that.',
    parameters: { type: 'object', properties: { ref: { type: 'integer' }, confirm: { type: 'boolean' } }, required: ['ref'] },
    async run(a, host) {
      const el = byRef(a);
      const name = nameOf(el) || el.tagName.toLowerCase();
      if (RISKY.test(name) && a.confirm !== true) return { text: `"${name}" would delete or reset something. Only click it with confirm: true if the student clearly asked for that.` };
      if (el instanceof HTMLAnchorElement && el.href && new URL(el.href, location.href).origin !== location.origin) return { text: 'That link leaves the site; give the student the link instead.' };
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      await settle(200);
      el.focus({ preventScroll: true });
      el.click();
      host.note(`Clicked “${name}”`);
      await settle();
      return { text: `Clicked "${name}". Call read_screen to see the result.` };
    },
  },
  {
    name: 'set_value',
    label: '',
    description: 'Set a slider, number/text input, checkbox or dropdown from read_screen to a value (for a dropdown, the option text or value; for a checkbox, true/false).',
    parameters: { type: 'object', properties: { ref: { type: 'integer' }, value: { type: 'string' } }, required: ['ref', 'value'] },
    async run(a, host) {
      const el = byRef(a);
      const v = str(a.value);
      const name = nameOf(el) || 'control';
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      if (el instanceof HTMLSelectElement) {
        const opt = [...el.options].find((o) => o.value === v || o.text.trim().toLowerCase() === v.toLowerCase())
          ?? [...el.options].find((o) => o.text.toLowerCase().includes(v.toLowerCase()));
        if (!opt) throw new Error(`No option "${v}". Options: ${[...el.options].map((o) => o.text.trim()).join(' | ')}`);
        el.value = opt.value;
      } else if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
        const want = /^(true|1|yes|on|checked)$/i.test(v);
        if (el.checked !== want) el.click();
        host.note(`Set “${name}” to ${want ? 'on' : 'off'}`);
        return { text: `"${name}" is now ${el.checked ? 'on' : 'off'}.` };
      } else if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        let val = v;
        if (el instanceof HTMLInputElement && (el.type === 'range' || el.type === 'number')) {
          const x = parseFloat(v);
          if (!Number.isFinite(x)) throw new Error('That control needs a number.');
          const lo = el.min ? parseFloat(el.min) : -Infinity, hi = el.max ? parseFloat(el.max) : Infinity;
          val = String(Math.min(hi, Math.max(lo, x)));
        }
        // the native setter, so frameworks that watch the element see a real change
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, val);
      } else if (el.getAttribute('role') === 'slider') {
        throw new Error('That slider is drawn by the page; use the arrow keys via click on the nearby buttons, or the lab\'s own tools.');
      } else {
        throw new Error('That control has no value to set; use click instead.');
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      host.note(`Set “${name}” to ${v}`);
      await settle();
      return { text: `Set "${name}" to ${(el as HTMLInputElement).value}.` };
    },
  },
];
TOOLS.push(...DOM_TOOLS);

export const TOOL_DEFS: ToolDef[] = TOOLS.map(({ name, description, parameters }) => ({ name, description, parameters }));

/** Plain-language list of what Kernel can do, for the system prompt. */
export const CAPABILITIES = TOOLS.filter((t) => t.label).map((t) => `- ${t.label}`).join('\n');

/** Site-wide tools plus whatever the open lab offers right now. */
/* The open lab's tools are the bulk of every request on a lab page (a lab's full tool descriptions can be several
   times the student's question), and most questions asked there don't need them. So unless the message looks like it
   wants something done or read in the lab, Kernel gets one small lab_tools tool listing them by name, and calling it
   loads the full set for the rest of that answer. */
const LAB_TOOLS = 'lab_tools';
const WANTS_LAB = /\b(build|make|add|put|set|change|show|run|start|launch|fire|switch|turn|remove|take|connect|wire|swap|increase|decrease|raise|lower|plot|draw|simulate|try|test|mix|react|heat|load|open|step|reset|clear|pause|play|use|move|place|select|choose|measure|record|read|reading|readings|demo|demonstrate|watch|lab|board|bench|screen|graph|here|current(ly)?|what'?s happening)\b/i;

export function allToolDefs(message = '', full = false): { defs: ToolDef[]; about: string[] } {
  const live = liveTools();
  if (!live.defs.length || full || WANTS_LAB.test(message)) return { defs: [...TOOL_DEFS, ...live.defs], about: live.about };
  const stub: ToolDef = {
    name: LAB_TOOLS,
    description: `The lab open on this page has its own tools (${live.defs.map((d) => d.name).join(', ')}): they read the lab and act in it. Call this, with no arguments, to load them whenever the student wants anything done, shown or read in the lab; then call the one you need.`,
    parameters: { type: 'object', properties: {} },
  };
  return { defs: [...TOOL_DEFS, stub], about: live.about };
}

export async function runTool(name: string, args: Record<string, unknown>, host: ToolHost): Promise<ToolResult> {
  const t = TOOLS.find((x) => x.name === name);
  if (t) return t.run(args, host);
  if (name === LAB_TOOLS) {
    const defs = liveTools().defs;
    return { text: defs.length ? `Loaded the lab's tools: ${defs.map((d) => d.name).join(', ')}. Call the one you need now.` : 'No lab is open on this page any more.', addTools: defs };
  }
  const lt = findLiveTool(name);
  if (lt) {
    const r = await runLiveTool(lt, args);
    host.note(name.replace(/^[a-z]+_/, '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) + (r.text.startsWith("That didn't work") ? ' (failed)' : ''));
    return r;
  }
  return { text: `There is no tool called ${name}. It may belong to a page that is no longer open.` };
}
