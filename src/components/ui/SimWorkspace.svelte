<script lang="ts">
  /* Native 100dvh Phone App Workspace controller.
     Active ONLY on data-surface="phone" (never desktop or tablet) for standard simulation layouts.
     Stage fills 100% of the workspace cleanly by default; tapping a bottom tab (Controls, Learn,
     Parts, Inspector, Stock, Notebook, Equations) raises an elevated, rounded-top, draggable
     native bottom sheet with a tactile grabber and dismiss button — zero arrow toggle, zero
     fused panels, zero DOM reparenting. */
  import { onMount, tick } from 'svelte';
  import { focusDrawerGrip } from '../../lib/a11y';
  import { slideOffset, slideStop } from '../../lib/simDrawerMotion';
  import './sim-legacy-drawer.css';
  import { getLayout, onLayout } from '../../lib/layoutChoice';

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
  let ownedDrawer = false;
  let acidBaseDrawer = $state(false), acidBaseOpen = $state(false);
  let kineticsRoute = $state(false);
  let modern = $state(false), snap = $state<'compact' | 'expanded'>('compact');
  const kineticsDock = $derived(modern && kineticsRoute && active && panes.some(p => p.id === 'learn'));
  let cap = $state<HTMLElement>();
  let nav = $state<HTMLElement>();
  let opener: HTMLButtonElement | undefined;
  let view: HTMLElement | null = null;
  let styledView: HTMLElement | null = null;
  const paneOffsets = new WeakMap<HTMLElement, Map<PaneId, number>>();
  let captured: { id: number; y: number; from: number; compact: number; height: number;
    last: number; at: number; velocity: number; moving: boolean } | null = null;
  let stage: HTMLElement | undefined;
  let activeBodies: HTMLElement[] = [];
  let generatedIds: HTMLElement[] = [];
  let screenHeight = 0;
  let closeTimer: ReturnType<typeof setTimeout> | undefined;
  let closing = $state(false);
  let suppressHandleUntil = 0;
  let motionFrame = 0, visibleHeight = 0, targetHeight = 0;
  const motionDuration = 260;

  function bounds() {
    // Existing dock and bottom safe area remain reserved. Compact differs for reading versus controls.
    const navHeight = nav?.getBoundingClientRect().height || 54;
    const h = Math.max(120, (screenHeight || window.innerHeight) - navHeight - 9);
    const short = window.innerHeight < 510;
    // Reserve a real stage preview on short phones in landscape, even with the
    // full-width legacy navigation bar and a home-indicator inset underneath.
    const factor = kineticsDock ? (short ? .48 : .56) : openPane === 'learn' ? (short ? .49 : .64) : (short ? .46 : .52);
    const compact = Math.min(h - 22, Math.max(138, Math.min(470, window.innerHeight * factor)));
    return { h, c: h - Math.max(0, compact) };
  }

  function prefersStill() {
    return matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduced';
  }

  // The cap and the preserved panel read one interpolated coordinate, so input,
  // geometry and the visible seam stay aligned even while WebGL is repainting.
  function writeVisible(visible: number, animate = false) {
    const next = Math.max(0, visible);
    if (animate && targetHeight === next && motionFrame) return;
    cancelAnimationFrame(motionFrame); motionFrame = 0; targetHeight = next;
    const draw = (value: number) => {
      visibleHeight = value;
      document.documentElement.style.setProperty('--legacy-drawer-height', `${value}px`);
    };
    if (!animate || prefersStill() || next === visibleHeight) { draw(next); return; }
    const from = visibleHeight, start = performance.now();
    const frame = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - start) / motionDuration));
      draw(from + (next - from) * (1 - Math.pow(1 - t, 3)));
      motionFrame = t < 1 ? requestAnimationFrame(frame) : 0;
    };
    motionFrame = requestAnimationFrame(frame);
  }

  function rememberPanelScroll() {
    if (!view || !openPane) return;
    const scroll = openPane === 'learn' ? view : activeBodies[0];
    if (!scroll) return;
    const saved = paneOffsets.get(view) ?? new Map<PaneId, number>();
    saved.set(openPane, scroll.scrollTop); paneOffsets.set(view, saved);
  }

  function clearPanelFocus() {
    stage = undefined;
    activeBodies = [];
    for (const el of generatedIds) el.removeAttribute('id');
    generatedIds = [];
    cap?.removeAttribute('aria-owns');
  }

  function assignPanelFocus(enter = true, fromPointer = false, focusGrip = enter) {
    if (!modern || !openPane || closing || !view || !cap) return;
    const children = Array.from(view.children).filter((e): e is HTMLElement => e instanceof HTMLElement && !e.hidden);
    const nextStage = children.find(e => e.classList.contains('stage'));
    const panelClass: Record<Exclude<PaneId, 'learn'>, string> = {
      controls: 'side', parts: 'tray', inspector: 'inspector', stock: 'shelf', notebook: 'nb',
    };
    const pane = openPane;
    const bodies = pane === 'learn'
      ? children.filter(e => e !== nextStage && !e.classList.contains('side') && e.tagName !== 'STYLE' && e.tagName !== 'SCRIPT')
      : children.filter(e => e.classList.contains(panelClass[pane]));
    if (!enter && stage === nextStage && bodies.length === activeBodies.length && bodies.every((el, i) => el === activeBodies[i])) return;
    clearPanelFocus();
    stage = nextStage; activeBodies = bodies;
    activeBodies.forEach((el, i) => {
      if (!el.id) { el.id = `sim-legacy-active-${i}`; generatedIds.push(el); }
    });
    cap.setAttribute('aria-owns', [...activeBodies.map(e => e.id), ...(nav?.id ? [nav.id] : [])].join(' '));
    const scroll = pane === 'learn' ? view : activeBodies[0];
    if (enter && scroll) scroll.scrollTop = paneOffsets.get(view)?.get(pane) ?? 0;
    const grip = focusGrip && cap.querySelector<HTMLElement>('.app-deck-handle');
    if (grip) focusDrawerGrip(grip, fromPointer);
  }

  function keyboard(e: KeyboardEvent) {
    if (!modern || !openPane || closing || e.key !== 'Escape') return;
    if (document.querySelector('.modal-bg:not([hidden]), .sheet-bg.on')) return;
    e.preventDefault(); e.stopPropagation(); closeModern();
  }

  let insidePress = false;
  let pressAt = 0;
  function admittedTarget(target: EventTarget | null) {
    if (!(target instanceof Node)) return false;
    if ([cap, nav, ...activeBodies].some(el => el?.contains(target))) return true;
    if (!(target instanceof Element)) return false;
    if (openPane === 'learn'
      && target.closest('.layout[data-legacy-workspace] > :not(.stage):not(.side)')?.parentElement === view) return true;
    return !!stage?.contains(target)
      && !!target.closest('button, a, input, select, textarea, canvas, svg, [role="button"], [role="slider"], [data-stage-interactive]');
  }

  function beginPress(e: PointerEvent) {
    if (!e.isPrimary) return;
    pressAt = performance.now();
    insidePress = modern && !!openPane && admittedTarget(e.target);
  }

  function outside(e: MouseEvent) {
    const continuedInside = e.detail > 0 && insidePress && performance.now() - pressAt < 1200;
    insidePress = false;
    if (!modern || !openPane || closing || admittedTarget(e.target)) return;
    if (document.querySelector('.modal-bg:not([hidden]), .sheet-bg.on')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    // A native range or a grab can retarget its release; never close or click through
    // when the gesture began on an actual control.
    if (!continuedInside) closeModern();
  }

  function closeModern(instant = false, restoreFocus = true) {
    if (!openPane) return;
    clearTimeout(closeTimer);
    if (!closing) rememberPanelScroll();
    captured = null; dragging = false; closing = true;
    const r = document.documentElement;
    r.removeAttribute('data-legacy-drawer-dragging');
    writeVisible(0, !instant);
    const finish = () => {
      closing = false; openPane = null; snap = 'compact'; clearPanelFocus(); applyAttrs(); fireResize();
      if (restoreFocus && opener?.isConnected && opener.getClientRects().length) opener.focus({ preventScroll: true });
      opener = undefined;
    };
    if (instant || prefersStill()) finish();
    else closeTimer = setTimeout(finish, motionDuration + 30);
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
    if (active && (panes.length > 0 || ownedDrawer)) {
      r.setAttribute('data-app-workspace', '1');
      r.setAttribute('data-app-deck', openPane ?? 'stage');
      r.style.setProperty('--app-sheet-h', openPane ? `${sheetH}dvh` : '0px');
    } else {
      r.removeAttribute('data-app-workspace');
      r.removeAttribute('data-app-deck');
      r.style.removeProperty('--app-sheet-h');
    }
    const presented = active && modern && !ownedDrawer && !!openPane;
    r.toggleAttribute('data-legacy-drawer-open', presented);
    r.toggleAttribute('data-kinetics-dock', kineticsDock);
    const nextView = presented ? view : null;
    if (styledView !== nextView) {
      styledView?.removeAttribute('data-legacy-workspace');
      styledView = nextView;
      styledView?.setAttribute('data-legacy-workspace', '');
    }
    if (presented && !closing && !captured) {
      const { h, c } = bounds();
      writeVisible(snap === 'compact' ? h - c : h, true);
    } else if (!presented) {
      cancelAnimationFrame(motionFrame); motionFrame = 0; visibleHeight = 0; targetHeight = 0;
      r.removeAttribute('data-legacy-drawer-dragging');
      r.style.removeProperty('--legacy-drawer-height');
    }
  }

  function showStage() {
    if (openPane === null) return;
    if (modern) { closeModern(); return; }
    openPane = null;
    applyAttrs();
    fireResize();
  }

  function togglePane(p: Pane, button: HTMLButtonElement, fromPointer: boolean) {
    if (p.id === 'controls' && acidBaseDrawer && view?.hasAttribute('data-acid-base-drawer')) {
      // Keep the established launcher and Stage geometry; the actual Carbon drawer handles everything else.
      view.dispatchEvent(new CustomEvent('acid-base-controls-open', { detail: { button, fromPointer } }));
      return;
    }
    if (modern) {
      if (openPane === p.id && !closing) { closeModern(); return; }
      const keepStop = kineticsDock && !!openPane && !closing;
      if (!closing) rememberPanelScroll();
      clearTimeout(closeTimer); closing = false;
      opener = button;
      if (!keepStop) snap = 'compact';
      openPane = p.id;
      applyAttrs();
      void tick().then(() => assignPanelFocus(true, fromPointer, !keepStop));
      return;
    }
    if (openPane === p.id) {
      openPane = null;
    } else {
      openPane = p.id;
      sheetH = p.defaultH;
    }
    applyAttrs();
    fireResize();
  }

  /* Tactile drag-to-resize on the sheet grabber cap */
  let dragStartY = 0;
  let dragStartH = 48;

  function onCapDown(e: PointerEvent) {
    if (modern) {
      const target = e.target as Element;
      if (closing || captured || !e.isPrimary || e.button !== 0 || target.closest('button:not(.app-deck-handle)')) return;
      const { h, c } = bounds();
      const from = Math.max(0, h - visibleHeight);
      writeVisible(visibleHeight);
      captured = { id: e.pointerId, y: e.clientY, from, compact: c, height: h,
        last: e.clientY, at: e.timeStamp, velocity: 0, moving: false };
      return;
    }
    if ((e.target as HTMLElement).closest('button')) return;
    dragging = true;
    dragStartY = e.clientY;
    dragStartH = sheetH;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function onCapMove(e: PointerEvent) {
    if (modern) {
      const g = captured;
      if (!g || g.id !== e.pointerId) return;
      const d = e.clientY - g.y;
      if (!g.moving && Math.abs(d) <= 6) return;
      g.moving = true; dragging = true;
      document.documentElement.setAttribute('data-legacy-drawer-dragging', '');
      if (e.timeStamp > g.at) g.velocity = (e.clientY - g.last) / (e.timeStamp - g.at);
      g.last = e.clientY; g.at = e.timeStamp;
      writeVisible(g.height - slideOffset(g.from, d, g.height));
      return;
    }
    if (!dragging) return;
    const dy = dragStartY - e.clientY;
    const vh = window.innerHeight || 844;
    const next = Math.max(16, Math.min(76, dragStartH + (dy / vh) * 100));
    sheetH = Math.round(next);
    document.documentElement.style.setProperty('--app-sheet-h', `${sheetH}dvh`);
  }

  function onCapUp(e: PointerEvent) {
    if (modern) {
      const g = captured;
      if (!g || g.id !== e.pointerId) return;
      captured = null; dragging = false;
      document.documentElement.removeAttribute('data-legacy-drawer-dragging');
      if (!g.moving || e.type === 'pointercancel') { applyAttrs(); return; }
      suppressHandleUntil = performance.now() + 350;
      const stop = slideStop(g.from, slideOffset(g.from, g.last - g.y, g.height), g.compact, g.height, g.velocity, e.timeStamp - g.at);
      if (stop === 'closed') closeModern();
      else { snap = stop; applyAttrs(); }
      return;
    }
    if (!dragging) return;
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
    const wrap = document.querySelector<HTMLElement>('.wrap');
    if (!wrap) return;
    kineticsRoute = document.body.dataset.tool === 'kinetics-lab';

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
      const wasModern = modern;
      modern = r.dataset.surface === 'phone' && !r.classList.contains('docked') && getLayout() === 'next';
      if (wasModern && !modern) closeModern(true, false);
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
      if (view !== (vis ?? null)) {
        if (modern) closeModern(true, false);
        view = vis ?? null;
      }
      acidBaseDrawer = document.body.dataset.tool === 'acid-base-lab' && !!vis?.hasAttribute('data-acid-base-drawer');
      acidBaseOpen = acidBaseDrawer && !!vis?.hasAttribute('data-acid-base-drawer-open');
      ownedDrawer = !!vis?.matches('[data-circuit-drawer], [data-shared-sim-drawer]');
      if (vis && ownedDrawer) {
        // The app has its own dock; keep the same full-screen Stage geometry.
        r.style.setProperty('--app-layout-top', `${Math.max(0, Math.ceil(vis.getBoundingClientRect().top))}px`);
        active = true; panes = []; openPane = null;
        applyAttrs();
        return;
      }
      // Beta d-Block has its own floating Stock/Notebook launcher, not this dock.
      const betaBench = document.body.dataset.tool === 'd-block-colour-bench' && getLayout() === 'next';
      if (!vis || betaBench || vis.hasAttribute('data-dblock-drawer')) {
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
      const hasSide = acidBaseDrawer || kids.some((el) => el.classList.contains('side'));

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

      // Learn's element becomes its fixed scrollport, so its top no longer represents the stage.
      if (!modern || openPane !== 'learn' || styledView !== vis) {
        const layoutTop = Math.max(0, Math.ceil(vis.getBoundingClientRect().top));
        r.style.setProperty('--app-layout-top', `${layoutTop}px`);
      }

      const changed = !active || panes.map((p) => p.id).join(',') !== next.map((p) => p.id).join(',');
      stageLabel = nextStageLabel;
      stageIcon = nextStageIcon;
      panes = next;
      active = true;
      if (openPane && !next.some((p) => p.id === openPane)) {
        openPane = null;
      }
      applyAttrs();
      if (modern && openPane) assignPanelFocus(false);
      if (changed) fireResize();
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleScan = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(scan, 20);
    };

    const wrapMo = new MutationObserver(scheduleScan);
    wrapMo.observe(wrap, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'data-dblock-drawer', 'data-circuit-drawer', 'data-shared-sim-drawer', 'data-acid-base-drawer', 'data-acid-base-drawer-open'] });

    const stopLayout = onLayout(scheduleScan);
    const rootMo = new MutationObserver(scheduleScan);
    rootMo.observe(r, { attributes: true, attributeFilter: ['data-surface', 'class'] });

    const handleResize = () => {
      screenHeight = window.innerHeight;
      if (modern && openPane === 'learn') {
        const bottom = observedTop?.getBoundingClientRect().bottom;
        if (bottom !== undefined) r.style.setProperty('--app-layout-top', `${Math.ceil(bottom)}px`);
      }
      if (modern && openPane && !closing && !captured) applyAttrs();
    };
    screenHeight = window.innerHeight;
    window.addEventListener('resize', handleResize);
    const move = (e: PointerEvent) => { if (modern) onCapMove(e); };
    const end = (e: PointerEvent) => { if (modern) onCapUp(e); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('keydown', keyboard, true);
    window.addEventListener('pointerdown', beginPress, true);
    window.addEventListener('click', outside, true);
    scan();
    const t1 = setTimeout(scan, 150);
    const t2 = setTimeout(scan, 500);

    return () => {
      if (timer) clearTimeout(timer);
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(closeTimer);
      cancelAnimationFrame(motionFrame);
      stopLayout();
      clearPanelFocus();
      styledView?.removeAttribute('data-legacy-workspace');
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('keydown', keyboard, true);
      window.removeEventListener('pointerdown', beginPress, true);
      window.removeEventListener('click', outside, true);
      r.removeAttribute('data-legacy-drawer-open');
      r.removeAttribute('data-kinetics-dock');
      r.removeAttribute('data-legacy-drawer-dragging');
      r.style.removeProperty('--legacy-drawer-height');
      wrapMo.disconnect();
      rootMo.disconnect();
      topRo?.disconnect();
      r.removeAttribute('data-app-workspace');
      r.removeAttribute('data-app-deck');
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
      bind:this={cap}
      role={modern ? 'dialog' : undefined}
      aria-label={modern ? activePane.label : undefined}
      aria-hidden={modern && closing ? true : undefined}
      inert={modern && closing}
      data-snap={modern ? (closing ? 'closed' : snap) : undefined}
      onpointerdown={onCapDown}
      onpointermove={modern ? undefined : onCapMove}
      onpointerup={modern ? undefined : onCapUp}
      onpointercancel={modern ? undefined : onCapUp}
    >
      {#if modern}
        <button type="button" class="app-deck-grab app-deck-handle"
          aria-label={snap === 'compact' ? 'Expand drawer' : 'Collapse drawer'}
          onclick={(e) => { if (e.detail && performance.now() < suppressHandleUntil) return; snap = snap === 'compact' ? 'expanded' : 'compact'; applyAttrs(); }}><i></i></button>
      {:else}
        <div class="app-deck-grab" aria-hidden="true"><i></i></div>
      {/if}
      <div class="app-deck-cap-row">
        <b>{activePane.label}</b>
        {#if !kineticsDock}
          <button type="button" class="app-deck-close" aria-label={modern ? undefined : `Close ${activePane.label}`} onclick={showStage}>{modern ? 'Done' : '✕'}</button>
        {/if}
      </div>
    </div>
  {/if}

  <nav class="app-deck-bar" data-kinetics-dock={kineticsDock ? '' : undefined}
    data-drawer-presented={kineticsDock && !!openPane ? '' : undefined}
    id={modern ? 'sim-legacy-dock' : undefined} bind:this={nav} aria-label="Workspace panels">
    <div class="app-deck-tabs" role={kineticsDock ? 'group' : 'tablist'} aria-label={kineticsDock ? 'Drawer panels' : undefined}>
      {#if !kineticsDock}
      <button
        type="button"
        role="tab"
        class="app-deck-tab"
        aria-selected={openPane === null && !acidBaseOpen}
        onclick={showStage}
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
      {/if}
      {#each panes as p (p.id)}
        <button
          type="button"
          role={kineticsDock ? undefined : 'tab'}
          class="app-deck-tab"
          aria-selected={kineticsDock ? undefined : openPane === p.id || (acidBaseOpen && p.id === 'controls')}
          aria-pressed={kineticsDock ? openPane === p.id && !closing : undefined}
          aria-haspopup={kineticsDock || (acidBaseDrawer && p.id === 'controls') ? 'dialog' : undefined}
          aria-expanded={kineticsDock ? openPane === p.id && !closing : acidBaseDrawer && p.id === 'controls' ? acidBaseOpen : undefined}
          aria-controls={acidBaseDrawer && p.id === 'controls' ? 'acid-base-controls-sheet' : undefined}
          onclick={(e) => togglePane(p, e.currentTarget, e.isTrusted && e.detail > 0)}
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
    {#if kineticsDock}
      <button type="button" class="app-deck-close kinetics-done" hidden={!openPane || closing}
        aria-label="Close drawer" onclick={showStage}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14m-6-6 6 6 6-6" /></svg>
      </button>
    {/if}
  </nav>
{/if}
