/* The question list's window on the redesigned paper, topic, mock and question-bank pages (<aside id="pq-ex">, whose
   header is ExplorerHead.svelte). It works like the formula booklet on the other side (DataBooklet.svelte):
   - on a desktop it's a window beside the canvas (<html data-explorer>, flat.css makes room) or a dropdown from the
     question bar, whichever the student last chose ('paper-tree-mode': 'side' or 'drop');
   - hiding the side window only tucks it away ('paper-tree-hidden'): the question bar brings it back as a side window,
     not as a dropdown;
   - the gutter between it and the canvas is its resize handle (drag, or arrow keys), and the width is kept
     ('paper-tree-w'). flat.css caps the width, so the canvas always keeps room to read.
   Phones, tablets and narrow windows always get the dropdown; that doesn't change the choice kept for a desktop.
   The choices are shared by all four pages and applied before first paint by explorerBoot.ts. */
import { store } from '../util';
import { onSurface } from '../surface';
import { paperQuestionsSheet } from './paperQuestionsSheet';

type Mode = 'side' | 'drop';

export interface ExplorerDock { destroy: () => void }

const MIN_W = 208, MAX_W = 560;
const root = () => document.documentElement;
/** Wider than this, the list squeezes the top bar, which then goes compact (flat.css). Also in explorerBoot.ts. */
const tellWide = (w: number) => root().toggleAttribute('data-ex-wide', w > 330);

/** The mounted dock's "bring the side window back", for the question bar's button. False if it belongs in a dropdown. */
let bringBack: (() => boolean) | null = null;

/** The question bar's button: whether the dropdown should be open now. Opens the list where it was last used. */
export function toggleExplorer(open: boolean): boolean {
  if (open) return false;
  if (bringBack?.()) return false;
  if (!paperQuestionsSheet()) placeDrop();
  return true;
}

/* The dropdown hangs just under the question bar. Opening it first scrolls the bar up to where it sticks, so the list
   has the rest of the screen to itself. */
function placeDrop() {
  const bar = document.querySelector<HTMLElement>('.pq-top');
  if (!bar) return;
  const dy = bar.getBoundingClientRect().top - parseFloat(getComputedStyle(bar).top || '0');
  if (dy > 1) {
    const c = document.querySelector<HTMLElement>('.flat .canvas');
    if (c && getComputedStyle(c).overflowY === 'auto') c.scrollTop += dy; else scrollTo({ top: scrollY + dy, behavior: 'instant' as ScrollBehavior });
  }
  root().style.setProperty('--ex-drop', `${Math.round(bar.getBoundingClientRect().bottom + 8)}px`);
}

