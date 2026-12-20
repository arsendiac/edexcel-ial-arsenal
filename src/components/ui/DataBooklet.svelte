<script lang="ts">
  /* Interactive Edexcel IAL Formula & Data Booklet modal (Alt+B or top-bar button). On Maths pages it opens on the
     Maths formulae; the 'arsenal-booklet' event can name a tab in its detail ('maths' or 'stats').
     On a desktop it can also dock: instead of a modal over the page it rests as a side window on the right and the
     page makes room for it (<html data-booklet-docked>), so a student can keep a paper or a tool open beside it.
     Docked, it's a second window inside the frame, the same height as the page's canvas, and each scrolls on its own
     (flat.css makes the canvas the page's scroller while docked). It shares that place with Kernel, as two tabs; the
     docking itself is in lib/ui/sideWindow.svelte.ts. Its hide button tucks it away without losing its
     place (tab, search, scroll); the booklet button brings it back. The gutter between the two windows is the resize
     handle: drag it (or focus it and use the arrow keys) to resize; the width is kept.
     The choice is remembered. Docking is only on the redesigned pages (<html data-ui="flat">), whose bar and layout
     are built to give way for it: the old Liquid Glass header breaks when squeezed, so each page gains docking as it
     moves to the redesign. It's also off on phones and tablets and in windows too narrow for two columns.
     A page can lend the panel something to read beside it: the redesigned paper page puts Biology Unit 5's scientific
     article in an element with data-booklet-article (its question number and page images), which becomes the first
     tab, "Article"; the 'arsenal-booklet' event with 'article' opens it there. */
  import { onMount, tick, untrack } from 'svelte';
  import { store } from '../../lib/util';
  import { focusTrap } from '../../lib/a11y';
  import { panelVisualViewport, watchMobileBetaPanel } from '../../lib/ui/mobileBetaPanels';
  import { carousel } from '../../lib/ui/jumpCarousel';
  import { CONSTANTS, PHYS_EQNS, CHEM_DATA, ELEMENTS } from '../../data/databooklet';
  import { MATHS_UNITS, MATHS_BOOKLET_URL } from '../../data/mathsbooklet';
  import { side, startSide, sideReady, takeSide, leaveSide, lineUp, sideDrag, sideKey } from '../../lib/ui/sideWindow.svelte';
  import SideTabs from './SideTabs.svelte';
  import MathsTables from './MathsTables.svelte';

  type Tab = 'article' | 'const' | 'phys' | 'chem' | 'pt' | 'maths' | 'stats';
  // a page's article for this panel (see the note above), read once on mount
  let article = $state<{ q: number; pages: { src: string; w: number; h: number }[] } | null>(null);
  let bodyEl = $state<HTMLDivElement>();
  const px = (c: { w: number; h: number }) => ({ width: Math.round((c.w * 96) / 150), height: Math.round((c.h * 96) / 150) });
  let open = $state(false);
  let mobileBeta = $state(false);
  let overlay = $state<HTMLDivElement>();
  let openedOnce = false;
  onMount(() => watchMobileBetaPanel((value) => (mobileBeta = value)));
  $effect(() => { if (mobileBeta && overlay) return panelVisualViewport(overlay); });
  let tab = $state<Tab>('const');
  let q = $state('');
  let copied = $state('');
  let inputEl = $state<HTMLInputElement>();
  let docked = $state(false);
  let tucked = $state(false);   // docked and hidden: still mounted, so its place is kept
  const dockMounted = $derived(open && docked && side.can);
  const asDock = $derived(dockMounted && !tucked);
  // the side window is shared with Kernel: whichever was opened last is in front, and the other tucks itself away
  $effect(() => { const d = asDock; untrack(() => (d ? takeSide('booklet') : leaveSide('booklet'))); });
  $effect(() => { if (side.show === 'kernel' && asDock) tucked = true; });
  $effect(() => { if (asDock) return lineUp(); });
  function hide() { tucked = true; }
  // the section tabs scroll with arrows when they don't fit on one line (they don't, docked)
  const tabArrows = (track: HTMLElement) => { const c = carousel(track, { list: '.db-tabs', arrow: '.car-arrow' }); return () => c.destroy(); };
  function toggleDock() { docked = !docked; store.set('booklet-dock', docked); }

  /* KaTeX is loaded the first time the booklet opens; until then each formula shows its plain-text fallback. */
  type Katex = typeof import('katex').default;
  let katex = $state<Katex | null>(null);
  let katexLoading = false;
  function loadKatex() {
    if (katex || katexLoading) return;
    katexLoading = true;
    Promise.all([import('katex'), import('katex/dist/katex.min.css')])
      .then(([m]) => { katex = m.default ?? (m as unknown as Katex); })
      .catch(() => { katexLoading = false; });
  }
  const texCache = new Map<string, string>();
  function tex(src: string): string {
    let html = texCache.get(src);
    if (html === undefined && katex) {
      html = katex.renderToString(src, { displayMode: false, throwOnError: false, strict: 'ignore', output: 'htmlAndMathml' });
      texCache.set(src, html);
    }
    return html ?? '';
  }

  const BOOK: readonly [Tab, string][] = [
    ['const', 'Constants'],
    ['phys', 'Physics'],
    ['chem', 'Chemistry'],
    ['pt', 'Periodic'],
    ['maths', 'Maths'],
    ['stats', 'Stat tables'],
  ];
  const TABS = $derived<readonly [Tab, string][]>(article ? [['article', 'Article'], ...BOOK] : BOOK);
  let mUnit = $state('all');

  const needle = $derived(q.trim().toLowerCase());

  const fConst = $derived(
    needle ? CONSTANTS.filter((c) => `${c.name} ${c.sym} ${c.val} ${c.unit}`.toLowerCase().includes(needle)) : CONSTANTS
  );
  const fPhys = $derived(
    PHYS_EQNS.map((g) => ({
      ...g,
      items: needle
        ? g.items.filter((i) => `${g.unit} ${g.title} ${i.label} ${i.eq}`.toLowerCase().includes(needle))
        : g.items,
    })).filter((g) => g.items.length > 0)
  );
  const chemGroups = $derived.by(() => {
    const rows = needle
      ? CHEM_DATA.filter((r) => `${r.group} ${r.key} ${r.val} ${r.note ?? ''}`.toLowerCase().includes(needle))
      : CHEM_DATA;
    const map = new Map<string, typeof rows>();
    for (const r of rows) {
      const list = map.get(r.group) ?? [];
      list.push(r);
      map.set(r.group, list);
    }
    return [...map.entries()];
  });
  const fMaths = $derived(
    MATHS_UNITS.filter((u) => mUnit === 'all' || u.badge === mUnit).map((u) => {
      const head = `${u.badge} ${u.code} ${u.title}`;
      const sections = u.sections.map((sec) => ({
        ...sec,
        items: needle ? sec.items.filter((i) => `${head} ${sec.title} ${i.label} ${i.eq}`.toLowerCase().includes(needle)) : sec.items,
      })).filter((sec) => sec.items.length > 0);
      return { ...u, sections };
    }).filter((u) => u.sections.length > 0 || (!needle && u.note))
  );
  const fEl = $derived(
    needle ? ELEMENTS.filter((e) => `${e.z} ${e.sym} ${e.name} ${e.ar}`.toLowerCase().includes(needle)) : ELEMENTS
  );

  const onMaths = () => /^\/(next\/)?(papers\/)?maths(\/|$)/.test(location.pathname);

  async function show(want?: Tab) {
    const priorTab = tab;
    if (want) tab = want;
    if (tucked && open) { tucked = false; return; }
    else if (!open && onMaths() && tab !== 'stats' && (!mobileBeta || (!openedOnce && !want))) tab = 'maths';
    const y = mobileBeta && tab === priorTab ? bodyY : 0;
    openedOnce = true;
    /* the docked-or-pop-up choice is kept for every page, and this page may have been loaded before it last
       changed (back/forward cache, prerendered on hover, another tab): read it again on each fresh opening */
    if (!open) docked = store.get('booklet-dock', docked);   // storage blocked: keep this visit's choice
    open = true;
    loadKatex();
    await tick();
    if (mobileBeta) {
      if (bodyEl) bodyEl.scrollTop = y;
      boxEl?.focus({ preventScroll: true });
    } else if (tab !== 'article') inputEl?.focus();
    // the article has no search box: as a pop-up, focus moves into it so the keyboard stays there
    else if (!dockMounted) document.querySelector<HTMLElement>('.db-modal')?.focus();
  }

  function close() { open = false; tucked = false; if (!mobileBeta) q = ''; }

  /* Docked, it stays open from page to page: each page has its own copy of this panel, so the last one leaves a note
     (for this tab only) and the next one opens at the same section, search and scroll position. */
  const KEEP = 'arsenal-booklet-open';
  let bodyY = 0;   // followed as it scrolls: by the time the page is swapped out, the panel itself reads 0
  interface Kept { tab: Tab; q: string; tucked: boolean; y: number; unit: string }
  function keep() {
    try {
      if (dockMounted) sessionStorage.setItem(KEEP, JSON.stringify({ tab, q, tucked, y: bodyY, unit: mUnit } satisfies Kept));
      else sessionStorage.removeItem(KEEP);
    } catch { /* no storage: it just closes with the page */ }
  }
  async function reopen() {
    let k: Kept | null = null;
    try { k = JSON.parse(sessionStorage.getItem(KEEP) ?? 'null'); } catch { /* nothing kept */ }
    if (!k || !docked || !side.can) return;
    tab = k.tab === 'article' && !article ? 'const' : k.tab;
    q = k.q; tucked = k.tucked; mUnit = k.unit;
    open = true;
    loadKatex();
    await tick();
    if (bodyEl) bodyEl.scrollTop = k.y;
  }

  // as a pop-up it's a modal, so Tab stays inside it and closing it gives the focus back; docked, it's part of the page
  let boxEl = $state<HTMLDivElement>();
  $effect(() => {
    if (!open || dockMounted || !boxEl) return;
    const t = focusTrap(boxEl);
    return () => t.destroy();
  });

  function copyVal(sym: string, val: string, unit: string) {
    navigator.clipboard?.writeText(`${val} ${unit}`).catch(() => {});
    copied = sym;
    setTimeout(() => { if (copied === sym) copied = ''; }, 1100);
  }

  onMount(() => {
    docked = store.get('booklet-dock', false);
    try {
      const a = document.querySelector<HTMLElement>('[data-booklet-article]')?.dataset.bookletArticle;
      if (a) { article = JSON.parse(a); tab = 'article'; }
    } catch { /* no article: the booklet as usual */ }
    startSide();
    if (!(document as { prerendering?: boolean }).prerendering) void reopen();
    else document.addEventListener('prerenderingchange', () => void reopen(), { once: true });
    sideReady('booklet');
    addEventListener('pagehide', keep);
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d === null) {
        article = null;
        if (tab === 'article') { tab = 'const'; if (open) close(); }
        return;
      }
      if (d && typeof d === 'object' && Array.isArray(d.pages)) {
        const changed = d.pages[0]?.src !== article?.pages[0]?.src;
        article = d;
        show('article');
        if (changed) tick().then(() => { if (bodyEl) bodyEl.scrollTop = 0; });
        return;
      }
      show(d === 'maths' || d === 'stats' || (d === 'article' && article) ? d : undefined);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'b') { e.preventDefault(); asDock ? hide() : open && !tucked ? close() : show(); }
      else if (e.key === 'Escape' && open && !dockMounted) close();
    };
    window.addEventListener('arsenal-booklet', onOpen);
    document.addEventListener('keydown', onKey);
    return () => {
      keep();
      removeEventListener('pagehide', keep);
      // docked, the side window is left as it is: the next page's copy opens in it again, so the page keeps its room
      window.removeEventListener('arsenal-booklet', onOpen);
      document.removeEventListener('keydown', onKey);
    };
  });
