/* Native modal presentation only. No global routing, form, validation or submission changes. */
type Rect = { x: number; y: number; width: number; height: number };
type Morph = { dx: number; dy: number; transform: string; clipPath: string; nearTransform: string; nearClipPath: string };
const OPEN_MS = 420, CLOSE_MS = 250, ROUND_UNTIL = .85;
const OPEN_EASE = 'cubic-bezier(.22,.75,.25,1)', CLOSE_EASE = 'cubic-bezier(.4,0,.25,1)';
const translate = (x: number, y: number) => `translate(${x}px, ${y}px)`;
export function cardMorph(from: Rect, to: Rect, viewport: {width: number; height: number}, radius = '14px'): Morph | null {
  if (![from.x,from.y,from.width,from.height,to.x,to.y,to.width,to.height,viewport.width,viewport.height].every(Number.isFinite)) return null;
  if (from.width <= 0 || from.height <= 0 || to.width <= 0 || to.height <= 0 || viewport.width <= 0 || viewport.height <= 0) return null;
  if (from.x + from.width <= 0 || from.y + from.height <= 0 || from.x >= viewport.width || from.y >= viewport.height) return null;
  // A clip can reveal existing pixels, but cannot expand beyond the dialog's border box.
  if (from.width > to.width || from.height > to.height) return null;
  const dx = from.x-to.x, dy = from.y-to.y;
  const clip = (remaining: number) => `inset(0px ${(to.width-from.width)*remaining}px ${(to.height-from.height)*remaining}px 0px round ${radius})`;
  const remaining = 1-ROUND_UNTIL;
  return {dx,dy,transform:translate(dx,dy),clipPath:clip(1),
    nearTransform:translate(dx*remaining,dy*remaining),nearClipPath:clip(remaining)};
}

