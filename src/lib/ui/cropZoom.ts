/* Tap a printed question to read it bigger. The crops are about 700px wide at print size, so on a phone they shrink to
   around half that and the text is tiny. A tap opens the question's pictures in a full-screen window at print size, to
   drag around or make bigger still. Only pictures that are actually shown smaller than print size open it, so on a wide
   screen a click does nothing. One delegated listener covers papers, topics, mocks and the bank (flat.css .cz). */

const STEPS = [1, 1.5, 2, 3];      // times print size; before them comes "fit", the whole width on the screen

/* A tap on the question shows the question only: the mark scheme's pictures are their own set, so it never spoils an answer. */
const MARK_SCHEME = '.ms, .mk-inline-ms';

export function initCropZoom() {
  document.addEventListener('click', (e) => {
    const img = (e.target as Element | null)?.closest?.('.qcard img.crop') as HTMLImageElement | null;
    const print = Number(img?.getAttribute('width'));
    // the writing pad's own copies have no width attribute: they are left alone
    if (!img || !print || img.clientWidth > print * 0.85) return;
    const set = img.closest(MARK_SCHEME);
    const all = [...(set ?? img.closest('.qcard')!).querySelectorAll<HTMLImageElement>('img.crop[width]')]
      .filter((x) => x.offsetParent && (set || !x.closest(MARK_SCHEME)));
    open(all, img);
  });
}

function open(imgs: HTMLImageElement[], tapped: HTMLImageElement) {
  const box = document.createElement('dialog');
  box.className = 'cz';
  box.setAttribute('aria-label', 'Enlarged question');
  const bar = document.createElement('div');
  bar.className = 'cz-bar';
  const tip = document.createElement('span');
  tip.textContent = 'Drag to move around';
  const button = (text: string, label: string, act: () => void) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn'; b.textContent = text;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', act);
    return b;
  };
  const view = document.createElement('div');
  view.className = 'cz-view';
  view.tabIndex = 0;               // so the arrow keys scroll it
  const copies = imgs.map((x) => {
    const c = document.createElement('img');
    c.className = 'crop'; c.src = x.currentSrc || x.src; c.alt = x.alt;
    c.width = Number(x.getAttribute('width')); c.height = Number(x.getAttribute('height'));
    return c;
  });
  view.append(...copies);

  const widest = Math.max(...copies.map((c) => c.width));
  let at = 0;                      // an index into STEPS, or -1 for fit
  const scale = () => (at < 0 ? Math.min(1, (view.clientWidth - 24) / widest) : STEPS[at]);
  const size = () => {
    const s = scale();
    for (const c of copies) c.style.width = `${Math.round(c.width * s)}px`;
    smaller.disabled = at < 0; bigger.disabled = at === STEPS.length - 1;
  };
  const zoom = (by: number) => {
    const before = scale();
    const x = view.scrollLeft + view.clientWidth / 2, y = view.scrollTop + view.clientHeight / 2;
    at = Math.max(-1, Math.min(STEPS.length - 1, at + by));
    size();
    // keep what was in the middle of the screen in the middle
    const r = scale() / before;
    view.scrollTo(x * r - view.clientWidth / 2, y * r - view.clientHeight / 2);
  };
  const smaller = button('−', 'Smaller', () => zoom(-1));
  const bigger = button('+', 'Bigger', () => zoom(1));
  bar.append(tip, smaller, bigger, button('✕', 'Close', () => box.close()));
  box.append(bar, view);
  document.body.append(box);
  const onResize = () => size();   // "fit" follows the phone being turned
  addEventListener('resize', onResize);
  box.addEventListener('close', () => { removeEventListener('resize', onResize); box.remove(); });
  box.showModal();
  size();
  view.focus({ preventScroll: true });
  const start = copies[imgs.indexOf(tapped)];
  if (start && start !== copies[0]) view.scrollTop = start.offsetTop - 12;
}
