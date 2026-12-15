<script lang="ts" module>
  import type { Credit } from '../../lib/contribute';
  import type { RecallItem, Resource } from '../../lib/papers/registry';

  export interface ResourceView {
    id: string;
    title: string;
    href: string;
    type: Resource['type'];
    typeLabel: string;
    creator: string;
    points: string[];
    time?: string;
    start: number;
    why: string;
    by?: Credit;
    yt?: string;
    pdf?: { src: string; drive: boolean };
    site: string;
    recall: RecallItem[];
    recallAddUrl: string;
  }

  export interface ResourcePoint {
    id: string;
    short: string;
    /** full specification statement, shown on hover and matched by search */
    text: string;
    /** published past-paper parts tagged with this spec point */
    parts: number;
    /** true when at least one resource explicitly covers this point */
    covered: boolean;
    suggestUrl: string;
  }

  export interface ResourceGroup {
    id: string;
    title: string;
    points: ResourcePoint[];
  }

  export interface ResourceUnit {
    code: string;
    badge: string;
    title: string;
    practical?: boolean;
    suggestUrl: string;
    /** resource ids tagged with the unit code itself (whole-unit guides) */
    whole: string[];
    /** spec points in this unit explicitly covered by at least one resource */
    covered: number;
    totalPoints: number;
    /** distinct resources covering this unit or any of its spec points */
    count: number;
    /** distinct published part counts for multi-point buckets in this unit, keyed by point ids joined with '\0' */
    bucketParts: Record<string, number>;
    groups: ResourceGroup[];
  }
</script>