export function createContributionMotion(dialog: HTMLDialogElement) {
  const doc = dialog.ownerDocument;
  const view = doc.defaultView;
  const body = dialog.querySelector<HTMLElement>('.correction-body');
  const icon = dialog.querySelector<HTMLElement>('[data-dialog-icon]');
  const title = dialog.querySelector<HTMLElement>('[data-dialog-title]');
  const dismiss = dialog.querySelector<HTMLElement>('[data-close]');
  let anchor: HTMLElement | null = null;
  let active: Animation | null = null;
  const children: Animation[] = [];
  let closing = false;
  const reduced = () => doc.documentElement.dataset.motion === 'reduced' || doc.documentElement.dataset.lite !== undefined || !!view?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const canAnimate = () => !reduced() && typeof dialog.animate === 'function';
  function clear() {
    if (active) { active.onfinish = null; active.oncancel = null; active.cancel(); active = null; }
    for (const a of children.splice(0)) a.cancel();
    dialog.style.removeProperty('--contrib-backdrop-from');
    delete dialog.dataset.contribMotion;
  }
  function frame(el: HTMLElement | null) {
    const s = el && view ? view.getComputedStyle(el) : null;
    return {transform:s?.transform || 'none',opacity:s?.opacity || '1'};
  }
  function geometry() {
    const style = view?.getComputedStyle(dialog);
    const corners = style ? [style.borderTopLeftRadius,style.borderTopRightRadius,style.borderBottomRightRadius,style.borderBottomLeftRadius].join(' ') : '20px';
    const full = `inset(0px 0px 0px 0px round ${corners})`;
    if (!anchor?.isConnected || !view || !view.CSS?.supports('clip-path',full)) return {full,morph:null,iconShift:'none',titleShift:'none'};
    const radius = view.getComputedStyle(anchor).borderTopLeftRadius || '14px';
    const morph = cardMorph(anchor.getBoundingClientRect(),dialog.getBoundingClientRect(),{width:view.innerWidth,height:view.innerHeight},radius);
    const shift = (source: Element | null, dest: HTMLElement | null) => {
      if (!morph || !source || !dest || dest.hidden) return 'none';
      const a = source.getBoundingClientRect(), b = dest.getBoundingClientRect();
      return translate(a.x-b.x-morph.dx,a.y-b.y-morph.dy);
    };
    return {full,morph,iconShift:shift(anchor.querySelector('[data-card-icon]'),icon),titleShift:shift(anchor.querySelector('b'),title)};
  }
  function animateChild(el: HTMLElement | null, frames: Keyframe[], duration: number, easing: string) {
    if (el && !el.hidden) children.push(el.animate(frames,{duration,easing,fill:'both'}));
  }
  function open(trigger: HTMLElement,focusTarget?: HTMLElement | null) {
    if (dialog.open) return;
    clear(); closing = false; outsideStart = false;
    anchor = trigger.classList.contains('contrib-card') ? trigger : null;
    const sourceIcon = anchor?.querySelector('[data-card-icon]');
    if (icon && sourceIcon) {       // otherwise the form has already put its own there
      icon.replaceChildren();
      icon.append(sourceIcon.cloneNode(true));
      icon.hidden = false;
    }
    const cardTitle = anchor?.querySelector('b')?.textContent;
    if (title && cardTitle) title.textContent = cardTitle;
    dialog.showModal();
    if (body) body.scrollTop = 0;
    if (!(anchor && view?.matchMedia?.('(pointer: coarse)').matches)) focusTarget?.focus({preventScroll:true});
    if (!canAnimate()) return;
    const g = geometry();
    dialog.dataset.contribMotion = 'opening';
    try {
      // Translate and reveal the shell; never scale the form or its typography.
      active = dialog.animate(g.morph ? [
        {transform:g.morph.transform,clipPath:g.morph.clipPath,opacity:1},
        // Retain the original card radius until the sheet is almost fully expanded.
        {transform:g.morph.nearTransform,clipPath:g.morph.nearClipPath,opacity:1,offset:ROUND_UNTIL},
        {transform:'none',clipPath:g.full,opacity:1}
      ] : [{transform:'translateY(16px)',opacity:0},{transform:'none',opacity:1}],{duration:OPEN_MS,easing:OPEN_EASE,fill:'both'});
      if (g.morph) {
        animateChild(icon,[{transform:g.iconShift},{transform:'none'}],OPEN_MS,OPEN_EASE);
        animateChild(title,[{transform:g.titleShift},{transform:'none'}],OPEN_MS,OPEN_EASE);
        animateChild(dismiss,[{opacity:0},{opacity:0,offset:.25},{opacity:1}],OPEN_MS,OPEN_EASE);
      }
      animateChild(body,[{opacity:0,transform:'translateY(8px)'},{opacity:0,transform:'translateY(8px)',offset:.18},{opacity:1,transform:'none',offset:.82},{opacity:1,transform:'none'}],OPEN_MS,OPEN_EASE);
      active.onfinish = clear;
      active.oncancel = clear;
    } catch { clear(); }
  }
  function close() {
    if (!dialog.open || closing) return;
    // Capture the painted opening frame before removing its effects, even on immediate dismissal.
    const interrupted = !!active;
    const current = frame(dialog), bodyFrame = frame(body), iconFrame = frame(icon), titleFrame = frame(title), dismissFrame = frame(dismiss);
    const clip = view?.getComputedStyle(dialog).clipPath;
    const backdrop = interrupted ? view?.getComputedStyle(dialog,'::backdrop').opacity : null;
    clear();
    if (!canAnimate()) { dialog.close(); return; }
    closing = true;
    const g = geometry();
    if (backdrop) dialog.style.setProperty('--contrib-backdrop-from',backdrop);
    dialog.dataset.contribMotion = 'closing';
    const finish = () => { clear(); if (dialog.open) dialog.close(); closing = false; };
    try {
      const start: Keyframe = {...current};
      const end: Keyframe = {transform:g.morph?.transform || 'translateY(16px)',opacity:0};
      if (g.morph || (clip && clip !== 'none')) { start.clipPath = clip && clip !== 'none' ? clip : g.full; end.clipPath = g.morph?.clipPath || g.full; }
      active = dialog.animate([start,{...end,opacity:Math.min(Number(current.opacity),.92),offset:.82},end],{duration:CLOSE_MS,easing:CLOSE_EASE,fill:'both'});
      animateChild(body,[bodyFrame,{opacity:0,transform:'translateY(6px)',offset:.32},{opacity:0,transform:'translateY(6px)'}],CLOSE_MS,CLOSE_EASE);
      if (g.morph || interrupted) {
        animateChild(icon,[iconFrame,{transform:g.iconShift}],CLOSE_MS,CLOSE_EASE);
        animateChild(title,[titleFrame,{transform:g.titleShift}],CLOSE_MS,CLOSE_EASE);
        animateChild(dismiss,[dismissFrame,{opacity:0,offset:.32},{opacity:0}],CLOSE_MS,CLOSE_EASE);
      }
      active.onfinish = finish;
      active.oncancel = finish;
    } catch { finish(); }
  }
  // Dismiss only when a primary gesture starts and ends on the backdrop.
  let outsideStart = false;
  const outside = (event: MouseEvent) => {
    const r = dialog.getBoundingClientRect();
    return event.target === dialog && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom);
  };
  dialog.addEventListener('pointerdown', event => { outsideStart = event.isPrimary && event.button === 0 && outside(event); });
  dialog.addEventListener('pointercancel', () => { outsideStart = false; });
  dialog.addEventListener('click', event => { const dismiss = outsideStart && outside(event); outsideStart = false; if (dismiss) close(); });
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  dialog.addEventListener('close',()=>{if (!dialog.open) {clear();closing=false;anchor=null;}});
  // The page lifecycle can end while a native modal is open or animating.
  function dispose() { clear(); closing = false; anchor = null; if (dialog.open) dialog.close(); }
  return {open,close,dispose};
}
