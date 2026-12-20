<script lang="ts">
  /* Build: parts bin | the board with its tools | the inspector. Keyboard: Delete removes the selection, R rotates,
     Ctrl+Z / Ctrl+Shift+Z (or Ctrl+Y) undo and redo, Escape clears the selection. */
  import { onMount } from 'svelte';
  import Board, { type Flow } from './Board.svelte';
  import BottomDrawer from '../../components/ui/BottomDrawer.svelte';
  import { getLayout, initLayout, onLayout } from '../../lib/layoutChoice';
  import { getSurface, initSurface, onSurface } from '../../lib/surface';
  import Tray from './Tray.svelte';
  import Inspector from './Inspector.svelte';
  import Seg from '../../components/ui/Seg.svelte';
  import type { Editor } from './editor.svelte';
  import type { Solution } from './solve';
  import type { Example } from './examples';
  import type { Kind } from './parts';
  import type { Clock } from './transient.svelte';
  import { num } from './format';
  import Scope from './Scope.svelte';

  let { ed, sol, prefs, clock = null, holding = $bindable(false), error = '', hidden: off = false, example = $bindable('') }: {
    ed: Editor; sol: Solution; prefs: { flow: Flow; values: boolean; zoom: number; zoomMobile: number; adv: boolean; scope: boolean; scopePins: string[]; scopeLayout: 'overlay' | 'stack' };
    clock?: Clock | null; holding?: boolean; error?: string; hidden?: boolean; example?: string;
  } = $props();
  const SPEEDS = [['0.1', '×0.1'], ['1', '×1'], ['10', '×10']] as const;

  const ZOOMS = [1, 1.5, 2, 2.5];

  /* phones get their own zoom (the whole board would be too small to edit); the board then scrolls inside its frame */
  let narrow = $state(false);
  $effect(() => {
    const mq = matchMedia('(max-width: 760px)'), set = () => (narrow = mq.matches);
    set(); mq.addEventListener('change', set);
    return () => mq.removeEventListener('change', set);
  });
  const zoom = $derived(narrow ? (prefs.zoomMobile ?? 1) : prefs.zoom);
  const setZoom = (z: number) => { if (narrow) prefs.zoomMobile = z; else prefs.zoom = z; };
  const step = (d: number) => { const i = ZOOMS.findIndex((z) => z >= zoom - 1e-9); setZoom(ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, (i < 0 ? 0 : i) + d))]); };

  let board = $state<ReturnType<typeof Board>>();
  let workspace: HTMLElement;
  let partsSheet = $state<ReturnType<typeof BottomDrawer>>();
  let partsOpen = $state(false), pane = $state<'parts'>('parts');
  let beta = $state(false), phone = $state(false), peekHeight = $state(360);
  const partsDrawer = $derived(beta && phone && !off);
  const partsPanes = [['parts', 'Parts', '']] as const;

  function measureParts() {
    // Portrait fits several cards with a useful view above. Keep a full row and
    // a board peek in short landscape, with the entire board exposed for a hold.
    const height = window.innerHeight;
    peekHeight = Math.round(height < 510 ? Math.min(202, height * .47) : Math.min(392, height * .47));
  }
  $effect(() => { if (!partsDrawer) partsOpen = false; });
  onMount(() => {
    initLayout(); initSurface();
    beta = getLayout() === 'next'; phone = getSurface().surface === 'phone';
    const offLayout = onLayout((choice) => (beta = choice === 'next'));
    const offSurface = onSurface(({ surface }) => (phone = surface === 'phone'));
    function openParts(e: Event) {
      const button = (e as CustomEvent<unknown>).detail;
      if (!partsDrawer || !(button instanceof HTMLButtonElement)) return;
      workspace.querySelector('.stage')?.scrollTo(0, 0);
      measureParts();
      partsSheet?.showFrom(button);
    }
    workspace.addEventListener('circuit-parts-open', openParts);
    window.addEventListener('resize', measureParts);
    return () => {
      offLayout(); offSurface();
      workspace.removeEventListener('circuit-parts-open', openParts);
      window.removeEventListener('resize', measureParts);
    };
  });

  function addFromTray(k: Kind) {
    ed.add(k); example = '';
    if (partsDrawer) partsSheet?.close(true);
  }

  const shortNames = $derived(sol.shorts.map((id) => ed.c.parts.find((p) => p.id === id)?.name).filter(Boolean));
  const selPart = $derived(ed.sel?.t === 'part' ? ed.c.parts.find((p) => p.id === ed.sel?.id) ?? null : null);

  function drop(k: Kind, x: number, y: number) {
    // The svg can extend outside its clipped viewport when zoomed. Only a visible
    // board hit is valid for a part from this drawer, not a toolbar or offboard tap.
    if (partsDrawer && !document.elementFromPoint(x, y)?.closest('.board-box .board')) return false;
    const at = board?.gridAt(x, y);
    if (!at) return false;
    ed.add(k, at); example = '';
    return true;
  }
  // pins saved before channels had a quantity were bare meter ids: give them the meter's own quantity
  $effect(() => {
    if (!prefs.scopePins.some((k) => !k.includes(':'))) return;
    prefs.scopePins = prefs.scopePins.map((k) => k.includes(':') ? k : k + (ed.c.parts.find((p) => p.id === k)?.kind === 'ammeter' ? ':i' : ':v'));
  });

  function loadExample(ex: Example) {
    const d = ex.data();
    ed.load(d); example = ex.id;
    // an example that is about signals opens the oscilloscope with its probes pinned
    if (ex.pins) { prefs.scope = true; prefs.scopePins = d.parts.filter((p) => ex.pins!.includes(p.name)).map((p) => p.id + (p.kind === 'ammeter' ? ':i' : ':v')); }
  }

  function key(e: KeyboardEvent) {
    if (off || partsOpen) return;
    const t = e.target as HTMLElement;
    if (t.closest('input,select,textarea,[contenteditable]')) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) ed.redo(); else ed.undo(); }
    else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); ed.redo(); }
    else if (mod || e.altKey) return;
    else if ((e.key === 'Delete' || e.key === 'Backspace') && ed.sel) { e.preventDefault(); ed.remove(); }
    else if (e.key.toLowerCase() === 'r' && ed.sel?.t === 'part') { e.preventDefault(); ed.rotate(); }
    else if (e.key === 'Escape') ed.select(null);
    else if (e.key === ' ' && clock) { e.preventDefault(); clock.playing = !clock.playing; }
  }
