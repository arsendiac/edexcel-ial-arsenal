/* Accessibility settings engine, live-region announcer, reading guide ruler, and modal focus trap.
   Stored under arsenal-a11y in localStorage (JSON), included automatically in the progress backup file.
   The inline script in Base.astro / Shell.astro / Sim.astro restores the root data-* attributes before first paint
   so font, spacing, text scale and colour-blind mode never flash. Nothing touches the DOM until initA11y() runs. */

import { store } from './util';

export type TextPct = 90 | 100 | 115 | 130 | 150;
export type FontPref = 'default' | 'dyslexia';
export type SpacingPref = 'default' | 'relaxed';

export interface A11ySettings {
  textSize: TextPct;
  font: FontPref;
  spacing: SpacingPref;
  colorBlind: boolean;
  readingGuide: boolean;
  readAsText: boolean;
}

export const TEXT_SIZES: readonly TextPct[] = [90, 100, 115, 130, 150];

const DEFAULTS: A11ySettings = {
  textSize: 100,
  font: 'default',
  spacing: 'default',
  colorBlind: false,
  readingGuide: false,
  readAsText: false,
};

const state: A11ySettings = { ...DEFAULTS };
const listeners = new Set<(a: A11ySettings) => void>();
let started = false;
let guideEl: HTMLDivElement | null = null;
let guideWired = false;
let liveEl: HTMLDivElement | null = null;

function syncGuide(on: boolean) {
  if (typeof document === 'undefined') return;
  if (on) {
    if (!guideEl) {
      guideEl = document.createElement('div');
      guideEl.className = 'a11y-guide';
      guideEl.setAttribute('aria-hidden', 'true');
      document.body.appendChild(guideEl);
    }
    guideEl.hidden = false;
    if (!guideWired) {
      guideWired = true;
      const move = (y: number) => {
        if (guideEl && !guideEl.hidden) guideEl.style.setProperty('--gy', `${Math.round(y)}px`);
      };
      document.addEventListener('pointermove', (e) => move(e.clientY), { passive: true });
      document.addEventListener('focusin', (e) => {
        const el = e.target as HTMLElement | null;
        if (!el?.getBoundingClientRect) return;
        const r = el.getBoundingClientRect();
        if (r.height > 0) move(r.top + r.height / 2);
      });
    }
  } else if (guideEl) {
    guideEl.hidden = true;
  }
}

function apply() {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (state.textSize === 100) {
    root.removeAttribute('data-a11y-text');
    root.style.removeProperty('--a11y-scale');
  } else {
    root.setAttribute('data-a11y-text', String(state.textSize));
    root.style.setProperty('--a11y-scale', String(state.textSize / 100));
  }
  if (state.font === 'dyslexia') {
    root.setAttribute('data-font', 'dyslexia');
  } else {
    root.removeAttribute('data-font');
  }
  if (state.spacing === 'relaxed') root.setAttribute('data-spacing', 'relaxed');
  else root.removeAttribute('data-spacing');
  if (state.colorBlind) root.setAttribute('data-colorblind', 'on');
  else root.removeAttribute('data-colorblind');
  if (state.readAsText) root.setAttribute('data-read-text', 'on');
  else root.removeAttribute('data-read-text');
  syncGuide(state.readingGuide);
  const snap = { ...state };
  listeners.forEach((f) => f(snap));
}

function load() {
  const saved = store.get<Partial<A11ySettings> | null>('a11y', null);
  if (!saved || typeof saved !== 'object') {
    Object.assign(state, DEFAULTS);
    return;
  }
  state.textSize = TEXT_SIZES.includes(saved.textSize as TextPct) ? (saved.textSize as TextPct) : DEFAULTS.textSize;
  state.font = saved.font === 'dyslexia' ? 'dyslexia' : 'default';
  state.spacing = saved.spacing === 'relaxed' ? 'relaxed' : 'default';
  state.colorBlind = typeof saved.colorBlind === 'boolean' ? saved.colorBlind : false;
  state.readingGuide = typeof saved.readingGuide === 'boolean' ? saved.readingGuide : false;
  state.readAsText = typeof saved.readAsText === 'boolean' ? saved.readAsText : false;
}

