/* "Continue where you left off": remembers the exact place a student last was (the full URL, including a tool's
   #view, and how far down the page) so the home page's Continue chip (NowChip.svelte) can take them straight back,
   down to the question part they were solving.

   A raw scroll offset isn't enough on a past paper: its crops load lazily, so the same scrollY lands somewhere else
   next time. Pages mark the blocks worth coming back to with data-resume-anchor="<label>" (a paper marks each
   question and each part), and we save the top-most one on screen plus how far into it the student had scrolled.
   scrollY is kept as the fallback for pages without anchors (the tools).

   Everything stays in this browser (localStorage, arsenal-resume), like every other bit of progress on the site. */
import { store } from './util';
import { mapPathToLayout } from './layoutChoice';

export interface ResumePoint {
  href: string;      // pathname + search + hash, exactly as it was
  title: string;     // what the chip calls the page, e.g. 'Kinetics Lab' or 'WCH14 January 2024'
  tool?: string;     // a tool's slug, so the chip can show its score
  anchor?: string;   // the data-resume-anchor in view, e.g. '5(b)(ii)'
  offset?: number;   // px scrolled past that anchor's top
  y: number;         // plain scrollY, the fallback
  at: number;
}

const KEY = 'resume';
const GO = 'arsenal-resume-go';   // sessionStorage: set by the chip, so only a click on it restores the position
const TOP = 72;                   // the sticky bar covers roughly this much of the top of the page

export const readResume = () => store.get<ResumePoint | null>(KEY, null);

/** The chip calls this as the student clicks it: the next page load, if it is that page, scrolls back. */
export function markResumeGo(href: string) { try { sessionStorage.setItem(GO, href); } catch { /* storage blocked */ } }

const here = () => location.pathname + location.search + location.hash;

/* The page's scroller. Usually the window; on the redesigned pages the canvas scrolls instead while a side window is
   open (the docked booklet, a paper's question tree: flat.css), so both saving and restoring use whichever it is. */
function canvasScroller(): HTMLElement | null {
  const c = document.querySelector<HTMLElement>('.flat .canvas');
  return c && getComputedStyle(c).overflowY === 'auto' ? c : null;
}
const scrollTop = () => canvasScroller()?.scrollTop ?? scrollY;

function anchorInView(): { anchor: string; offset: number } | undefined {
  // Of the anchors whose bottom is still below the bar, the last one whose top is above it is the one being read.
  let best: { anchor: string; offset: number } | undefined;
  for (const el of document.querySelectorAll<HTMLElement>('[data-resume-anchor]')) {
    const r = el.getBoundingClientRect();
    if (r.bottom <= TOP) continue;
    if (r.top > TOP && best) break;
    best = { anchor: el.dataset.resumeAnchor!, offset: Math.round(TOP - r.top) };
    if (r.top > TOP) break;
  }
  return best;
}

const trimSlash = (s: string) => s.replace(/\/+$/, '') || '/';
function canonicalPath(hrefOrPath: string): string {
  try {
    const raw = new URL(hrefOrPath, location.href).pathname;
    const classic = mapPathToLayout(raw, 'classic')?.pathname ?? raw;
    return trimSlash(classic);
  } catch {
    return trimSlash(hrefOrPath);
  }
}
function canonicalHref(href: string): string {
  try {
    const u = new URL(href, location.href);
    return `${canonicalPath(u.pathname)}${u.search}${u.hash}`;
  } catch {
    return href;
  }
}

/** Scroll back to a saved point, re-applying while late images shift the page, until the student scrolls. */
function restore(p: ResumePoint): Promise<void> {
  return new Promise((done) => {
    let stop = false;
    const cancel = () => { stop = true; };
    const opts = { once: true, passive: true } as const;
    addEventListener('wheel', cancel, opts); addEventListener('touchstart', cancel, opts); addEventListener('keydown', cancel, opts);
    // On one-question-at-a-time /next/ paper views, activate the saved question card first if it is hidden.
    const initialEl = p.anchor ? document.querySelector<HTMLElement>(`[data-resume-anchor="${CSS.escape(p.anchor)}"]`) : null;
    const hiddenCard = initialEl?.closest<HTMLElement>('.pq-one .qcard:not(.on)');
    if (hiddenCard?.id && location.hash !== `#${hiddenCard.id}`) {
      history.replaceState(history.state, '', `#${hiddenCard.id}`);
      dispatchEvent(new HashChangeEvent('hashchange'));
    }
    const apply = () => {
      if (stop) return;
      const el = p.anchor ? document.querySelector<HTMLElement>(`[data-resume-anchor="${CSS.escape(p.anchor)}"]`) : null;
      const y = el ? el.getBoundingClientRect().top + scrollTop() - TOP + (p.offset ?? 0) : p.y;
      const c = canvasScroller();
      if (c) c.scrollTop = Math.max(0, y); else scrollTo({ top: Math.max(0, y), behavior: 'instant' as ScrollBehavior });
    };
    let n = 0;
    const tick = () => { apply(); if (!stop && ++n < 12) setTimeout(tick, 250); else done(); };
    tick();
  });
}

/** Called once by the layouts on pages worth coming back to (every tool, every past paper). */
export async function trackResume(meta: { title: string; tool?: string }) {
  let go: string | null = null;
  try { go = sessionStorage.getItem(GO); sessionStorage.removeItem(GO); } catch { /* storage blocked */ }
  const saved = readResume();
  if (
    go &&
    saved &&
    canonicalHref(go) === canonicalHref(saved.href) &&
    canonicalPath(location.pathname) === canonicalPath(saved.href)
  ) {
    await restore(saved);
  }

  const save = () => {
    const a = anchorInView();
    store.set(KEY, { href: here(), title: meta.title, tool: meta.tool, anchor: a?.anchor, offset: a?.offset, y: Math.round(scrollTop()), at: Date.now() } satisfies ResumePoint);
  };
  let t = 0;
  const later = () => { clearTimeout(t); t = window.setTimeout(save, 400); };
  addEventListener('scroll', later, { passive: true });
  document.querySelector('.flat .canvas')?.addEventListener('scroll', later, { passive: true });
  addEventListener('hashchange', save);
  addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(); });
  save();
}
