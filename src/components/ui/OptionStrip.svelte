<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { isReducedMotion } from '../../lib/perf';

  let { label, children }: { label: string; children: Snippet } = $props();
  let shell = $state<HTMLDivElement>(), strip = $state<HTMLDivElement>();
  let back = $state<HTMLButtonElement>(), forward = $state<HTMLButtonElement>();
  let overflow = $state(false), canBack = $state(false), canForward = $state(false);
  const epsilon = 2;

  function updateEdges() {
    if (!shell || !strip || !strip.clientWidth || getComputedStyle(shell).display === 'contents') {
      overflow = canBack = canForward = false;
      return;
    }
    // Compare with the unguttered width; reserving arrow slots must not make a
    // strip that would otherwise fit suddenly begin scrolling.
    overflow = strip.scrollWidth - shell.clientWidth > epsilon;
    canBack = overflow && strip.scrollLeft > epsilon;
    canForward = overflow && strip.scrollWidth - strip.clientWidth - strip.scrollLeft > epsilon;
    // A keyboard user who advances to an end can immediately reverse direction.
    if (!canForward && canBack && document.activeElement === forward) void tick().then(() => back?.focus({ preventScroll: true }));
    if (!canBack && canForward && document.activeElement === back) void tick().then(() => forward?.focus({ preventScroll: true }));
  }

  function turn(direction: -1 | 1) {
    if (!strip) return;
    strip.scrollBy({ left: direction * Math.max(64, strip.clientWidth * .64), behavior: isReducedMotion() ? 'instant' : 'smooth' });
  }

  $effect(() => {
    if (!shell || !strip) return;
    const parent = shell, viewport = strip;
    let frame = 0;
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(updateEdges); };
    const observer = new ResizeObserver(schedule);
    observer.observe(parent);
    observer.observe(viewport);
    for (const chip of viewport.children) observer.observe(chip);
    const mode = new MutationObserver(schedule);
    mode.observe(document.documentElement, { attributes: true, attributeFilter: ['data-surface', 'data-lab-ui'] });
    viewport.addEventListener('scroll', schedule, { passive: true });
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      mode.disconnect();
      viewport.removeEventListener('scroll', schedule);
    };
  });
</script>

<div class="option-strip" class:overflow bind:this={shell}>
  {#if overflow}
    <button class="edge edge-before" type="button" class:unavailable={!canBack} disabled={!canBack}
      aria-label={`Scroll left: ${label}`} bind:this={back} onclick={() => turn(-1)}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m15 5-7 7 7 7" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
  {/if}
  <div class="picker" role="group" aria-label={label} bind:this={strip}>
    {@render children()}
  </div>
  {#if overflow}
    <button class="edge edge-after" type="button" class:unavailable={!canForward} disabled={!canForward}
      aria-label={`Scroll right: ${label}`} bind:this={forward} onclick={() => turn(1)}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 5 7 7-7 7" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
  {/if}
</div>

<style>
  .option-strip { display: contents; }
  :global(:root[data-surface="phone"][data-lab-ui="flat"] body.sim) .option-strip {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: center;
    margin: 0 8px 8px;
  }
  :global(:root[data-surface="phone"][data-lab-ui="flat"] body.sim) .option-strip.overflow {
    grid-template-columns: 44px minmax(0, 1fr) 44px;
  }
  :global(:root[data-surface="phone"][data-lab-ui="flat"] body.sim) .option-strip > .picker {
    margin: 0;
    min-width: 0;
  }
  .edge {
    width: 44px; min-height: 44px;
    display: grid; place-items: center;
    border: 0; padding: 0; border-radius: 999px;
    background: transparent; color: var(--ink); cursor: pointer;
  }
  .edge:active { background: var(--accent-soft); }
  .edge.unavailable { visibility: hidden; }
</style>
