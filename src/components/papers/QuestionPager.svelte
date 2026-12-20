<script lang="ts">
  /* Moving between questions on the redesigned paper page, one question at a time (paperNav.svelte.ts).
     place="bottom": previous and next under the question. place="top": on phones and tablets, where there's no room
     for the question tree as a side window, and on a desktop while that window is hidden, a bar that sticks under the
     top bar, naming the open question and opening the tree where it was last used (explorerDock.ts). */
  import { qnav, step, shown } from '../../lib/papers/paperNav.svelte';
  import { toggleExplorer } from '../../lib/papers/explorerDock';

  let { place, marks, labels }: { place: 'top' | 'bottom'; marks: Record<number, number>; labels?: Record<number, string> } = $props();

  const name = (n: number) => labels?.[n] ?? `Question ${n}`;

  const list = $derived(shown());
  const i = $derived(list.indexOf(qnav.q));
  const prev = $derived(i > 0 ? list[i - 1] : undefined);
  const next = $derived(i >= 0 && i < list.length - 1 ? list[i + 1] : undefined);
  const plural = (m: number) => `${m} mark${m === 1 ? '' : 's'}`;
</script>

{#snippet arrow(dir: number)}
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={dir < 0 ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} /></svg>
{/snippet}

{#if place === 'top'}
  <div class="pq-top">
    <button type="button" class="pq-nb" disabled={prev === undefined} aria-label="Previous question" onclick={() => step(-1)}>{@render arrow(-1)}</button>
    <button type="button" class="pq-which" aria-expanded={qnav.exOpen} aria-controls="pq-ex" onclick={() => (qnav.exOpen = toggleExplorer(qnav.exOpen))}>
      {#if qnav.q}<b>{name(qnav.q)}</b><small>{plural(marks[qnav.q] ?? 0)} · {i + 1} of {list.length}</small>{:else}<b>Questions</b>{/if}
      <svg class="pq-caret" class:up={qnav.exOpen} viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
    </button>
    <button type="button" class="pq-nb" disabled={next === undefined} aria-label="Next question" onclick={() => step(1)}>{@render arrow(1)}</button>
  </div>
{:else}
  <nav class="pq-pager" aria-label="Questions">
    {#if prev !== undefined}
      <button type="button" class="pq-pg prev" onclick={() => step(-1)}>{@render arrow(-1)}<span><small>Previous</small>{name(prev)}</span></button>
    {:else}<span></span>{/if}
    {#if next !== undefined}
      <button type="button" class="pq-pg next" onclick={() => step(1)}><span><small>Next</small>{name(next)}</span>{@render arrow(1)}</button>
    {/if}
  </nav>
{/if}
