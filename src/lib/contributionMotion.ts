/* Native modal presentation only. No global routing, form, validation or submission changes. */
type Rect = { x: number; y: number; width: number; height: number };
export function cardMorph(from: Rect,to: Rect,viewport: {width: number; height: number}): string | null {
  if (![from.x,from.y,from.width,from.height,to.x,to.y,to.width,to.height,viewport.width,viewport.height].every(Number.isFinite)) return null;
  if (from.width <= 0 || from.height <= 0 || to.width <= 0 || to.height <= 0 || viewport.width <= 0 || viewport.height <= 0) return null;
  if (from.x + from.width <= 0 || from.y + from.height <= 0 || from.x >= viewport.width || from.y >= viewport.height) return null;
  return `translate(${from.x-to.x}px, ${from.y-to.y}px) scale(${from.width/to.width}, ${from.height/to.height})`;
}

export function createContributionMotion(dialog: HTMLDialogElement) {
  const doc = dialog.ownerDocument;
  const view = doc.defaultView;
  const body = dialog.querySelector<HTMLElement>('.correction-body');
  const icon = dialog.querySelector<HTMLElement>('[data-dialog-icon]');
  const title = dialog.querySelector('[data-dialog-title]');
  let anchor: HTMLElement | null = null;
  let active: Animation | null = null;
  let bodyAnimation: Animation | null = null;
  let closing = false;
  const reduced = () => doc.documentElement.dataset.motion === 'reduced' || !!view?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const canAnimate = () => !reduced() && typeof dialog.animate === 'function';
  function clear() {
    if (active) { active.onfinish = null; active.oncancel = null; active.cancel(); active = null; }
    if (bodyAnimation) { bodyAnimation.cancel(); bodyAnimation = null; }
    delete dialog.dataset.contribMotion;
  }
  function target() {
    if (!anchor?.isConnected || !view) return null;
    return cardMorph(anchor.getBoundingClientRect(),dialog.getBoundingClientRect(),{width:view.innerWidth,height:view.innerHeight});
  }
  function open(trigger: HTMLElement,focusTarget?: HTMLElement | null) {
    if (dialog.open) return;
    clear();
    closing = false;
    anchor = trigger.classList.contains('contrib-card') ? trigger : null;
    const sourceIcon = anchor?.querySelector('[data-card-icon]');
    if (icon) {
      icon.replaceChildren();
      if (sourceIcon) icon.append(sourceIcon.cloneNode(true));
      icon.hidden = !sourceIcon;
    }
    const cardTitle = anchor?.querySelector('b')?.textContent;
    if (title && cardTitle) title.textContent = cardTitle;
    dialog.showModal();
    if (body) body.scrollTop = 0;
    // A touch launch from the guide should not instantly raise the software keyboard.
    if (!(anchor && view?.matchMedia?.('(pointer: coarse)').matches)) focusTarget?.focus({preventScroll:true});
    if (!canAnimate()) return;
    const from = target();
    dialog.dataset.contribMotion = 'opening';
    try {
      active = dialog.animate([{transform:from || 'translateY(12px)',opacity:from ? .85 : 0},{transform:'none',opacity:1}],{duration:360,easing:'cubic-bezier(.2,.8,.2,1)',fill:'both'});
      if (body && from) bodyAnimation = body.animate([{opacity:0},{opacity:0,offset:.3},{opacity:1}],{duration:360,easing:'ease-out',fill:'both'});
      active.onfinish = clear;
      active.oncancel = clear;
    } catch { clear(); }
  }
  function close() {
    if (!dialog.open || closing) return;
    // Preserve the in-flight opening frame when dismissed before the entrance finishes.
    const current = active && view?.getComputedStyle ? view.getComputedStyle(dialog) : null;
    const startTransform = current?.transform || 'none';
    const startOpacity = current ? Number(current.opacity) : 1;
    const bodyOpacity = body && bodyAnimation && view?.getComputedStyle ? Number(view.getComputedStyle(body).opacity) : 1;
    clear();
    if (!canAnimate()) { dialog.close(); return; }
    closing = true;
    const to = target();
    dialog.dataset.contribMotion = 'closing';
    const finish = () => { clear(); if (dialog.open) dialog.close(); closing = false; };
    try {
      active = dialog.animate([{transform:startTransform,opacity:startOpacity},{transform:to || 'translateY(12px)',opacity:0}],{duration:180,easing:'cubic-bezier(.25,.65,.35,1)',fill:'both'});
      // Fade the form early instead of animating an expensive blur over its fields.
      if (body && to) bodyAnimation = body.animate([{opacity:bodyOpacity},{opacity:0,offset:.32},{opacity:0}],{duration:180,fill:'both'});
      active.onfinish = finish;
      active.oncancel = finish;
    } catch { finish(); }
  }
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  dialog.addEventListener('close',()=>{if (!dialog.open) {clear();closing=false;anchor=null;}});
  // Native dialog semantics and focus restoration remain in the calling components.
  return {open,close};
}
