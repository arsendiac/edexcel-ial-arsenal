/* Soft navigation between the redesign's hub views (the flat shell, Shell.astro).

   Why: a normal link loads a new document, and some browsers draw an empty frame while they swap documents (seen on
   Chromium-based Vivaldi on Linux, on every website). The hub views share one layout, so instead of loading a new
   document the router fetches the next page's HTML, swaps the <body> inside a same-document view transition and
   updates the address bar. There is never a second document, so there's nothing for the browser to blank.

   Why not Astro's <ClientRouter />: Astro doesn't support it together with its CSP (astro.config.mjs). This router
   only swaps to a page whose CSP is exactly the current one, so every inline script it runs is already allowed.

   What soft-navigates: same-origin links to /next/ pages, from a page whose <body> has data-softnav. Paper pages and
   topic pages (/next/<subject>/papers/<id>/, /next/<subject>/topics/<id>/) load normally: their scripts manage the
   question tree, solve mode and the resume point, which are written for a fresh document. Anything unexpected (a
   failed fetch, a page from another layout, a different CSP, an error mid-swap) falls back to a normal load.

   Page scripts on soft-navigated pages register with onPage(import.meta.url, init). init runs now and again on every
   later visit to a page that includes that script; its AbortSignal fires when the page is left, so listeners
   (pass { signal }) and observers (disconnect on abort) don't pile up. Code that should run once per tab (theme,
   surface detection) just runs at module level, as before. Svelte islands are unmounted through Astro's own hook:
   an island removed from the page unmounts on the astro:after-swap event, which the router dispatches. */

type Init = (signal: AbortSignal) => void;

const HARD = /^\/next\/[^/]+\/(papers|topics)\/[^/]+/;
const inits = new Map<string, Init>();
const ran = new Set<string>(); // inline scripts already run in this document (by text)
const cache = new Map<string, { at: number; html: Promise<string | null> }>();
let ctrl = new AbortController();
let started = false;
let navId = 0;
let here = '';
let scrollT = 0; // the pending save of the scroll position into history.state

const key = (u: URL) => u.pathname + u.search;

/* With the booklet docked or a question tree open the canvas scrolls instead of the window (flat.css), so the reading
   position is read from, and put back on, whichever one is the scroller now. */
const canvasScrolls = () => {
  const r = document.documentElement;   // the same two attributes flat.css goes by; asking for the computed style would force one
  return r.hasAttribute('data-booklet-docked') || r.hasAttribute('data-explorer') ? document.querySelector<HTMLElement>('.flat .canvas') : null;
};
const getY = () => Math.round(canvasScrolls()?.scrollTop ?? scrollY);
const setY = (y: number) => { const c = canvasScrolls(); if (c) c.scrollTop = y; else scrollTo(0, y); };
const saveY = () => { clearTimeout(scrollT); history.replaceState({ ...history.state, soft: 1, y: getY() }, ''); };

/* Back from a page that loads normally (a paper, a topic) makes a new document, and scrollRestoration is manual, so
   the position is put back here. The list may still be filling in, so it keeps trying for a moment, and stops as soon
   as the student scrolls, taps or presses a key. */
function restoreOnLoad() {
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  const y = Number(history.state?.y) || 0;
  if (!y || !document.body.hasAttribute('data-softnav') || (nav?.type !== 'back_forward' && nav?.type !== 'reload')) return;
  const until = performance.now() + 2500;
  let stop = false;
  const end = () => { stop = true; };
  const on = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
  for (const t of on) addEventListener(t, end, { passive: true, once: true });
  let held = 0;
  const step = () => {
    if (!stop && Math.abs(getY() - y) > 2) { setY(y); held = 0; } else held++;
    if (!stop && held < 20 && performance.now() < until) return void requestAnimationFrame(step);
    for (const t of on) removeEventListener(t, end);
  };
  step();
}

/** Registers a page script. `url` is the script's own import.meta.url. */
export function onPage(url: string, init: Init) {
  inits.set(new URL(url, location.href).pathname, init);
  run(init);
}

function run(init: Init) {
  try { init(ctrl.signal); } catch (e) { console.error(e); }
}

