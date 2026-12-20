<script lang="ts" generics="P extends string">
  /* Phones (≤760px) never make you scroll between items and their drop target (design book §7): a floating dock
     opens a bottom sheet holding the items. Swipe the sheet down, tap outside, press Escape or Done to close.
     panes: [id, label, icon SVG, count?]. nudge: the pane to pulse (what the student needs next). */
  import { tick, type Snippet } from 'svelte';
  import { slideOffset, slideStop } from '../../lib/simDrawerMotion';
  import { focusDrawerGrip, focusTrap } from '../../lib/a11y';
  import Seg from './Seg.svelte';

  let { panes, open = $bindable(false), pane = $bindable(), nudge = null, tip, snapPoints = false, external, content }: {
    panes: readonly (readonly [P, string, string, (string | number)?])[];
    open: boolean; pane: P; nudge?: P | null; tip?: string; snapPoints?: boolean;
    external?: {
      id: string; title: string; compactHeight: number; startExpanded?: P;
      showDock?: boolean; beforeOpen?: () => void; keepMountedForPartDrag?: boolean;
      switcherLabel?: string;
    }; content: Snippet<[P]>;
  } = $props();

  let dy = $state(0), dragging = $state(false), away = $state(false);
  let snap = $state<'compact' | 'expanded'>('compact');
  let sheet = $state<HTMLElement>();
  let body = $state<HTMLElement>();
  const scrollByPane = new Map<P, number>();
  let restoreTicket = 0;
  let trigger: HTMLButtonElement | undefined;
  let pointerEntry = false;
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
  function switchExternalPane(next: P) {
    rememberScroll();
    resetDrag(); pane = next; snap = external?.startExpanded === next ? 'expanded' : 'compact';
    restoreScroll(next);
  }
  export function close(fast = false) {
    if (external && open) rememberScroll();
    restoreTicket++;
    suspended = false; away = fast; open = false; snap = 'compact'; resetDrag();
    if (snapPoints && trigger) void tick().then(() => { if (!open) trigger?.focus({ preventScroll: true }); });
  }
  // An inventory drag needs the bench visible. Keep its drawer state until the drop is accepted.
  export function hideForItemDrag() {
    if (!open || !snapPoints) { close(true); return; }
    // Circuit's real touch capture lives on a Parts button. Keep open and its scroll box
    // mounted during a placement gesture; visually suspend it without making that button inert.
    suspended = true; away = true;
    if (!external?.keepMountedForPartDrag) open = false;
    resetDrag();
  }
  export function finishItemDrag(placed: boolean) {
    if (!suspended) return;
    suspended = false;
    if (placed) close(true);
    else { away = false; open = true; }
  }
  export function showFrom(button: HTMLButtonElement, next: string = pane, fromPointer = false) {
    pointerEntry = fromPointer;
    const selected = panes.find(([id]) => id === next)?.[0] ?? pane;
    if (!open) external?.beforeOpen?.();
    trigger = button; suspended = false; away = false;
    if (external && open) rememberScroll();
    pane = selected; snap = external?.startExpanded === selected ? 'expanded' : 'compact'; open = true;
    if (external) restoreScroll(selected);
  }
  function toggle(p: P, e: MouseEvent) {
    if (open && pane === p) close();
    else showFrom(e.currentTarget as HTMLButtonElement, p, e.isTrusted && e.detail > 0);
  }
  function toggleSnap(e: MouseEvent) {
    if (e.detail && performance.now() < skipClickUntil) return;
    snap = snap === 'compact' ? 'expanded' : 'compact';
  }

  function down(e: PointerEvent) {
    if (!open || (snapPoints && (sw || !e.isPrimary || e.button !== 0 || e.target instanceof Element
      && e.target.closest('button:not(.sheet-grab), a, input, select, textarea')))) return;
    const height = sheet?.offsetHeight ?? 0;
    // Carbon's established stops stay the default; d-Block measures its own compact pane.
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
    if (stop === 'closed') close();
    else snap = stop;
  }
  function cancel(e: PointerEvent) {
    if (!snapPoints) { up(e); return; }
    if (sw?.id === e.pointerId) resetDrag();
  }

  $effect(() => { document.documentElement.classList.toggle('sheet-open', presented); });
  $effect(() => () => document.documentElement.classList.remove('sheet-open'));
  $effect(() => {
    if (snapPoints && presented && sheet) {
      const fromPointer = pointerEntry;
      pointerEntry = false;
      return focusTrap(sheet, () => close(), first => {
        if (first.classList.contains('sheet-grab')) focusDrawerGrip(first, fromPointer);
        else first.focus();
      }).destroy;
    }
  });
  $effect(() => {
    // A live change of layout must not carry the old drag or expanded height into Classic.
    void snapPoints;
    resetDrag(); snap = 'compact'; suspended = false;
  });
</script>

<svelte:window onpointermove={move} onpointerup={up} onpointercancel={cancel} onkeydown={(e) => { if (e.key === 'Escape' && open) close(); }} />

{#if !external || external.showDock}
<nav class="dock" aria-label="Open a drawer" inert={snapPoints && open}>
  {#each panes as [id, label, icon, count] (id)}
    <button type="button" class:nudge={nudge === id && !open}
      aria-haspopup={external ? 'dialog' : undefined} aria-controls={external?.id}
      aria-expanded={external ? open && pane === id : undefined} onclick={(e) => toggle(id, e)}>{@html icon}<span>{label}</span>{#if count}<b>{count}</b>{/if}</button>
  {/each}
</nav>
{/if}
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="sheet-bg" class:on={presented} onclick={() => close()}></div>
<section bind:this={sheet} id={external?.id} class="sheet" class:open={presented} class:dragging class:away class:snap-sheet={snapPoints}
  data-snap={snapPoints && presented ? snap : undefined} data-holding-part={holdingPart ? snap : undefined} style:--dy="{dy}px"
  style:--sheet-compact-height={external ? `${external.compactHeight}px` : undefined}
  aria-hidden={!presented} aria-label={external?.title ?? 'Drawer'}
  role={snapPoints ? 'dialog' : undefined} aria-modal={snapPoints && !holdingPart ? true : undefined}
  tabindex="-1" inert={!open}>
  {#if snapPoints}
    <button type="button" class="sheet-grab" aria-label={snap === 'compact' ? 'Expand drawer' : 'Collapse drawer'}
      onpointerdown={down} onclick={toggleSnap}><i></i></button>
  {:else}
    <div class="sheet-grab" role="presentation" onpointerdown={down}><i></i></div>
  {/if}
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
  <div class="sheet-body" bind:this={body}>{@render content(pane)}</div>
</section>
