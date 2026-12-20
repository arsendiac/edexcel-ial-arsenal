<script lang="ts" module>
  export interface TopicBrowserPoint {
    id: string;
    short: string;
    /** full specification statement, shown on hover and matched by search */
    text: string;
    /** number of published past-paper parts tagged with this point */
    n: number;
  }
  export interface TopicBrowserGroup {
    id: string;
    title: string;
    points: TopicBrowserPoint[];
  }
  export interface TopicBrowserUnit {
    code: string;
    badge: string;
    title: string;
    practical?: boolean;
    /** points in this unit with at least one published part */
    tagged: number;
    /** total tagged parts across the unit's points */
    parts: number;
    groups: TopicBrowserGroup[];
  }
</script>

<script lang="ts">
  /* A subject's specification topics, one unit at a time (the redesigned topic browser, /next/<subject>/topics/).
     The old page stacked every unit's points down the page (over 350 rows in Chemistry) with no search. Here the
     units are the same row of pills as the paper browser, and typing in the search field filters across every unit
     so a student who only remembers a keyword finds its spec point straight away.
     The picked unit lives in the URL hash (#WCH14), so a unit can be linked to and survives a reload.
     The first unit is rendered on the server, so topics show before JavaScript runs. */
  import { thousands } from '../lib/fmt';
  import { onMount, tick } from 'svelte';
  import SearchInput from './ui/SearchInput.svelte';
  import { carousel } from '../lib/ui/jumpCarousel';

  let { subject, units }: { subject: string; units: TopicBrowserUnit[] } = $props();

  let unit = $state('');
  let q = $state('');
  const query = $derived(q.trim());
  const picked = $derived(units.find((u) => u.code === unit) ?? units[0]);

  const matches = $derived.by(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const out: { unit: TopicBrowserUnit; points: TopicBrowserPoint[] }[] = [];
    for (const u of units) {
      const pts: TopicBrowserPoint[] = [];
      for (const g of u.groups) {
        const prefix = `${u.code} ${u.title} ${g.id} ${g.title} `;
        for (const p of g.points) {
          const hay = `${prefix}${p.id} ${p.short} ${p.text}`.toLowerCase();
          if (words.every((w) => hay.includes(w))) pts.push(p);
        }
      }
      if (pts.length) out.push({ unit: u, points: pts });
    }
    return out;
  });
  const matchCount = $derived(matches.reduce((n, m) => n + m.points.length, 0));

  let rail = $state<HTMLDivElement>();
  let searchEl = $state<HTMLInputElement>();
  const arrows = (track: HTMLElement) => {
    const c = carousel(track, { list: '.car-list', arrow: '.car-arrow' });
    return () => c.destroy();
  };

  onMount(() => {
    const fromHash = () => {
      const h = decodeURIComponent(location.hash.slice(1));
      if (units.some((u) => u.code === h)) {
        unit = h;
        q = '';
      }
    };
    fromHash();
    // a unit linked by hash may sit past the edge of the row: centre its pill without scrolling the page
    tick().then(() => {
      const on = rail?.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (rail && on) rail.scrollLeft = on.offsetLeft - (rail.clientWidth - on.offsetWidth) / 2;
    });
    addEventListener('hashchange', fromHash);
    return () => removeEventListener('hashchange', fromHash);
  });

  // replaceState, so Back leaves the page as usual instead of stepping through units
  function pick(code: string) {
    unit = code;
    q = '';
    history.replaceState(history.state, '', `#${code}`);
  }

  function clearSearch() {
    q = '';
    searchEl?.focus();
  }
</script>