</script>

<button
  class="perf-btn tool-icon db-btn"
  type="button"
  aria-label="Formula and Data Booklet (Alt+B)"
  aria-expanded={asDock || undefined}
  title="Formula & Data Booklet (Alt+B)"
  onclick={() => (asDock ? hide() : show())}
>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
    <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
  </svg>
  <!-- the redesign's bar shows this label; elsewhere it stays hidden (controls.css) -->
  <span class="db-lbl" aria-hidden="true">Formula &amp; Data booklet</span>
</button>

{#snippet formula(plain: string, parts: string[])}
  {#if katex}
    <span class="db-tex">{#each parts as p}<span class="db-tp">{@html tex(p)}</span>{/each}</span>
  {:else}
    <code class="db-eq">{plain}</code>
  {/if}
{/snippet}

{#snippet bookletSearch()}
        {#if tab !== 'stats' && tab !== 'article'}
        <div class="search sm db-search">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
          </svg>
          <input bind:this={inputEl} type="search" bind:value={q} placeholder={tab === 'maths' ? 'Filter formulae…' : 'Filter constants, equations, elements…'} aria-label="Filter data booklet" />
        </div>
        {/if}
{/snippet}

{#snippet panel()}
    <div bind:this={boxEl} class="modal-box glass db-modal" class:db-dock={dockMounted} class:db-tucked={tucked} role="dialog" aria-modal={!asDock} aria-label="Edexcel IAL Formula and Data Booklet" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={(e) => e.key === 'Escape' && (asDock ? hide() : close())}>
      {#if asDock}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
        <div class="db-resize" class:on={side.dragging} role="separator" aria-orientation="vertical" aria-label="Resize the booklet (left and right arrow keys)"
          aria-valuenow={side.w || undefined} tabindex="0" onpointerdown={(e) => sideDrag(e, boxEl!)} onkeydown={(e) => sideKey(e, boxEl!)}></div>
      {/if}
      <div class="modal-head">
        {#if asDock}<SideTabs me="booklet" />{/if}
        <div class:sr-only={asDock}>
          {#if tab === 'article' && article}
            <span class="eyebrow">For question {article.q}</span>
            <h3>Scientific article</h3>
          {:else}
            <span class="eyebrow">Edexcel IAL Reference</span>
            <h3>Formula &amp; Data Booklet</h3>
          {/if}
        </div>
        <div class="db-head-r">
          {#if side.can}
            <button type="button" class="modal-x db-dock-btn" aria-pressed={docked} onclick={toggleDock}
              aria-label={docked ? 'Open as a pop-up instead' : 'Keep it open beside the page'} title={docked ? 'Pop-up' : 'Dock to the side'}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="2.5" />{#if docked}<rect x="11" y="11" width="7" height="6" rx="1" />{:else}<path d="M14 4v16M7 10l2 2-2 2" />{/if}
              </svg>
            </button>
          {/if}
          {#if dockMounted}
            <button type="button" class="modal-x db-hide" aria-label="Hide the booklet (it keeps your place)" title="Hide" onclick={hide}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l6 6-6 6M13 6l6 6-6 6" /></svg>
            </button>
          {:else}
            <button type="button" class="modal-x" aria-label="Close" onclick={close}>✕</button>
          {/if}
        </div>
      </div>

      <div class="db-bar">
        <div class="car-track db-tabs-track" {@attach tabArrows}>
          <button type="button" class="car-arrow" data-dir="-1" aria-label="Earlier sections" tabindex="-1"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg></button>
          <div class="seg db-tabs car-list" role="group" aria-label="Booklet section">
            {#each TABS as [id, label]}
              <button type="button" aria-pressed={tab === id} onclick={() => (tab = id)}>{label}</button>
            {/each}
          </div>
          <button type="button" class="car-arrow" data-dir="1" aria-label="Later sections" tabindex="-1"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></button>
        </div>
        {#if !mobileBeta}{@render bookletSearch()}{/if}
      </div>

      <div class="modal-body db-body" bind:this={bodyEl} onscroll={() => { if (bodyEl?.isConnected && !tucked) bodyY = bodyEl.scrollTop; }}>
        {#if tab === 'article' && article}
          <p class="db-article-note">You get this article a few weeks before the exam. Question {article.q} points to its paragraphs.</p>
          {#each article.pages as c, i}
            <img class="crop db-article" src={c.src} {...px(c)} loading="lazy" decoding="async" alt={`Scientific article, page ${i + 1}`} />
          {/each}
        {:else if tab === 'const'}
          <div class="db-grid">
            {#each fConst as c}
              <button type="button" class="db-const" onclick={() => copyVal(c.sym, c.val, c.unit)} title="Click to copy value">
                <span class="db-sym">{c.sym}</span>
                <span class="db-cnm">{c.name}</span>
                <span class="db-cval">
                  <b>{copied === c.sym ? 'Copied!' : c.val}</b>
                  {#if copied !== c.sym}<small>{c.unit}</small>{/if}
                </span>
              </button>
            {:else}
              <p class="db-empty">No matching constants.</p>
            {/each}
          </div>
        {:else if tab === 'phys'}
          {#each fPhys as g}
            <div class="db-sec">
              <div class="db-sh"><span class="chip">{g.unit}</span><b>{g.title}</b></div>
              {#each g.items as it}
                <div class="db-eqrow">
                  <span class="db-elbl">{it.label}</span>
                  {@render formula(it.eq, it.tex)}
                </div>
              {/each}
            </div>
          {:else}
            <p class="db-empty">No matching physics equations.</p>
          {/each}
        {:else if tab === 'chem'}
          <p class="db-note">
            <b>Quick revision reference only:</b> in Edexcel IAL Chemistry exams, only the Periodic Table is supplied (this data sheet is not provided in the exam).
          </p>
          {#each chemGroups as [group, rows]}
            <div class="db-sec">
              <div class="db-sh"><b>{group}</b></div>
              {#each rows as r}
                <div class="db-eqrow">
                  <span class="db-elbl">{r.key}{#if r.note} <small>({r.note})</small>{/if}</span>
                  {#if r.tex}{@render formula(r.val, r.tex)}{:else}<code class="db-eq">{r.val}</code>{/if}
                </div>
              {/each}
            </div>
          {:else}
            <p class="db-empty">No matching chemistry data.</p>
          {/each}
        {:else if tab === 'maths'}
          <p class="db-note">
            From Pearson's <a href={MATHS_BOOKLET_URL} target="_blank" rel="noopener">Mathematical Formulae and Statistical Tables</a> (Issue 2), the booklet you get in IAL Maths exams.
            A unit may also need the formulae of the units before it.
          </p>
          <div class="seg db-units" role="group" aria-label="Maths unit">
            <button type="button" aria-pressed={mUnit === 'all'} onclick={() => (mUnit = 'all')}>All</button>
            {#each MATHS_UNITS as u}
              <button type="button" aria-pressed={mUnit === u.badge} onclick={() => (mUnit = u.badge)} title={u.title}>{u.badge}</button>
            {/each}
          </div>
          {#each fMaths as u}
            <div class="db-sec db-unit">
              <div class="db-sh"><span class="chip">{u.badge}</span><b>{u.title}</b><small class="db-code">{u.code}</small></div>
              {#if u.also}<p class="db-also">May also need the formulae for {u.also}.</p>{/if}
              {#if u.note}<p class="db-also">{u.note}</p>{/if}
              {#each u.sections as sec}
                <div class="db-sub">{sec.title}</div>
                {#each sec.items as it}
                  <div class="db-eqrow">
                    <span class="db-elbl">{#if it.ltex && katex}<span class="db-ltex">{@html tex(it.ltex)}</span>{:else}{it.label}{/if}</span>
                    {@render formula(it.eq, it.tex)}
                  </div>
                {/each}
              {/each}
            </div>
          {:else}
            <p class="db-empty">No matching formulae.</p>
          {/each}
        {:else if tab === 'stats'}
          <MathsTables />
        {:else}
          <div class="pt-grid">
            {#each fEl as el}
              <div class="pt-cell cat-{el.cat}">
                <span class="pt-z">{el.z}</span>
                <b class="pt-sym">{el.sym}</b>
                <span class="pt-nm">{el.name}</span>
                <span class="pt-ar">{el.ar}</span>
              </div>
            {:else}
              <p class="db-empty">No matching elements.</p>
            {/each}
          </div>
        {/if}
      </div>
      {#if mobileBeta && tab !== 'stats' && tab !== 'article'}
        <div class="beta-booklet-tools">{@render bookletSearch()}</div>
      {/if}
    </div>
{/snippet}

{#if dockMounted}
  {@render panel()}
{:else if open && !tucked}
  <div class="modal-bg" class:mobile-beta-booklet={mobileBeta} bind:this={overlay} role="presentation" onclick={close}>
    {@render panel()}
  </div>
{/if}

<style>
  .modal-bg.mobile-beta-booklet{inset:var(--beta-panel-top,0px) 0 auto;height:var(--beta-panel-vh,100dvh);
    overflow:hidden;background:color-mix(in srgb,var(--shadow) 48%,transparent);overscroll-behavior:contain}
  .mobile-beta-booklet :global(.db-modal){width:100%;height:calc(100% - max(8px,env(safe-area-inset-top,0px)));
    max-height:none;box-sizing:border-box;background:var(--solid);backdrop-filter:none;-webkit-backdrop-filter:none;
    animation:beta-booklet-in 180ms var(--ease-out)}
  .mobile-beta-booklet :global(.db-body){min-height:0;scrollbar-width:none;overscroll-behavior:contain}
  .mobile-beta-booklet :global(.db-body::-webkit-scrollbar){display:none}
  .beta-booklet-tools{flex:none;border-top:1px solid var(--line);background:var(--solid);padding:8px 14px 4px}
  .beta-booklet-tools :global(.db-search){width:100%;max-width:none;box-sizing:border-box}
  .beta-booklet-tools :global(.db-search input){font-size:16px}
  @keyframes beta-booklet-in{from{transform:translateY(16px);opacity:0}to{transform:none;opacity:1}}
  :global(:root[data-motion="reduced"]) .mobile-beta-booklet :global(.db-modal){animation:none}
  @media(prefers-reduced-motion:reduce){.mobile-beta-booklet :global(.db-modal){animation:none}}
</style>
