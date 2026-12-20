<script lang="ts">
  import type { Snippet } from 'svelte';
  import BottomDrawer from '../../components/ui/BottomDrawer.svelte';
  import './learn-drawer.css';

  let { active, variant, controls, learn }: {
    active: boolean; variant: string; controls: Snippet; learn: Snippet;
  } = $props();

  type Pane = 'controls' | 'learn';
  const sliders = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16M8 5v4m8 1v4m-6 1v4"/></svg>';
  const book = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h14v16H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm2 0v16m3-12h6m-6 4h6m-6 4h4"/></svg>';
  const panes = [['controls', 'Controls', sliders], ['learn', 'Learn', book]] as const;
  const scrollPositions = new Map<Pane, number>();
  let pane = $state<Pane>('controls'), open = $state(false);
  let host = $state<HTMLElement>(), drawer = $state<ReturnType<typeof BottomDrawer>>();
  let pressInside = false;
  let height = $state(720), bottom = $state(720);
  const compact = $derived(Math.round(Math.min(height * .67, Math.max(height < 480 ? 196 : 280, height * .55), 500)));

  function measure() {
    const viewport = window.visualViewport;
    const h = viewport?.height ?? window.innerHeight;
    if (!h) return;
    height = h;
    bottom = (viewport?.offsetTop ?? 0) + h;
  }

  function accepts(target: EventTarget | null) {
    if (!(target instanceof Element) || !host) return false;
    if (host.contains(target)) return true;
    const stage = host.previousElementSibling?.querySelector(':scope > .stage');
    return !!stage?.contains(target) &&
      !!target.closest('button,a,input,select,textarea,canvas,svg,[role="button"],[role="slider"],[data-stage-interactive]');
  }

  function press(event: PointerEvent) {
    if (event.isPrimary) pressInside = accepts(event.target);
  }

  function outside(event: MouseEvent) {
    const continuedInside = event.isTrusted && event.detail > 0 && pressInside;
    pressInside = false;
    if (!open || !host || accepts(event.target)) return;
    // Allow exactly the lab mode trigger to perform the explicit sheet handoff.
    if (event.target instanceof Element && event.target.closest('.top .app-mode-pill')) return;
    // Don't let the light, transparent outside target click through to a
    // different panel. Exposed Stage controls are real click targets.
    if (document.querySelector('.modal-bg:not([hidden]), .perf-scrim, .cmd-modal')) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (!continuedInside) drawer?.close(false, event.isTrusted && event.detail > 0);
  }

  function handoff() { drawer?.close(true); }

  $effect(() => {
    if (!open) return;
    window.addEventListener('arsenal-kinetics-dismiss-drawer', handoff);
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('click', outside, true);
    return () => {
      pressInside = false;
      window.removeEventListener('arsenal-kinetics-dismiss-drawer', handoff);
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('click', outside, true);
    };
  });

  $effect(() => {
    if (!active) { open = false; return; }
    measure();
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('scroll', measure);
    return () => {
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('scroll', measure);
    };
  });
</script>

{#if active}
  <div class="kinetics-drawer {variant}" data-kinetics-pane={pane} bind:this={host} style:--kinetics-vh="{height}px" style:--dock-viewport-bottom="{bottom}px">
    <BottomDrawer bind:this={drawer} bind:open bind:pane {panes} snapPoints
      external={{ id: 'kinetics-sheet', title: pane === 'controls' ? 'Kinetics controls' : 'Learn kinetics',
        compactHeight: compact, showDock: true, persistentDock: true, preservePanes: true, nonModal: true,
        scrollPositions, beforeOpen: measure }}>
      {#snippet content(selected)}
        {#if selected === 'controls'}{@render controls()}{:else}{@render learn()}{/if}
      {/snippet}
    </BottomDrawer>
  </div>
{/if}
