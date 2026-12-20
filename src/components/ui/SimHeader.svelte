<script lang="ts" generics="T extends string">
  /* The simulation top bar: title | tools | mode tabs (design book §2).
     On phone: [←] Title | [Mode ▾] (for 5+ mode labs) | [⋯].
     New Beta attaches Quick Tools to ⋯; Classic retains the native Tools Action Sheet.
     On desktop & tablet, renders the standard header & mode strip untouched. */
  import { tick, onMount } from 'svelte';
  import ThemePicker from './ThemePicker.svelte';
  import PerfPicker from './PerfPicker.svelte';
  import CommandPalette from './CommandPalette.svelte';
  import DataBooklet from './DataBooklet.svelte';
  import { indicator } from '../../lib/motion';
  import { focusTrap } from '../../lib/a11y';
  import { initLayout, getLayout, onLayout, mapHrefToLayout, type LayoutChoice } from '../../lib/layoutChoice';
  import { kernel } from '../../lib/kernel/store.svelte';
  import AskElsewhere from '../kernel/AskElsewhere.svelte';
  import { askPrompt, hideCopyCard } from '../../lib/kernel/handoff';
  import { getSurface, initSurface, onSurface, type Surface } from '../../lib/surface';

  let { title, accent = 1, eyebrow, back, tabs, value, onselect, mobileModeMount, beforeMobileModeOpen }: {
    title: string; accent?: number; eyebrow: string; back: { href: string; label: string };
    tabs: readonly (readonly [T, string, string?])[]; value: T; onselect: (v: T) => void;
    mobileModeMount?: HTMLElement; beforeMobileModeOpen?: () => void;
  } = $props();

  let tabEl = $state<HTMLElement>();
  let modeSheet = $state(false);
  let modeLeaving = $state(false);
  let modeButton = $state<HTMLButtonElement>();
  let modeY = $state(0);
  let modeDrag = $state<{ id: number; start: number; last: number; at: number; velocity: number } | null>(null);
  let modeCloseTimer: ReturnType<typeof setTimeout>;
  let toolsSheet = $state(false);
  let quickOpen = $state(false);
  let kernelFromQuick = $state(false);
  let moreButton = $state<HTMLButtonElement>();
  let quickPanel = $state<HTMLDivElement>();
  let ly = $state<LayoutChoice>('classic');
  let surface = $state<Surface>('desktop');
  const quickEnabled = $derived(ly === 'next' && surface === 'phone');
  const uid = $props.id();
  const quickId = `${uid}-quick-tools`;
  const modeId = `${uid}-mode-picker`;
  const backHref = $derived(mapHrefToLayout(back.href, ly));

  onMount(() => {
    initLayout();
    initSurface();
    ly = getLayout();
    surface = getSurface().surface;
    const offLayout = onLayout((s) => (ly = s));
    const offSurface = onSurface((s) => (surface = s.surface));
    return () => { offLayout(); offSurface(); clearTimeout(modeCloseTimer); };
  });

  function placeQuick() {
    if (!quickPanel || !moreButton) return;
    const a = moreButton.getBoundingClientRect();
    const v = window.visualViewport;
    const x = v?.offsetLeft ?? 0;
    const y = v?.offsetTop ?? 0;
    const w = v?.width ?? document.documentElement.clientWidth;
    const h = v?.height ?? window.innerHeight;
    const top = Math.max(y + 8, a.bottom + 7);
    const right = Math.max(x + 8, Math.min(a.right, x + w - 8));
    let bottom = y + h - 74;
    // Leave launchers physically unobscured, even in landscape or at a larger text scale.
    for (const dock of document.querySelectorAll<HTMLElement>('body.sim :is(.dock,.app-deck-bar)')) {
      const r = dock.getBoundingClientRect();
      if (r.width > 0 && r.top > top && r.bottom <= y + h + 2) bottom = Math.min(bottom, r.top - 8);
    }
    const set = (key: string, value: number) => quickPanel?.style.setProperty(key, `${Math.round(value)}px`);
    set('--quick-top', top);
    set('--quick-right', document.documentElement.clientWidth - right);
    set('--quick-width', Math.max(0, right - x - 8));
    set('--quick-height', Math.max(0, bottom - top));
  }

  function portalQuick(node: HTMLDivElement) {
    // Only the popup goes above the app; the header opener stays behind any drawer shade.
    document.body.append(node);
    return { destroy: () => node.remove() };
  }

  function closeQuick(restore = true, immediate = false) {
    if (!quickOpen) return;
    quickOpen = false;
    if (quickPanel) {
      const copy = quickPanel.querySelector<HTMLElement>('.kx-else:has(.kx-else-card.on)');
      if (copy) hideCopyCard(copy);
      quickPanel.toggleAttribute('data-immediate', immediate);
    }
    if (restore) moreButton?.focus({ preventScroll: true });
  }

  function toggleTools() {
    if (!quickEnabled) { modeSheet = false; toolsSheet = !toolsSheet; return; }
    if (quickOpen) { closeQuick(); return; }
    // The slide-up drawer's backdrop owns the first outside tap. A keyboard or synthetic click cannot skip it.
    if (document.querySelector('.sheet-bg.on,.app-sheet-bg:not(.mode-leaving),.perf-scrim,.modal-bg') || kernel.open) return;
    if (!quickPanel) return;
    modeSheet = false;
    toolsSheet = false;
    quickPanel.removeAttribute('data-immediate');
    placeQuick();
    quickOpen = true;
    // Do not open the phone keyboard. Let the user Tab through a normal group of buttons, without a focus trap.
    void tick().then(() => {
      if (quickOpen) quickPanel?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    });
  }

  $effect(() => {
    if (!quickEnabled || kernel.open) closeQuick(false, true);
  });

  // Kernel is not a focus-trapped modal; only restore the ⋯ opener when this is how it opened.
  $effect(() => {
    if (!kernelFromQuick || kernel.open) return;
    kernelFromQuick = false;
    void tick().then(() => {
      if (!quickEnabled || kernel.open) return;
      const focused = document.activeElement;
      if (focused === document.body || document.querySelector('#kernel-panel')?.contains(focused)) {
        moreButton?.focus({ preventScroll: true });
      }
    });
  });

  $effect(() => {
    if (!quickOpen) return;
    const listeners = new AbortController();
    const { signal } = listeners;
    const inside = (target: EventTarget | null) =>
      target instanceof Node && (quickPanel?.contains(target) || moreButton?.contains(target));
    const fromQuick = (event: Event) => event.composedPath().some(inside);

    // Mobile focus can briefly move into the page between pointerdown and the synthesized click.
    // Do not remove the tapped row during that sequence. Outside taps and keyboard focus still dismiss.
    let pointer: { id: number; until: number } | null = null;
    document.addEventListener('pointerdown', (e) => {
      pointer = fromQuick(e) ? { id: e.pointerId, until: performance.now() + 1000 } : null;
    }, { signal, capture: true });
    document.addEventListener('pointerup', (e) => {
      if (pointer?.id === e.pointerId) pointer.until = performance.now() + 500;
    }, { signal, capture: true });
    document.addEventListener('pointercancel', (e) => {
      if (pointer?.id === e.pointerId) pointer = null;
    }, { signal, capture: true });
    document.addEventListener('click', (e) => {
      if (!quickOpen) return;
      if (fromQuick(e)) {
        const ending = pointer;
        if (ending) setTimeout(() => { if (pointer === ending) pointer = null; }, 0);
        return;
      }
      pointer = null;
      const otherControl = e.target instanceof Element && e.target.closest('button,a[href],input,select,textarea,summary,[tabindex]:not([tabindex="-1"])');
      closeQuick(!otherControl, true);
    }, { signal, capture: true });
    document.addEventListener('focusin', (e) => {
      if (!quickOpen || inside(e.target) || (pointer && performance.now() < pointer.until)) return;
      const clickedCanvas = e.target instanceof Element && e.target.matches('body,body.sim .wrap');
      closeQuick(clickedCanvas, true);
    }, { signal });
    document.addEventListener('keydown', (e) => {
      pointer = null;
      if (!quickOpen || e.key !== 'Escape' || quickPanel?.querySelector('.kx-else-card.on')) return;
      e.preventDefault();
      e.stopPropagation();
      closeQuick();
    }, { signal, capture: true });
    window.addEventListener('scroll', placeQuick, { signal, capture: true, passive: true });
    window.addEventListener('resize', placeQuick, { signal, passive: true });
    window.visualViewport?.addEventListener('resize', placeQuick, { signal, passive: true });
    window.visualViewport?.addEventListener('scroll', placeQuick, { signal, passive: true });
    return () => listeners.abort();
  });

  const manyTabs = $derived(tabs.length >= 5);
  const activeTab = $derived(tabs.find(([v]) => v === value) ?? tabs[0]);
  const activeLabel = $derived(activeTab ? (activeTab[2] ?? activeTab[1]) : '');

  function clearModeMotion() {
    clearTimeout(modeCloseTimer);
    modeLeaving = false;
    modeDrag = null;
    modeY = 0;
  }

  function closeMode(animate = true) {
    if (!modeSheet) return;
    modeSheet = false;
    modeDrag = null;
    if (quickEnabled && animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      modeLeaving = true;
      modeCloseTimer = setTimeout(clearModeMotion, 170);
    } else clearModeMotion();
  }

  // An opted-in workspace can keep this exact launcher in its mobile dock.
  // Move the live node, not a copy; its aria state and focus stay tied to the picker.
  function dockModeLauncher(node: HTMLButtonElement, mount?: HTMLElement) {
    let home: Comment | undefined;
    const update = (next?: HTMLElement) => {
      if (next && node.parentElement !== next) {
        if (!home) { home = document.createComment('mode launcher'); node.before(home); }
        const focussed = document.activeElement === node;
        next.appendChild(node);
        if (focussed) node.focus({ preventScroll: true });
      } else if (!next && home) {
        const focussed = document.activeElement === node;
        home.after(node); home.remove(); home = undefined;
        if (focussed) node.focus({ preventScroll: true });
      }
    };
    update(mount);
    return { update, destroy() { if (home) { node.remove(); home.remove(); } } };
  }

  async function toggleMode() {
    if (modeSheet) { closeMode(); return; }
    if (quickEnabled && mobileModeMount && beforeMobileModeOpen) {
      beforeMobileModeOpen();
      await tick(); // release the opted-in panel and restore focus before opening this picker
    }
    if (quickEnabled && (document.querySelector('.sheet-bg.on,.perf-scrim,.modal-bg') || kernel.open)) return;
    clearModeMotion();
    closeQuick(false, true);
    toolsSheet = false;
    if (quickEnabled) modeButton?.focus({ preventScroll: true });
    modeSheet = true;
  }

  function modeFocus(node: HTMLElement, visible: boolean) {
    let trap: ReturnType<typeof focusTrap> | undefined;
    const update = (show: boolean) => {
      if (show) trap ??= focusTrap(node, () => closeMode());
      else { trap?.destroy(); trap = undefined; }
    };
    update(visible);
    return { update, destroy() { trap?.destroy(); } };
  }

  function modeDown(e: PointerEvent) {
    if (!quickEnabled || !modeSheet || modeDrag || !e.isPrimary || e.button !== 0 || !(e.target instanceof Element)
        || !e.target.closest('.app-sheet-grab,.app-sheet-head') || e.target.closest('button')) return;
    modeDrag = { id: e.pointerId, start: e.clientY, last: e.clientY, at: e.timeStamp, velocity: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function modeMove(e: PointerEvent) {
    const drag = modeDrag;
    if (!drag || e.pointerId !== drag.id) return;
    const delta = e.clientY - drag.start;
    modeY = delta > 5 ? delta : 0;
    if (e.timeStamp > drag.at) drag.velocity = (e.clientY - drag.last) / (e.timeStamp - drag.at);
    drag.last = e.clientY;
    drag.at = e.timeStamp;
  }

  function modeEnd(e: PointerEvent) {
    const drag = modeDrag;
    if (!drag || e.pointerId !== drag.id) return;
    const height = (e.currentTarget as HTMLElement).offsetHeight;
    const speed = e.timeStamp - drag.at < 85 ? Math.max(0, Math.min(1.25, drag.velocity)) : 0;
    modeDrag = null;
    if (e.type === 'pointerup' && modeY > 18 && modeY + speed * 90 > Math.min(98, Math.max(49, height * .3))) {
      closeMode();
    } else modeY = 0;
  }

  function pickMode(v: T) {
    const movingLauncher = !!mobileModeMount;
    closeMode();
    onselect(v);
    if (movingLauncher) void tick().then(() => modeButton?.focus({ preventScroll: true }));
  }

  $effect(() => {
    if (surface !== 'phone' && modeSheet) closeMode(false);
  });

  function runTool(which: 'cmd' | 'booklet' | 'ai' | 'settings') {
    toolsSheet = false;
    const fromQuick = quickOpen;
    // Close and restore the launcher before the destination captures its own prior focus.
    closeQuick(true, true);
    if (which === 'ai') {
      kernel.open = true;
      if (fromQuick) {
        kernelFromQuick = true;
        void tick().then(() => document.querySelector<HTMLElement>('#kernel-panel .kx-head button[aria-label="Close Kernel"]')?.focus({ preventScroll: true }));
      }
    } else if (which === 'cmd') {
      window.dispatchEvent(new CustomEvent('arsenal-cmd'));
    } else if (which === 'booklet') {
      window.dispatchEvent(new CustomEvent('arsenal-booklet', fromQuick ? { detail: 'open' } : undefined));
    } else {
      // Defer 1 tick so click-outside listener on PerfPicker doesn't immediately close it
      setTimeout(() => window.dispatchEvent(new CustomEvent('arsenal-settings')), 0);
    }
  }

  $effect(() => {
    void value;
    tick().then(() => {
      const cur = tabEl?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (cur && tabEl && tabEl.scrollWidth > tabEl.clientWidth + 2) {
        cur.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
      }
    });
  });
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') { closeMode(); toolsSheet = false; } }} />

<header class="top" class:many-tabs={manyTabs}>
  <div class="brand">
    <div class="sim-back-row">
      <a class="home-link" href={backHref} aria-label={`Back to ${back.label}`}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M19 12H5M12 19l-7-7 7-7" />
        </svg>
        <span>{back.label}</span>
      </a>
      <p class="eyebrow">{eyebrow}</p>
    </div>
    <h1><span class="d">{title.slice(0, accent)}</span>{title.slice(accent)}</h1>
  </div>

  <div class="top-tools">
    {#if manyTabs}
      <button
        type="button"
        class="app-mode-pill"
        aria-haspopup="dialog"
        aria-expanded={modeSheet}
        aria-controls={quickEnabled && modeSheet ? modeId : undefined}
        bind:this={modeButton}
        use:dockModeLauncher={quickEnabled ? mobileModeMount : undefined}
        onclick={toggleMode}
      >
        <span>{activeLabel}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
    {/if}
    <button
      type="button"
      class="perf-btn app-more-btn"
      aria-label="Tools and settings"
      aria-haspopup="dialog"
      aria-controls={quickEnabled ? quickId : undefined}
      aria-expanded={quickEnabled ? quickOpen : toolsSheet}
      bind:this={moreButton}
      onclick={toggleTools}
    >
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" />
      </svg>
    </button>
    <div class="desktop-tools">
      <CommandPalette />
      <DataBooklet />
      <ThemePicker />
      <PerfPicker />
    </div>
  </div>

  <div class="tabs" bind:this={tabEl} data-count={tabs.length} role="tablist" aria-label="Mode" use:indicator>
    {#each tabs as [v, long, short] (v)}
      <button role="tab" type="button" aria-selected={value === v} aria-label={long} onclick={() => onselect(v)}>
        {#if short}<span class="lg">{long}</span><span class="sm">{short}</span>{:else}{long}{/if}
      </button>
    {/each}
  </div>

  {#if modeSheet || modeLeaving}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="app-sheet-bg" class:beta-mode-bg={quickEnabled} class:mode-leaving={modeLeaving} onclick={() => closeMode()}></div>
    <div id={quickEnabled ? modeId : undefined} class="app-sheet" class:beta-mode-sheet={quickEnabled}
      class:mode-dragging={!!modeDrag} class:mode-leaving={modeLeaving} style:--mode-y={quickEnabled ? `${modeY}px` : undefined}
      role="dialog" aria-hidden={modeLeaving || undefined} aria-modal={modeSheet || undefined}
      aria-label={`Switch ${title} mode`} tabindex="-1" inert={!modeSheet} use:modeFocus={modeSheet}
      onpointerdown={modeDown} onpointermove={modeMove} onpointerup={modeEnd}
      onpointercancel={modeEnd} onlostpointercapture={modeEnd}>
      <div class="app-sheet-grab" aria-hidden="true"><i></i></div>
      <div class="app-sheet-head">
        <b>{title} · Modes</b>
        {#if quickEnabled}
          <button type="button" class="btn" onclick={() => closeMode()}>Done</button>
        {:else}
          <button type="button" class="modal-x" aria-label="Close" onclick={() => closeMode()}>✕</button>
        {/if}
      </div>
      <div class="app-mode-grid">
        {#each tabs as [v, long] (v)}
          <button type="button" class="app-mode-item" aria-pressed={value === v} onclick={() => pickMode(v)}>
            <span>{long}</span>
            {#if value === v}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M5 13l4 4L19 7" />
              </svg>
            {/if}
          </button>
        {/each}
      </div>
    </div>
  {/if}

  {#if toolsSheet && !quickEnabled}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="app-sheet-bg" onclick={() => (toolsSheet = false)}></div>
    <div class="app-sheet" role="dialog" aria-modal="true" aria-label="Tools and settings" tabindex="-1" use:focusTrap={() => (toolsSheet = false)}>
      <div class="app-sheet-grab" aria-hidden="true"><i></i></div>
      <div class="app-sheet-head">
        <b>Tools &amp; Settings</b>
        <button type="button" class="modal-x" aria-label="Close" onclick={() => (toolsSheet = false)}>✕</button>
      </div>
      {@render toolActions()}
    </div>
  {/if}
</header>


{#if quickEnabled}
  <div bind:this={quickPanel} use:portalQuick id={quickId} class="sim-quick-pop" data-open={quickOpen ? '' : undefined}
    role="dialog" aria-label="Tools and settings" inert={!quickOpen}>
    <h2>Tools &amp; Settings</h2>
    {@render toolActions()}
  </div>
{/if}

{#snippet toolActions()}
  <div class="app-action-list">
    <div class="app-action-pair">
      <button type="button" class="app-action-row" onclick={() => runTool('ai')}>
        <span class="app-action-i accent"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z" /></svg></span>
        <span class="app-action-txt"><b>Ask Kernel AI</b><small>Get step-by-step help on this lab</small></span>
      </button>
      <AskElsewhere prompt={() => askPrompt({ ask: 'Help me understand what this lab shows and the Edexcel IAL topic behind it, step by step. I will tell you what I am stuck on.', page: { name: title } })} />
    </div>
    <button type="button" class="app-action-row" onclick={() => runTool('booklet')}>
      <span class="app-action-i"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" /><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" /></svg></span>
      <span class="app-action-txt"><b>Formula &amp; Data Booklet</b><small>Constants, equations, periodic &amp; stat tables</small></span>
    </button>
    <button type="button" class="app-action-row" onclick={() => runTool('cmd')}>
      <span class="app-action-i"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg></span>
      <span class="app-action-txt"><b>Quick Search</b><small>Jump to any lab, topic, or past paper</small></span>
    </button>
    <button type="button" class="app-action-row" onclick={() => runTool('settings')}>
      <span class="app-action-i"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" /></svg></span>
      <span class="app-action-txt"><b>Settings &amp; Themes</b><small>Palette, appearance, performance &amp; layout</small></span>
    </button>
  </div>
{/snippet}


<style>
  .sim-quick-pop {
    box-sizing: border-box;
    position: fixed;
    z-index: 140;
    inset: var(--quick-top,0px) var(--quick-right,10px) auto auto;
    margin: 0;
    width: min(19rem,var(--quick-width,100vw),calc(100vw - max(8px,env(safe-area-inset-left,0px)) - max(8px,env(safe-area-inset-right,0px))));
    max-height: var(--quick-height,0px);
    padding: 5px;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-width: none;
    border: 1px solid var(--rim);
    border-radius: var(--r-lg);
    color: var(--ink);
    background: var(--panel);
    box-shadow: 0 10px 30px -14px var(--shadow);
    opacity: 0;
    visibility: hidden;
    transform: translateY(-4px) scale(.985);
    transform-origin: top right;
    pointer-events: none;
    transition: opacity .15s ease, transform .15s ease, visibility 0s linear .15s;
  }
  .sim-quick-pop::-webkit-scrollbar { display: none; }
  .sim-quick-pop:global([data-immediate]) { transition: none; }
  .sim-quick-pop[data-open] {
    opacity: 1;
    visibility: visible;
    transform: none;
    pointer-events: auto;
    transition-delay: 0s;
  }
  .sim-quick-pop h2 {
    margin: 0;
    padding: 6px 9px;
    color: var(--ink-2);
    font: 700 12px/1.2 var(--f-body);
  }
  .sim-quick-pop .app-action-list { gap: 2px; overflow: visible; }
  .sim-quick-pop .app-action-pair { gap: 2px; }
  .sim-quick-pop .app-action-row {
    gap: 9px;
    padding: 4px 7px;
    min-height: 44px;
    border-color: transparent;
    background: transparent;
  }
  .sim-quick-pop .app-action-row:is(:hover,:focus-visible), .sim-quick-pop :global(.kx-else .btn:hover) {
    background: var(--surf-2);
  }
  .sim-quick-pop .app-action-row:active { transform: none; }
  .sim-quick-pop .app-action-i { width: 28px; height: 28px; }
  .sim-quick-pop .app-action-i svg { width: 16px; height: 16px; }
  .sim-quick-pop .app-action-txt b { font-size: .875rem; }
  .sim-quick-pop .app-action-txt small { display: none; }
  .sim-quick-pop .app-action-pair :global(.kx-else > .btn.kx-else-go) {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    min-width: 44px;
    min-height: 44px;
    padding: 0;
  }
  div.app-sheet-bg.beta-mode-bg {
    background: rgba(10,12,20,.32);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
    touch-action: none;
    opacity: 1;
    animation: sim-mode-shade-in .16s ease-out;
    transition: opacity .15s ease-out;
  }
  div.app-sheet-bg.beta-mode-bg.mode-leaving { opacity: 0; pointer-events: none; }
  :global(html:has(.beta-mode-bg:not(.mode-leaving))) { overflow: hidden; scrollbar-gutter: auto; }
  div.app-sheet.beta-mode-sheet {
    box-sizing: border-box;
    max-height: min(78dvh,28rem);
    padding-top: 4px;
    padding-left: max(16px,env(safe-area-inset-left,0px));
    padding-right: max(16px,env(safe-area-inset-right,0px));
    padding-bottom: max(14px,calc(9px + env(safe-area-inset-bottom,0px)));
    background: var(--panel);
    transform: translateY(var(--mode-y,0px));
    animation: sim-mode-in .20s cubic-bezier(.2,.85,.25,1);
    transition: transform .16s cubic-bezier(.2,.75,.3,1);
  }
  div.app-sheet.beta-mode-sheet.mode-dragging { animation: none; transition: none; }
  div.app-sheet.beta-mode-sheet.mode-leaving { transform: translateY(102%); pointer-events: none; }
  .beta-mode-sheet :is(.app-sheet-grab,.app-sheet-head) { touch-action: none; }
  .beta-mode-sheet .app-sheet-grab { flex: none; min-height: 23px; cursor: grab; }
  .beta-mode-sheet .app-sheet-head { flex: none; padding-bottom: 6px; margin-bottom: 8px; }
  .beta-mode-sheet .app-mode-grid { overscroll-behavior: contain; scrollbar-width: none; }
  .beta-mode-sheet .app-mode-grid::-webkit-scrollbar { display: none; }
  @keyframes sim-mode-in { from { translate: 0 100%; } to { translate: 0 0; } }
  @keyframes sim-mode-shade-in { from { opacity: 0; } to { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) {
    .sim-quick-pop { transition: none; transform: none; }
    div.app-sheet.beta-mode-sheet, div.app-sheet-bg.beta-mode-bg { animation: none; transition: none; }
  }
</style>