{#snippet arrow(dir: number)}
  <button type="button" class="car-arrow" data-dir={dir} aria-label={dir < 0 ? 'Earlier units' : 'Later units'} tabindex="-1">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={dir < 0 ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} /></svg>
  </button>
{/snippet}

{#snippet pointRow(p: TopicBrowserPoint)}
  {#if p.n > 0}
    <a class="tp-row" href={`/next/${subject}/topics/${encodeURIComponent(p.id)}/`} title={p.text}>
      <span class="tp-id">{p.id}</span>
      <span class="tp-short">{p.short}</span>
      <span class="tp-n">{p.n}<span class="sr-only"> {p.n === 1 ? 'part' : 'parts'}</span></span>
    </a>
  {:else}
    <span class="tp-row none" title={p.text}>
      <span class="tp-id">{p.id}</span>
      <span class="tp-short">{p.short}</span>
      <span class="tp-n">0<span class="sr-only"> parts</span></span>
    </span>
  {/if}
{/snippet}

<div class="tp-bar">
  <SearchInput bind:value={q} bind:input={searchEl} placeholder="Find a topic, code or keyword…" label="Find a topic across all units" />
  <a class="tp-print" href={`/next/${subject}/bank/`} title="Pick spec points in the question bank and download them with their mark scheme as PDFs">
    Print a topical PDF <span aria-hidden="true">→</span>
  </a>
</div>

<div class="car-track unit-track" {@attach arrows}>
{@render arrow(-1)}
<div class="unit-rail car-list" role="group" aria-label="Pick a unit" bind:this={rail}>
  {#each units as u (u.code)}
    {@const named = u.badge.length > 1}
    <button type="button" class="u-pill" class:named aria-pressed={!query && picked?.code === u.code} title={`${u.code}: ${u.title}`} onclick={() => pick(u.code)}>
      {#if named}{u.badge}<span class="sr-only"> ({u.code})</span>{:else}<span class="u-b">{u.badge}</span>{u.code}{/if}
      <span class="u-n">{u.tagged}<span class="sr-only"> topics</span></span>
    </button>
  {/each}
</div>
{@render arrow(1)}
</div>

{#if query}
  <div class="tp-match-bar" role="status" aria-live="polite">
    <span>{matchCount} {matchCount === 1 ? 'topic' : 'topics'} matching “{query}”</span>
    <button type="button" class="tp-clear" onclick={clearSearch}>Clear</button>
  </div>
  {#if matches.length}
    <div class="tp-groups">
      {#each matches as m, i (m.unit.code)}
        <section class="tp-group" style={`--i:${i}`} aria-label={`${m.unit.code}: ${m.unit.title}`}>
          <header class="tp-gh">
            <span class="tp-gid">{m.unit.code}</span>
            <h3>{m.unit.title}</h3>
          </header>
          <ul class="tp-list">
            {#each m.points as p (p.id)}<li>{@render pointRow(p)}</li>{/each}
          </ul>
        </section>
      {/each}
    </div>
  {:else}
    <div class="panel empty-state">
      <h3>No topic matches “{query}”</h3>
      <p>Try another word, or clear the search to browse unit by unit.</p>
    </div>
  {/if}
{:else if picked}
  {#key picked.code}
    <div class="u-detail">
      <div>
        <span class="u-code">{picked.code}{#if picked.practical}<em>Practical</em>{/if}</span>
        <h2 id="tp-unit">{picked.title}</h2>
      </div>
      <div class="pp-meta">
        <span>{picked.tagged} {picked.tagged === 1 ? 'topic' : 'topics'} · {thousands(picked.parts)} {picked.parts === 1 ? 'part' : 'parts'}</span>
      </div>
    </div>

    <div class="tp-groups" aria-labelledby="tp-unit">
      {#each picked.groups as g, i (g.id)}
        <section class="tp-group" style={`--i:${i}`}>
          <header class="tp-gh">
            <span class="tp-gid">{g.id}</span>
            <h3>{g.title}</h3>
          </header>
          <ul class="tp-list">
            {#each g.points as p (p.id)}<li>{@render pointRow(p)}</li>{/each}
          </ul>
        </section>
      {/each}
    </div>
  {/key}
{/if}
