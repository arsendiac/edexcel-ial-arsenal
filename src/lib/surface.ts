/* Surface detection engine: classifies the current viewport as 'phone', 'tablet', or 'desktop'
   while respecting mobile browser "Desktop Mode" bypasses.
   - Stored override key: arsenal-surface ('auto' | 'app' | 'desktop') in localStorage.
   - The inline pre-paint script in Base.astro and Sim.astro runs the same logic before first paint
     so there is zero layout flash; this module keeps data-surface updated on resize / orientationchange
     and exposes reactive subscriptions for Svelte components. */

import { store } from './util';

export type Surface = 'phone' | 'tablet' | 'desktop';
export type SurfacePref = 'auto' | 'app' | 'desktop';

export interface SurfaceState {
  surface: Surface;
  pref: SurfacePref;
  desktopModeBypass: boolean;
}

let pref: SurfacePref = 'auto';
let surface: Surface = 'desktop';
let desktopModeBypass = false;
const listeners = new Set<(s: SurfaceState) => void>();
let started = false;

export function detectSurface(override: SurfacePref = pref): { surface: Surface; desktopModeBypass: boolean } {
  if (typeof window === 'undefined') return { surface: 'desktop', desktopModeBypass: false };

  const w = window.innerWidth;
  if (override === 'desktop') return { surface: 'desktop', desktopModeBypass: false };
  if (override === 'app') return { surface: w <= 680 ? 'phone' : 'tablet', desktopModeBypass: false };

  const coarse = matchMedia('(pointer: coarse)').matches;
  const sw = Math.min(screen.width || w, screen.height || w);
  const ua = navigator.userAgent || '';
  const isIPad =
    /iPad/i.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);

  // A phone turned sideways is still a phone. Desktop Mode also makes a phone's window wide, but wider than its screen
  // is long (about 980px), or taller than it is wide; turned sideways, the window is just the screen's long side.
  if (coarse && sw < 600 && w > window.innerHeight && w <= Math.max(screen.width || 0, screen.height || 0)) {
    return { surface: 'phone', desktopModeBypass: false };
  }

  // Explicit Desktop Mode bypass on phones: physical screen is phone-sized, but browser widened layout viewport
  const phoneDesktopBypass = sw < 600 && w >= 800;
  // Explicit Desktop Mode bypass on Android tablets: touch hardware + desktop UA + wide spoofed viewport
  const androidTabletDesktopBypass =
    coarse && !isIPad && w >= 980 && !/Android|iPhone|iPad|iPod|Mobile/i.test(ua);

  if (phoneDesktopBypass || androidTabletDesktopBypass) {
    return { surface: 'desktop', desktopModeBypass: true };
  }

  if (w <= 640 || (coarse && w <= 760)) {
    return { surface: 'phone', desktopModeBypass: false };
  }
  if (coarse && w <= 1180) {
    return { surface: 'tablet', desktopModeBypass: false };
  }
  return { surface: 'desktop', desktopModeBypass: false };
}

function apply() {
  if (typeof document === 'undefined') return;
  const res = detectSurface(pref);
  surface = res.surface;
  desktopModeBypass = res.desktopModeBypass;
  const root = document.documentElement;
  root.setAttribute('data-surface', surface);
  if (desktopModeBypass) root.setAttribute('data-desktop-mode', '1');
  else root.removeAttribute('data-desktop-mode');
  const snap = getSurface();
  listeners.forEach((f) => f(snap));
}

function load() {
  const saved = store.get<string>('surface', 'auto');
  pref = saved === 'app' || saved === 'desktop' ? saved : 'auto';
}

export function getSurface(): SurfaceState {
  if (!started && typeof window !== 'undefined') {
    load();
    const res = detectSurface(pref);
    surface = res.surface;
    desktopModeBypass = res.desktopModeBypass;
  }
  return { surface, pref, desktopModeBypass };
}

export function setSurfacePref(next: SurfacePref) {
  pref = next;
  store.set('surface', pref);
  apply();
}

export function onSurface(f: (s: SurfaceState) => void) {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

export function initSurface() {
  if (started || typeof window === 'undefined') return;
  started = true;
  load();
  let raf = 0;
  const schedule = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      apply();
    });
  };
  addEventListener('resize', schedule, { passive: true });
  addEventListener('orientationchange', schedule, { passive: true });
  addEventListener('storage', (e) => {
    if (e.key === 'arsenal-surface') { load(); apply(); }
  });
  addEventListener('pageshow', (e) => {
    if (e.persisted) { load(); apply(); }
  });
  try {
    matchMedia('(pointer: coarse)').addEventListener('change', schedule);
  } catch { /* older Safari */ }
  apply();
}
