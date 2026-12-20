/** Helpers for the Settings and reference sheets; the Classic and desktop UI keeps its existing behavior. */
export function isPhoneBeta() {
  const { surface, ui, labUi } = document.documentElement.dataset;
  return surface === 'phone' && (ui === 'flat' || labUi === 'flat');
}

export function rememberSheetScroll() {
  let top = 0;
  return (node: HTMLElement) => {
    if (!isPhoneBeta()) return;
    const remember = () => { top = node.scrollTop; };
    node.scrollTop = top;
    node.addEventListener('scroll', remember, { passive: true });
    return { destroy: () => node.removeEventListener('scroll', remember) };
  };
}
