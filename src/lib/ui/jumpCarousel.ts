/* The question jumper's carousel (paper and mock pages): arrows at each end of a sideways-scrolling strip.
   Hover an arrow and the strip glides that way, faster the longer you stay; click it for a page's worth.
   Each end fades out while there's more beyond it, and its arrow only shows then.

   Markup: .q-jump-track > button.q-jump-arrow[data-dir="-1"], .q-jump-list, button.q-jump-arrow[data-dir="1"]
   Any other row of sideways pills uses it too, with its own class names passed in (the owner's rule: a pill row that
   overflows gets arrows at both ends, never a scrollbar). The generic version is .car-track / .car-list / .car-arrow,
   styled in src/styles/controls.css (the unit pills and the Formula & Data Booklet's tabs use it). */

const reduced = () => document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;

export function carousel(track: HTMLElement, sel: { list: string; arrow: string } = { list: '.q-jump-list', arrow: '.q-jump-arrow' }): { destroy(): void } {
  const list = track.querySelector<HTMLElement>(sel.list);
  const arrows = [...track.querySelectorAll<HTMLButtonElement>(sel.arrow)];
  if (!list) return { destroy() {} };

  const update = () => {
    const max = list.scrollWidth - list.clientWidth;
    track.toggleAttribute('data-prev', list.scrollLeft > 2);
    track.toggleAttribute('data-next', list.scrollLeft < max - 2);
  };

  // hover: glide, starting slow (0.25 px/ms) and building to 1.1 px/ms over about a second
  let raf = 0, dir = 0, since = 0, last = 0;
  const step = (t: number) => {
    const dt = Math.min(48, t - last); last = t;
    const speed = Math.min(1.1, 0.25 + (t - since) / 1200);
    list.scrollLeft += dir * speed * dt;
    const max = list.scrollWidth - list.clientWidth;
    if ((dir < 0 && list.scrollLeft <= 0) || (dir > 0 && list.scrollLeft >= max)) return stop();
    raf = requestAnimationFrame(step);
  };
  const start = (d: number) => {
    stop(); dir = d;
    list.style.scrollSnapType = 'none';   // snapping fights a gliding scroll
    since = last = performance.now();
    raf = requestAnimationFrame(step);
  };
  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0; dir = 0;
    list!.style.scrollSnapType = '';
  }

  const off: (() => void)[] = [];
  const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
    el.addEventListener(type, fn, opts);
    off.push(() => el.removeEventListener(type, fn, opts));
  };

  for (const a of arrows) {
    const d = Number(a.dataset.dir) || 1;
    // only a mouse or pen hovering: a tap fires pointerenter too, and that would race the click
    on(a, 'pointerenter', (e) => { if (e.pointerType !== 'touch' && !reduced()) start(d); });
    on(a, 'pointerleave', stop);
    on(a, 'click', () => {
      stop();
      list.scrollBy({ left: d * Math.max(120, list.clientWidth * 0.8), behavior: reduced() ? 'auto' : 'smooth' });
    });
  }
  on(list, 'scroll', update, { passive: true });

  const ro = new ResizeObserver(update);   // also runs once now, after the page's own layout, so nothing is forced early
  ro.observe(list);
  // the type filter hides pills and the mock page re-renders them: the strip's width changes without a resize
  const mo = new MutationObserver(update);
  mo.observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] });

  return { destroy() { stop(); ro.disconnect(); mo.disconnect(); off.forEach((f) => f()); } };
}
