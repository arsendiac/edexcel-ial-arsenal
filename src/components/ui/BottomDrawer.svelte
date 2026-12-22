<script lang="ts" generics="P extends string">
  /* Phones (≤760px) never make you scroll between items and their drop target (design book §7): a floating dock
     opens a bottom sheet holding the items. Swipe the sheet down, tap outside, press Escape or Done to close.
     panes: [id, label, icon SVG, count?]. nudge: the pane to pulse (what the student needs next). */
  import { tick, type Snippet } from 'svelte';
  import { slideOffset, slideStop } from '../../lib/simDrawerMotion';
  import { focusDrawerGrip, focusTrap } from '../../lib/a11y';
  import Seg from './Seg.svelte';
  import '../../styles/sim-persistent-drawer.css';

  type Snap = 'compact' | 'expanded';

  let { panes, open = $bindable(false), pane = $bindable(), nudge = null, tip, snapPoints = false, external, content }: {
    panes: readonly (readonly [P, string, string, (string | number)?])[];
    open: boolean; pane: P; nudge?: P | null; tip?: string; snapPoints?: boolean;
    external?: {
      id: string; title: string; compactHeight: number; startExpanded?: P;
      readSnap?: (pane: P) => Snap; saveSnap?: (pane: P, snap: Snap) => void;
      showDock?: boolean; persistentDock?: boolean; beforeOpen?: (next: P) => void; keepMountedForPartDrag?: boolean;
      switcherLabel?: string; preservePanes?: boolean; dockCompanion?: Snippet; dockTabsCompanion?: Snippet; scrollPositions?: Map<P, number>; nonModal?: boolean;
    }; content: Snippet<[P]>;
  } = $props();

  let dy = $state(0), dragging = $state(false), away = $state(false);
  let snap = $state<Snap>('compact');
  let sheet = $state<HTMLElement>();
  let snapMeasure = $state<HTMLElement>();
  let dialogScope = $state<HTMLDivElement>();
  let dockTabs = $state<HTMLDivElement>();
  let dockSize = $state({ width: 0, height: 0 });
  const persistentDock = $derived(!!external?.persistentDock && !!external.showDock);
  let body = $state<HTMLElement>();
  const localScrollByPane = new Map<P, number>();
  const scrollByPane = $derived(external?.scrollPositions ?? localScrollByPane);
  let restoreTicket = 0;
  let trigger: HTMLButtonElement | undefined;
  let pointerEntry = false;
  let peerEntering = $state(false);
  let suspended = $state(false);
  const holdingPart = $derived(!!external?.keepMountedForPartDrag && suspended);
  const presented = $derived(open && !holdingPart);
  let skipClickUntil = 0;
  let sw: { y: number; id: number; moving: boolean; from: number; compact: number; height: number;
    last: number; at: number; velocity: number } | null = null;

  function resetDrag() { sw = null; dy = 0; dragging = false; }
  function rememberScroll() {
    if (external && body) scrollByPane.set(pane, body.scrollTop);
  }
  function restoreScroll(next: P) {
    const ticket = ++restoreTicket;
    void tick().then(() => {
      if (ticket === restoreTicket && open && pane === next && body) {
        body.scrollTop = scrollByPane.get(next) ?? 0;
      }
    });
  }
  function initialSnap(next: P): Snap {
    return external?.readSnap?.(next) ?? (external?.startExpanded === next ? 'expanded' : 'compact');
  }
  function settleSnap(next: Snap) {
    snap = next;
    external?.saveSnap?.(pane, next);
  }
  function switchExternalPane(next: P) {
    rememberScroll();
    resetDrag(); pane = next; snap = initialSnap(next);
    restoreScroll(next);
  }
  export function close(fast = false, fromPointer = false) {
    if (external && open) rememberScroll();
    restoreTicket++;
    suspended = false; away = fast; open = false; peerEntering = false;
    // Keep the last presented geometry for the reverse pill morph. The next
    // open still picks its own default stop in showFrom().
    if (!persistentDock) snap = 'compact';
    resetDrag();
    const opener = trigger;
    if (snapPoints && opener) void tick().then(() => {
      if (open || !opener.isConnected) return;
      if (persistentDock) focusDrawerGrip(opener, fromPointer);
      else opener.focus({ preventScroll: true });
    });
  }
  // An inventory drag needs the bench visible. Keep its drawer state until the drop is accepted.
  export function hideForItemDrag() {
    if (!open || !snapPoints) { close(true); return; }
    // The touched item remains connected during physical placement. Temporarily
    // suspend the dialog/backdrop and keep the physical snap, pane, and scroll.
    if (persistentDock) {
      rememberScroll();
      peerEntering = false;
    }
    suspended = true; away = true;
    if (!external?.keepMountedForPartDrag) open = false;
    resetDrag();
  }
  export function finishItemDrag(placed: boolean) {
    if (!suspended) return;
    suspended = false;
    if (placed) close(true);
    else {
      away = false; open = true;
      if (persistentDock) restoreScroll(pane);
    }
  }
  export function showFrom(button: HTMLButtonElement, next: string = pane, fromPointer = false) {
    const selected = panes.find(([id]) => id === next)?.[0] ?? pane;
    const wasOpen = open;
    peerEntering = persistentDock && wasOpen && selected !== pane;
    if (!wasOpen) {
      pointerEntry = fromPointer;
      external?.beforeOpen?.(selected);
      // iOS can leave a tapped button unfocused. Capture the fixed launcher
      // instead of restoring a previously focused bench control on close.
      if (persistentDock) focusDrawerGrip(button, fromPointer);
    }
    trigger = button; suspended = false; away = false;
    if (external && wasOpen) rememberScroll();
    pane = selected;
    if (!persistentDock || !wasOpen || (peerEntering && external?.readSnap)) snap = initialSnap(selected);
    if (persistentDock && wasOpen) {
      resetDrag();
      if (fromPointer) focusDrawerGrip(button, true);
    }
    open = true;
    if (external) restoreScroll(selected);
  }
  const wasPointer = (e: MouseEvent) => e.isTrusted && e.detail > 0;
  function toggle(p: P, e: MouseEvent) {
    if (open && pane === p) close(false, wasPointer(e));
    else showFrom(e.currentTarget as HTMLButtonElement, p, wasPointer(e));
  }
  function toggleSnap(e: MouseEvent) {
    if (e.detail && performance.now() < skipClickUntil) return;
    settleSnap(snap === 'compact' ? 'expanded' : 'compact');
  }

  function down(e: PointerEvent) {
    if (!open || (snapPoints && (sw || !e.isPrimary || e.button !== 0 || e.target instanceof Element
      && e.target.closest('button:not(.sheet-grab), a, input, select, textarea')))) return;
    // The persistent shell changes height as it rises, but gestures still
    // use a fixed full-height track rather than the changing painted box.
    const height = (persistentDock ? snapMeasure?.offsetHeight : sheet?.offsetHeight) ?? 0;
    if (persistentDock && !height) return;
    // Legacy Beta keeps its old default; persistent callers measure their compact pane.
    const compact = height - (external ? external.compactHeight : Math.min(496, height * .64));
    const from = snap === 'compact' ? compact : 0;
    sw = { y: e.clientY, id: e.pointerId, moving: false, from, compact, height, last: e.clientY, at: e.timeStamp, velocity: 0 };
  }
  function move(e: PointerEvent) {
    if (!sw || e.pointerId !== sw.id) return;
    const d = e.clientY - sw.y;
    if (!sw.moving && (snapPoints ? Math.abs(d) : d) > 6) { sw.moving = true; dragging = true; }
    if (!sw.moving) return;
    if (snapPoints) {
      dy = slideOffset(sw.from, d, sw.height);
      if (e.timeStamp > sw.at) sw.velocity = (e.clientY - sw.last) / (e.timeStamp - sw.at);
      sw.last = e.clientY; sw.at = e.timeStamp;
    } else dy = Math.max(0, d);
  }
  function up(e: PointerEvent) {
    if (!sw || e.pointerId !== sw.id) return;
    const s = sw, pos = dy; resetDrag();
    if (!s.moving) return;
    if (!snapPoints) { if (pos > 80) close(); return; }
    skipClickUntil = performance.now() + 350;
    const stop = slideStop(s.from, pos, s.compact, s.height, s.velocity, e.timeStamp - s.at);
    if (stop === 'closed') close(false, e.isTrusted);
    else settleSnap(stop);
  }
  function cancel(e: PointerEvent) {
    if (!snapPoints) { up(e); return; }
    if (sw?.id === e.pointerId) resetDrag();
  }

  $effect(() => {
    if (!persistentDock || !dockTabs) return;
    const tabs = dockTabs;
    const measure = () => { dockSize = { width: tabs.offsetWidth, height: tabs.offsetHeight }; };
    const resize = new ResizeObserver(measure);
    measure();
    resize.observe(tabs);
    return () => resize.disconnect();
  });

  $effect(() => { document.documentElement.classList.toggle('sheet-open', presented); });
  $effect(() => () => document.documentElement.classList.remove('sheet-open'));
  $effect(() => {
    if (snapPoints && presented && sheet) {
      const fromPointer = pointerEntry;
      pointerEntry = false;
      const target = persistentDock ? dialogScope : sheet;
      if (!target) return;
      const grip = sheet.querySelector<HTMLElement>('.sheet-grab');
      if (persistentDock && external?.nonModal) {
        const frame = requestAnimationFrame(() => { if (grip?.isConnected) focusDrawerGrip(grip, fromPointer); });
        return () => cancelAnimationFrame(frame);
      }
      const focusFirst = (first: HTMLElement) => {
        if (grip && (persistentDock || first === grip)) focusDrawerGrip(grip, fromPointer);
        else first.focus();
      };
      const trap = focusTrap(target, () => close(), focusFirst);
      // The launcher is inside the persistent dialog, so it already contains
      // focus at opening. Put focus on the drag handle just as before.
      const initial = persistentDock ? requestAnimationFrame(() => {
        if (grip?.isConnected && document.activeElement === trigger) focusDrawerGrip(grip, fromPointer);
      }) : null;
      return () => {
        if (initial !== null) cancelAnimationFrame(initial);
        trap.destroy();
      };
    }
  });
  $effect(() => {
    // A live change of layout must not carry the old drag or expanded height into Classic.
    void snapPoints;
    resetDrag(); snap = 'compact'; suspended = false;
  });
