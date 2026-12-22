<script lang="ts">
  /* The bench view: stock shelf (or the unknown-ion panel) | test tube on the white tile + reagent rack | notebook. */
  import { onMount } from 'svelte';
  import { getLayout, initLayout, onLayout } from '../../lib/layoutChoice';
  import { getSurface, initSurface, onSurface } from '../../lib/surface';
  import BottomDrawer from '../../components/ui/BottomDrawer.svelte';
  import { chem, ox, supN } from '../../lib/chem';
  import { rgba } from '../../lib/util';
  import { SP, SHELF, RG, RACK, AMT, TY, METAL, liqOf, laOf, dOf, dNote, type ReagentId, type Amount } from './data';
  import { Tube } from './tube';
  import type { Bench } from './bench.svelte';
  import Swatch from './Swatch.svelte';

  let { bench, hidden: offscreen = false }: { bench: Bench; hidden?: boolean } = $props();

  let canvas: HTMLCanvasElement, tile: HTMLElement, log: HTMLElement;
  let drawer = $state<ReturnType<typeof BottomDrawer>>();
  type DrawerPane = 'stock' | 'notebook';
  type Snap = 'compact' | 'expanded';
  const drawerHeights: Partial<Record<DrawerPane, Snap>> = {};
  const snapKey = (p: DrawerPane) => `arsenal:dblock:drawer-snap:${p}`;
  function readDrawerSnap(p: DrawerPane): Snap {
    if (drawerHeights[p]) return drawerHeights[p];
    try {
      const saved = localStorage.getItem(snapKey(p));
      if (saved === 'compact' || saved === 'expanded') return saved;
    } catch { /* The in-memory preference still works without storage. */ }
    return p === 'stock' ? 'expanded' : 'compact';
  }
  function saveDrawerSnap(p: DrawerPane, snap: Snap) {
    drawerHeights[p] = snap;
    try { localStorage.setItem(snapKey(p), snap); } catch { /* Storage is optional. */ }
  }
  let drawerOpen = $state(false), pane = $state<DrawerPane>('stock');
  type PaneSwitch = { card: string; lastEntry: Bench['entries'][number] | undefined };
  let peerSwitch = $state.raw<PaneSwitch>();
  let viewportHeight = $state(720);
  const peekHeight = $derived.by(() => {
    const height = viewportHeight;
    // These are the bench's own reading and browsing stops, not the taller
    // Carbon Alchemy inventory or a fixed tube-sized sliver.
    const short = height < 480;
    const wanted = pane === 'stock'
      ? Math.max(short ? 195 : 280, height * .54)
      : Math.max(short ? 210 : 310, height * .60);
    return Math.round(Math.min(wanted, height * .67, pane === 'stock' ? 500 : 550));
  });
  const stockIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6m-5 0v5l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3M7.5 15h9"/></svg>';
  const notebookIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h14v16H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm2 0v16m3-12h6m-6 4h6m-6 4h4"/></svg>';
  const drawerPanes = [['stock', 'Stock', stockIcon], ['notebook', 'Notebook', notebookIcon]] as const;
  let beta = $state(false), phone = $state(false);
  const mobileDrawer = $derived(beta && phone && !offscreen);
  const stockTitle = $derived(bench.mode === 'unknown' ? 'Identify the unknown' : 'Stock solutions');

  $effect(() => { if (!mobileDrawer) drawerOpen = false; });

  function measureDrawer() {
    const height = window.visualViewport?.height ?? window.innerHeight;
    if (mobileDrawer && height) viewportHeight = height;
  }

  function prepareBench() {
    peerSwitch = undefined;
    measureDrawer();
  }

  function setDrawerPane(next: DrawerPane) {
    if (next === pane) return;
    // On a peer switch, animate the pane once rather than replaying the
    // notebook card/entry intros. A genuinely new observation can still animate.
    peerSwitch = drawerOpen ? { card: notebookCard, lastEntry: bench.entries.at(-1) } : undefined;
    pane = next;
  }

  function chooseStock(id: string, e: MouseEvent) {
    if (bench.busy) return;
    bench.pickStock(id);
    if (mobileDrawer) drawer?.close(false, e.isTrusted && e.detail > 0);
  }
  onMount(() => {
    initLayout(); initSurface();
    beta = getLayout() === 'next';
    phone = getSurface().surface === 'phone';
    const offLayout = onLayout((layout) => (beta = layout === 'next'));
    const offSurface = onSurface(({ surface }) => (phone = surface === 'phone'));
    const tube = new Tube(canvas, tile);
    bench.tube = tube;
    tube.fresh(bench.cur);
    measureDrawer();
    const ro = new ResizeObserver(() => tube.resize());
    ro.observe(tile);
    window.addEventListener('resize', measureDrawer);
    window.visualViewport?.addEventListener('resize', measureDrawer);
    return () => {
      offLayout(); offSurface();
      window.removeEventListener('resize', measureDrawer);
      window.visualViewport?.removeEventListener('resize', measureDrawer);
      ro.disconnect(); tube.destroy(); bench.tube = null;
    };
  });

  const H = $derived(bench.hidden);
  const notebookCard = $derived(bench.cur + H + bench.entries.length);
  const S = $derived(SP[bench.cur]);
  const d = $derived(dOf(S));
  const rgLabel = (r: ReagentId, amt: Amount) => `${chem(RG[r].f)}${AMT[amt] ? ` <em>${AMT[amt]}</em>` : ''}`;
  const stockName = (sp: string) => SHELF.find((s) => s[0] === sp)?.[2] || SP[sp].n;
  const newestFirst = $derived(bench.entries.map((e, i) => ({ e, i })).reverse());
  // the newest entry slides in; scroll the log back to the top when it grows
  let seen = 0;
  $effect(() => { const n = bench.entries.length; if (n > seen && log) log.scrollTop = 0; seen = n; });
