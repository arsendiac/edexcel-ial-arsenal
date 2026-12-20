<script lang="ts" module>
  export interface BrowserPaper {
    slug: string;
    year: string;
    month: '01' | '06' | '10';
    /** 'A': Pearson's second paper of the series, for another time zone */
    variant?: string;
    /** false while Pearson hasn't published the mark scheme */
    ms: boolean;
    /** a note for students on the whole paper (registry/<subject>/notes.json) */
    note?: string;
  }
  export interface BrowserUnit { code: string; badge: string; title: string; practical?: boolean; papers: BrowserPaper[] }
</script>

<script lang="ts">
  /* A subject's past papers, one unit at a time (the redesigned paper browser, /next/<subject>/papers/). The old page
     stacked every unit's grid down the page; here the units are the same row of pills as the subject page's tools,
     and the picked unit's papers show as a calendar: a row per year, a column per exam series, a tile per paper.
     Each tile says only its month; Pearson's second paper of a series (A) sits beside the main one in the same cell,
     so every year stays one row. The marks are the same for a whole unit, so they're left to the paper page. A paper
     whose mark scheme isn't out yet gets a dot, explained once beside the unit's title.
     The pick lives in the URL hash (#WCH14), so the subject page can link straight to a unit and it survives a reload.
     Only units with papers get a pill (Maths' old D1 has none). The page renders the first unit on the server, so
     it shows papers before JavaScript runs. */
  import { onMount, tick } from 'svelte';
  import { carousel } from '../lib/ui/jumpCarousel';

  let { subject, units }: { subject: string; units: BrowserUnit[] } = $props();

  const SERIES = [['01', 'Jan', 'January'], ['06', 'Jun', 'June'], ['10', 'Oct', 'October']] as const;
  // the same words as NO_MS_YET in registry.ts, which isn't imported here because it carries every paper
  const NO_MS = "Pearson hasn't published this paper's mark scheme yet. We'll add it as soon as it's out.";
  const VARIANT = (v: string) => `Paper ${v}: Pearson's second paper of this series, for another time zone`;

  // '' until a pill or the hash picks one: the first unit shows by default
  let unit = $state('');
  const picked = $derived(units.find((u) => u.code === unit) ?? units[0]);
  // newest year first, each with its three series (an empty list where that series had no paper)
  const rows = $derived.by(() => {
    const ps = picked?.papers ?? [];
    const years = [...new Set(ps.map((p) => p.year))].sort().reverse();
    return years.map((year) => ({ year, cells: SERIES.map(([m]) => ps.filter((p) => p.year === year && p.month === m)) }));
  });
  const span = $derived(rows.length ? `${rows.at(-1)!.year}–${rows[0].year}` : '');

  let rail = $state<HTMLDivElement>();
  const arrows = (track: HTMLElement) => {
    const c = carousel(track, { list: '.car-list', arrow: '.car-arrow' });
    return () => c.destroy();
  };

  onMount(() => {
    const fromHash = () => {
      const h = decodeURIComponent(location.hash.slice(1));
      if (units.some((u) => u.code === h)) unit = h;
    };
    fromHash();
    // a unit linked by hash may sit past the edge of the row: centre its pill (by hand, so the page itself stays put)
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
    history.replaceState(history.state, '', `#${code}`);
  }
</script>

{#snippet arrow(dir: number)}
  <button type="button" class="car-arrow" data-dir={dir} aria-label={dir < 0 ? 'Earlier units' : 'Later units'} tabindex="-1">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={dir < 0 ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} /></svg>
  </button>
{/snippet}

<div class="car-track unit-track" {@attach arrows}>
{@render arrow(-1)}
<div class="unit-rail car-list" role="group" aria-label="Pick a unit" bind:this={rail}>
  {#each units as u (u.code)}
    {@const named = u.badge.length > 1}
    <button type="button" class="u-pill" class:named aria-pressed={picked?.code === u.code} title={`${u.code}: ${u.title}`} onclick={() => pick(u.code)}>
      {#if named}{u.badge}<span class="sr-only"> ({u.code})</span>{:else}<span class="u-b">{u.badge}</span>{u.code}{/if}
      <span class="u-n">{u.papers.length}<span class="sr-only"> papers</span></span>
    </button>
  {/each}
</div>
{@render arrow(1)}
</div>

{#if picked}
  {#key picked.code}
    <div class="u-detail">
      <div>
        <span class="u-code">{picked.code}{#if picked.practical}<em>Practical</em>{/if}</span>
        <h2 id="pp-unit">{picked.title}</h2>
      </div>
      <div class="pp-meta">
        <span>{picked.papers.length} papers · {span}</span>
        {#if picked.papers.some((p) => !p.ms)}<span class="pp-key"><i class="pp-dot" aria-hidden="true"></i>No mark scheme yet</span>{/if}
      </div>
    </div>

    <table class="pp-table" aria-labelledby="pp-unit">
      <colgroup><col class="pp-ycol" /><col /><col /><col /></colgroup>
      <thead>
        <tr><th scope="col">Year</th>{#each SERIES as [, , long]}<th scope="col">{long}</th>{/each}</tr>
      </thead>
      <tbody>
        {#each rows as r, i (r.year)}
          <tr style={`--i:${i}`}>
            <th scope="row">{r.year}</th>
            {#each r.cells as ps, c}
              {@const [, short, long] = SERIES[c]}
              <td>
                {#if ps.length}
                  <div class="pp-cell">
                    {#each ps as p (p.slug)}
                      <!-- an A paper beside its series' main paper shows just "A"; on its own it says its month too -->
                      {@const alt = !!p.variant && ps.length > 1}
                      <a class="pp-tile" class:alt href={`/next/${subject}/papers/${p.slug}/`} title={p.variant ? VARIANT(p.variant) : undefined}>
                        <span class="pp-m">
                          {#if !alt}{short}{/if}{#if p.variant}<em>{p.variant}</em>{/if}<span class="sr-only"> ({long} {r.year}{p.variant ? `, paper ${p.variant}` : ''})</span>
                          {#if !p.ms}<i class="pp-dot" title={NO_MS}><span class="sr-only"> (no mark scheme yet)</span></i>{/if}
                        </span>
                        {#if p.note}<span class="pp-bang" title={p.note}>!<span class="sr-only"> (note: {p.note})</span></span>{/if}
                      </a>
                    {/each}
                  </div>
                {:else}
                  <span class="pp-none"><span class="sr-only">No paper</span></span>
                {/if}
              </td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  {/key}
{/if}
