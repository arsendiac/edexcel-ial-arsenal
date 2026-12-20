<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import BottomDrawer from './BottomDrawer.svelte';
  import { getLayout, initLayout, onLayout } from '../../lib/layoutChoice';
  import { getSurface, initSurface, onSurface } from '../../lib/surface';
  import './sim-drawer-workspace.css';

  type Pane = 'controls';
  let { tag = 'main', layout, hidden = false, controls, children, controlsLabel = 'Controls',
    keyboardAware = false, acidBaseLauncher = false, dockCompanion }: {
    tag?: 'main' | 'div'; layout: string; hidden?: boolean; controls: Snippet;
    children: Snippet; controlsLabel?: string; keyboardAware?: boolean; acidBaseLauncher?: boolean; dockCompanion?: Snippet;
  } = $props();

  const sliders = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 4v8m0 4v4m6-16v3m0 4v9m6-16v10m0 4v2M4 12h4m2-5h4m2 7h4"/></svg>';
  const panes = $derived<readonly (readonly [Pane, string, string])[]>([['controls', controlsLabel, sliders]]);
  let beta = $state(false), phone = $state(false), docked = $state(false), open = $state(false);
  let pane = $state<Pane>('controls');
  let viewport = $state(760), keyboardHeight = $state(0), keyboardBottom = $state(0);
  let host = $state<HTMLElement>();
  let layer = $state<HTMLElement>();
  let stagePress = false, stagePressAt = 0;

  // Keep the exposed simulation actionable, but retain the first outside
  // tap's dismissal (including a Quick Tools tap) with no click-through.
  function strengthAdmits(target: EventTarget | null) {
    if (!(target instanceof Element)) return false;
    if (layer?.contains(target)) return true;
    return !!host?.querySelector(':scope > .stage')?.contains(target)
      && !!target.closest('button, a, input, select, textarea, label, canvas, [role="button"], [role="slider"]');
  }
  function strengthPointerDown(e: PointerEvent) {
    if (!pairedAcidDock || !open || !e.isPrimary) return;
    stagePressAt = performance.now();
    stagePress = strengthAdmits(e.target);
  }
  function strengthOutside(e: MouseEvent) {
    const fromStage = e.detail > 0 && stagePress && performance.now() - stagePressAt < 1200;
    stagePress = false;
    if (!pairedAcidDock || !open || strengthAdmits(e.target)) return;
    if (document.querySelector('.modal-bg:not([hidden]), .perf-scrim, .app-sheet-bg:not(.mode-leaving)')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!fromStage) drawer?.close(false, e.isTrusted && e.detail > 0);
  }
  let drawer = $state<ReturnType<typeof BottomDrawer>>();
  const owned = $derived(beta && phone && !hidden && !docked);
  const height = $derived(keyboardHeight || viewport);
  // Acid's Strength mode owns its paired opener only when it supplies the live mode mount.
  const pairedAcidDock = $derived(acidBaseLauncher && !!dockCompanion);
  const drawerId = $derived(acidBaseLauncher ? 'acid-base-controls-sheet' : 'sim-workspace-sheet');
  const compact = $derived(Math.round(acidBaseLauncher
    ? Math.min(496, height * .6208) : Math.min(390, height * (height < 510 ? .48 : .47))));

  function measure() {
    viewport = window.innerHeight;
    const vv = window.visualViewport, focused = document.activeElement;
    const editing = owned && open && keyboardAware && focused instanceof HTMLElement
      && focused.closest('#sim-workspace-sheet') && focused.matches(
        'input:not([type=range],[type=checkbox],[type=button],[type=file],[type=submit]),textarea,[contenteditable="true"]'
      );
    keyboardHeight = editing && vv && vv.scale === 1 && viewport - vv.height > 110 ? Math.round(vv.height) : 0;
    keyboardBottom = keyboardHeight && vv ? Math.max(0, Math.round(viewport - vv.height - vv.offsetTop)) : 0;
  }

  onMount(() => {
    initLayout(); initSurface();
    const surface = () => { phone = getSurface().surface === 'phone'; docked = document.documentElement.classList.contains('docked'); };
    beta = getLayout() === 'next'; surface(); measure();
    const stopLayout = onLayout(choice => (beta = choice === 'next'));
    const stopSurface = onSurface(surface);
    const observer = new MutationObserver(surface);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('scroll', measure);
    const element = acidBaseLauncher ? host : undefined;
    const openAcidControls = (event: Event) => {
      const detail = (event as CustomEvent<{ button: HTMLButtonElement; fromPointer: boolean }>).detail;
      if (owned && acidBaseLauncher && detail?.button instanceof HTMLButtonElement) {
        drawer?.showFrom(detail.button, 'controls', detail.fromPointer);
      }
    };
    element?.addEventListener('acid-base-controls-open', openAcidControls);
    if (pairedAcidDock) {
      window.addEventListener('pointerdown', strengthPointerDown, true);
      window.addEventListener('click', strengthOutside, true);
    }
    return () => {
      window.removeEventListener('pointerdown', strengthPointerDown, true);
      window.removeEventListener('click', strengthOutside, true);
      stopLayout(); stopSurface(); observer.disconnect();
      element?.removeEventListener('acid-base-controls-open', openAcidControls);
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('scroll', measure);
    };
  });

  $effect(() => { if (!owned) open = false; });
  $effect(() => {
    if (!open) { keyboardHeight = 0; keyboardBottom = 0; }
  });

  // Used by an existing independent modal before opening; never stack focus traps.
  export function dismissControls() { if (owned && open) drawer?.close(true); }
  export function showControls() {
    const button = host?.nextElementSibling?.querySelector('nav.dock > button');
    if (owned && button instanceof HTMLButtonElement) drawer?.showFrom(button, 'controls');
  }
</script>

<svelte:element this={tag} class={layout} {hidden} bind:this={host}
  data-shared-sim-drawer={owned && (!acidBaseLauncher || pairedAcidDock) ? '' : undefined}
  data-acid-base-drawer={owned && acidBaseLauncher && !pairedAcidDock ? '' : undefined}
  data-acid-base-drawer-open={owned && acidBaseLauncher && !pairedAcidDock && open ? '' : undefined}>
  {@render children()}
  {#if !owned}
    {@render controls()}
  {/if}
</svelte:element>

{#if owned}
  <div class="sim-workspace-layer" bind:this={layer} class:acid-strength-dock={pairedAcidDock} style:--sim-keyboard-height={keyboardHeight ? `${keyboardHeight}px` : undefined}
    style:--sim-keyboard-bottom={keyboardHeight ? `${keyboardBottom}px` : undefined}>
    <BottomDrawer bind:this={drawer} bind:open bind:pane snapPoints {panes}
      external={{ id: drawerId, title: controlsLabel,
        showDock: !acidBaseLauncher || pairedAcidDock, persistentDock: pairedAcidDock, nonModal: pairedAcidDock,
        dockCompanion, compactHeight: compact, beforeOpen: measure }}>
      {#snippet content()}
        <div class={layout.replace(/(^|\s)layout(?=\s|$)/g, '').trim()} class:sim-workspace-controls={true}>
          {@render controls()}
        </div>
      {/snippet}
    </BottomDrawer>
  </div>
{/if}
