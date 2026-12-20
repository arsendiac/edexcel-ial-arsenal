/* Only the Beta paper page opts in. Move the sticky controls visually, not the paper scroller,
   so opening and closing the question list never changes the student's reading position. */
const FOCUSABLE = 'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),[tabindex]:not([tabindex="-1"])';

export function paperQuestionsSheet(): HTMLElement | null {
  const r = document.documentElement;
  return r.dataset.ui === 'flat' && r.dataset.surface === 'phone'
    ? document.querySelector<HTMLElement>('#pq-ex[data-paper-questions-sheet]') : null;
}

/** While the bar animates, question/part navigation still measures its normal, sticky position. */
export function questionsBarBottom(bar: HTMLElement) {
  const bottom = bar.getBoundingClientRect().bottom;
  if (!document.documentElement.hasAttribute('data-paper-questions-active')) return bottom;
  const matrix = getComputedStyle(bar).transform;
  return matrix === 'none' ? bottom : bottom - new DOMMatrixReadOnly(matrix).m42;
}

export function mountPaperQuestionsSheet(setOpen: (open: boolean) => void) {
  const r = document.documentElement;
  const scrim = document.querySelector<HTMLElement>('.pq-sheet-scrim');
  const ctl = new AbortController(), { signal } = ctl;
  const vv = window.visualViewport;
  let current: HTMLElement | null = null;
  let trigger: HTMLElement | null = null;
  let frame = 0, finish = 0;
  const bar = () => document.querySelector<HTMLElement>('.pq-top');

  function measure() {
    const el = bar();
    if (!el || !scrim) return;
    const originalBottom = questionsBarBottom(el);
    const top = (vv?.offsetTop ?? 0) + parseFloat(getComputedStyle(scrim).paddingTop);
    const bottom = Math.max(0, innerHeight - (vv?.height ?? innerHeight) - (vv?.offsetTop ?? 0));
    r.style.setProperty('--pq-sheet-top', `${Math.ceil(top + el.offsetHeight + 8)}px`);
    r.style.setProperty('--pq-sheet-shift', `${Math.round(top - originalBottom + el.offsetHeight)}px`);
    r.style.setProperty('--pq-sheet-bottom', `${Math.ceil(bottom)}px`);
  }
  function schedule() {
    if (frame || !current) return;
    frame = requestAnimationFrame(() => { frame = 0; if (current) measure(); });
  }
  function clear() {
    r.removeAttribute('data-paper-questions-active');
    r.style.removeProperty('--pq-sheet-top');
    r.style.removeProperty('--pq-sheet-shift');
    r.style.removeProperty('--pq-sheet-bottom');
  }
  function close(restore: boolean) {
    if (!current) return;
    const el = current, from = trigger;
    current = null; trigger = null;
    r.removeAttribute('data-paper-questions-open');
    el.removeAttribute('role');
    el.removeAttribute('aria-modal');
    if (restore) {
      el.inert = true;
      if (document.activeElement === document.body || el.contains(document.activeElement))
        from?.focus({ preventScroll: true });
      const end = () => { clear(); el.inert = false; };
      if (r.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches) end();
      else finish = window.setTimeout(end, 260);
    } else { clear(); el.inert = false; }
  }
  function sync() {
    const eligible = paperQuestionsSheet();
    if (!eligible) {
      if (current) { close(false); setOpen(false); }
      return;
    }
    if (!r.hasAttribute('data-ex-open') || r.hasAttribute('data-explorer')) { close(true); return; }
    if (current === eligible) return;
    clearTimeout(finish);
    current = eligible;
    trigger = bar()?.querySelector('.pq-which') ?? null;
    eligible.inert = false;
    eligible.setAttribute('role', 'dialog');
    eligible.setAttribute('aria-modal', 'true');
    measure();
    r.setAttribute('data-paper-questions-active', '');
    // Resolve the closed transform first so this also animates on the first tap.
    eligible.getBoundingClientRect();
    r.setAttribute('data-paper-questions-open', '');
    eligible.querySelector<HTMLElement>('[data-ex-close]')?.focus({ preventScroll: true });
  }
  const observer = new MutationObserver(sync);
  observer.observe(r, { attributes: true, attributeFilter: ['data-ex-open', 'data-surface', 'data-explorer'] });
  if (scrim) scrim.addEventListener('click', () => setOpen(false), { signal });
  document.addEventListener('keydown', (e) => {
    if (!current || e.key !== 'Tab') return;
    const items = [...current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent && el.tabIndex >= 0);
    const first = items[0], last = items.at(-1), active = document.activeElement;
    if (!first || !last) return;
    if (!current.contains(active) || (e.shiftKey ? active === first : active === last)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
  }, { signal });
  addEventListener('resize', schedule, { signal, passive: true });
  vv?.addEventListener('resize', schedule, { signal, passive: true });
  vv?.addEventListener('scroll', schedule, { signal, passive: true });
  sync();
  return () => { observer.disconnect(); ctl.abort(); clearTimeout(finish); cancelAnimationFrame(frame); close(false); clear(); };
}