<script lang="ts">
  /* Redesigned Resources browser (/next/<subject>/resources/): community videos, lectures and notes, one unit at a
     time behind the shared .u-pill carousel, with instant cross-unit search over both resources and spec points.
     Resources tagged across several spec points in a topic (such as a full topic revision guide covering 1.1–1.12)
     are grouped and shown once instead of repeating the same card twelve times, while keeping one-click links to
     practise every covered spec point. */
  import { onMount, tick } from 'svelte';
  import SearchInput from '../ui/SearchInput.svelte';
  import ResourceCard from './ResourceCard.svelte';
  import { carousel } from '../../lib/ui/jumpCarousel';

  let {
    subject,
    units,
    resources,
    suggestUrl,
  }: {
    subject: string;
    units: ResourceUnit[];
    resources: ResourceView[];
    suggestUrl: string;
  } = $props();

  const TYPE_ORDER: Resource['type'][] = ['video', 'lecture', 'notes', 'examples', 'interactive', 'other'];

  let unit = $state('');
  let q = $state('');
  let kindFilter = $state<'all' | Resource['type']>('all');
  let gapsOpen = $state(false);

  let rail = $state<HTMLDivElement>();
  let searchEl = $state<HTMLInputElement>();

  const query = $derived(q.trim());
  const defaultUnit = $derived(units.find((u) => u.count > 0) ?? units[0]);
  const picked = $derived(units.find((u) => u.code === unit) ?? defaultUnit);
  const resById = $derived(new Map(resources.map((r) => [r.id, r])));

  const typeCounts = $derived.by(() => {
    const counts = new Map<Resource['type'], { type: Resource['type']; label: string; count: number }>();
    for (const r of resources) {
      const cur = counts.get(r.type);
      if (cur) cur.count++;
      else counts.set(r.type, { type: r.type, label: r.typeLabel, count: 1 });
    }
    return TYPE_ORDER.filter((t) => counts.has(t)).map((t) => counts.get(t)!);
  });

  const activeIds = $derived(
    new Set(resources.filter((r) => kindFilter === 'all' || r.type === kindFilter).map((r) => r.id)),
  );

  const arrows = (track: HTMLElement) => {
    const c = carousel(track, { list: '.car-list', arrow: '.car-arrow' });
    return () => c.destroy();
  };

  function centerPill() {
    const on = rail?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!rail || !on) return;
    if (on.offsetLeft < rail.scrollLeft + 24 || on.offsetLeft + on.offsetWidth > rail.scrollLeft + rail.clientWidth - 24) {
      rail.scrollLeft = Math.max(0, on.offsetLeft - (rail.clientWidth - on.offsetWidth) / 2);
    }
  }

  function scrollTarget(id: string) {
    const el = document.getElementById(id);
    if (!el) return;
    let cur: HTMLElement | null = el.parentElement;
    while (cur) {
      if (cur instanceof HTMLDetailsElement && !cur.open) cur.open = true;
      cur = cur.parentElement;
    }
    const reduced =
      document.documentElement.getAttribute('data-motion') === 'reduced' ||
      matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
  }

  function applyHash() {
    let raw = '';
    try {
      raw = decodeURIComponent(location.hash.slice(1)).trim();
    } catch {
      raw = '';
    }
    if (!raw) return;

    if (units.some((u) => u.code === raw)) {
      unit = raw;
      q = '';
      gapsOpen = false;
      tick().then(centerPill);
      return;
    }

    if (raw.startsWith('p-')) {
      const pid = raw.slice(2);
      for (const u of units) {
        const pt = u.groups.flatMap((g) => g.points).find((p) => p.id === pid);
        if (pt) {
          unit = u.code;
          q = '';
          kindFilter = 'all';
          if (!pt.covered) gapsOpen = true;
          tick().then(() => {
            centerPill();
            scrollTarget(`p-${pid}`);
          });
          return;
        }
      }
    }

    const rid = raw.startsWith('r-') ? raw.slice(2) : raw;
    const res = resources.find((r) => r.id === rid);
    if (res) {
      const owner = units.find(
        (u) =>
          res.points.includes(u.code) ||
          u.groups.some((g) => g.points.some((p) => res.points.includes(p.id))),
      );
      if (owner) {
        unit = owner.code;
        q = '';
        kindFilter = 'all';
        tick().then(() => {
          centerPill();
          scrollTarget(`r-${rid}`);
        });
      }
    }
  }

  onMount(() => {
    applyHash();
    tick().then(centerPill);
    addEventListener('hashchange', applyHash);
    return () => removeEventListener('hashchange', applyHash);
  });

  function pick(code: string) {
    unit = code;
    q = '';
    gapsOpen = false;
    history.replaceState(history.state, '', `#${code}`);
  }

  function clearSearch() {
    q = '';
    searchEl?.focus();
  }

  const topicHref = (id: string) => `/next/${subject}/topics/${encodeURIComponent(id)}/`;

  /* Uses en-dash range notation (1.1–1.12) ONLY when the covered points form a contiguous slice of the group;
     non-contiguous sets list the actual spec-point IDs so intervening uncovered points are never implied. */
  function rangeLabel(pts: ResourcePoint[], allInGroup: ResourcePoint[]): string {
    if (pts.length === 1) return pts[0].id;
    const i0 = allInGroup.findIndex((p) => p.id === pts[0].id);
    const contiguous = i0 >= 0 && pts.every((p, k) => allInGroup[i0 + k]?.id === p.id);
    if (contiguous) return `${pts[0].id}–${pts[pts.length - 1].id}`;
    if (pts.length <= 4) return pts.map((p) => p.id).join(', ');
    return `${pts.slice(0, 3).map((p) => p.id).join(', ')} +${pts.length - 3}`;
  }

  /* ---- active unit breakdown (deduplicated per topic group) ---- */
  interface PlacedCard {
    res: ResourceView;
    anchor: boolean;
  }

  interface PointBucket {
    key: string;
    points: ResourcePoint[];
    anchorSet: Set<string>;
    range: string;
    allOfGroup: boolean;
    totalParts: number;
    ownItems: PlacedCard[];
    wholeRefs: ResourceView[];
  }

  interface CoveredGroupView {
    id: string;
    title: string;
    coveredCount: number;
    totalCount: number;
    buckets: PointBucket[];
  }

  const unitView = $derived.by(() => {
    const u = picked;
    if (!u) return null;

    // Track emitted r-<id> and p-<id> fragment targets across the active unit so every HTML id is strictly unique.
    const resAnchored = new Set<string>();
    const whole: PlacedCard[] = u.whole
      .map((id) => resById.get(id))
      .filter((r): r is ResourceView => !!r && activeIds.has(r.id))
      .map((res) => {
        const anchor = !resAnchored.has(res.id);
        resAnchored.add(res.id);
        return { res, anchor };
      });
    const wholeActiveIds = new Set(whole.map((w) => w.res.id));

    const unitPointIds = new Set(u.groups.flatMap((g) => g.points.map((p) => p.id)));
    // Include resources even if they also carry the unit code, so any explicitly tagged spec points retain their
    // #p-<id> fragment targets and practice/suggest controls (linking back to the Whole unit card rather than
    // duplicating the full embed).
    const pointRes = resources.filter(
      (r) => activeIds.has(r.id) && r.points.some((id) => unitPointIds.has(id)),
    );

    const anchored = new Set<string>();
    const coveredGroups: CoveredGroupView[] = [];
    const gapGroups: { id: string; title: string; points: ResourcePoint[] }[] = [];

    // Reserve anchors for single-point buckets first so #p-<id> prefers the dedicated point header when both exist.
    const singleTargets = new Set<string>();
    for (const g of u.groups) {
      for (const r of pointRes) {
        const pts = g.points.filter((p) => r.points.includes(p.id));
        if (pts.length === 1) singleTargets.add(pts[0].id);
      }
    }

    for (const g of u.groups) {
      const map = new Map<string, { points: ResourcePoint[]; firstIdx: number; items: ResourceView[] }>();
      for (const r of pointRes) {
        const pts = g.points.filter((p) => r.points.includes(p.id));
        if (!pts.length) continue;
        const key = pts.map((p) => p.id).join('\0');
        const hit = map.get(key);
        if (hit) {
          hit.items.push(r);
        } else {
          const firstIdx = g.points.findIndex((p) => p.id === pts[0].id);
          map.set(key, { points: pts, firstIdx, items: [r] });
        }
      }

      if (map.size > 0) {
        const sorted = [...map.entries()].sort(
          (a, b) => a[1].firstIdx - b[1].firstIdx || b[1].points.length - a[1].points.length,
        );
        const coveredInGroup = new Set<string>();
        const buckets: PointBucket[] = sorted.map(([key, b]) => {
          for (const p of b.points) coveredInGroup.add(p.id);
          const anchorSet = new Set<string>();
          if (b.points.length === 1) {
            const id = b.points[0].id;
            if (!anchored.has(id)) {
              anchored.add(id);
              anchorSet.add(id);
            }
          } else {
            for (const p of b.points) {
              if (!singleTargets.has(p.id) && !anchored.has(p.id)) {
                anchored.add(p.id);
                anchorSet.add(p.id);
              }
            }
          }
          const ownItems: PlacedCard[] = [];
          const wholeRefs: ResourceView[] = [];
          for (const item of b.items) {
            if (wholeActiveIds.has(item.id)) {
              wholeRefs.push(item);
            } else {
              const anchor = !resAnchored.has(item.id);
              resAnchored.add(item.id);
              ownItems.push({ res: item, anchor });
            }
          }
          const totalParts =
            b.points.length === 1
              ? b.points[0].parts
              : (u.bucketParts[key] ?? b.points.reduce((n, p) => n + p.parts, 0));
          return {
            key,
            points: b.points,
            anchorSet,
            range: rangeLabel(b.points, g.points),
            allOfGroup: b.points.length === g.points.length,
            totalParts,
            ownItems,
            wholeRefs,
          };
        });
        coveredGroups.push({
          id: g.id,
          title: g.title,
          coveredCount: coveredInGroup.size,
          totalCount: g.points.length,
          buckets,
        });
      }

      const gaps = g.points.filter((p) => !p.covered);
      if (gaps.length > 0) gapGroups.push({ id: g.id, title: g.title, points: gaps });
    }

    const gapCount = gapGroups.reduce((n, g) => n + g.points.length, 0);
    const activeCount = new Set([...whole.map((w) => w.res.id), ...pointRes.map((r) => r.id)]).size;
    return { whole, coveredGroups, gapGroups, gapCount, activeCount };
  });

  /* ---- cross-unit search (matches both resources and uncovered spec points) ---- */
  const searchResults = $derived.by(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return null;

    const matchedResources: {
      res: ResourceView;
      unitCodes: string[];
      hitPoints: ResourcePoint[];
    }[] = [];

    for (const r of resources) {
      if (!activeIds.has(r.id)) continue;
      const rUnits: ResourceUnit[] = [];
      const rPoints: ResourcePoint[] = [];
      const seenPts = new Set<string>();
      for (const u of units) {
        let touches = r.points.includes(u.code);
        for (const g of u.groups) {
          for (const p of g.points) {
            if (r.points.includes(p.id)) {
              touches = true;
              if (!seenPts.has(p.id)) {
                seenPts.add(p.id);
                rPoints.push(p);
              }
            }
          }
        }
        if (touches) rUnits.push(u);
      }

      const hay = [
        r.title,
        r.creator,
        r.typeLabel,
        r.why,
        r.site,
        ...rUnits.map((u) => `${u.code} ${u.title}`),
        ...rPoints.map((p) => `${p.id} ${p.short} ${p.text}`),
      ]
        .join(' ')
        .toLowerCase();

      if (words.every((w) => hay.includes(w))) {
        const hitPoints = rPoints.filter((p) => {
          const ph = `${p.id} ${p.short} ${p.text}`.toLowerCase();
          return words.some((w) => ph.includes(w));
        });
        matchedResources.push({
          res: r,
          unitCodes: rUnits.map((u) => u.code),
          hitPoints: hitPoints.slice(0, 6),
        });
      }
    }

    const gapUnits: { unit: ResourceUnit; points: ResourcePoint[] }[] = [];
    for (const u of units) {
      const pts: ResourcePoint[] = [];
      for (const g of u.groups) {
        const prefix = `${u.code} ${u.title} ${g.id} ${g.title} `;
        for (const p of g.points) {
          if (p.covered) continue;
          const hay = `${prefix}${p.id} ${p.short} ${p.text}`.toLowerCase();
          if (words.every((w) => hay.includes(w))) pts.push(p);
        }
      }
      if (pts.length) gapUnits.push({ unit: u, points: pts });
    }
    const gapTotal = gapUnits.reduce((n, m) => n + m.points.length, 0);

    return { matchedResources, gapUnits, gapTotal };
  });

  function unitSummary(u: ResourceUnit): string {
    if (!u.count) return `0 resources · ${u.totalPoints} spec points`;
    const parts: string[] = [];
    if (u.whole.length) parts.push(`${u.whole.length} whole-unit ${u.whole.length === 1 ? 'guide' : 'guides'}`);
    const own = u.count - u.whole.length;
    if (own > 0) parts.push(`${own} topic ${own === 1 ? 'resource' : 'resources'}`);
    parts.push(`${u.covered} of ${u.totalPoints} spec points`);
    return parts.join(' · ');
  }
