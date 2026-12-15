/* The isolated SPA lab has static page content and a permanent interactive shell. */
export function prepareLabContentSwap(current: Document, next: Document, prepareHead: () => void): (() => void) | null {
  if (!current.documentElement.hasAttribute('data-spa-lab') || !next.documentElement.hasAttribute('data-spa-lab')) return null;
  const selector = 'main#content[data-lab-content="v2"]';
  const from = current.querySelector<HTMLElement>(selector);
  const to = next.querySelector<HTMLElement>(selector);
  // Only the five static overview routes may use this narrow swap. Any incompatible
  // document (including a future interactive island in the content) uses Astro's normal swap.
  if (!from || !to || to.querySelector('script,astro-island,style,link[rel="stylesheet"]')) return null;
  const title = next.title;
  return () => {
    const focused = current.activeElement;
    const contentHadFocus = focused && focused !== from && from.contains(focused);
    prepareHead();
    from.replaceChildren(...Array.from(to.childNodes));
    current.title = title;
    // Focus remains untouched in the permanent chrome and open Kernel/settings.
    if (contentHadFocus) from.focus({preventScroll:true});
  };
}