</script>

<svelte:window onpointermove={move} onpointerup={up} onpointercancel={cancel} onkeydown={(e) => { if (e.key === 'Escape' && open) close(); }} />

{#snippet launchTabs()}
  {#each panes as [id, label, icon, count] (id)}
    <button type="button" class:nudge={!persistentDock && nudge === id && !open}
      data-active={persistentDock && presented && pane === id ? '' : undefined}
      aria-haspopup={external ? 'dialog' : undefined} aria-controls={persistentDock && external ? `${external.id}-dialog` : external?.id}
      aria-expanded={external ? open && pane === id : undefined} onclick={(e) => toggle(id, e)}>{@html icon}<span>{label}</span>{#if count}<b>{count}</b>{/if}</button>
  {/each}
{/snippet}

{#snippet drawerParts()}
{#if !external || external.showDock}
  <nav class="dock" class:drawer-persistent-dock={persistentDock} aria-label="Open a drawer" inert={snapPoints && open && !persistentDock}
    style:--dock-pill-height={persistentDock && dockSize.height ? `${dockSize.height}px` : undefined}>
    {#if persistentDock}
      <div class="drawer-dock-tabs" bind:this={dockTabs}>
        {@render launchTabs()}
        {#if external?.dockTabsCompanion}{@render external.dockTabsCompanion()}{/if}
      </div>
      {#if external?.dockCompanion}
        <div class="drawer-dock-companion">{@render external.dockCompanion()}</div>
      {/if}
    {:else}
      {@render launchTabs()}
    {/if}
  </nav>
{/if}
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="sheet-bg" class:on={presented} onclick={(e) => close(false, wasPointer(e))}></div>
<section bind:this={sheet} id={external?.id} class="sheet" class:open={presented} class:dragging class:away class:snap-sheet={snapPoints}
  class:drawer-persistent-sheet={persistentDock}
  data-snap={snapPoints && presented ? snap : undefined} data-dock-snap={persistentDock ? snap : undefined}
  data-holding-part={holdingPart ? snap : undefined} style:--dy="{dy}px"
  style:--dock-pill-width={persistentDock && dockSize.width ? `${dockSize.width}px` : undefined}
  style:--dock-pill-height={persistentDock && dockSize.height ? `${dockSize.height}px` : undefined}
  style:--sheet-compact-height={external ? `${external.compactHeight}px` : undefined}
  aria-hidden={!presented} aria-label={persistentDock ? undefined : external?.title ?? 'Drawer'}
  role={snapPoints && !persistentDock ? 'dialog' : undefined} aria-modal={snapPoints && !holdingPart && !persistentDock ? true : undefined}
  tabindex="-1" inert={!open}>
  {#if persistentDock}<span class="drawer-snap-measure" aria-hidden="true" bind:this={snapMeasure}></span>{/if}
  {#if snapPoints}
    <button type="button" class="sheet-grab" aria-label={snap === 'compact' ? 'Expand drawer' : 'Collapse drawer'}
      onpointerdown={down} onclick={toggleSnap}><i></i></button>
  {:else}
    <div class="sheet-grab" role="presentation" onpointerdown={down}><i></i></div>
  {/if}
  {#if !persistentDock}
  <div class="sheet-head" role="group" aria-label="Drawer controls" onpointerdown={down}>
    {#if external && panes.length === 1}
      <h2 class="part-drawer-title">{external.title}</h2>
    {:else if external}
      <Seg label={external.switcherLabel ?? 'Bench panels'} options={panes.map(([id, label]) => [id, label] as const)} value={pane} onchange={switchExternalPane} />
    {:else}
      <Seg label="Drawer" options={panes.map(([id, label]) => [id, label] as const)} bind:value={pane} />
    {/if}
    {#if tip}<span class="sheet-tip">{tip}</span>{/if}
    <button class="btn" type="button" onclick={() => close()}>Done</button>
  </div>
  {/if}
  <div class="sheet-body" bind:this={body}>
    {#if persistentDock && external?.preservePanes}
      {#each panes as [id] (id)}
        <div class="drawer-pane" hidden={pane !== id} class:drawer-peer-enter={peerEntering && pane === id}>
          {@render content(id)}
        </div>
      {/each}
    {:else if persistentDock}
      {#key pane}
        <div class="drawer-pane" class:drawer-peer-enter={peerEntering}>{@render content(pane)}</div>
      {/key}
    {:else}
      {@render content(pane)}
    {/if}
  </div>
</section>
{/snippet}

{#if persistentDock}
  <div class="persistent-drawer-scope" bind:this={dialogScope}
    id={external ? `${external.id}-dialog` : undefined}
    role={presented ? 'dialog' : undefined} aria-modal={presented && !external?.nonModal ? true : undefined}
    aria-label={presented ? external?.title : undefined} tabindex="-1">
    {@render drawerParts()}
  </div>
{:else}
  {@render drawerParts()}
{/if}
