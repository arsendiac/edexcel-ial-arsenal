/* Motion from the design book (§6), as Svelte actions and small helpers. Nothing touches the DOM at import time.

   use:indicator   one sliding pill for .tabs / .seg (selected child has aria-selected or aria-pressed = true),
                   or a sliding underline for .subtabs. Snaps on first placement, springs after.
   use:viewIn      the 0.3s view-switch crossfade when an element appears (skipped during the first-load rise-in).
   enter(el)       stagger an element's cards in after a filter change (the CSS reads --i on each child).
   bump(el)        the stat-pill bump when a value changes.
   glint(sel)      a soft accent light follows a MOUSE pointer across matching glass cards.
   reveal(sel)     elements below the fold rise in as they scroll into view, staggered within each batch. */

import { isReducedMotion } from './perf';

/* Moves the pills of some containers. Adding missing pills, measuring and moving are three separate passes: mixed,
   each measurement would make the browser lay the page out again after the move before it. */
function syncInd(cs: Iterable<HTMLElement>, instant = false) {
  const fresh = new Set<HTMLElement>();
  const all = [...cs];
  for (const c of all) {
    if (c.querySelector(':scope>.ind')) continue;
    const ind = document.createElement('span'); ind.className = 'ind'; ind.setAttribute('aria-hidden', 'true');
    c.prepend(ind); c.classList.add('has-ind'); fresh.add(c);
  }
  for (const place of all.map((c) => measureInd(c, instant || fresh.has(c)))) place();
}

function measureInd(c: HTMLElement, instant: boolean): () => void {
  const ind = c.querySelector<HTMLElement>(':scope>.ind')!;
  const sel = c.querySelector<HTMLElement>(':scope>[aria-selected="true"],:scope>[aria-pressed="true"]');
  if (!sel || !sel.offsetParent) return () => { ind.style.opacity = '0'; ind.dataset.placed = ''; };
  const snap = instant || !ind.dataset.placed; // first placement (or reappearing) snaps; every later change slides
  const under = c.classList.contains('subtabs');
  const at = {
    left: sel.offsetLeft + 'px', width: sel.offsetWidth + 'px',
    top: (under ? sel.offsetTop + sel.offsetHeight - 2.5 : sel.offsetTop) + 'px',
    height: under ? '2.5px' : sel.offsetHeight + 'px',
  };
  return () => {
    ind.dataset.placed = '1';
    if (snap) ind.classList.add('no-anim');
    ind.style.opacity = '1';
    Object.assign(ind.style, at);
    // two frames, so one is drawn in the new place before sliding is allowed again
    if (snap) requestAnimationFrame(() => requestAnimationFrame(() => ind.classList.remove('no-anim')));
  };
}

/* One pair of observers for every container, so all the pills on a page are measured together. Both run right after
   the browser's own layout, and once for each new container before it is first drawn. */
let sizes: ResizeObserver | null = null;
let views: IntersectionObserver | null = null;
const inds = new Set<HTMLElement>();

export function indicator(c: HTMLElement) {
  const onSeen = (es: { target: Element }[]) => syncInd(new Set(es.map((e) => e.target as HTMLElement)));
  sizes ??= new ResizeObserver(onSeen);
  // a container that was hidden has zero size; re-measure when anything above it is shown again
  views ??= new IntersectionObserver(onSeen);
  if (inds.size === 0) document.fonts?.ready.then(() => requestAnimationFrame(() => syncInd(inds, true)));
  inds.add(c);
  // said now, not when the pill is added: a selected button that has already had its own background would fade it out
  // behind the pill, which looks like two pills whenever a container is made afresh (the side window's Booklet tab)
  c.classList.add('has-ind');
  const mo = new MutationObserver(() => syncInd([c]));
  mo.observe(c, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected', 'aria-pressed'] });
  sizes.observe(c); views.observe(c);
  return { destroy() { mo.disconnect(); sizes!.unobserve(c); views!.unobserve(c); inds.delete(c); } };
}

export function fadeIn(el: HTMLElement | null | undefined) {
  if (!el || isReducedMotion()) return;
  el.classList.remove('view-in'); void el.offsetWidth; el.classList.add('view-in');
}
export function viewIn(el: HTMLElement) {
  if (!document.documentElement.classList.contains('booting')) fadeIn(el);
}

export function enter(el: HTMLElement | null | undefined, selector?: string, prop = '--i', cap = 14) {
  if (!el || isReducedMotion()) return;
  if (selector) el.querySelectorAll<HTMLElement>(selector).forEach((c, i) => c.style.setProperty(prop, String(Math.min(i, cap))));
  el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter');
  clearTimeout((el as any)._et); (el as any)._et = setTimeout(() => el.classList.remove('enter'), 1800);
}

export function bump(el: HTMLElement) { if (isReducedMotion()) return; el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }

let glintSels = new Set<string>();
export function glint(sel: string) {
  if (glintSels.size === 0) {
    document.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || isReducedMotion() || document.documentElement.getAttribute('data-glass') === 'off') return;
      const el = (e.target as Element).closest?.<HTMLElement>([...glintSels].join(','));
      if (!el) return;
      el.classList.add('glint');
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', e.clientX - r.left + 'px'); el.style.setProperty('--my', e.clientY - r.top + 'px');
    }, { passive: true });
  }
  glintSels.add(sel);
}

/* reveal: each matching element (present now) is hidden with .rv and gets .in the first time it enters the viewport.
   Elements that scroll in together stagger by --rd. Only elements marked here are ever hidden, so cards a filter
   redraws later (new nodes) just show. Skipped entirely under reduced motion, leaving everything visible.
   Elements already on screen when it runs are left alone: hiding them would blank them for a frame and fade them
   back in, which after a page-to-page transition looks like the new page loading twice. */
export function reveal(sel: string, signal?: AbortSignal) {
  if (isReducedMotion() || !('IntersectionObserver' in window)) return;
  const seen = new WeakSet<Element>();
  const io = new IntersectionObserver((entries) => {
    let k = 0;
    for (const e of entries) {
      const el = e.target as HTMLElement;
      // the first report says where each element starts, without measuring (which would force a layout mid-load)
      if (!seen.has(el)) {
        seen.add(el);
        if (e.isIntersecting) io.unobserve(el); else el.classList.add('rv');
        continue;
      }
      if (!e.isIntersecting) continue;
      const d = Math.min(k++, 8) * 55;
      el.style.setProperty('--rd', `${d}ms`);
      el.classList.add('in');
      io.unobserve(el);
      // once it has landed, hand the element back to its own transitions (a card's quick hover lift)
      setTimeout(() => { el.classList.remove('rv', 'in'); el.style.removeProperty('--rd'); }, d + 800);
    }
  }, { rootMargin: '0px 0px -6% 0px' });
  // a page swapped out by the soft navigation stops watching its elements
  signal?.addEventListener('abort', () => io.disconnect());
  for (const el of document.querySelectorAll<HTMLElement>(sel)) io.observe(el);
}
