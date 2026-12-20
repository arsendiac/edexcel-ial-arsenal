<script module lang="ts">
  import type { SideApp } from '../../lib/ui/sideWindow.svelte';
  let last: SideApp | null = null;   // which one the side window showed before, so the pill can slide over from its tab
</script>

<script lang="ts">
  /* The tabs at the top of the right-hand side window: Kernel or the formula booklet (lib/ui/sideWindow.svelte.ts). Both
     are always there, so either is one click away. Choosing one docks it, even if it was last used as a floating window
     or a pop-up: it was picked from a side window. */
  import { store } from '../../lib/util';
  import { kernel, dockKernel } from '../../lib/kernel/store.svelte';
  import { tick } from 'svelte';
  import { side } from '../../lib/ui/sideWindow.svelte';
  import { indicator, fadeIn } from '../../lib/motion';
  import { isReducedMotion } from '../../lib/perf';

  let { me }: { me: SideApp } = $props();
  function pick(to: SideApp) {
    if (to === me) return;
    if (to === 'kernel') dockKernel(true);
    else { store.set('booklet-dock', true); dispatchEvent(new CustomEvent('arsenal-booklet', { detail: 'open' })); }
  }

  /* Each app has its own window with its own copy of these tabs, in exactly the same place. So on a switch the pill
     starts where the other copy had it and slides, as if there were only one, and the contents fade in. */
  let box = $state<HTMLElement>();
  $effect(() => {
    const was = last;
    if (!side.show) { last = null; return; }
    if (side.show !== me) return;
    last = me;
    if (was && was !== me) tick().then(() => {
      if (!box || box.querySelector(':scope>.ind')) { slide(); return; }
      // a copy made just now gets its pill once it has been measured, before it's first drawn: go right after that
      new ResizeObserver((_, ro) => { ro.disconnect(); slide(); }).observe(box);
    });
  });
  function slide() {
    const pill = box?.querySelector<HTMLElement>(':scope>.ind');
    const on = box?.querySelector<HTMLElement>('[aria-pressed="true"]'), off = box?.querySelector<HTMLElement>('[aria-pressed="false"]');
    if (!box || !pill || !on || !off || isReducedMotion()) return;
    const t = { duration: 340, easing: 'cubic-bezier(.3,1.25,.5,1)' };
    pill.animate([{ left: `${off.offsetLeft}px`, width: `${off.offsetWidth}px` }, { left: `${on.offsetLeft}px`, width: `${on.offsetWidth}px` }], t);
    const [a, b] = [getComputedStyle(on).color, getComputedStyle(off).color];
    on.animate([{ color: b }, { color: a }], 220);
    off.animate([{ color: a }, { color: b }], 220);
    const head = box.parentElement;
    for (const el of head?.parentElement?.children ?? []) if (el !== head && el instanceof HTMLElement && !el.classList.contains('db-resize')) fadeIn(el);
  }
</script>

<div class="seg side-tabs" bind:this={box} use:indicator role="group" aria-label="Side window">
  <button type="button" aria-pressed={me === 'kernel'} onclick={() => pick('kernel')}>Kernel{#if kernel.busy && me !== 'kernel'}<i class="side-dot" aria-hidden="true"></i><span class="sr-only"> (still answering)</span>{/if}</button>
  <button type="button" aria-pressed={me === 'booklet'} onclick={() => pick('booklet')}>Booklet</button>
</div>