</script>

{#snippet stockChoices()}
  {#if bench.mode !== 'unknown'}
    <div class="shelf-list">
      {#each SHELF as [id, ion, nm] (id)}
        {@const B = SP[id]}
        <button type="button" class="bottle" aria-pressed={id === bench.start} onclick={(e) => chooseStock(id, e)}>
          <span class="flask" style:--c={rgba(liqOf(B), Math.max(laOf(B), 0.3))}></span>
          <span><span class="ion">{@html chem(ion)}</span><span class="nm">{nm}</span></span>
        </button>
      {/each}
    </div>
  {:else}
    <div class="unk">
      <div>
        {#if bench.revealed && bench.unknown}
          <p>Correct: <b>{@html chem(SP[bench.unknown].f)}</b> after {bench.unkTries} wrong {bench.unkTries === 1 ? 'guess' : 'guesses'}. Equations and reaction types are now shown in the notebook.</p>
        {:else}
          <p>Test the mystery solution with the reagents, then name the metal ion. Use “Fresh sample” to start a new test on the same unknown.</p>
        {/if}
        <div class="acts">
          <button class="btn" type="button" disabled={bench.busy} onclick={() => bench.unknown && bench.fresh(bench.unknown)}>Fresh sample</button>
          <button class="btn primary" type="button" disabled={bench.busy} onclick={() => bench.newUnknown()}>New unknown</button>
        </div>
      </div>
      <div>
        <p style="margin-bottom:6px"><b>It contains…</b></p>
        <div class="idgrid">
          {#each SHELF as [id, ion] (id)}
            <button type="button" disabled={bench.revealed || bench.wrongIds.includes(id)}
              class:right={bench.revealed && id === bench.unknown} class:wrong={bench.wrongIds.includes(id)}
              onclick={() => bench.guess(id)}>{@html chem(ion)}</button>
          {/each}
        </div>
      </div>
    </div>
  {/if}
{/snippet}

<main class="layout" hidden={offscreen}
  data-dblock-drawer={mobileDrawer ? '' : undefined}>
  {#if !mobileDrawer}
    <section class="panel shelf" aria-label="Stock solutions">
      <div class="ph"><h2>{stockTitle}</h2></div>
      {@render stockChoices()}
    </section>
  {/if}

  <section class="panel stage" aria-label="Test tube">
    <div class="stage-head">
      <div class="label-chip"><small>Tube</small><span>{#if H}Unknown sample{:else}{@html chem(S.f)}{/if}</span></div>
      <div class="stage-tools">
        <button class="btn" type="button" disabled={!bench.canUndo} onclick={() => bench.undo()} aria-label="Undo" title={mobileDrawer ? 'Undo' : undefined}>
          {#if mobileDrawer}<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m8 5-5 5 5 5M3 10h11a5 5 0 0 1 0 10h-2"/></svg>{:else}Undo{/if}
        </button>
        <button class="btn" type="button" disabled={bench.busy}
          onclick={() => bench.fresh(bench.mode === 'unknown' && bench.unknown ? bench.unknown : bench.start)} aria-label="Fresh tube" title={mobileDrawer ? 'Fresh tube' : undefined}>
          {#if mobileDrawer}<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 3h9M5.5 3v14a3 3 0 0 0 6 0V3M5.5 12h6M17.5 6v8m-4-4h8"/></svg>{:else}Fresh tube{/if}
        </button>
      </div>
    </div>
    <div class="tile" bind:this={tile}>
      <canvas bind:this={canvas} aria-hidden="true"></canvas>
      <p class="sr-only" aria-live="polite">Test tube: {S.look}</p>
      <div class="status"><span class:on={!!bench.status}>{bench.status}</span></div>
      <div class="tile-note">Viewed against a white tile, as in the lab</div>
      {#if bench.ask}
        {@const a = bench.ask}
        <div class="ask">
          <h4>Predict</h4>
          <p>You add {@html chem(RG[a.r].f)}{AMT[a.amt] ? ' ' + AMT[a.amt] : ''} to {@html chem(SP[a.from].f)}. What do you see at the end?</p>
          <div class="opts">
            {#each a.options as o (o)}
              <button type="button" disabled={!!a.picked} class:right={!!a.picked && o === a.final} class:wrong={a.picked === o && o !== a.final}
                onclick={() => bench.answer(o)}>{o}</button>
            {/each}
          </div>
          <div style="margin-top:8px;text-align:right"><button class="btn" type="button" disabled={!!a.picked} onclick={() => bench.cancelAsk()}>Cancel</button></div>
        </div>
      {/if}
    </div>
    <div class="rack">
      {#each RACK as g (g.g)}
        <div class="rg"><h3>{g.g}</h3>
          <div class="items">
            {#each g.items as it (it.r + it.amt)}
              {@const rg = RG[it.r]}
              <button type="button" class="reagent" title={rg.n} disabled={bench.busy || !!bench.ask} onclick={() => bench.act(it.r, it.amt)}>
                <span class="rf"><span class="dot" style:--rc={rg.c}></span><span>{@html chem(rg.f)}</span></span><span class="rs">{it.s}</span>
              </button>
            {/each}
          </div>
        </div>
      {/each}
    </div>
  </section>

  {#if !mobileDrawer}
    <section class="panel nb" aria-label="Lab notebook">
      {@render notebookContent()}
    </section>
  {/if}
</main>

{#snippet notebookContent(switching?: PaneSwitch)}
  <div class="ph"><h2>In the tube</h2></div>
  {#key notebookCard}
    <div class="spcard" class:swap={switching?.card !== notebookCard}>
      {#if H}
        <div class="sp-f">Unknown</div>
        <p class="sp-n">Formula, oxidation state and equations stay hidden until you identify the ion.</p>
        <p class="look"><Swatch {S} />{S.look}</p>
      {:else}
        <div class="sp-f">{@html chem(S.f)}</div>
        <p class="sp-n">{S.n}</p>
        <p class="look"><Swatch {S} />{S.look}</p>
        <div class="chips"><span class="chip">{METAL[S.m]} {ox(S.ox)}</span><span class="chip">[Ar]{d ? ' 3d' + supN(d) : ''}</span><span class="chip">{S.geo || 'octahedral · 6'}</span></div>
        <div class="dline">
          <span class="orbs" aria-label="3d orbital diagram with {d} electrons">{#each [0, 1, 2, 3, 4] as i}<span class="orb">{d > i ? '↑' : ''}{d > i + 5 ? '↓' : ''}</span>{/each}</span>
          <span class="chip">3d{supN(d)}</span>
        </div>
        <p class="dnote">{dNote(S)}</p>
      {/if}
    </div>
  {/key}
  <div class="ph"><h2>Lab notebook</h2><span class="score">{bench.entries.length ? `${bench.entries.length} ${bench.entries.length === 1 ? 'entry' : 'entries'}` : ''}</span></div>
  <ol class="log" bind:this={log}>
    {#each newestFirst as { e, i } (i + ':' + e.kind + e.sp)}
      {@const ES = SP[e.sp]}
      <li class="entry" class:fresh={i === bench.entries.length - 1 && e !== switching?.lastEntry}>
        <div class="e-head">
          <span class="e-n">{String(i + 1).padStart(2, '0')}</span>
          {#if e.kind === 'start'}
            <span class="e-r">{H ? 'Took the unknown solution' : `Took ${stockName(e.sp)} solution`}</span>
          {:else if e.kind === 'none'}
            <span class="e-r">+ {@html rgLabel(e.r, e.amt)}</span><span class="badge none">No reaction</span>
          {:else}
            {#if e.of > 1 && e.step > 0}<span class="e-r"><em>…then</em></span>{:else}<span class="e-r">+ {@html rgLabel(e.r, e.amt)}</span>{/if}
            {#if !H}<span class="badge {TY[e.t.ty].cls}">{TY[e.t.ty].l}</span>{/if}
          {/if}
        </div>
        {#if e.kind === 'start'}
          <p class="e-look"><Swatch S={ES} />{ES.look}</p>
        {:else if e.kind === 'none'}
          <p class="why">{e.msg}</p>
        {:else}
          <p class="e-look"><Swatch S={ES} /><b>{ES.look}</b></p>
          {#if !H}<div class="eq">{@html chem(e.t.eq)}</div><p class="why">{e.t.why}</p>{/if}
        {/if}
      </li>
    {/each}
  </ol>
{/snippet}

{#if mobileDrawer}
  <BottomDrawer bind:this={drawer} bind:open={drawerOpen} bind:pane={() => pane, setDrawerPane} snapPoints
    external={{ id: 'dblock-bench-sheet', title: pane === 'stock' ? stockTitle : 'Lab notebook', compactHeight: peekHeight, showDock: true, persistentDock: true, beforeOpen: prepareBench, readSnap: readDrawerSnap, saveSnap: saveDrawerSnap }}
    panes={drawerPanes}>
    {#snippet content(p)}
      {#if p === 'stock'}
        <div class="dblock-stock-choices">{@render stockChoices()}</div>
      {:else}
        <div class="dblock-notebook-reading">{@render notebookContent(peerSwitch)}</div>
      {/if}
    {/snippet}
  </BottomDrawer>
{/if}
