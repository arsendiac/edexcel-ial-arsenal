/* What the control centre can do to the page that's open: start solving, open this question's mark scheme, go to a
   question, work the mock's clock. It presses the page's own buttons wherever there is one, so an action here can never
   do something different from the button, and one that isn't on the page isn't offered. */
import { onScreen, openPaper } from '../kernel/view';
import { setSolveOn, solve } from '../papers/solve.svelte';
import type { CmdItem } from '../searchIndex';

const seen = (el: Element | null | undefined): el is HTMLElement => !!el && (el as HTMLElement).getClientRects().length > 0;
const cards = () => [...document.querySelectorAll<HTMLElement>('.questions .qcard')];
/** The question in front of the student: the one shown alone, or the one filling most of the screen. */
function card(): HTMLElement | null {
  const one = cards().find((c) => c.classList.contains('on') && seen(c));
  if (one) return one;
  const part = (c: HTMLElement) => { const r = c.getBoundingClientRect(); return Math.min(r.bottom, innerHeight) - Math.max(r.top, 0); };
  return cards().filter((c) => seen(c) && part(c) > 0).sort((a, b) => part(b) - part(a))[0] ?? null;
}
const num = (c: Element) => Number(/^m?q(\d+)$/.exec(c.id)?.[1]) || 0;

/** The numbers of the questions on this page, if it's a paper or a mock. */
export const questionNumbers = () => cards().map(num).filter(Boolean);

/** Goes to a question of the paper or mock that's open. */
export function goToQuestion(n: number) {
  const c = document.getElementById(`mq${n}`) ?? document.getElementById(`q${n}`);
  if (!c) return;
  // one question at a time: the question tree's own row opens it, and works for a hidden tree too
  const row = [...document.querySelectorAll<HTMLElement>('#pq-ex .qt-q')].find((b) => Number(/\d+/.exec(b.querySelector('.qt-name')?.textContent ?? '')?.[0]) === n);
  if (row) row.click(); else c.scrollIntoView({ block: 'start' });
}

export function pageActions(): CmdItem[] {
  const out: CmdItem[] = [];
  const add = (id: string, title: string, sub: string, keywords: string, run: () => unknown, more: Partial<CmdItem> = {}) =>
    out.push({ id: `here-${id}`, title, sub, tag: 'This page', keywords: `${keywords} this page here`, boost: 4, group: 'On this page', changes: true, run, ...more });

  const c = card(), n = c ? num(c) : 0, q = onScreen();
  const name = n ? `Question ${n}` : 'This question';
  if (document.querySelector('.sb-top')) {
    add('solve', solve.on ? 'Stop solving on the page' : 'Start solving', solve.on ? 'Hides the answer boxes. Your answers are kept' : 'Type or write your answers here, then get them marked',
      'solve answer questions write type pen', () => setSolveOn(!solve.on));
  }
  if (c) {
    const ms = c.querySelector<HTMLDetailsElement>('details.ms');
    if (seen(ms)) add('ms', ms.open ? 'Hide the mark scheme' : 'Show the mark scheme', name, 'mark scheme ms answer answers open question',
      () => { ms.open = !ms.open; if (ms.open) ms.scrollIntoView({ block: 'nearest' }); }, { boost: 5 });   // above the PDF of the same name
    const ask = c.querySelector<HTMLElement>('[data-kernel]');
    if (ask) add('ask', 'Ask Kernel about this question', q ? `${name}, with its mark scheme` : name, 'kernel ai help explain question stuck', () => setTimeout(() => ask.click(), 0), { changes: false });
    const all = questionNumbers(), i = all.indexOf(n);
    if (n && all[i + 1]) add('next', 'Next question', `Question ${all[i + 1]}`, 'next question forward', () => goToQuestion(all[i + 1]), { changes: false });
    if (n && i > 0) add('prev', 'Previous question', `Question ${all[i - 1]}`, 'previous question back last', () => goToQuestion(all[i - 1]), { changes: false });
  }
  if (openPaper()) {
    for (const a of document.querySelectorAll<HTMLAnchorElement>('.pq-acts a[href*="://"], .originals a[href*="://"]')) {
      const ms = /mark/i.test(a.textContent ?? '');
      add(ms ? 'pdf-ms' : 'pdf-qp', ms ? 'Mark scheme PDF' : 'Question paper PDF', 'The original, where it was shared from', `pdf download original print ${ms ? 'mark scheme ms' : 'question paper qp'}`, () => a.click(), { changes: false });
    }
  }
  const own = document.querySelector<HTMLButtonElement>('.own-ai>button');
  if (seen(own)) add('own-ai', `Use ${openPaper() ? 'this paper' : 'these questions'} in your own AI`, 'A study pack for Claude, ChatGPT or Gemini', 'claude chatgpt gemini study pack pdf own ai tutor project gem', () => setTimeout(() => own.click(), 0), { changes: false });
  // a mock's own bar: its clock, marking and PDFs, under the names on the buttons
  const bar = document.querySelector('.mock-bar');
  if (bar) for (const b of bar.querySelectorAll<HTMLButtonElement>('button')) {
    const t = b.textContent?.trim() ?? '';
    if (!t || b.disabled || !seen(b) || b.closest('.sb-top')) continue;
    const timer = !!b.closest('.timer');
    add(`mock-${t}`, timer ? `${t} the clock` : t, 'This mock', `mock ${timer ? 'timer time clock' : ''} exam paper`, () => b.click());
  }
  const mark = document.querySelector<HTMLButtonElement>('.sb .sb-acts .primary');
  if (seen(mark) && !mark.disabled) add('mark', mark.textContent!.trim(), 'Multiple choice by its key, the rest by Kernel with your own AI allowance', 'mark check score whole paper answers', () => mark.click());

  const common = { boost: 0, group: undefined, changes: false };
  add('print', 'Print this page', 'Or save it as a PDF', 'print pdf paper', () => setTimeout(() => print(), 50), common);
  add('copy', 'Copy a link to this page', location.pathname, 'copy link share url address', async () => { await navigator.clipboard.writeText(location.href); return 'Link copied'; }, { ...common, keep: true });
  if (document.fullscreenEnabled) add('full', document.fullscreenElement ? 'Leave full screen' : 'Full screen', 'Hides the browser around the page', 'fullscreen full screen focus', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()), { ...common, changes: true });
  add('back', 'Go back', 'The page before this one', 'back previous page', () => history.back(), common);
  return out;
}
