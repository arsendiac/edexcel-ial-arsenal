<script lang="ts">
  /* Native 100dvh Phone App Workspace controller.
     Active ONLY on data-surface="phone" (never desktop or tablet) for standard simulation layouts.
     Stage fills 100% of the workspace cleanly by default; tapping a bottom tab (Controls, Learn,
     Parts, Inspector, Stock, Notebook, Equations) raises an elevated, rounded-top, draggable
     native bottom sheet with a tactile grabber and dismiss button — zero arrow toggle, zero
     fused panels, zero DOM reparenting. */
  import { onMount, tick } from 'svelte';
  import { getLayout, initLayout, onLayout } from '../../lib/layoutChoice';

  type PaneId = 'controls' | 'learn' | 'parts' | 'inspector' | 'stock' | 'notebook';
  type PaneIcon = 'stage' | 'sliders' | 'book' | 'grid' | 'flask';
  interface Pane { id: PaneId; label: string; icon: PaneIcon; defaultH: number }

  let active = $state(false);
  let stageLabel = $state('Stage');
  let stageIcon = $state<PaneIcon>('stage');
  let panes = $state<Pane[]>([]);
  let openPane = $state<PaneId | null>(null);
  let sheetH = $state(48); // percentage of workspace height (28..80)
  let dragging = $state(false);
  let beta = $state(false);
  let expanded = $state(false);
  let deckBar = $state<HTMLElement>();
  let layoutTop = 0;
  let returnFocus: HTMLElement | null = null;

  // Reserve room for the cap and for the live stage in both orientations.
  function betaStops() {
    const vh = window.innerHeight || 844;
    const available = Math.max(0, (deckBar?.getBoundingClientRect().top ?? vh - 54) - layoutTop - 44);
    return {
      compact: Math.min(vh * 0.36, available * 0.49),
      full: Math.min(vh * 0.68, available * 0.75),
    };
  }

  function sheetSize() {
    if (!beta) return `${sheetH}dvh`;
    const stops = betaStops();
    return `${Math.round(expanded ? stops.full : stops.compact)}px`;
  }

  const activePane = $derived(openPane ? panes.find((p) => p.id === openPane) ?? null : null);

  function fireResize() {
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
      setTimeout(() => window.dispatchEvent(new Event('resize')), 220);
    });
  }

  function applyAttrs() {
    const r = document.documentElement;
    if (active && panes.length > 0) {
      r.setAttribute('data-app-workspace', '1');
      r.setAttribute('data-app-deck', openPane ?? 'stage');
      r.toggleAttribute('data-app-workspace-beta', beta);
      if (!beta || !dragging) r.style.setProperty('--app-sheet-h', openPane ? sheetSize() : '0px');
    } else {
      r.removeAttribute('data-app-workspace');
      r.removeAttribute('data-app-deck');
      r.removeAttribute('data-app-workspace-beta');
      r.style.removeProperty('--app-sheet-h');
    }
  }

  function showStage(restoreFocus = false) {
    if (openPane === null) return;
    openPane = null;
    if (beta) {
      stopSnap();
      if (restoreFocus) void tick().then(() => returnFocus?.focus({ preventScroll: true }));
    }
    applyAttrs();
    fireResize();
  }

  function togglePane(p: Pane, trigger: HTMLElement) {
    returnFocus = trigger;
    if (beta) stopSnap();
    if (openPane === p.id) {
      openPane = null;
    } else {
      openPane = p.id;
      sheetH = p.defaultH;
      expanded = false;
    }
    applyAttrs();
    fireResize();
  }

  /* Tactile drag-to-resize on the sheet grabber cap */
  let dragStartY = 0;
  let dragStartH = 48;
  let dragHeight = 0;
  let dragPointer: number | null = null;
  let snapTimer: ReturnType<typeof setTimeout> | undefined;

  function stopSnap() {
    clearTimeout(snapTimer);
    document.documentElement.removeAttribute('data-app-workspace-snap');
  }

  function resizeBeta(full: boolean) {
    stopSnap();
    document.documentElement.setAttribute('data-app-workspace-snap', '');
    snapTimer = setTimeout(stopSnap, 180);
    expanded = full;
    applyAttrs();
    fireResize();
  }

  function onCapDown(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('.app-deck-close') || (!beta && (e.target as HTMLElement).closest('button'))) return;
    if (beta && (!e.isPrimary || e.button !== 0 || dragPointer !== null)) return;
    dragging = true;
    dragStartY = e.clientY;
    if (beta) {
      stopSnap();
      dragPointer = e.pointerId;
      dragHeight = dragStartH = parseFloat(sheetSize());
      // Keep a grabber-button tap a normal click; capture only once it becomes a drag.
      return;
    }
    dragStartH = sheetH;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function onCapMove(e: PointerEvent) {
    if (!dragging) return;
    const dy = dragStartY - e.clientY;
    if (beta) {
      if (e.pointerId !== dragPointer || (dragHeight === dragStartH && Math.abs(dy) < 5)) return;
      const cap = e.currentTarget as HTMLElement;
      if (!cap.hasPointerCapture(e.pointerId)) cap.setPointerCapture(e.pointerId);
      dragHeight = Math.max(0, Math.min(betaStops().full, dragStartH + dy));
      document.documentElement.style.setProperty('--app-sheet-h', `${Math.round(dragHeight)}px`);
      return;
    }
    const vh = window.innerHeight || 844;
    const next = Math.max(16, Math.min(76, dragStartH + (dy / vh) * 100));
    sheetH = Math.round(next);
    document.documentElement.style.setProperty('--app-sheet-h', `${sheetH}dvh`);
  }

  function onCapUp(e: PointerEvent) {
    if (!dragging) return;
    if (beta) {
      if (e.pointerId !== dragPointer) return;
      const cap = e.currentTarget as HTMLElement;
      if (cap.hasPointerCapture(e.pointerId)) cap.releasePointerCapture(e.pointerId);
      dragging = false;
      dragPointer = null;
      const { compact, full } = betaStops();
      if (e.type === 'pointercancel' || e.type === 'pointerleave' || Math.abs(e.clientY - dragStartY) < 5) {
        applyAttrs();
        fireResize();
      } else if (dragHeight < compact * 0.5) {
        showStage(true);
      } else {
        resizeBeta(dragHeight >= (compact + full) * 0.5);
      }
      return;
    }
    dragging = false;
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch {}
    if (sheetH < 24) {
      openPane = null;
    } else if (sheetH < 38) {
      sheetH = 34;
    } else if (sheetH < 60) {
      sheetH = 48;
    } else {
      sheetH = 70;
    }
    applyAttrs();
    fireResize();
  }

  onMount(() => {
    const r = document.documentElement;
    initLayout();
    beta = getLayout() === 'next';
    const wrap = document.querySelector<HTMLElement>('.wrap');
    if (!wrap) return;

    let topRo: ResizeObserver | null = null;
    let observedTop: HTMLElement | null = null;

    function syncTopHeight() {
      const top = wrap?.querySelector<HTMLElement>('.top');
      if (top && top !== observedTop) {
        topRo?.disconnect();
        observedTop = top;
        topRo = new ResizeObserver(() => {
          r.style.setProperty('--app-top-h', `${Math.ceil(top.getBoundingClientRect().height)}px`);
        });
        topRo.observe(top);
      }
      if (top) {
        r.style.setProperty('--app-top-h', `${Math.ceil(top.getBoundingClientRect().height)}px`);
      }
    }

    function scan() {
      syncTopHeight();
      if (r.dataset.surface !== 'phone' || r.classList.contains('docked')) {
        if (active) {
          active = false;
          panes = [];
          openPane = null;
          applyAttrs();
        }
        return;
      }

      const layouts = Array.from(wrap!.querySelectorAll<HTMLElement>('.layout'));
      const vis = layouts.find((el) => !el.hidden && !el.classList.contains('practice') && !el.classList.contains('wide'));
      if (!vis) {
        if (active) {
          active = false;
          panes = [];
          openPane = null;
          applyAttrs();
        }
        return;
      }

      const kids = Array.from(vis.children).filter(
        (el): el is HTMLElement => el instanceof HTMLElement && !el.hidden && el.tagName !== 'STYLE' && el.tagName !== 'SCRIPT'
      );
      const hasStage = kids.some((el) => el.classList.contains('stage'));
      if (!hasStage) {
        if (active) {
          active = false;
          panes = [];
          openPane = null;
          applyAttrs();
        }
        return;
      }

      const next: Pane[] = [];
      let nextStageLabel = 'Stage';
      let nextStageIcon: PaneIcon = 'stage';

      const hasTray = kids.some((el) => el.classList.contains('tray'));
      const hasInspector = kids.some((el) => el.classList.contains('inspector'));
      const hasShelf = kids.some((el) => el.classList.contains('shelf'));
      const hasNb = kids.some((el) => el.classList.contains('nb'));
      const hasSide = kids.some((el) => el.classList.contains('side'));

      if (hasTray && hasInspector) {
        nextStageLabel = 'Board';
        next.push({ id: 'parts', label: 'Parts', icon: 'grid', defaultH: 50 });
        next.push({ id: 'inspector', label: 'Inspector', icon: 'sliders', defaultH: 48 });
      } else if (hasShelf && hasNb) {
        nextStageLabel = 'Bench';
        nextStageIcon = 'flask';
        next.push({ id: 'stock', label: 'Stock', icon: 'grid', defaultH: 50 });
        next.push({ id: 'notebook', label: 'Notebook', icon: 'book', defaultH: 62 });
      } else if (hasSide) {
        const isGraph = vis.classList.contains('gl-two');
        nextStageLabel = isGraph ? 'Graph' : 'Stage';
        next.push({ id: 'controls', label: isGraph ? 'Equations' : 'Controls', icon: 'sliders', defaultH: 48 });
        const hasLearn = kids.some((el) => !el.classList.contains('stage') && !el.classList.contains('side'));
        if (hasLearn) {
          next.push({ id: 'learn', label: 'Learn', icon: 'book', defaultH: 64 });
        }
      }

      if (next.length === 0) {
        if (active) {
          active = false;
          panes = [];
          openPane = null;
          applyAttrs();
        }
        return;
      }

      layoutTop = Math.max(0, Math.ceil(vis.getBoundingClientRect().top));
      r.style.setProperty('--app-layout-top', `${layoutTop}px`);

      const changed = !active || panes.map((p) => p.id).join(',') !== next.map((p) => p.id).join(',');
      stageLabel = nextStageLabel;
      stageIcon = nextStageIcon;
      panes = next;
      active = true;
      if (openPane && !next.some((p) => p.id === openPane)) {
        openPane = null;
      }
      applyAttrs();
      if (changed) fireResize();
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleScan = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(scan, 20);
    };

    const wrapMo = new MutationObserver(scheduleScan);
    wrapMo.observe(wrap, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] });

    const offLayout = onLayout((layout) => {
      beta = layout === 'next';
      stopSnap();
      expanded = false;
      dragging = false;
      dragPointer = null;
      applyAttrs();
      scheduleScan();
    });
    // Opening the deck creates its tab bar on the next Svelte tick.
    void tick().then(applyAttrs);
    window.addEventListener('resize', scheduleScan, { passive: true });
    const rootMo = new MutationObserver(scheduleScan);
    rootMo.observe(r, { attributes: true, attributeFilter: ['data-surface', 'class'] });

    scan();
    const t1 = setTimeout(scan, 150);
    const t2 = setTimeout(scan, 500);

    return () => {
      if (timer) clearTimeout(timer);
      clearTimeout(t1);
      clearTimeout(t2);
      wrapMo.disconnect();
      rootMo.disconnect();
      offLayout();
      stopSnap();
      window.removeEventListener('resize', scheduleScan);
      topRo?.disconnect();
      r.removeAttribute('data-app-workspace');
      r.removeAttribute('data-app-deck');
      r.removeAttribute('data-app-workspace-beta');
      r.style.removeProperty('--app-top-h');
      r.style.removeProperty('--app-layout-top');
      r.style.removeProperty('--app-sheet-h');
    };
  });