</script>

{#snippet arrow(dir: number)}
  <button type="button" class="car-arrow" data-dir={dir} aria-label={dir < 0 ? 'Earlier units' : 'Later units'} tabindex="-1">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={dir < 0 ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} /></svg>
  </button>
{/snippet}

{#snippet practiceRow(p: ResourcePoint)}
  {#if p.parts > 0}
    <a class="tp-row" href={topicHref(p.id)} title={p.text}>
      <span class="tp-id">{p.id}</span>
      <span class="tp-short">{p.short}</span>
      <span class="tp-n">{p.parts}<span class="sr-only"> {p.parts === 1 ? 'part' : 'parts'}</span></span>
    </a>
  {:else}
    <span class="tp-row none" title={p.text}>
      <span class="tp-id">{p.id}</span>
      <span class="tp-short">{p.short}</span>
      <span class="tp-n">0<span class="sr-only"> parts</span></span>
    </span>
  {/if}
{/snippet}

{#snippet gapRow(p: ResourcePoint, withAnchor = false)}
  <div class="res-gap-row" id={withAnchor ? `p-${p.id}` : undefined}>
    <span class="tp-id">{p.id}</span>
    {#if p.parts > 0}
      <a class="res-gap-topic" href={topicHref(p.id)} title={`${p.text} — practise ${p.parts} ${p.parts === 1 ? 'part' : 'parts'}`}>
        <span>{p.short}</span>
        <small>{p.parts}<span class="sr-only"> {p.parts === 1 ? 'part' : 'parts'}</span></small>
      </a>
    {:else}
      <span class="res-gap-topic plain" title={p.text}>{p.short}</span>
    {/if}
    <a class="res-sug-pill" href={p.suggestUrl} target="_blank" rel="noopener" title={`Suggest a resource for ${p.id} ${p.short}`}>
      Suggest <span aria-hidden="true">↗</span>
    </a>
  </div>
{/snippet}

<div class="tp-bar res-bar">
  <SearchInput
    bind:value={q}
    bind:input={searchEl}
    placeholder="Find a resource, topic, creator or code…"
    label="Find a resource or spec point across all units"
  />
  {#if typeCounts.length >= 2}
    <div class="res-types" role="group" aria-label="Filter by resource type">
      <button type="button" class="fchip" class:on={kindFilter === 'all'} aria-pressed={kindFilter === 'all'} onclick={() => (kindFilter = 'all')}>
        All
      </button>
      {#each typeCounts as t (t.type)}
        <button
          type="button"
          class="fchip"
          class:on={kindFilter === t.type}
          aria-pressed={kindFilter === t.type}
          onclick={() => (kindFilter = kindFilter === t.type ? 'all' : t.type)}
        >
          {t.label} <small>{t.count}</small>
        </button>
      {/each}
    </div>
  {/if}
  <a class="btn primary res-suggest-btn" href={suggestUrl} target="_blank" rel="noopener" title="Know a clear video, lecture or set of notes? Suggest it">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
    Suggest a resource
  </a>
</div>

<div class="car-track unit-track" {@attach arrows}>
  {@render arrow(-1)}
  <div class="unit-rail car-list" role="group" aria-label="Pick a unit" bind:this={rail}>
    {#each units as u (u.code)}
      {@const named = u.badge.length > 1}
      <button
        type="button"
        class="u-pill"
        class:named
        class:empty={u.count === 0}
        aria-pressed={!query && picked?.code === u.code}
        title={`${u.code}: ${u.title}`}
        onclick={() => pick(u.code)}
      >
        {#if named}{u.badge}<span class="sr-only"> ({u.code})</span>{:else}<span class="u-b">{u.badge}</span>{u.code}{/if}
        <span class="u-n">{u.count}<span class="sr-only"> {u.count === 1 ? 'resource' : 'resources'}</span></span>
      </button>
    {/each}
  </div>
  {@render arrow(1)}
</div>

{#if query && searchResults}
  <div class="tp-match-bar" role="status" aria-live="polite">
    <span>
      {#if searchResults.matchedResources.length > 0 && searchResults.gapTotal > 0}
        {searchResults.matchedResources.length} {searchResults.matchedResources.length === 1 ? 'resource' : 'resources'} · {searchResults.gapTotal} uncovered {searchResults.gapTotal === 1 ? 'spec point' : 'spec points'} matching “{query}”
      {:else if searchResults.matchedResources.length > 0}
        {searchResults.matchedResources.length} {searchResults.matchedResources.length === 1 ? 'resource' : 'resources'} matching “{query}”
      {:else if searchResults.gapTotal > 0}
        No resource yet for “{query}” · {searchResults.gapTotal} matching {searchResults.gapTotal === 1 ? 'spec point' : 'spec points'}
      {:else}
        0 matches for “{query}”
      {/if}
    </span>
    <button type="button" class="tp-clear" onclick={clearSearch}>Clear</button>
  </div>

  {#if searchResults.matchedResources.length > 0}
    <section class="tp-group" aria-label="Matching resources">
      <header class="tp-gh">
        <span class="tp-gid">{searchResults.matchedResources.length}</span>
        <h2>Matching {searchResults.matchedResources.length === 1 ? 'resource' : 'resources'}</h2>
      </header>
      <ul class="res-cards">
        {#each searchResults.matchedResources as m (m.res.id)}
          <ResourceCard r={m.res} {subject} unitBadges={m.unitCodes} hitPoints={m.hitPoints} />
        {/each}
      </ul>
    </section>
  {/if}

  {#if searchResults.gapUnits.length > 0}
    <div class="tp-groups" class:res-mt={searchResults.matchedResources.length > 0}>
      {#each searchResults.gapUnits as m, i (m.unit.code)}
        <section class="tp-group" style={`--i:${i}`} aria-label={`${m.unit.code}: ${m.unit.title}`}>
          <header class="tp-gh">
            <span class="tp-gid">{m.unit.code}</span>
            <h2>{m.unit.title}</h2>
            <span class="res-gh-note">No resource yet — practise or suggest one</span>
          </header>
          <ul class="tp-list">
            {#each m.points as p (p.id)}<li>{@render gapRow(p)}</li>{/each}
          </ul>
        </section>
      {/each}
    </div>
  {/if}

  {#if searchResults.matchedResources.length === 0 && searchResults.gapUnits.length === 0}
    <div class="panel empty-state">
      <h2>Nothing matches “{query}”</h2>
      <p>Try another keyword, spec code or creator name, or clear the search to browse by unit.</p>
    </div>
  {/if}
{:else if picked && unitView}
  {#key picked.code}
    <div class="u-detail">
      <div>
        <span class="u-code">{picked.code}{#if picked.practical}<em>Practical</em>{/if}</span>
        <h2 id="res-unit">{picked.title}</h2>
      </div>
      <div class="pp-meta">
        <span>{unitSummary(picked)}</span>
        {#if picked.count > 0 && unitView.whole.length === 0}
          <a class="res-gh-action" href={picked.suggestUrl} target="_blank" rel="noopener">+ Suggest for {picked.code}</a>
        {/if}
      </div>
    </div>

    {#if picked.count === 0}
      <div class="panel empty-state res-empty-unit">
        <h3>No resources for {picked.code} yet</h3>
        <p>
          Videos, lectures and notes come from students and are checked against the specification before they appear.
          Suggest a whole-unit guide, or pick any spec point below.
        </p>
        <div class="res-empty-acts">
          <a class="btn primary" href={picked.suggestUrl} target="_blank" rel="noopener">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            Suggest a {picked.code} guide
          </a>
          <a class="btn" href={`/next/${subject}/topics/#${picked.code}`}>
            Practise {picked.code} by topic <span aria-hidden="true">→</span>
          </a>
        </div>
      </div>

      {#if unitView.gapGroups.length > 0}
        <div class="tp-groups" aria-labelledby="res-unit">
          {#each unitView.gapGroups as g, i (g.id)}
            <section class="tp-group" style={`--i:${i}`}>
              <header class="tp-gh">
                <span class="tp-gid">{g.id}</span>
                <h3>{g.title}</h3>
              </header>
              <ul class="tp-list">
                {#each g.points as p (p.id)}<li>{@render gapRow(p, true)}</li>{/each}
              </ul>
            </section>
          {/each}
        </div>
      {/if}
    {:else if unitView.activeCount === 0}
      <div class="panel empty-state res-empty-unit">
        <h3>No {typeCounts.find((t) => t.type === kindFilter)?.label.toLowerCase() ?? 'matching'} resources in {picked.code}</h3>
        <p>{picked.code} has resources of other types.</p>
        <div class="res-empty-acts">
          <button type="button" class="btn" onclick={() => (kindFilter = 'all')}>Show all types</button>
        </div>
      </div>
    {:else}
      <div class="tp-groups" aria-labelledby="res-unit">
        {#if unitView.whole.length > 0}
          <section class="tp-group" style="--i:0">
            <header class="tp-gh">
              <span class="tp-gid">{picked.code}</span>
              <h3>Whole unit</h3>
              <a class="res-gh-action" href={picked.suggestUrl} target="_blank" rel="noopener">
                + Suggest for {picked.code}
              </a>
            </header>
            <ul class="res-cards">
              {#each unitView.whole as w (w.res.id)}
                <ResourceCard r={w.res} {subject} anchor={w.anchor} />
              {/each}
            </ul>
          </section>
        {/if}

        {#each unitView.coveredGroups as g, i (g.id)}
          {@const wholeTopicOnly = g.buckets.length === 1 && g.buckets[0].allOfGroup && g.buckets[0].points.length > 1}
          <section class="tp-group" style={`--i:${i + (unitView.whole.length ? 1 : 0)}`}>
            <header class="tp-gh">
              <span class="tp-gid">{g.id}</span>
              <h3>{g.title}</h3>
              <span class="res-gh-note">
                {#if wholeTopicOnly}
                  {g.buckets[0].range} · all {g.totalCount} points
                {:else}
                  {g.coveredCount} of {g.totalCount} {g.totalCount === 1 ? 'point' : 'points'}
                {/if}
              </span>
            </header>

            <div class="res-buckets">
              {#each g.buckets as b (b.key)}
                {#if b.points.length === 1}
                  {@const p = b.points[0]}
                  <div class="res-bucket" id={b.anchorSet.has(p.id) ? `p-${p.id}` : undefined}>
                    <div class="res-bhead">
                      <span class="tp-id">{p.id}</span>
                      <h4 title={p.text}>{p.short}</h4>
                      <div class="res-bacts">
                        {#if p.parts > 0}
                          <a class="res-prac-link" href={topicHref(p.id)}>
                            Practise {p.parts} {p.parts === 1 ? 'part' : 'parts'} <span aria-hidden="true">→</span>
                          </a>
                        {/if}
                        <a class="res-sug-pill" href={p.suggestUrl} target="_blank" rel="noopener" title={`Suggest another resource for ${p.id}`}>
                          + Suggest
                        </a>
                      </div>
                    </div>
                    {#if b.ownItems.length > 0}
                      <ul class="res-cards">
                        {#each b.ownItems as item (item.res.id)}<ResourceCard r={item.res} {subject} anchor={item.anchor} />{/each}
                      </ul>
                    {/if}
                    {#if b.wholeRefs.length > 0}
                      <p class="res-whole-ref">
                        Covered in Whole unit:
                        {#each b.wholeRefs as wr, wi (wr.id)}{wi > 0 ? ', ' : ' '}<a href={`#r-${wr.id}`} onclick={(e) => { e.preventDefault(); scrollTarget(`r-${wr.id}`); }}>{wr.title} ↑</a>{/each}
                      </p>
                    {/if}
                  </div>
                {:else}
                  <div class="res-bucket multi">
                    {#if !wholeTopicOnly}
                      <div class="res-bhead">
                        <span class="res-range">{b.range}</span>
                        <h4>{b.allOfGroup ? `Covers all ${b.points.length} spec points in this topic` : `Covers ${b.points.length} spec points`}</h4>
                      </div>
                    {/if}
                    {#if b.ownItems.length > 0}
                      <ul class="res-cards">
                        {#each b.ownItems as item (item.res.id)}<ResourceCard r={item.res} {subject} anchor={item.anchor} />{/each}
                      </ul>
                    {/if}
                    {#if b.wholeRefs.length > 0}
                      <p class="res-whole-ref">
                        Covered in Whole unit:
                        {#each b.wholeRefs as wr, wi (wr.id)}{wi > 0 ? ', ' : ' '}<a href={`#r-${wr.id}`} onclick={(e) => { e.preventDefault(); scrollTarget(`r-${wr.id}`); }}>{wr.title} ↑</a>{/each}
                      </p>
                    {/if}
                    {#if b.points.length <= 4}
                      <div class="res-pt-chips" aria-label="Covered spec points">
                        {#each b.points as p (p.id)}
                          {@const pid = b.anchorSet.has(p.id) ? `p-${p.id}` : undefined}
                          {#if p.parts > 0}
                            <a class="res-pt-chip" id={pid} href={topicHref(p.id)} title={p.text}>
                              <span class="tp-id">{p.id}</span><span>{p.short}</span><span class="tp-n">{p.parts}</span>
                            </a>
                          {:else}
                            <span class="res-pt-chip none" id={pid} title={p.text}>
                              <span class="tp-id">{p.id}</span><span>{p.short}</span>
                            </span>
                          {/if}
                        {/each}
                      </div>
                    {:else}
                      <details class="res-pts-drawer">
                        <summary>
                          <span>Practise any of these {b.points.length} spec points</span>
                          {#if b.totalParts > 0}<span class="tp-n">{b.totalParts} {b.totalParts === 1 ? 'part' : 'parts'}</span>{/if}
                        </summary>
                        <ul class="tp-list">
                          {#each b.points as p (p.id)}
                            <li id={b.anchorSet.has(p.id) ? `p-${p.id}` : undefined}>{@render practiceRow(p)}</li>
                          {/each}
                        </ul>
                      </details>
                    {/if}
                  </div>
                {/if}
              {/each}
            </div>
          </section>
        {/each}
      </div>

      {#if unitView.gapCount > 0}
        <details class="res-gaps-box" bind:open={gapsOpen}>
          <summary>
            <span class="res-gaps-title">Spec points without a resource yet</span>
            <span class="tp-n">{unitView.gapCount}</span>
            <span class="res-gaps-sub">Pick one to suggest a video or notes, or practise its questions</span>
          </summary>
          <div class="tp-groups res-gaps-groups">
            {#each unitView.gapGroups as g (g.id)}
              <section class="tp-group">
                <header class="tp-gh">
                  <span class="tp-gid">{g.id}</span>
                  <h3>{g.title}</h3>
                </header>
                <ul class="tp-list">
                  {#each g.points as p (p.id)}<li>{@render gapRow(p, true)}</li>{/each}
                </ul>
              </section>
            {/each}
          </div>
        </details>
      {/if}
    {/if}
  {/key}
{/if}
