/* What the student has on screen right now, in words, for every message Kernel answers: "explain this", "what's on
   this page" and "the next one" only make sense if it knows. Works on both designs and on every kind of page, from
   the page itself:
   - a question card names its question in data-kq ("<paper id>_q3", or "<paper id>_3(b)" for one part), or in its
     "Ask Kernel" button (data-kernel);
   - anything else is described by its heading and the words in view. */
import { mapPathToLayout } from '../layoutChoice';
import { getPaper, questionText, TEXT_WARNING } from './data';

export interface OnScreen { paper: string; question: number; part?: string }

const vis = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? Math.min(r.bottom, innerHeight) - Math.max(r.top, 0) : 0; };

/** The path as Classic writes it, whichever design is open. */
export const classicPath = () => mapPathToLayout(location.pathname, 'classic')?.pathname ?? location.pathname;

/** The id of the paper whose page is open, if one is. */
export function openPaper(): string | null {
  const m = /^\/papers\/[a-z]+\/(w[a-z]{2}\d{2}_\d{4}_\d{2}(?:_[a-z])?)\/?$/i.exec(classicPath());
  return m ? m[1].toUpperCase() : null;
}

/** The question card in front of the student: the open one where pages show one at a time, else the one filling most of the screen. */
function openCard(): HTMLElement | null {
  const cards = [...document.querySelectorAll<HTMLElement>('.questions .qcard')].map((el) => ({ el, v: vis(el) }));
  const one = cards.find(({ el }) => el.classList.contains('on') && el.offsetParent);
  if (one) return one.el;
  return cards.filter((c) => c.v > 0).sort((a, b) => b.v - a.v)[0]?.el ?? null;
}

/** "WPH11_2019_01_q3" or "WPH11_2019_01_3(b)" */
export function parseRef(ref: string): OnScreen | null {
  const m = /^(W[A-Z]{2}\d{2}_\d{4}_\d{2}(?:_[A-Z])?)_(?:q(\d+)|((\d+).*))$/.exec(ref);
  return m ? { paper: m[1], question: Number(m[2] ?? m[4]), ...(m[3] ? { part: m[3] } : {}) } : null;
}

/** The past-paper question on screen, on a paper, topic, mock or question-bank page. */
export function onScreen(): OnScreen | null {
  const card = openCard();
  if (!card) return null;
  let ref = card.dataset.kq ?? '';
  if (!ref) { try { ref = JSON.parse(card.querySelector('[data-kernel]')?.getAttribute('data-kernel') ?? '{}').id ?? ''; } catch { /* malformed */ } }
  return parseRef(ref);
}

/* Words in view, top to bottom, with pictures by their descriptions. Kernel's own window is left out. */
const SKIP = '#kernel-panel, .kx-fab, script, style, noscript, select, [aria-hidden="true"], [inert], .sr-only';
export function wordsInView(max: number): string {
  const root = document.getElementById('content') ?? document.body;
  const roots = [...document.querySelectorAll('.db-modal'), root];   // an open booklet is part of what they see
  const out: string[] = [];
  let n = 0;
  for (const r of roots) {
    const w = document.createTreeWalker(r, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => node instanceof Element
        ? node.matches(SKIP) || getComputedStyle(node).visibility === 'hidden' ? NodeFilter.FILTER_REJECT : node instanceof HTMLImageElement ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP
        : node.textContent?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
    });
    while (n < max && w.nextNode()) {
      const node = w.currentNode;
      const el = node instanceof Element ? node : node.parentElement;
      if (!el || vis(el) <= 0) continue;
      const t = node instanceof HTMLImageElement ? (node.alt ? `[picture: ${node.alt}]` : '') : (node.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (!t || t === out[out.length - 1]) continue;
      out.push(t); n += t.length + 1;
    }
  }
  return out.join(' ').slice(0, max);
}

/** The page in a few lines. `words`: how much of the text in view to include where no question is open. */
export async function pageView(words = 1200): Promise<string> {
  const path = classicPath();
  const title = document.title;
  const lines = [`Page: ${title} (${location.pathname}${location.search}${location.hash})`];
  const paper = openPaper();
  const q = onScreen();
  const topic = /^\/papers\/(\w+)\/topics\/([^/]+)\/?$/.exec(path);
  if (paper) lines.push(`This is the page of past paper ${paper}. "This paper" means this one; read_paper reads all of it.`);
  if (topic) lines.push(`This is the topic page for ${topic[1]} spec point ${decodeURIComponent(topic[2])}: every past-paper part on it.`);
  if (document.querySelector('.mock-total, .mk-inline-ms')) lines.push('The student is marking a mock paper here.');
  else if (document.querySelector('.mock-bar')) lines.push('The student is sitting a mock paper here. Give hints, not answers or mark schemes, unless they clearly ask for the answer.');
  if (q) {
    const name = `${q.paper} question ${q.question}${q.part ? `, part ${q.part}` : ''}`;
    const shown = openCard()?.querySelector('h3')?.textContent?.trim();
    lines.push(`Question on screen: ${name}${shown ? ` (headed "${shown}" on the page)` : ''}. "This question", "this" or "it" usually means this one.`);
    // the text is a help, not a must: never hold an answer up for it
    const file = await Promise.race([getPaper(q.paper).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 2500))]);
    const full = file?.questions.find((x) => x.number === q.question);
    if (file && full) {
      if (paper) lines.push(`The paper: ${file.unit} ${file.unitTitle ?? ''}, ${file.series}, ${file.totalMarks} marks, questions 1 to ${file.questions.length}.`);
      lines.push(`Its words: ${questionText(full).slice(0, 3000)}`, TEXT_WARNING);
    }
  } else {
    const t = wordsInView(words);
    if (t) lines.push(`Words in view: ${t}`);
  }
  if (document.querySelector('.db-modal:not(.db-tucked)')) lines.push('The formula and data booklet is open too.');
  return lines.join('\n');
}