/** Whether a link to `url` can soft-navigate from this page. */
function soft(url: URL) {
  return started && document.body.hasAttribute('data-softnav') && url.origin === location.origin &&
    url.pathname.startsWith('/next/') && !HARD.test(url.pathname) && !/\.[a-z0-9]+$/i.test(url.pathname);
}

function linkOf(e: Event) {
  const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
  if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download') || a.closest('[data-hard-nav]')) return null;
  const url = new URL(a.href, location.href);
  return soft(url) ? { a, url } : null;
}

/* The HTML is fetched once per hover (kept a minute), so a click usually finds it already here. */
function html(url: URL) {
  const k = key(url);
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < 60_000) return hit.html;
  const p = fetch(url.href, { credentials: 'same-origin', headers: { accept: 'text/html' } })
    .then((r) => (r.ok && !r.redirected && (r.headers.get('content-type') || '').includes('text/html') ? r.text() : null))
    .catch(() => null);
  cache.set(k, { at: Date.now(), html: p });
  if (cache.size > 12) cache.delete(cache.keys().next().value!);
  p.then((t) => { if (t === null) cache.delete(k); });
  return p;
}

const csp = (d: Document) => d.querySelector('meta[http-equiv="content-security-policy" i]')?.getAttribute('content') ?? '';
const styles = (d: Document) => [...d.head.querySelectorAll<HTMLElement>('link[rel="stylesheet"], style')];
const styleKey = (el: Element) => (el.tagName === 'LINK' ? `l:${(el as HTMLLinkElement).getAttribute('href')}` : `s:${el.textContent}`);

/* The new page's stylesheets go in before the swap (and are waited for), so it's never drawn unstyled; the old page's
   own ones come out after it. */
async function addStyles(doc: Document) {
  const have = new Set(styles(document).map(styleKey));
  const loads: Promise<unknown>[] = [];
  for (const el of styles(doc)) {
    if (have.has(styleKey(el))) continue;
    const copy = document.importNode(el, true) as HTMLElement;
    if (copy.tagName === 'LINK') loads.push(new Promise((r) => { copy.addEventListener('load', r); copy.addEventListener('error', r); }));
    document.head.append(copy);
  }
  await Promise.race([Promise.all(loads), new Promise((r) => setTimeout(r, 2500))]);
}
function dropStyles(doc: Document) {
  const keep = new Set(styles(doc).map(styleKey));
  for (const el of styles(document)) if (!keep.has(styleKey(el))) el.remove();
}

/* Inline scripts in the new body that this document hasn't run yet (an island directive the first page didn't need,
   say) are re-created so they run; the CSP check means they're allowed. Module scripts are imported: one already
   loaded doesn't run again, so its page part comes back through onPage. */
async function runScripts(body: HTMLElement) {
  for (const s of [...body.querySelectorAll<HTMLScriptElement>('script')]) {
    const type = s.getAttribute('type') || '';
    if (s.src) {
      if (type !== 'module') continue;
      const path = new URL(s.src, location.href).pathname;
      const init = inits.get(path);
      if (init) run(init);
      else await import(/* @vite-ignore */ path).catch((e) => console.error(e));
    } else if (!type || type === 'module' || type === 'text/javascript') {
      const text = s.textContent || '';
      if (ran.has(text)) continue;
      ran.add(text);
      const n = document.createElement('script');
      for (const { name, value } of s.attributes) n.setAttribute(name, value);
      n.textContent = text;
      s.replaceWith(n);
    }
  }
}

function reducedMotion() {
  return document.documentElement.getAttribute('data-motion') === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
}

