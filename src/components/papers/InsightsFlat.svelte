<script lang="ts">
  /* Redesigned Insights (/next/<subject>/insights/): patterns in one unit's past papers, without the wall of
     tables. Auto-loads the first unit (or the hashed unit, #WCH14/repeats) behind the shared .u-pill carousel.
     Organised into three non-overlapping lenses:
     - Overview: a 10-second briefing (top Staples, Not seen lately, Most repeated) + Paper make-up bars.
     - Topics: one unified view over the unit's spec points with a List / Matrix (heatmap) toggle, search, and
       filter chips — eliminating the separate duplicate Heatmap tab.
     - Repeats: searchable, filterable by repeat kind, shown 15 at a time instead of an endless scroll.
     Every chart is single-hue (var(--hue)) with numbers beside it (docs/decisions.md). */
  import { onMount } from 'svelte';
  import Seg from '../ui/Seg.svelte';
  import SubTabs from '../ui/SubTabs.svelte';
  import SearchInput from '../ui/SearchInput.svelte';
  import { carousel } from '../../lib/ui/jumpCarousel';
  import { topicStats, seriesOf, seriesLabel, type TopicStats, type UnitInsights, type InsightCluster } from '../../lib/papers/insights';
  import type { PartKind } from '../../lib/papers/types';

  interface Unit { code: string; badge: string; title: string; papers: number }
  let { subject, units }: { subject: string; units: Unit[] } = $props();

  type Lens = 'overview' | 'topics' | 'repeats';
  let unit = $state('');
  let lens = $state<Lens>('overview');
  let topicMode = $state<'list' | 'matrix'>('list');
  let data = $state<UnitInsights | null>(null);
  let loading = $state(false);
  let failed = $state(false);
  let pickSeq = 0;
  const cache = new Map<string, UnitInsights>();

  const unitCarousel = (track: HTMLElement) => {
    const c = carousel(track, { list: '.car-list', arrow: '.car-arrow' });
    return () => c.destroy();
  };

  function hashFor(code: string, l: Lens, m: 'list' | 'matrix') {
    if (l === 'overview') return `#${code}`;
    if (l === 'topics' && m === 'matrix') return `#${code}/heatmap`;
    return `#${code}/${l}`;
  }

  async function pick(code: string, l: Lens = lens, m: 'list' | 'matrix' = topicMode) {
    const seq = ++pickSeq;
    unit = code; lens = l; topicMode = m;
    repLimit = REP_INIT;
    hoverCell = null; focusCell = null;
    history.replaceState(history.state, '', hashFor(code, l, m));
    if (cache.has(code)) { loading = false; failed = false; data = cache.get(code)!; return; }
    loading = true; failed = false; data = null;
    try {
      const r = await fetch(`/papers/${subject}/insights/${code}.json`);
      if (!r.ok) throw new Error(String(r.status));
      const d = (await r.json()) as UnitInsights;
      cache.set(code, d);
      if (seq === pickSeq) data = d;
    } catch {
      if (seq === pickSeq) failed = true;
    } finally {
      if (seq === pickSeq) loading = false;
    }
  }

  function applyHash() {
    let raw = '';
    try { raw = decodeURIComponent(location.hash.slice(1)); } catch { raw = ''; }
    const [code, v] = raw.split('/');
    const target = code && units.some((u) => u.code === code) ? code : units[0]?.code;
    if (!target) return;
    if (v === 'heatmap') pick(target, 'topics', 'matrix');
    else if (v === 'topics') pick(target, 'topics', 'list');
    else if (v === 'repeats') pick(target, 'repeats', topicMode);
    else pick(target, 'overview', topicMode);
  }

  onMount(() => {
    applyHash();
    addEventListener('hashchange', applyHash);
    return () => removeEventListener('hashchange', applyHash);
  });

  function setLens(l: Lens) {
    lens = l;
    hoverCell = null; focusCell = null;
    if (unit) history.replaceState(history.state, '', hashFor(unit, l, topicMode));
  }
  function setTopicMode(m: 'list' | 'matrix') {
    topicMode = m;
    hoverCell = null; focusCell = null;
    if (unit) history.replaceState(history.state, '', hashFor(unit, lens, m));
  }

  /* ---- shared stats ---- */
  const series = $derived(data ? seriesOf(data) : []);
  const stats = $derived(data ? topicStats(data) : []);
  const tested = $derived(stats.filter((s) => s.seen > 0));
  const ownTotal = $derived(stats.filter((s) => s.topic.group >= 0).length);
  const ownTested = $derived(tested.filter((s) => s.topic.group >= 0).length);
  const checkedShare = $derived(data ? data.papers.reduce((n, p) => n + p.marks, 0) / Math.max(1, data.papers.reduce((n, p) => n + p.total, 0)) : 0);
  const sameClusters = $derived(data ? data.clusters.filter((c) => c.level === 'same') : []);
  const similarClusters = $derived(data ? data.clusters.filter((c) => c.level === 'similar') : []);
  const repeatTotal = $derived(data ? data.asked.length + data.clusters.length : 0);

  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const fmt = (x: number) => (x >= 10 ? x.toFixed(0) : x.toFixed(1).replace(/\.0$/, ''));
  const topicHref = (id: string) => `/next/${subject}/topics/${encodeURIComponent(id)}/`;
  const paperHref = (slug: string, n?: number) => `/next/${subject}/papers/${slug}/${n ? `#q${n}` : ''}`;
  const groupName = (s: TopicStats) => s.topic.group >= 0 ? `${data!.groups[s.topic.group].id} ${data!.groups[s.topic.group].title}` : 'From another unit';
  const sinceText = (s: TopicStats) => !s.seen ? 'Never' : s.since === 0 ? 'Last series' : `${s.since} series ago`;

  /* ---- overview briefing ---- */
  const topStaples = $derived([...stats].filter((s) => s.staple).sort((a, b) => b.share - a.share || b.perPaper - a.perPaper).slice(0, 5));
  const topDue = $derived([...stats].filter((s) => s.due).sort((a, b) => b.since - a.since || b.share - a.share).slice(0, 5));
  const topRepeats = $derived.by(() => {
    if (!data) return [] as { label: string; times: number; href: string }[];
    const items = data.asked.map((g) => ({
      label: g.label,
      times: new Set(g.parts.map((x) => data!.papers[x.p].series)).size,
      href: paperHref(data!.papers[g.parts[0].p].slug, g.parts[0].n),
    }));
    return items.sort((a, b) => b.times - a.times).slice(0, 4);
  });

  /* ---- paper make-up (shown inside Overview) ---- */
  const KIND_NAMES: [PartKind, string][] = [['mcq', 'Multiple choice'], ['short', 'Short answer'], ['calc', 'Calculation'],
    ['draw', 'Diagram / graph'], ['extended', 'Extended (*)']];
  interface MakeupRow { name: string; per: number[]; avg: number; share: number; lo: number; hi: number }
  function mkRow(name: string, per: number[]): MakeupRow {
    const shares = per.map((m, i) => m / Math.max(1, data!.papers[i].marks));
    return { name, per, avg: per.reduce((a, b) => a + b, 0) / Math.max(1, per.length),
      share: shares.reduce((a, b) => a + b, 0) / Math.max(1, shares.length), lo: Math.min(...per), hi: Math.max(...per) };
  }
  const kindRows = $derived(data ? KIND_NAMES.map(([k, name]) => mkRow(name, data!.kinds.map((x) => x[k] ?? 0))).filter((r) => r.hi > 0) : []);
  const groupRows = $derived(data ? data.groups.map((g) => mkRow(`${g.id} ${g.title}`, g.marks)).filter((r) => r.hi > 0) : []);
  const sparkMax = (per: number[]) => Math.max(1, ...per);

  /* ---- topics (unified List + Matrix) ---- */
  type Filter = 'all' | 'staple' | 'due' | 'never';
  type Sort = 'spec' | 'share' | 'marks' | 'since';
  let filter = $state<Filter>('all');
  let sort = $state<Sort>('spec');
  let topicQ = $state('');
  const counts = $derived({ staple: stats.filter((s) => s.staple).length, due: stats.filter((s) => s.due).length,
    never: stats.filter((s) => s.seen === 0).length });
  const FILTERS = [['all', 'All'], ['staple', 'Staples'], ['due', 'Not seen lately', 'Lately'], ['never', 'Never set', 'Never']] as const;

  const shownStats = $derived.by(() => {
    const words = topicQ.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let xs = stats.filter((s) => {
      if (filter === 'all' && !(s.seen > 0 || s.topic.group >= 0)) return false;
      if (filter === 'staple' && !s.staple) return false;
      if (filter === 'due' && !s.due) return false;
      if (filter === 'never' && s.seen !== 0) return false;
      if (words.length) {
        const hay = `${s.topic.id} ${s.topic.short} ${s.topic.text}`.toLowerCase();
        if (!words.every((w) => hay.includes(w))) return false;
      }
      return true;
    });
    if (sort === 'share') xs = [...xs].sort((a, b) => b.share - a.share || b.perPaper - a.perPaper);
    else if (sort === 'marks') xs = [...xs].sort((a, b) => b.perPaper - a.perPaper);
    else if (sort === 'since') xs = [...xs].sort((a, b) => (b.seen ? b.since : -1) - (a.seen ? a.since : -1) || b.share - a.share);
    return xs;
  });

  /* matrix (heatmap) */
  type CellReadout = { t: string; p: string; m: number };
  let hoverCell = $state<CellReadout | null>(null);
  let focusCell = $state<CellReadout | null>(null);
  const activeCell = $derived(focusCell ?? hoverCell);
  const maxCell = $derived(data ? Math.max(1, ...data.topics.flatMap((t) => t.marks)) : 1);
  const STEPS = [[1, 2], [3, 5], [6, 9], [10, Infinity]] as const;
  const step = (m: number) => (m <= 0 ? 0 : STEPS.findIndex(([a, b]) => m >= a && m <= b) + 1);
  const heatRows = $derived.by(() => {
    if (!data) return [];
    const rows: { head?: string; s?: TopicStats }[] = [];
    let last = -2;
    for (const s of shownStats) {
      if (filter === 'all' && !topicQ.trim() && s.seen === 0) continue;
      if (s.topic.group !== last) { rows.push({ head: groupName(s) }); last = s.topic.group; }
      rows.push({ s });
    }
    return rows;
  });
  const years = $derived.by(() => {
    if (!data) return [] as { y: string; n: number }[];
    const out: { y: string; n: number }[] = [];
    for (const p of data.papers) {
      const y = p.series.slice(0, 4);
      if (out.length && out[out.length - 1].y === y) out[out.length - 1].n++; else out.push({ y, n: 1 });
    }
    return out;
  });

  /* ---- repeats (searchable + filterable + paginated) ---- */
  type RepKind = 'all' | 'asked' | 'same' | 'similar';
  const REP_INIT = 15;
  const REP_STEP = 20;
  let repKind = $state<RepKind>('all');
  let repQ = $state('');
  let repLimit = $state(REP_INIT);

  function lines(c: InsightCluster) {
    if (c.level === 'same') return [c.qs];
    const by = new Map<number, typeof c.qs>();
    for (const q of c.qs) { if (!by.has(q.g!)) by.set(q.g!, []); by.get(q.g!)!.push(q); }
    return [...by.values()];
  }

  interface FlatRepeat {
    key: string;
    kind: 'asked' | 'same' | 'similar';
    tag: string;
    title: string;
    checked?: boolean;
    times?: number;
    groups: { label: string; marks: number; href: string }[][];
  }
  const allRepeats = $derived.by((): FlatRepeat[] => {
    if (!data) return [];
    const out: FlatRepeat[] = [];
    for (let i = 0; i < data.asked.length; i++) {
      const g = data.asked[i];
      out.push({
        key: `a-${i}`,
        kind: 'asked',
        tag: 'Same idea',
        title: g.label,
        checked: g.checked === 'human',
        times: new Set(g.parts.map((x) => data!.papers[x.p].series)).size,
        groups: [g.parts.map((x) => ({ label: `${data!.papers[x.p].label} · Q${x.l}`, marks: x.m, href: paperHref(data!.papers[x.p].slug, x.n) }))],
      });
    }
    for (let i = 0; i < sameClusters.length; i++) {
      const c = sameClusters[i];
      out.push({
        key: `s-${i}`,
        kind: 'same',
        tag: 'Word for word',
        title: `“${c.snippet}”`,
        groups: [c.qs.map((q) => ({ label: `${data!.papers[q.p].label} · Q${q.n}`, marks: q.m, href: paperHref(data!.papers[q.p].slug, q.n) }))],
      });
    }
    for (let i = 0; i < similarClusters.length; i++) {
      const c = similarClusters[i];
      out.push({
        key: `m-${i}`,
        kind: 'similar',
        tag: 'Built the same way',
        title: `“${c.snippet}”`,
        groups: lines(c).map((ln) => ln.map((q) => ({ label: `${data!.papers[q.p].label} · Q${q.n}`, marks: q.m, href: paperHref(data!.papers[q.p].slug, q.n) }))),
      });
    }
    return out;
  });

  const shownRepeats = $derived.by(() => {
    const words = repQ.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return allRepeats.filter((r) => {
      if (repKind !== 'all' && r.kind !== repKind) return false;
      if (words.length) {
        const hay = `${r.title} ${r.groups.flat().map((x) => x.label).join(' ')}`.toLowerCase();
        if (!words.every((w) => hay.includes(w))) return false;
      }
      return true;
    });
  });

  function jumpToTopics(f: Filter) {
    filter = f;
    topicMode = 'list';
    topicQ = '';
    setLens('topics');
  }
  function jumpToRepeats() {
    repQ = '';
    repKind = 'all';
    repLimit = REP_INIT;
    setLens('repeats');
  }
