/* The site's tools as an outside AI sees them, through WebMCP (lib/webmcp.ts loads this only where the browser has it).
   They are Kernel's own tools (tools.ts) and the open lab's (live.ts), so a fix to one is a fix for both. What differs:
   - Descriptions are shorter. Chrome asks for at most 500 characters a tool, and an outside AI hasn't had Kernel's
     instructions, so each one also carries the rule that matters most: don't make up exam content.
   - A page opens as soon as the tool has answered. Kernel waits until its own answer is finished.
   - Pictures can't be sent back, so opening a question puts it on screen and gives the addresses of its pictures.
   - Not offered: the quiz, which runs inside Kernel's chat, and read_screen, click and set_value, because a browser's AI
     already has its own way to look at a page and click. */
import type { WebMcp, WebTool } from '../webmcp';
import { TOOLS, runTool, type ToolHost } from './tools';
import { findLiveTool, liveTools, onLiveTools, runLiveTool } from './live';

interface Offer { title: string; description: string; reads?: true; untrusted?: true; leaveOut?: string[] }
const OFFERS: Record<string, Offer> = {
  current_page: {
    title: 'What is on screen', reads: true, untrusted: true,
    description: 'What the student has open on Edexcel IAL Arsenal now: the page, the past paper and the question in front of them with its words, or the lab. Start here when they say "this question" or "this page".',
  },
  find_papers: {
    title: 'Find past papers', reads: true,
    description: 'List Edexcel International A Level past papers (Physics, Chemistry, Biology, Maths), filtered by subject, unit, year and series. Returns paper ids for read_paper and open_question, with marks, length and links.',
  },
  read_paper: {
    title: 'Read a past paper', reads: true,
    description: 'Read a past paper in words: marks, time, sources, and each question with its marks, spec points and text. Ask for only the questions you need where you can. The text comes from the PDF without diagrams or the mark scheme, so use open_question before you work out or mark an answer.',
  },
  search_questions: {
    title: 'Search past-paper questions', reads: true,
    description: 'Search the words of every past-paper question in one subject, to find the paper a half-remembered question is from or questions with a certain setting. For a syllabus topic use find_topic_questions.',
  },
  open_question: {
    title: 'Open a question',
    description: 'Open a past-paper question on screen as printed, where its official mark scheme can be shown too. Returns its words, the addresses of its pictures and mark scheme pictures, and the key if it is multiple choice. Use it before explaining or marking a question. Never make up a mark scheme: if you cannot see it, say so.',
  },
  find_topic_questions: {
    title: 'Find questions on a topic', reads: true,
    description: 'Find specification topics matching some words ("moments", "Hess cycle") and the past-paper questions on them, with topic page links.',
  },
  find_resources: {
    title: 'Find videos and notes', reads: true, untrusted: true,
    description: 'Find videos, lectures and notes for a topic, suggested by students and checked by the site. Recommend only what this returns; never make up a link.',
  },
  find_labs: {
    title: 'Find labs', reads: true,
    description: 'List the site\'s interactive labs, simulations and drills, by subject or words. A lab has more tools of its own once it is open.',
  },
  build_mock: {
    title: 'Build a mock paper',
    description: 'Build a timed mock paper from real past-paper questions and open it. Use it when the student wants a mock or a set of questions to sit. This leaves the page they are on.',
  },
  open_page: {
    title: 'Open a page', leaveOut: ['then'],
    description: 'Open a page of this site, using a path another tool gave. This leaves the page the student is on. For a mock use build_mock.',
  },
  open_formula_booklet: {
    title: 'Open the formula booklet',
    description: 'Open the formula and data booklet over the page: the Physics, Chemistry and Biology one, or the Maths formula book with its statistical tables.',
  },
};

/* An AI may be left waiting for good if the page goes before its answer has been handed over. */
const LEAVE_AFTER = 400;

/** Runs a tool for an outside AI. If it opens a page, that happens just after the answer, unless it was called off. */
async function answer(run: (host: ToolHost) => Promise<{ text: string }>, signal?: AbortSignal): Promise<string> {
  let path = '';
  const r = await run({ outside: true, setContext() {}, quiz() {}, note() {}, navigate(p) { path = p; } });
  if (path) setTimeout(() => { if (!signal?.aborted) location.assign(path); }, LEAVE_AFTER);
  return r.text;
}

/** The browser takes the fields at the top level (Chrome, Edge) or under naturalLanguageProperties (the spec since
    December 2026), and each ignores the other, so send both. A tool it won't take is left out and the rest go on. */
async function offer(api: WebMcp, t: WebTool, signal: AbortSignal) {
  const { title, description, inputSchema, annotations } = t;
  try {
    await api.registerTool({ ...t, naturalLanguageProperties: { title, description, inputSchema, annotations } }, { signal });
  } catch (e) {
    if (!signal.aborted) console.warn(`[webmcp] ${t.name}:`, e);
  }
}

function siteTools(): WebTool[] {
  return TOOLS.filter((t) => OFFERS[t.name]).map((t) => {
    const o = OFFERS[t.name];
    const p = t.parameters as { properties: Record<string, unknown> };
    return {
      name: t.name, title: o.title, description: o.description,
      inputSchema: { ...p, properties: Object.fromEntries(Object.entries(p.properties).filter(([k]) => !o.leaveOut?.includes(k))) },
      annotations: { ...(o.reads && { readOnlyHint: true }), ...(o.untrusted && { untrustedContentHint: true }) },
      async execute(args, client) {
        const text = await answer((host) => runTool(t.name, args ?? {}, host), client?.signal);
        const lab = t.name === 'current_page' ? liveTools().about : [];
        return [text, ...lab].join('\n');
      },
    };
  });
}

/** Offers the site's tools for as long as the page lives, and a lab's while that lab is on screen. */
export async function offerTools(api: WebMcp) {
  let lab = new AbortController();
  // in turn, so a lab that goes and comes straight back never meets its own old names
  const offerLab = async () => {
    lab.abort();
    lab = new AbortController();
    const { signal } = lab;
    await Promise.all(liveTools().defs.map((d) => offer(api, {
      name: d.name, title: d.name.replace(/_/g, ' '), description: d.description, inputSchema: d.parameters,
      async execute(args) {
        const t = findLiveTool(d.name);
        if (!t) return 'That lab is no longer open.';
        const r = await runLiveTool(t, args ?? {});
        return r.images?.length ? `${r.text}\n(The picture is on the page.)` : r.text;
      },
    }, signal)));
  };
  onLiveTools(() => { void offerLab(); });
  const forGood = new AbortController().signal;
  await Promise.all([...siteTools().map((t) => offer(api, t, forGood)), offerLab()]);
}