async function go(url: URL, push: boolean, y = 0) {
  const id = ++navId;
  const root = document.documentElement;
  root.classList.add('navigating');
  const hard = () => (push ? location.assign(url.href) : location.reload());
  try {
    const text = await html(url);
    if (id !== navId) return;
    const doc = text ? new DOMParser().parseFromString(text, 'text/html') : null;
    if (!doc || !doc.body.hasAttribute('data-softnav') || csp(doc) !== csp(document)) return hard();
    await addStyles(doc);
    if (id !== navId) return;
    clearTimeout(scrollT);
    if (push) {
      saveY();
      history.pushState({ soft: 1, y: 0 }, '', url.href);
    }
    here = key(url);
    // read before the swap: at the top already, the new page needs no scrolling, which would force an extra layout
    const wasDown = getY() > 0;

    const swap = async () => {
      ctrl.abort();
      ctrl = new AbortController();
      document.title = doc.title;
      const desc = doc.querySelector('meta[name="description"]')?.getAttribute('content');
      if (desc) document.querySelector('meta[name="description"]')?.setAttribute('content', desc);
      const body = document.adoptNode(doc.body);
      // Keep the shared tab bar across hub navigation, using the destination's selected tab.
      const oldTabs = document.body.querySelector<HTMLElement>(':scope > .app-tabbar');
      const newTabs = body.querySelector<HTMLElement>(':scope > .app-tabbar');
      if (oldTabs && newTabs) {
        const oldLinks = [...oldTabs.querySelectorAll<HTMLAnchorElement>('a[href]')];
        const newLinks = [...newTabs.querySelectorAll<HTMLAnchorElement>('a[href]')];
        if (oldLinks.length === newLinks.length && oldLinks.every((a, i) => a.getAttribute('href') === newLinks[i].getAttribute('href'))) {
          oldLinks.forEach((a, i) => {
            const current = newLinks[i].getAttribute('aria-current');
            if (current === null) a.removeAttribute('aria-current'); else a.setAttribute('aria-current', current);
          });
          newTabs.replaceWith(oldTabs);
        }
      }
      document.body.replaceWith(body);
      // islands that just left the page unmount on this event (Astro's astro-island runtime)
      document.dispatchEvent(new Event('astro:after-swap'));
      dropStyles(doc);
      root.classList.add('vt-in');
      root.classList.remove('navigating');
      const target = url.hash && document.getElementById(decodeURIComponent(url.hash.slice(1)));
      if (target) target.scrollIntoView(); else if (y || wasDown) setY(y);
      await runScripts(body);
    };

    if (document.startViewTransition && !reducedMotion()) {
      root.classList.add('vt');
      const t = document.startViewTransition(swap);
      t.finished.finally(() => root.classList.remove('vt'));
      await t.updateCallbackDone;
    } else await swap();

    // move focus to the new content so a keyboard or screen-reader user starts there, as after a normal load
    const main = document.getElementById('content');
    if (main) { main.setAttribute('tabindex', '-1'); main.focus({ preventScroll: true }); }
  } catch (e) {
    console.error(e);
    hard();
  }
}

export function initSoftNav() {
  if (started || !('DOMParser' in window) || !history.pushState) return;
  started = true;
  here = key(new URL(location.href));
  for (const s of document.scripts) if (!s.src && s.textContent) ran.add(s.textContent);
  history.scrollRestoration = 'manual';
  restoreOnLoad();

  // hovering (or focusing, or touching) a link fetches its page, and keeps the browser from also prerendering it:
  // the speculation rules skip [data-no-prerender]
  let hoverT = 0;
  const warm = (e: Event, delay: number) => {
    const l = linkOf(e);
    if (!l) return;
    l.a.setAttribute('data-no-prerender', '');
    clearTimeout(hoverT);
    hoverT = window.setTimeout(() => html(l.url), delay);
  };
  document.addEventListener('pointerover', (e) => warm(e, 70), { passive: true });
  document.addEventListener('focusin', (e) => warm(e, 0));
  document.addEventListener('touchstart', (e) => warm(e, 0), { passive: true });

  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const l = linkOf(e);
    if (!l) return;
    if (key(l.url) === here) { if (!l.url.hash) e.preventDefault(); return; } // same page: a hash link scrolls itself
    e.preventDefault();
    go(l.url, true);
  });

  // keep this entry's scroll position current, so Back and Forward return to it
  // (capturing, because the canvas's own scroll event doesn't reach the window)
  addEventListener('scroll', (e) => {
    if (e.target !== document && !(e.target as Element).classList?.contains('canvas')) return;
    clearTimeout(scrollT);
    scrollT = window.setTimeout(saveY, 150);
  }, { passive: true, capture: true });
  // a link that loads a new document leaves before that timer is done
  document.addEventListener('click', (e) => { if ((e.target as Element | null)?.closest?.('a[href]')) saveY(); }, { capture: true });

  addEventListener('popstate', (e) => {
    const url = new URL(location.href);
    if (key(url) === here) return; // only the hash changed
    if (!soft(url)) { location.reload(); return; }
    go(url, false, (e.state && e.state.y) || 0);
  });
}
