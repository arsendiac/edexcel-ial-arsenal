/* One question at a time on the redesigned paper page (/next/<subject>/papers/<paper>/): which question is open,
   shared by the question tree (QuestionTree.svelte, in the left-hand window) and the pager under the question
   (QuestionPager.svelte), which are separate islands. Every question is in the page's HTML; picking one marks its
   card .on and the stylesheet shows only that card (flat.css .pq-one). The pick is kept in the URL hash (#q3), the
   same links the live page uses, so links to a question, Back and the Continue chip all land on it. */

import { questionsBarBottom } from './paperQuestionsSheet';

export const qnav = $state({
  q: 0,                         // the open question's number (0 until the tree has started)
  order: [] as number[],        // every question's number, in order
  hidden: [] as number[],       // questions the type filter hides
  exOpen: false,                // phones and tablets: the tree is open as a dropdown
});

/** The questions the student can step through: the type filter's choice, in order. */
export const shown = () => qnav.order.filter((n) => !qnav.hidden.includes(n));

/* The page's scroller: the window, or the canvas while a side window is open (flat.css makes the canvas scroll). */
function scroller(): { el: HTMLElement | null; top: number } {
  const c = document.querySelector<HTMLElement>('.flat .canvas');
  return c && getComputedStyle(c).overflowY === 'auto' ? { el: c, top: c.scrollTop } : { el: null, top: scrollY };
}
function scrollBy(dy: number) {
  const s = scroller();
  if (s.el) s.el.scrollTop += dy; else scrollTo({ top: scrollY + dy, behavior: 'instant' as ScrollBehavior });
}
// how far down the viewport the sticky bar (and, on phones, the question bar) reaches
function covered(): number {
  let y = document.querySelector('.flat .bar')?.getBoundingClientRect().bottom ?? 0;
  const top = document.querySelector<HTMLElement>('.pq-top');
  if (top && top.offsetParent) y = Math.max(y, questionsBarBottom(top));
  return y + 12;
}

/** Open question n (and scroll to one of its parts, by label). */
export function openQuestion(n: number, part?: string, opts: { hash?: boolean; scroll?: boolean } = {}) {
  if (!qnav.order.includes(n)) return;
  qnav.q = n;
  qnav.exOpen = false;
  for (const el of document.querySelectorAll<HTMLElement>('.pq-one .qcard')) el.classList.toggle('on', el.id === `q${n}`);
  document.querySelector('.pq-one')?.classList.add('ready');
  if (opts.hash !== false && location.hash !== `#q${n}`) history.replaceState(history.state, '', `#q${n}`);
  if (opts.scroll === false) return;
  const card = document.getElementById(`q${n}`);
  const target = part ? card?.querySelector<HTMLElement>(`.part[data-resume-anchor="${CSS.escape(part)}"]`) ?? card : card;
  if (!target) return;
  const dy = target.getBoundingClientRect().top - covered();
  // a part always comes into view; a question only if its top has scrolled away above the bar
  if (part || dy < 0) scrollBy(dy);
}

/** The next or previous question the filter shows. */
export function step(dir: 1 | -1) {
  const list = shown();
  const i = list.indexOf(qnav.q);
  const n = list[i + dir];
  if (n !== undefined) openQuestion(n);
}