</script>

<div class="ins-flat">
  <div class="car-track unit-track" {@attach unitCarousel}>
    <button type="button" class="car-arrow" data-dir="-1" aria-label="Earlier units" tabindex="-1">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
    </button>
    <div class="unit-rail car-list" role="group" aria-label="Pick a unit">
      {#each units as u (u.code)}
        {@const named = u.badge.length > 1}
        <button type="button" class="u-pill" class:named aria-pressed={unit === u.code} title={`${u.code}: ${u.title}`} onclick={() => pick(u.code)}>
          {#if named}{u.badge}<span class="sr-only"> ({u.code})</span>{:else}<span class="u-b">{u.badge}</span>{u.code}{/if}
          <span class="u-n">{u.papers}<span class="sr-only"> papers</span></span>
        </button>
      {/each}
    </div>
    <button type="button" class="car-arrow" data-dir="1" aria-label="Later units" tabindex="-1">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
    </button>
  </div>

  {#if loading}
    <div class="panel empty-state"><p>Reading {unit}'s papers…</p></div>
  {:else if failed}
    <div class="panel empty-state"><h3>Couldn't load {unit}</h3><p>Check your connection and pick the unit again.</p></div>
  {:else if data}
    <div class="u-detail">
      <div>
        <span class="u-code">{data.unit}</span>
        <h2>{data.title}</h2>
      </div>
      <div class="pp-meta">
        <span>{data.papers.length} papers · {seriesLabel(series[0])}–{seriesLabel(series[series.length - 1])}</span>
        <span>{ownTested}/{ownTotal} spec points set{#if checkedShare < 0.995} · {pct(checkedShare)} checked{/if}</span>
      </div>
    </div>

    <div class="if-tabs">
      <SubTabs label="Insights views" bind:value={lens} onchange={setLens}
        options={[['overview', 'Overview'], ['topics', 'Topics', tested.length], ['repeats', 'Repeats', repeatTotal]]} />
    </div>

    {#if lens === 'overview'}
      <div class="if-cards">
        <section class="panel if-card" aria-labelledby="if-staples">
          <header class="if-ch">
            <div><h3 id="if-staples">Expect these</h3><p>Set in at least 3 of every 4 series</p></div>
            <span class="if-n">{counts.staple}</span>
          </header>
          {#if topStaples.length}
            <ul class="if-mini">
              {#each topStaples as s (s.topic.id)}
                <li>
                  <a href={topicHref(s.topic.id)} title={s.topic.text}>
                    <span class="if-ml">{s.topic.short}</span>
                    <span class="if-mv">{pct(s.share)}</span>
                  </a>
                </li>
              {/each}
            </ul>
            {#if counts.staple > topStaples.length}
              <button type="button" class="if-more" onclick={() => jumpToTopics('staple')}>See all {counts.staple} staples →</button>
            {/if}
          {:else}
            <p class="if-empty">No point has been set in 3 of every 4 series yet.</p>
          {/if}
        </section>

        <section class="panel if-card" aria-labelledby="if-due">
          <header class="if-ch">
            <div><h3 id="if-due">Not seen lately</h3><p>Overdue relative to usual gap</p></div>
            <span class="if-n">{counts.due}</span>
          </header>
          {#if topDue.length}
            <ul class="if-mini">
              {#each topDue as s (s.topic.id)}
                <li>
                  <a href={topicHref(s.topic.id)} title={s.topic.text}>
                    <span class="if-ml">{s.topic.short}</span>
                    <span class="if-mv">{s.since} series</span>
                  </a>
                </li>
              {/each}
            </ul>
            {#if counts.due > topDue.length}
              <button type="button" class="if-more" onclick={() => jumpToTopics('due')}>See all {counts.due} →</button>
            {/if}
          {:else}
            <p class="if-empty">Every regular point has appeared recently.</p>
          {/if}
        </section>

        <section class="panel if-card" aria-labelledby="if-rep">
          <header class="if-ch">
            <div><h3 id="if-rep">Most repeated</h3><p>Same idea asked across series</p></div>
            <span class="if-n">{repeatTotal}</span>
          </header>
          {#if topRepeats.length}
            <ul class="if-mini">
              {#each topRepeats as r (r.label)}
                <li>
                  <a href={r.href}>
                    <span class="if-ml">{r.label}</span>
                    <span class="if-mv">{r.times}×</span>
                  </a>
                </li>
              {/each}
            </ul>
            {#if repeatTotal > topRepeats.length}
              <button type="button" class="if-more" onclick={jumpToRepeats}>Browse all {repeatTotal} repeats →</button>
            {/if}
          {:else}
            <p class="if-empty">No repeated questions recorded for {data.unit} yet.</p>
          {/if}
        </section>
      </div>

      {#snippet makeupCard(title: string, rows: MakeupRow[])}
        <section class="panel if-mk">
          <header class="if-ch"><h3>{title}</h3><span>avg share · marks/paper</span></header>
          <ul class="if-bars">
            {#each rows as r (r.name)}
              <li>
                <div class="if-bh">
                  <span class="if-bn">{r.name}</span>
                  <span class="if-bv"><b>{pct(r.share)}</b> · {fmt(r.avg)}m <small>({fmt(r.lo)}–{fmt(r.hi)})</small></span>
                </div>
                <div class="if-btrack">
                  <div class="if-bfill" style={`width:${Math.max(2, Math.round(r.share * 100))}%`}></div>
                </div>
                <span class="if-spark" aria-hidden="true">
                  {#each r.per as m, i}<i style={`--sh:${m / sparkMax(r.per)}`} title={`${data!.papers[i].label}: ${fmt(m)} marks`}></i>{/each}
                </span>
              </li>
            {/each}
          </ul>
        </section>
      {/snippet}

      <div class="if-makeup">
        {@render makeupCard('By question type', kindRows)}
        {#if groupRows.length}
          {@render makeupCard('By spec heading', groupRows)}
        {/if}
      </div>

    {:else if lens === 'topics'}
      <div class="if-toolbar">
        <SearchInput bind:value={topicQ} placeholder="Filter spec points…" label="Filter spec points" size="sm" />
        <Seg label="Filter" options={FILTERS} bind:value={filter} />
        <Seg label="Display" value={topicMode} onchange={setTopicMode} options={[['list', 'List'], ['matrix', 'Matrix']]} />
      </div>

      {#if topicMode === 'list'}
        <div class="if-scroll panel">
          <table class="if-table">
            <thead>
              <tr>
                <th scope="col"><button type="button" aria-pressed={sort === 'spec'} onclick={() => (sort = 'spec')}>Spec point</button></th>
                <th scope="col"><button type="button" aria-pressed={sort === 'share'} onclick={() => (sort = 'share')}>Series</button></th>
                <th scope="col" class="num"><button type="button" aria-pressed={sort === 'marks'} onclick={() => (sort = 'marks')}>Marks/paper</button></th>
                <th scope="col"><button type="button" aria-pressed={sort === 'since'} onclick={() => (sort = 'since')}>Last set</button></th>
              </tr>
            </thead>
            <tbody>
              {#each shownStats as s (s.topic.id)}
                <tr>
                  <th scope="row">
                    {#if s.seen}<a href={topicHref(s.topic.id)} title={s.topic.text}><span class="tp-id">{s.topic.id}</span>{s.topic.short}</a>
                    {:else}<span title={s.topic.text}><span class="tp-id">{s.topic.id}</span>{s.topic.short}</span>{/if}
                    {#if s.staple}<span class="if-flag staple">Staple</span>{/if}
                    {#if s.due}<span class="if-flag due">Lately</span>{/if}
                    {#if s.topic.group < 0}<span class="if-flag">Other unit</span>{/if}
                  </th>
                  <td><span class="if-meter" style={`--v:${s.share}`}></span><span class="if-mv">{s.seen}/{series.length}</span></td>
                  <td class="num">{s.seen ? fmt(s.perPaper) : '—'}</td>
                  <td>{s.last ? seriesLabel(s.last) : 'Never'} <small>({sinceText(s)})</small></td>
                </tr>
              {:else}
                <tr><td colspan="4" class="if-none">No spec point matches.</td></tr>
              {/each}
            </tbody>
          </table>
        </div>
      {:else}
        <div class="if-mhead">
          <p class="if-read" aria-live="polite">
            {#if activeCell}<b>{activeCell.t}</b> · {activeCell.p} · {activeCell.m ? `${fmt(activeCell.m)} mark${activeCell.m === 1 ? '' : 's'}` : 'not set'}
            {:else}Hover a square to read it; click to open that paper.{/if}
          </p>
          <div class="if-legend" aria-label="Marks on the point in that paper">
            <span>Marks</span>
            {#each STEPS as [a, b], i}<span class="key"><i class="s{i + 1}"></i>{b === Infinity ? `${a}+` : `${a}–${b}`}</span>{/each}
          </div>
        </div>
        <div class="if-scroll panel" role="presentation" onmouseleave={() => (hoverCell = null)}>
          <table class="if-heat">
            <thead>
              <tr><th></th>{#each years as y}<th colspan={y.n} class="yr">{y.y}</th>{/each}</tr>
              <tr><th></th>{#each data.papers as p}<th class="mo" title={p.label}>{p.tick}</th>{/each}</tr>
            </thead>
            <tbody>
              {#each heatRows as r}
                {#if r.head}
                  <tr class="gh"><th colspan={data.papers.length + 1}>{r.head}</th></tr>
                {:else if r.s}
                  {@const s = r.s}
                  <tr>
                    <th scope="row"><a href={s.seen ? topicHref(s.topic.id) : undefined} title={s.topic.text}><span class="tp-id">{s.topic.id}</span>{s.topic.short}</a></th>
                    {#each s.topic.marks as m, i}
                      <td class="s{step(m)}" onmouseenter={() => (hoverCell = { t: s.topic.short, p: data!.papers[i].label, m })}>
                        {#if m > 0}<a href={paperHref(data.papers[i].slug)} aria-label={`${s.topic.short}, ${data.papers[i].label}: ${fmt(m)} marks`}
                          onfocus={() => (focusCell = { t: s.topic.short, p: data!.papers[i].label, m })}
                          onblur={() => (focusCell = null)}></a>{/if}
                      </td>
                    {/each}
                  </tr>
                {/if}
              {:else}
                <tr><td colspan={data.papers.length + 1} class="if-none">No spec point matches.</td></tr>
              {/each}
            </tbody>
          </table>
        </div>
        <p class="if-foot-note">A part tagged with two points counts for both. Largest square: {fmt(maxCell)} marks.</p>
      {/if}

    {:else}
      <div class="if-toolbar">
        <SearchInput bind:value={repQ} placeholder="Filter repeated questions…" label="Filter repeated questions" size="sm" oninput={() => (repLimit = REP_INIT)} />
        <Seg label="Repeat type" bind:value={repKind} onchange={() => (repLimit = REP_INIT)}
          options={[['all', 'All'], ['asked', 'Same idea'], ['same', 'Word for word', 'Exact'], ['similar', 'Similar']]} />
        <span class="if-rcount">{shownRepeats.length} {shownRepeats.length === 1 ? 'group' : 'groups'}</span>
      </div>

      {#if !shownRepeats.length}
        <div class="panel empty-state"><p>No repeated questions match.</p></div>
      {:else}
        <ul class="if-reps">
          {#each shownRepeats.slice(0, repLimit) as r (r.key)}
            <li class="panel if-rep">
              <div class="if-rh">
                <span class="if-rtag">{r.tag}</span>
                {#if r.checked}<span class="if-ok" title="Checked by a person">✓ checked</span>{/if}
                {#if r.times}<span class="if-rx">{r.times}×</span>{/if}
              </div>
              <p class="if-rt" class:snip={r.kind !== 'asked'}>{r.title}</p>
              {#each r.groups as ln}
                <p class="if-seen">
                  {#each ln as q, i}
                    {#if i && r.kind !== 'asked'}<span class="if-eq" aria-label="same as">=</span>{/if}
                    <a href={q.href}>{q.label}<small>{q.marks}m</small></a>
                  {/each}
                </p>
              {/each}
            </li>
          {/each}
        </ul>
        {#if shownRepeats.length > repLimit}
          <div class="if-load-more">
            <button type="button" class="btn" onclick={() => (repLimit += REP_STEP)}>Show more ({shownRepeats.length - repLimit} left)</button>
          </div>
        {/if}
      {/if}
    {/if}
  {/if}
</div>

<style>
  .ins-flat { --h: var(--hue, var(--accent)); }
  .if-tabs { margin-bottom: 16px; }
  .if-cards { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; margin-bottom: 16px; }
  .if-card { padding: 16px; border-radius: var(--r-lg); display: flex; flex-direction: column; gap: 12px; }
  .if-ch { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
  .if-ch h3 { margin: 0; font-size: 16px; line-height: 1.25; }
  .if-ch p { margin: 3px 0 0; font-size: 12.5px; color: var(--muted); }
  .if-ch > span { font: 600 11px/1.2 var(--f-mono); color: var(--muted); }
  .if-n { flex: none; padding: 4px 8px; border-radius: 999px; background: color-mix(in srgb, var(--h) 13%, transparent); color: var(--h); font: 700 11.5px/1 var(--f-mono); }
  /* minmax(0, 1fr), here and in the lists below: a plain grid column grows to its longest line and spills out of the card */
  .if-mini { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; }
  .if-mini a { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 6px 8px; border-radius: var(--r-md);
    color: var(--ink); text-decoration: none; font-size: 13.5px; transition: background-color .15s; }
  .if-mini a:hover { background: var(--card-hover); }
  .if-ml { min-width: 0; line-height: 1.35; overflow-wrap: anywhere; }
  .if-mv { flex: none; font: 600 11.5px/1 var(--f-mono); color: var(--muted); font-variant-numeric: tabular-nums; }
  .if-more { align-self: flex-start; margin-top: auto; padding: 4px 0; border: 0; background: none; color: var(--hue-ink, var(--h)); font: 600 13px/1 var(--f-body); cursor: pointer; }
  .if-more:hover { text-decoration: underline; }
  .if-empty { margin: 0; font-size: 13px; color: var(--muted); }

  .if-makeup { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
  .if-mk { padding: 16px; border-radius: var(--r-lg); display: grid; gap: 14px; align-content: start; }
  .if-bars { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .if-bars li { display: grid; grid-template-columns: minmax(0, 1fr); gap: 5px; }
  .if-bh { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; font-size: 13.5px; }
  .if-bn { font-weight: 600; min-width: 0; }
  .if-bv { flex: none; font: 500 12px/1 var(--f-mono); color: var(--muted); font-variant-numeric: tabular-nums; }
  .if-bv b { color: var(--ink); }
  .if-btrack { height: 7px; border-radius: 999px; background: var(--wash); overflow: hidden; }
  .if-bfill { height: 100%; border-radius: 999px; background: var(--h); }
  .if-spark { display: inline-flex; align-items: flex-end; gap: 2px; height: 14px; }
  .if-spark i { width: 4px; height: max(2px, calc(var(--sh) * 14px)); background: color-mix(in srgb, var(--h) 65%, transparent); border-radius: 2px 2px 0 0; }

  .if-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 14px; }
  .if-toolbar :global(.search) { flex: 1 1 200px; max-width: 280px; }
  .if-rcount { margin-left: auto; font: 600 12px/1 var(--f-mono); color: var(--muted); }

  .if-scroll { overflow-x: auto; border-radius: var(--r-lg); }
  .if-table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
  .if-table th, .if-table td { padding: 9px 12px; text-align: left; vertical-align: middle; border-top: 1px solid var(--hair); }
  .if-table thead th { border-top: 0; font: 600 11px/1.2 var(--f-mono); letter-spacing: .06em; text-transform: uppercase; color: var(--muted); white-space: nowrap; }
  .if-table thead button { background: none; border: 0; padding: 0; font: inherit; letter-spacing: inherit; text-transform: inherit; cursor: pointer; color: inherit; border-radius: 4px; }
  .if-table thead button[aria-pressed="true"] { color: var(--ink); text-decoration: underline; text-underline-offset: 3px; }
  .if-table tbody th { font-weight: 550; min-width: 220px; }
  .if-table tbody th a { color: inherit; text-decoration: none; }
  .if-table tbody th a:hover { color: var(--h); }
  .if-table .tp-id, .if-heat .tp-id { margin-right: 7px; }
  .if-table td { white-space: nowrap; }
  .if-table td small { color: var(--muted); }
  .if-table .num { text-align: right; font-variant-numeric: tabular-nums; }
  .if-none { text-align: center; color: var(--muted); padding: 22px; }
  .if-flag { display: inline-block; margin-left: 7px; padding: 2px 6px; border-radius: 6px; font: 600 10px/1.2 var(--f-mono); background: var(--wash); color: var(--muted); }
  .if-flag.staple { background: color-mix(in srgb, var(--h) 16%, transparent); color: var(--ink); }
  .if-flag.due { background: color-mix(in srgb, var(--amph) 20%, transparent); color: var(--ink); }
  .if-meter { display: inline-block; width: 64px; height: 7px; border-radius: 999px; vertical-align: middle; margin-right: 8px;
    background: linear-gradient(90deg, var(--h) calc(var(--v) * 100%), var(--wash) 0); }

  .if-mhead { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; margin-bottom: 10px; }
  .if-read { margin: 0; font-size: 13.5px; color: var(--muted); min-height: 1.4em; }
  .if-read b { color: var(--ink); }
  .if-legend { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; font: 600 11.5px/1 var(--f-mono); color: var(--muted); }
  .if-legend .key { display: inline-flex; gap: 5px; align-items: center; color: var(--ink); }
  .if-legend i { width: 13px; height: 13px; border-radius: 3px; display: inline-block; border: 1px solid var(--hair); }
  .if-heat { border-collapse: separate; border-spacing: 2px; font-size: 12px; padding: 8px; width: max-content; }
  .if-heat thead th { font: 600 10.5px/1.1 var(--f-mono); color: var(--muted); white-space: nowrap; text-align: center; padding: 2px; }
  .if-heat thead .yr { color: var(--ink); border-bottom: 1px solid var(--hair); }
  .if-heat thead .mo { min-width: 22px; }
  .if-heat tbody th { position: sticky; left: 0; z-index: 1; background: var(--card); text-align: left; font-weight: 550; white-space: nowrap;
    padding: 2px 10px 2px 4px; max-width: 260px; overflow: hidden; text-overflow: ellipsis; }
  .if-heat tbody th a { color: inherit; text-decoration: none; }
  .if-heat tbody th a[href]:hover { color: var(--h); }
  .if-heat .gh th { font: 600 11px/1.3 var(--f-mono); color: var(--muted); padding-top: 10px; max-width: none; }
  .if-heat td { width: 22px; height: 20px; padding: 0; border-radius: 4px; background: var(--wash); }
  .if-heat td a { display: block; width: 100%; height: 100%; border-radius: 4px; }
  .if-heat td:hover { box-shadow: 0 0 0 2px var(--ink); }
  .s1 { background: color-mix(in srgb, var(--h) 28%, var(--card)) !important; }
  .s2 { background: color-mix(in srgb, var(--h) 52%, var(--card)) !important; }
  .s3 { background: color-mix(in srgb, var(--h) 76%, var(--card)) !important; }
  .s4 { background: var(--h) !important; }
  .if-foot-note { margin: 10px 0 0; font-size: 12.5px; color: var(--muted); }

  .if-reps { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; }
  .if-rep { padding: 14px 16px; border-radius: var(--r-lg); display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .if-rh { display: flex; align-items: center; gap: 8px; font: 600 11px/1 var(--f-mono); color: var(--muted); }
  .if-rtag { padding: 3px 7px; border-radius: 6px; background: var(--wash); text-transform: uppercase; letter-spacing: .05em; }
  .if-ok { color: var(--good); }
  .if-rx { margin-left: auto; color: var(--h); font-size: 12px; }
  .if-rt { margin: 0; font-size: 14.5px; font-weight: 600; line-height: 1.4; }
  .if-rt.snip { font-weight: 450; font-style: italic; color: var(--muted); }
  .if-seen { margin: 0; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .if-seen a { display: inline-flex; gap: 6px; align-items: baseline; padding: 4px 10px; border-radius: 999px; font-size: 12.5px; font-weight: 600;
    color: var(--ink); text-decoration: none; background: color-mix(in srgb, var(--h) 11%, transparent); transition: background-color .15s; }
  .if-seen a:hover { background: color-mix(in srgb, var(--h) 22%, transparent); }
  .if-seen small { font: 600 10.5px/1 var(--f-mono); color: var(--muted); }
  .if-eq { font: 700 12px/1 var(--f-mono); color: var(--muted); }
  .if-load-more { margin-top: 14px; display: flex; justify-content: center; }

  @media (max-width: 960px) { .if-cards { grid-template-columns: minmax(0, 1fr); } .if-makeup { grid-template-columns: minmax(0, 1fr); } }
  :global(:root[data-booklet-docked]) .if-cards { grid-template-columns: minmax(0, 1fr); }
  :global(:root[data-booklet-docked]) .if-makeup { grid-template-columns: minmax(0, 1fr); }
  :global(:root[data-surface="phone"]) .if-toolbar :global(.search) { max-width: none; flex: 1 1 100%; }
  :global(:root[data-surface="phone"]) .if-rcount { margin-left: 0; }
</style>