</script>

{#if active && panes.length > 0}
  {#if activePane}
    <!-- Elevated, draggable top cap for the open native bottom sheet -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="app-deck-cap"
      class:dragging
      onpointerdown={onCapDown}
      onpointermove={onCapMove}
      onpointerup={onCapUp}
      onpointercancel={onCapUp}
      onpointerleave={(e) => { if (beta && !e.currentTarget.hasPointerCapture(e.pointerId)) onCapUp(e); }}
    >
      {#if beta}
        <button type="button" class="app-deck-grab app-deck-grab-btn"
          aria-label={expanded ? 'Collapse ' + activePane.label : 'Expand ' + activePane.label}
          onclick={() => resizeBeta(!expanded)}><i></i></button>
      {:else}
        <div class="app-deck-grab" aria-hidden="true"><i></i></div>
      {/if}
      <div class="app-deck-cap-row">
        <b>{activePane.label}</b>
        <button type="button" class="app-deck-close" aria-label={`Close ${activePane.label}`} onclick={() => showStage(true)}>✕</button>
      </div>
    </div>
  {/if}

  <nav class="app-deck-bar" aria-label="Workspace panels" bind:this={deckBar}>
    <div class="app-deck-tabs" role="tablist">
      <button
        type="button"
        role="tab"
        class="app-deck-tab"
        aria-selected={openPane === null}
        onclick={() => showStage()}
      >
        {#if stageIcon === 'flask'}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M10 2v7.31l-5.2 8.75A2 2 0 0 0 6.52 21h10.96a2 2 0 0 0 1.72-2.94L14 9.31V2" />
            <path d="M8.5 2h7" /><path d="M7 16h10" />
          </svg>
        {:else}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="2.5" />
            <circle cx="9.5" cy="11.5" r="2.5" /><path d="m14.5 9.5 3.5 5H11" />
          </svg>
        {/if}
        <span>{stageLabel}</span>
      </button>
      {#each panes as p (p.id)}
        <button
          type="button"
          role="tab"
          class="app-deck-tab"
          aria-selected={openPane === p.id}
          onclick={(e) => togglePane(p, e.currentTarget)}
        >
          {#if p.icon === 'sliders'}
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="4" y1="21" x2="4" y2="14" /><line x1="4" y1="10" x2="4" y2="3" />
              <line x1="12" y1="21" x2="12" y2="12" /><line x1="12" y1="8" x2="12" y2="3" />
              <line x1="20" y1="21" x2="20" y2="16" /><line x1="20" y1="12" x2="20" y2="3" />
              <line x1="2" y1="14" x2="6" y2="14" /><line x1="10" y1="8" x2="14" y2="8" /><line x1="18" y1="16" x2="22" y2="16" />
            </svg>
          {:else if p.icon === 'book'}
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
              <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
            </svg>
          {:else}
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" />
              <rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" />
            </svg>
          {/if}
          <span>{p.label}</span>
        </button>
      {/each}
    </div>
  </nav>
{/if}
