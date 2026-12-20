/* Opt-in for mobile New (Beta) panels, including shared simulation routes. */
import { getLayout, initLayout, onLayout } from '../layoutChoice';
import { getSurface, initSurface, onSurface } from '../surface';

export function watchMobileBetaPanel(update: (phoneBeta: boolean) => void) {
  initLayout();
  initSurface();
  const sync = () => update(getLayout() === 'next' && getSurface().surface === 'phone');
  const undoLayout = onLayout(sync);
  const undoSurface = onSurface(sync);
  sync();
  return () => { undoLayout(); undoSurface(); };
}

/* A fixed panel ordinarily uses Safari's layout viewport, not the space above the keyboard. */
export function panelVisualViewport(node: HTMLElement) {
  const viewport = window.visualViewport;
  let frame = 0;
  const sync = () => {
    node.style.setProperty('--beta-panel-vh', `${viewport?.height ?? window.innerHeight}px`);
    node.style.setProperty('--beta-panel-top', `${Math.max(0, viewport?.offsetTop ?? 0)}px`);
  };
  const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(sync); };
  sync();
  viewport?.addEventListener('resize', schedule);
  viewport?.addEventListener('scroll', schedule);
  window.addEventListener('resize', schedule);
  return () => {
    cancelAnimationFrame(frame);
    viewport?.removeEventListener('resize', schedule);
    viewport?.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
    node.style.removeProperty('--beta-panel-vh');
    node.style.removeProperty('--beta-panel-top');
  };
}
