<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import BottomDrawer from '../../components/ui/BottomDrawer.svelte';

  let { mode, controls, navigation, companion }: {
    mode: 'preset' | 'build'; controls: Snippet; navigation: Snippet; companion: Snippet;
  } = $props();

  const sliders = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16M8 5v4m8 1v4m-6 1v4"/></svg>';
  const panes = [['controls', 'Controls', sliders]] as const;
  const positions = new Map<'preset' | 'build', number>();
  let open = $state(false);
  let host = $state<HTMLElement>(), drawer = $state<ReturnType<typeof BottomDrawer>>();
  let pressInside = false;
  let height = $state(720), bottom = $state(720);
  let previousMode: typeof mode | undefined;
  const compact = $derived(Math.round(Math.min(height * .67, Math.max(height < 480 ? 196 : 280, height * .55), 500)));

  function measure() {
    const viewport = window.visualViewport;
    const h = viewport?.height ?? window.innerHeight;
    if (!h) return;
    height = h; bottom = (viewport?.offsetTop ?? 0) + h;
  }

  export function dismiss() { if (open) drawer?.close(); }

  function accepts(target: EventTarget | null) {
    if (!(target instanceof Element) || !host) return false;
    if (host.contains(target)) return true;
    const stage = host.previousElementSibling?.querySelector(':scope > .stage');
    return !!stage?.contains(target) &&
      !!target.closest('button,a,input,select,textarea,canvas,svg,[role="button"],[role="slider"]');
  }

  function press(event: PointerEvent) {
    if (event.isPrimary) pressInside = accepts(event.target);
  }
  function outside(event: MouseEvent) {
    const continuedInside = event.isTrusted && event.detail > 0 && pressInside;
    pressInside = false;
    if (!open || !host || accepts(event.target)) return;
    if (document.querySelector('.modal-bg:not([hidden]), .perf-scrim, .cmd-modal')) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (!continuedInside) drawer?.close(false, event.isTrusted && event.detail > 0);
  }

  $effect(() => {
    if (!open) return;
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('click', outside, true);
    return () => {
      pressInside = false;
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('click', outside, true);
    };
  });

  $effect(() => {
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

  $effect.pre(() => {
    const next = mode;
    const body = host?.querySelector<HTMLElement>('.sheet-body');
    if (next === previousMode) return;
    if (previousMode && body) positions.set(previousMode, body.scrollTop);
    previousMode = next;
    if (body && open) void tick().then(() => {
      if (mode === next && open && body.isConnected) body.scrollTop = positions.get(next) ?? 0;
    });
  });
</script>

<div class="atoms-shapes-drawer" bind:this={host} style:--atoms-vh="{height}px" style:--dock-viewport-bottom="{bottom}px">
  <BottomDrawer bind:this={drawer} bind:open pane="controls" {panes} snapPoints
    external={{ id: 'atoms-shapes-sheet', title: 'Shapes controls', compactHeight: compact, showDock: true,
      persistentDock: true, nonModal: true, dockTabsCompanion: navigation, dockCompanion: companion, beforeOpen: measure }}>
    {#snippet content()}{@render controls()}{/snippet}
  </BottomDrawer>
</div>