export function getA11y(): A11ySettings {
  if (!started && typeof window !== 'undefined') load();
  return { ...state };
}

export function onA11y(f: (a: A11ySettings) => void) {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

export function setA11y(patch: Partial<A11ySettings>) {
  Object.assign(state, patch);
  store.set('a11y', state);
  apply();
}

export function resetA11y() {
  Object.assign(state, DEFAULTS);
  store.set('a11y', state);
  apply();
}

export function hasCustomA11y(a: A11ySettings): boolean {
  return a.textSize !== 100 || a.font !== 'default' || a.spacing !== 'default' || a.colorBlind || a.readingGuide || a.readAsText;
}

export function initA11y() {
  if (started || typeof window === 'undefined') return;
  started = true;
  load();
  addEventListener('storage', (e) => { if (e.key === 'arsenal-a11y') { load(); apply(); } });
  addEventListener('pageshow', (e) => { if (e.persisted) { load(); apply(); } });
  apply();
}

/** Politely announce a short status change to screen readers without interrupting current speech. */
export function announce(msg: string) {
  if (typeof document === 'undefined' || !msg) return;
  if (!liveEl) {
    liveEl = document.createElement('div');
    liveEl.className = 'sr-only';
    liveEl.setAttribute('role', 'status');
    liveEl.setAttribute('aria-live', 'polite');
    liveEl.setAttribute('aria-atomic', 'true');
    document.body.appendChild(liveEl);
  }
  liveEl.textContent = '';
  requestAnimationFrame(() => { if (liveEl) liveEl.textContent = msg; });
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"]),summary';

/** Safari can carry focus-visible to a drawer grip even when its opener was tapped.
 * Mark only this initial pointer-driven focus; never suppress a later keyboard focus. */
export function focusDrawerGrip(grip: HTMLElement, fromPointer: boolean) {
  grip.dispatchEvent(new Event('reset-drawer-entry-focus'));
  if (fromPointer) {
    grip.setAttribute('data-pointer-drawer-focus', '');
    const clear = (event: Event) => {
      if (event.type === 'keydown' && !event.isTrusted) return;
      grip.removeAttribute('data-pointer-drawer-focus');
      grip.removeEventListener('reset-drawer-entry-focus', clear);
      grip.removeEventListener('blur', clear);
      grip.removeEventListener('keydown', clear, true);
    };
    grip.addEventListener('reset-drawer-entry-focus', clear);
    grip.addEventListener('blur', clear);
    grip.addEventListener('keydown', clear, true);
  }
  grip.focus({ preventScroll: true });
}

/** Svelte action: keeps Tab focus inside an open modal dialog, closes on Escape, and restores focus on close. */
export function focusTrap(node: HTMLElement, onEscape?: () => void, initialFocus?: (el: HTMLElement) => void) {
  const prev = document.activeElement as HTMLElement | null;
  const focusables = () =>
    [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && onEscape) {
      e.stopPropagation();
      onEscape();
      return;
    }
    if (e.key !== 'Tab') return;
    const list = focusables();
    if (!list.length) { e.preventDefault(); node.focus(); return; }
    const first = list[0], last = list[list.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first || !node.contains(document.activeElement)) {
        e.preventDefault();
        last.focus();
      }
    } else if (document.activeElement === last || !node.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
    }
  };

  node.addEventListener('keydown', onKey);
  const entryFrame = requestAnimationFrame(() => {
    if (!node.contains(document.activeElement)) {
      const first = focusables()[0] ?? node;
      if (initialFocus) initialFocus(first);
      else first.focus();
    }
  });

  return {
    destroy() {
      cancelAnimationFrame(entryFrame);
      node.removeEventListener('keydown', onKey);
      if (prev && prev.isConnected && typeof prev.focus === 'function') prev.focus();
    },
  };
}