</script>

<!-- pressing anywhere on the board or inspector holds the clock until the press ends -->
<svelte:window onkeydown={key} onpointerup={() => (holding = false)} onpointercancel={() => (holding = false)} onblur={() => (holding = false)} />

{#snippet trayContent(inDrawer: boolean)}
  <div class="tray-scope">
    <Seg label="Syllabus" options={[['core', 'Units 2 & 3'], ['adv', '+ Unit 4: capacitors', '+ Capacitors']]} value={prefs.adv ? 'adv' : 'core'} onchange={(v) => (prefs.adv = v === 'adv')} />
  </div>
  <Tray adv={prefs.adv} onadd={addFromTray} ondrop={drop} onexample={(ex) => {
    loadExample(ex);
    if (inDrawer) partsSheet?.close(true);
  }} current={example}
    onhold={inDrawer ? () => partsSheet?.hideForItemDrag() : undefined}
    onfinish={inDrawer ? (placed) => partsSheet?.finishItemDrag(placed) : undefined} />
{/snippet}

<main class="layout build" class:timed={!!clock} hidden={off} bind:this={workspace}
  data-circuit-parts-drawer={partsDrawer ? '' : undefined}
  data-circuit-parts-open={partsDrawer && partsOpen ? '' : undefined}>
  <section class="panel tray" aria-label="Parts bin">
    {#if !partsDrawer}
      <div class="ph"><h2>Parts</h2></div>
      {@render trayContent(false)}
    {/if}
  </section>

  <section class="panel stage" aria-label="Circuit board">
    <div class="stage-head">
      <div class="label-chip"><small>Board</small><span>{ed.c.parts.length} {ed.c.parts.length === 1 ? 'part' : 'parts'}</span></div>
      <div class="stage-tools">
        {#if clock}
          <button class="btn primary playbtn" type="button" onclick={() => (clock.playing = !clock.playing)} title="Play or pause time (Space)">
            {#if clock.playing}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14" stroke="currentColor" stroke-width="3" stroke-linecap="round" /></svg>Pause
            {:else}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z" fill="currentColor" /></svg>Play{/if}
          </button>
        {/if}
        <button class="btn" type="button" disabled={!ed.canUndo} onclick={() => ed.undo()} title="Undo (Ctrl+Z)">Undo</button>
        <button class="btn" type="button" disabled={!ed.canRedo} onclick={() => ed.redo()} title="Redo (Ctrl+Shift+Z)">Redo</button>
        <button class="btn" type="button" disabled={!ed.c.parts.length && !ed.c.wires.length} onclick={() => { ed.clear(); example = ''; }}>Clear</button>
      </div>
    </div>
    <div class="board-box" onpointerdowncapture={() => { if (clock) holding = true; }} role="presentation">
      <Board bind:this={board} c={ed.c} {sol} {ed} flow={prefs.flow} values={prefs.values} {zoom} onzoom={setZoom} label="Circuit board: {ed.c.parts.map((p) => p.name).join(', ') || 'empty'}" />
      {#if shortNames.length}
        <div class="bwarn" role="alert">Short circuit across {shortNames.join(', ')}</div>
      {:else if !ed.c.parts.length}
        <div class="bempty">Add parts from the bin, or load an example.</div>
      {/if}
      {#if ed.sel}
        <div class="board-selbar" role="toolbar" aria-label="Selected item actions">
          <span class="sel-lbl">{selPart ? selPart.name : 'Wire'}</span>
          <div class="sel-acts">
            {#if ed.sel.t === 'part'}
              <button class="btn" type="button" onclick={() => ed.rotate()} title="Rotate 90° (R)">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" />
                </svg>
                Rotate
              </button>
            {/if}
            <button class="btn danger" type="button" onclick={() => ed.remove()} title="Delete (Del)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" />
              </svg>
              Delete
            </button>
          </div>
        </div>
      {/if}
    </div>
    {#if clock}
      <div class="timebar" role="group" aria-label="Time">
        <Seg label="Speed" options={SPEEDS} value={String(clock.speed) as '0.1' | '1' | '10'} onchange={(v) => (clock.speed = Number(v))} />
        <span class="clock">t = {clock.t < 100 ? clock.t.toFixed(1) : num(clock.t)} s{#if !clock.playing}<em>paused</em>{:else if holding}<em>held while you edit</em>{/if}</span>
        <button class="btn" type="button" onclick={() => clock.reset()} title="Discharge every capacitor and set t back to 0">Discharge all</button>
      </div>
    {/if}
    <div class="board-foot">
      <Seg label="Current arrows" options={[['conv', 'Conventional current', 'Current'], ['electron', 'Electron flow', 'Electrons'], ['off', 'Off']]} bind:value={prefs.flow} />
      <div class="foot-r">
        <button class="btn" class:primary={prefs.scope} type="button" aria-pressed={prefs.scope} onclick={() => (prefs.scope = !prefs.scope)}>Oscilloscope</button>
        <button class="btn" type="button" aria-pressed={prefs.values} onclick={() => (prefs.values = !prefs.values)}>{prefs.values ? 'Hide values' : 'Show values'}</button>
        <div class="zoom" role="group" aria-label="Zoom">
          <button class="btn" type="button" aria-label="Zoom out" disabled={zoom <= ZOOMS[0]} onclick={() => step(-1)}>−</button>
          <span>{Math.round(zoom * 100)}%</span>
          <button class="btn" type="button" aria-label="Zoom in" disabled={zoom >= ZOOMS[ZOOMS.length - 1]} onclick={() => step(1)}>+</button>
        </div>
      </div>
    </div>
    {#if prefs.scope && clock}
      <div class="osc-wrap"><div class="ph"><h2>Oscilloscope</h2><span class="score">{prefs.scopePins.filter((k) => ed.c.parts.some((p) => p.id === k.split(':')[0])).length} pinned</span></div><Scope {clock} parts={ed.c.parts} bind:pins={prefs.scopePins} bind:layout={prefs.scopeLayout} /></div>
    {/if}
  </section>

  <section class="panel inspector" aria-label="Inspector">
    <div class="ph"><h2>Inspector</h2></div>
    {#if error}<p class="warn insp-err">{error}</p>{/if}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div onpointerdown={(e) => { if (clock && (e.target as Element).closest('input,.seg,.fchip')) holding = true; }}>
    <Inspector {ed} {sol} {clock} bind:pins={prefs.scopePins} onpin={() => (prefs.scope = true)} />
    </div>
  </section>
</main>


{#if partsDrawer}
  <BottomDrawer bind:this={partsSheet} bind:open={partsOpen} bind:pane snapPoints panes={partsPanes}
    external={{ id: 'circuit-parts-sheet', title: 'Parts', compactHeight: peekHeight, keepMountedForPartDrag: true }}>
    {#snippet content()}
      {@render trayContent(true)}
    {/snippet}
  </BottomDrawer>
{/if}
