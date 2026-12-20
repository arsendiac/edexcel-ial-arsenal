/* The redesign's right-hand side window, shared by Kernel and the formula booklet: a second window beside the canvas
   (flat.css, "Docked booklet"). One of them shows at a time, with tabs to switch (SideTabs.svelte): side by side they
   would leave the paper too little room. Each keeps its own chat, section and scroll position while the other is in front.

   <html data-booklet-docked> is what makes the page give way, whichever of the two is showing (the name is from when only
   the booklet could dock). The width, the resizing and lining up with the canvas are here once, so both feel the same.

   Only on the redesigned pages, on a desktop, in a window wide enough for two columns. The state lives in the module, so
   it lasts through a soft navigation; boot-site.js reads 'arsenal-side' to make room before first paint on a full load. */
import { tick } from 'svelte';
import { store } from '../util';
import { onSurface } from '../surface';

export type SideApp = 'kernel' | 'booklet';
export const side = $state({
  show: null as SideApp | null,
  can: false,        // is there room to dock on this page
  w: 0,              // the width in px; 0 means the CSS default (--db-dock-w in controls.css)
  dragging: false,
});

const root = () => document.documentElement;
let winW = 0;        // the window's width, so a kept width is clamped again when the window shrinks
const clamp = (w: number) => Math.round(Math.min(Math.max(w, 320), Math.min(760, winW * 0.6)));

/* Docking swaps the page's scroller (the window <-> the canvas), so the reading position is carried across. */
function apply() {
  const r = root(), d = side.show !== null;
  if (d && side.w) r.style.setProperty('--db-dock-w', `${clamp(side.w)}px`); else r.style.removeProperty('--db-dock-w');
  try { sessionStorage.setItem('arsenal-side', side.show ?? ''); } catch { /* storage blocked */ }
  if (d === r.hasAttribute('data-booklet-docked')) return;
  const canvas = document.querySelector<HTMLElement>('.flat .canvas');
  // only when the scroller really changes: a page's own side window may already have made the canvas scroll
  const scrolls = () => !!canvas && getComputedStyle(canvas).overflowY === 'auto';
  const before = scrolls();
  const y = before ? canvas!.scrollTop : scrollY;
  r.toggleAttribute('data-booklet-docked', d);
  if (scrolls() !== before) { if (scrolls()) canvas!.scrollTop = y; else scrollTo(0, y); }
}

let slideT: ReturnType<typeof setTimeout> | undefined;
/** Puts `who` in the side window. The other one sees side.show change and steps back by itself. */
export function takeSide(who: SideApp) {
  if (side.show === who) return;
  // slides in only when the window itself opens: not on a tab switch, and not when a page loads with it open
  if (!side.show && !root().hasAttribute('data-booklet-docked')) {
    root().setAttribute('data-side-in', '');
    clearTimeout(slideT);
    slideT = setTimeout(() => root().removeAttribute('data-side-in'), 400);
  }
  side.show = who;
  apply();
}
export function leaveSide(who: SideApp) {
  if (side.show !== who) return;
  side.show = null;
  apply();
}

/** Lines the window's top up with the canvas's (below the contribute ribbon, if it's showing). Returns a cleanup. */
export function lineUp(): () => void {
  const canvas = document.querySelector<HTMLElement>('.flat .canvas');
  if (!canvas) return () => {};
  const place = () => root().style.setProperty('--db-dock-top', `${canvas.getBoundingClientRect().top}px`);
  place();
  const ro = new ResizeObserver(place);
  ro.observe(canvas);
  return () => ro.disconnect();
}

let started = false;
/** Whether docking is possible here. Each app calls it first thing when it mounts. */
export function startSide() {
  const fit = () => {
    const r = root();
    winW = innerWidth;
    side.can = r.dataset.ui === 'flat' && r.dataset.surface === 'desktop' && innerWidth >= 1100;
    if (side.show) apply();
  };
  if (!started) {
    started = true;
    side.w = store.get('booklet-dock-w', 0);
    addEventListener('resize', fit);
    onSurface(fit);   // worked out a frame after a resize
  }
  fit();
}

const ready = new Set<SideApp>();
/** Called once an app has reopened itself, or not. When both have, room made before first paint for neither is given back. */
export function sideReady(who: SideApp) {
  ready.add(who);
  if (ready.size === 2) setTimeout(apply, 50);
}

/* ---------- resizing ---------- */
/* What's kept is the width it really got, as for the question list (explorerDock.ts): with that list open too, flat.css
   caps this window, and the next drag or key press has to start from what the student sees. */
async function keep(box: HTMLElement) {
  await tick();
  if (box.offsetWidth) side.w = clamp(box.offsetWidth);
  apply();
  store.set('booklet-dock-w', side.w);
}
export function sideDrag(e: PointerEvent, box: HTMLElement) {
  if (e.button !== 0) return;
  e.preventDefault();
  const h = e.currentTarget as HTMLElement;
  h.setPointerCapture(e.pointerId);
  side.dragging = true;
  const r = box.getBoundingClientRect();
  const right = r.right + e.clientX - r.left;   // keep the grabbed point under the pointer
  const end = new AbortController();
  const up = () => { end.abort(); side.dragging = false; void keep(box); };
  h.addEventListener('pointermove', (ev) => { side.w = clamp(right - ev.clientX); apply(); }, { signal: end.signal });
  h.addEventListener('pointerup', up, { signal: end.signal });
  h.addEventListener('pointercancel', up, { signal: end.signal });
}
export function sideKey(e: KeyboardEvent, box: HTMLElement) {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault();
  side.w = clamp(box.offsetWidth + (e.key === 'ArrowLeft' ? 1 : -1) * (e.shiftKey ? 80 : 24));
  apply();
  void keep(box);
}