/** Starts the window. `setOpen` opens or closes the page's dropdown. */
export function mountExplorerDock(setOpen: (open: boolean) => void): ExplorerDock {
  const r = root();
  const canvas = document.querySelector<HTMLElement>('.flat .canvas');
  if (!canvas) return { destroy: () => {} };
  const ctl = new AbortController();
  const { signal } = ctl;

  let hidden = false, mode: Mode = 'side';
  const read = () => {
    hidden = store.get<boolean>('paper-tree-hidden', hidden);
    mode = store.get<Mode>('paper-tree-mode', mode) === 'drop' ? 'drop' : 'side';
    const w = store.get<number>('paper-tree-w', 0);
    if (w > 0) r.style.setProperty('--ex-want', `${w}px`);
    tellWide(w);
  };
  const wide = () => r.dataset.surface === 'desktop' && innerWidth >= 1024;
  const fit = () => {
    const on = wide() && mode === 'side' && !hidden;
    if (on) setOpen(false);   // docked, there's no dropdown, and Hide mustn't bring one back
    if (on === r.hasAttribute('data-explorer')) return;
    // the canvas becomes (or stops being) the scroller: keep the reading position
    const was = getComputedStyle(canvas).overflowY === 'auto';
    const y = was ? canvas.scrollTop : scrollY;
    r.toggleAttribute('data-explorer', on);
    const now = getComputedStyle(canvas).overflowY === 'auto';
    if (now !== was) { if (now) canvas.scrollTop = y; else scrollTo(0, y); }
  };
  // its top lines up with the canvas's, below the contribute ribbon
  const place = () => r.style.setProperty('--ex-top', `${canvas.getBoundingClientRect().top}px`);
  const refit = () => { fit(); place(); };
  /* The choices are kept for every paper, so read them again whenever this page could be out of date: back from the
     browser's back/forward cache, prerendered on hover before one changed, or changed in another tab. */
  const sync = () => { read(); refit(); };

  const aside = () => document.getElementById('pq-ex');
  const focusSoon = (sel: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(sel)?.focus());
  const hide = () => {
    const had = !!aside()?.contains(document.activeElement);
    hidden = true; store.set('paper-tree-hidden', true);
    fit();
    if (had) focusSoon('.pq-which');
  };
  const asSide = () => {
    mode = 'side'; hidden = false;
    store.set('paper-tree-mode', mode); store.set('paper-tree-hidden', false);
    refit();
    focusSoon('#pq-ex .qt-row.on');
  };
  const asDrop = () => {
    mode = 'drop'; store.set('paper-tree-mode', mode);
    fit();
    setOpen(toggleExplorer(false));
  };
  const back = () => {
    if (!wide() || mode !== 'side') return false;
    asSide();
    return true;
  };
  bringBack = back;

  /* ---------- resizing ---------- */
  const handle = () => aside()?.querySelector<HTMLElement>('[data-ex-resize]');
  const tell = () => { const h = handle(), w = aside()?.offsetWidth; if (h && w) h.setAttribute('aria-valuenow', String(w)); };
  const want = (w: number) => { r.style.setProperty('--ex-want', `${Math.round(Math.min(Math.max(w, MIN_W), MAX_W))}px`); tellWide(w); };
  // what's kept is the width it really got, after flat.css's cap, so the next drag or key press starts from there
  const keepW = () => { const w = aside()?.offsetWidth; if (w) { want(w); store.set('paper-tree-w', w); tell(); } };
  function drag(e: PointerEvent, h: HTMLElement) {
    if (e.button !== 0) return;
    e.preventDefault();
    h.setPointerCapture(e.pointerId);
    h.classList.add('on');
    r.setAttribute('data-ex-drag', '');
    const left = aside()!.getBoundingClientRect().left;
    const off = aside()!.getBoundingClientRect().right - e.clientX;   // keep the grabbed point under the pointer
    const end = new AbortController();
    h.addEventListener('pointermove', (ev) => want(ev.clientX + off - left), { signal: end.signal });
    const up = () => { end.abort(); h.classList.remove('on'); r.removeAttribute('data-ex-drag'); keepW(); };
    h.addEventListener('pointerup', up, { signal: end.signal });
    h.addEventListener('pointercancel', up, { signal: end.signal });
  }

  document.addEventListener('pointerdown', (e) => {
    const h = (e.target as Element).closest?.<HTMLElement>('[data-ex-resize]');
    if (h) drag(e, h);
  }, { signal });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { setOpen(false); return; }
    if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || !(e.target as Element).closest?.('[data-ex-resize]')) return;
    e.preventDefault();
    want(aside()!.offsetWidth + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 80 : 24));
    keepW();
  }, { signal });
  document.addEventListener('focusin', (e) => { if ((e.target as Element).closest?.('[data-ex-resize]')) tell(); }, { signal });

  document.addEventListener('click', (e) => {
    const b = (e.target as Element).closest?.('[data-ex-hide],[data-ex-dock],[data-ex-drop],[data-ex-close]');
    if (!b) return;
    if (b.hasAttribute('data-ex-hide')) hide();
    else if (b.hasAttribute('data-ex-dock')) asSide();
    else if (b.hasAttribute('data-ex-drop')) asDrop();
    else setOpen(false);
  }, { signal });

  const ro = new ResizeObserver(place);
  ro.observe(canvas);
  addEventListener('resize', refit, { signal });
  // the surface is worked out a frame after a resize, so a window maximised from phone size refits then
  const offSurface = onSurface(refit);
  addEventListener('pageshow', (e) => { if (e.persisted) sync(); }, { signal });
  document.addEventListener('prerenderingchange', sync, { signal });
  addEventListener('storage', (e) => { if (e.key?.startsWith('arsenal-paper-tree-')) sync(); }, { signal });
  sync();

  return {
    destroy: () => {
      ctl.abort();
      ro.disconnect();
      offSurface();
      if (bringBack === back) bringBack = null;
      r.removeAttribute('data-explorer');
      r.removeAttribute('data-ex-open');
      r.removeAttribute('data-ex-drag');
    },
  };
}
