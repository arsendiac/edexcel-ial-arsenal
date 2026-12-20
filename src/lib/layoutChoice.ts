/* Site design preference ('classic' Liquid Glass vs 'next' flat redesign Beta).
   Stored in localStorage under 'arsenal-layout' ('"classic"' | '"next"').
   - While unset (null), visitors stay on whichever page they opened and see the one-time welcome dialog
     (LayoutPrompt.svelte) inviting them to try the new Beta layout or stay on Classic.
   - Once chosen, boot-site.js redirects mapped routes before first paint so bookmarks, search links and printed
     PDF QR codes always open in the student's chosen layout without flashing the other one, and Settings
     (PerfPicker.svelte) lets them switch back and forth at any time. */

import { store } from './util';

export type LayoutChoice = 'classic' | 'next';

const KEY = 'layout';
const listeners = new Set<(choice: LayoutChoice) => void>();
let started = false;

const withSlash = (s: string) => (s.endsWith('/') ? s : `${s}/`);

export function getSavedLayout(): LayoutChoice | null {
  const raw = store.get<string | null>(KEY, null);
  return raw === 'classic' || raw === 'next' ? raw : null;
}

/** Active layout for the current page: follows the flat shell when on /next/, else the saved preference (default 'classic'). */
export function getLayout(): LayoutChoice {
  const saved = getSavedLayout();
  if (saved) return saved;
  if (typeof document !== 'undefined' && document.documentElement.getAttribute('data-ui') === 'flat') {
    return 'next';
  }
  return 'classic';
}

/** Maps a pathname to its equivalent in the target layout, or returns null when already there or shared (simulations, JSON, 404). */
export function mapPathToLayout(
  rawPathname: string,
  target: LayoutChoice,
): { pathname: string; fallbackHash?: string } | null {
  const p = (rawPathname || '/').replace(/\/{2,}/g, '/');
  if (/\.json$/i.test(p)) return null;

  if (target === 'next') {
    if (p === '/next' || p.startsWith('/next/')) return null;
    if (p === '/' || p === '') return { pathname: '/next/' };
    let m = /^\/(about|accessibility|contribute)\/?$/.exec(p);
    if (m) return { pathname: `/next/${m[1]}/` };
    m = /^\/(chemistry|physics|maths)\/?$/.exec(p);
    if (m) return { pathname: `/next/${m[1]}/` };
    if (/^\/papers\/?$/.test(p)) return { pathname: '/next/', fallbackHash: '#subjects-h' };
    m = /^\/papers\/(chemistry|physics|biology|maths)\/?$/.exec(p);
    if (m) return { pathname: `/next/${m[1]}/papers/` };
    m = /^\/papers\/(chemistry|physics|biology|maths)\/(topics|mock|bank|insights|resources)(\/.*)?$/.exec(p);
    if (m) return { pathname: withSlash(`/next/${m[1]}/${m[2]}${m[3] || '/'}`) };
    m = /^\/papers\/(chemistry|physics|biology|maths)\/([^/]+)\/?$/.exec(p);
    if (m) return { pathname: `/next/${m[1]}/papers/${m[2]}/` };
    return null;
  }

  // target === 'classic'
  if (p !== '/next' && !p.startsWith('/next/')) return null;
  if (/^\/next\/?$/.test(p)) return { pathname: '/' };
  let m = /^\/next\/(about|accessibility|contribute)\/?$/.exec(p);
  if (m) return { pathname: `/${m[1]}/` };
  if (/^\/next\/biology\/?$/.test(p)) return { pathname: '/papers/biology/' };
  m = /^\/next\/(chemistry|physics|maths)\/?$/.exec(p);
  if (m) return { pathname: `/${m[1]}/` };
  m = /^\/next\/(chemistry|physics|biology|maths)\/papers\/?$/.exec(p);
  if (m) return { pathname: `/papers/${m[1]}/` };
  m = /^\/next\/(chemistry|physics|biology|maths)\/papers\/([^/]+)\/?$/.exec(p);
  if (m) return { pathname: `/papers/${m[1]}/${m[2]}/` };
  m = /^\/next\/(chemistry|physics|biology|maths)\/(topics|mock|bank|insights|resources)(\/.*)?$/.exec(p);
  if (m) return { pathname: withSlash(`/papers/${m[1]}/${m[2]}${m[3] || '/'}`) };
  return null;
}

/** Rewrites an internal relative href (preserving ?search and #hash) to match the target layout. */
export function mapHrefToLayout(href: string, target: LayoutChoice): string {
  if (!href || !href.startsWith('/')) return href;
  try {
    const u = new URL(href, 'https://ial-arsenal.local');
    const mapped = mapPathToLayout(u.pathname, target);
    if (!mapped) return href;
    const hash = u.hash || mapped.fallbackHash || '';
    return `${mapped.pathname}${u.search}${hash}`;
  } catch {
    return href;
  }
}

export function setLayout(next: LayoutChoice, opts: { navigate?: boolean } = {}): boolean {
  const willNavigate =
    opts.navigate !== false && typeof window !== 'undefined' ? mapPathToLayout(location.pathname, next) : null;
  if (
    willNavigate &&
    typeof document !== 'undefined' &&
    document.querySelector('.mock-bar') &&
    !window.confirm(
      'Switching site design will reload this page and clear the marks you gave yourself on this mock (your timer and written answers stay saved). Switch anyway?',
    )
  ) {
    return false;
  }

  store.set(KEY, next);
  if (getSavedLayout() !== next) {
    return false;
  }

  listeners.forEach((fn) => fn(next));
  if (willNavigate) {
    const hash = location.hash || willNavigate.fallbackHash || '';
    location.replace(`${willNavigate.pathname}${location.search}${hash}`);
  }
  return true;
}

export function onLayout(fn: (choice: LayoutChoice) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function initLayout() {
  if (started || typeof window === 'undefined') return;
  started = true;
  addEventListener('storage', (e) => {
    if (e.key === 'arsenal-layout') {
      const next = getLayout();
      listeners.forEach((fn) => fn(next));
    }
  });
}
