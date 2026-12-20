<script lang="ts" generics="T extends string">
  /* The simulation top bar: title | tools | mode tabs (design book §2).
     On phone (data-surface="phone"), collapses into a native 48px app bar:
     [←] Title | [Mode ▾] (for 5+ mode labs, opens a 2-column native Mode Sheet) | [⋯] (opens an anchored Tools launcher in New Beta).
     On desktop & tablet, renders the standard header & mode strip untouched. */
  import { tick, onMount } from 'svelte';
  import ThemePicker from './ThemePicker.svelte';
  import PerfPicker from './PerfPicker.svelte';
  import CommandPalette from './CommandPalette.svelte';
  import DataBooklet from './DataBooklet.svelte';
  import { indicator } from '../../lib/motion';
  import { focusTrap } from '../../lib/a11y';
  import { getSurface, initSurface, onSurface } from '../../lib/surface';
  import { initLayout, getLayout, onLayout, mapHrefToLayout, type LayoutChoice } from '../../lib/layoutChoice';
  import { kernel } from '../../lib/kernel/store.svelte';
  import AskElsewhere from '../kernel/AskElsewhere.svelte';
  import { askPrompt } from '../../lib/kernel/handoff';

  let { title, accent = 1, eyebrow, back, tabs, value, onselect }: {
    title: string; accent?: number; eyebrow: string; back: { href: string; label: string };
    tabs: readonly (readonly [T, string, string?])[]; value: T; onselect: (v: T) => void;
  } = $props();

  let tabEl = $state<HTMLElement>();
  let modeSheet = $state(false);
  let toolsSheet = $state(false);
  let ly = $state<LayoutChoice>('classic');
  let phone = $state(false);
  let toolsTrigger = $state<HTMLButtonElement>();
  let toolsPopover = $state<HTMLElement>();
  const componentId = $props.id();
  const toolsId = componentId + '-sim-tools';
  const betaTools = $derived(ly === 'next' && phone);
  const backHref = $derived(mapHrefToLayout(back.href, ly));

  onMount(() => {
    initLayout();
    initSurface();
    ly = getLayout();
    phone = getSurface().surface === 'phone';
    const offLayout = onLayout((s) => { ly = s; toolsSheet = false; });
    const offSurface = onSurface(({ surface }) => {
      if (phone && surface !== 'phone') toolsSheet = false;
      phone = surface === 'phone';
    });
    return () => { offLayout(); offSurface(); };
  });

  const manyTabs = $derived(tabs.length >= 5);
  const activeTab = $derived(tabs.find(([v]) => v === value) ?? tabs[0]);
  const activeLabel = $derived(activeTab ? (activeTab[2] ?? activeTab[1]) : '');

  function pickMode(v: T) {
    modeSheet = false;
    onselect(v);
  }

  function closeTools(restoreFocus = false) {
    toolsSheet = false;
    if (restoreFocus) toolsTrigger?.focus({ preventScroll: true });
  }

  function toggleTools() {
    modeSheet = false;
    if (toolsSheet) { closeTools(); return; }
    toolsSheet = true;
    if (betaTools) void tick().then(() => {
      if (toolsSheet) toolsPopover?.querySelector<HTMLElement>('.app-action-row')?.focus({ preventScroll: true });
    });
  }

  function dismissOutside(e: PointerEvent | FocusEvent) {
    if (!betaTools || !toolsSheet) return;
    const path = e.composedPath();
    if ((toolsTrigger && path.includes(toolsTrigger)) || (toolsPopover && path.includes(toolsPopover))) return;
    closeTools();
  }

  function onEscape(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    if (betaTools && toolsSheet && CSS.supports('selector(:popover-open)') && toolsPopover?.querySelector(':popover-open')) return;
    if (betaTools && toolsSheet) e.preventDefault();
    modeSheet = false;
    closeTools(betaTools && toolsSheet);
  }

  function runTool(which: 'cmd' | 'booklet' | 'ai' | 'settings') {
    closeTools(betaTools);
    if (which === 'ai') {
      kernel.open = true;
    } else if (which === 'cmd') {
      window.dispatchEvent(new CustomEvent('arsenal-cmd'));
    } else if (which === 'booklet') {
      // A null detail explicitly clears article context. Launch the ordinary booklet in Beta.
      window.dispatchEvent(new CustomEvent('arsenal-booklet', betaTools ? { detail: 'default' } : undefined));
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

<svelte:window onkeydown={onEscape} onpointerdown={dismissOutside} onfocusin={dismissOutside} />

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
        onclick={() => { toolsSheet = false; modeSheet = !modeSheet; }}
      >
        <span>{activeLabel}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
    {/if}
    <div class="sim-tools-anchor" class:beta-tools={betaTools}>
      <button
        type="button"
        class="perf-btn app-more-btn"
        aria-label="Tools and settings"
        aria-haspopup="dialog"
        aria-expanded={toolsSheet}
        aria-controls={toolsSheet ? toolsId : undefined}
        onclick={toggleTools}
        bind:this={toolsTrigger}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" />
        </svg>
      </button>
      {#if betaTools && toolsSheet}
        <div class="sim-tools-pop" id={toolsId} role="dialog" aria-label="Tools and settings" bind:this={toolsPopover}>
          {@render toolActions()}
        </div>
      {/if}
    </div>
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

  {#if modeSheet}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="app-sheet-bg" onclick={() => (modeSheet = false)}></div>
    <div class="app-sheet" role="dialog" aria-modal="true" aria-label={`Switch ${title} mode`} tabindex="-1" use:focusTrap={() => (modeSheet = false)}>
      <div class="app-sheet-grab" aria-hidden="true"><i></i></div>
      <div class="app-sheet-head">
        <b>{title} · Modes</b>
        <button type="button" class="modal-x" aria-label="Close" onclick={() => (modeSheet = false)}>✕</button>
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

  {#if !betaTools && toolsSheet}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="app-sheet-bg" onclick={() => (toolsSheet = false)}></div>
    <div class="app-sheet" id={toolsId} role="dialog" aria-modal="true" aria-label="Tools and settings" tabindex="-1" use:focusTrap={() => (toolsSheet = false)}>
      <div class="app-sheet-grab" aria-hidden="true"><i></i></div>
      <div class="app-sheet-head">
        <b>Tools &amp; Settings</b>
        <button type="button" class="modal-x" aria-label="Close" onclick={() => (toolsSheet = false)}>✕</button>
      </div>
      {@render toolActions()}
    </div>
  {/if}
</header>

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
