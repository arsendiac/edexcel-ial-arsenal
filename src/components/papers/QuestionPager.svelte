<script lang="ts">
  /* Moving between questions on the redesigned paper page, one question at a time (paperNav.svelte.ts).
     place="bottom": previous and next under the question. place="top": on phones and tablets, where there's no room
     for the question tree as a side window, a bar that sticks under the top bar, naming the open question and
     opening the tree as a dropdown (flat.css shows it only there). */
  import { qnav, step, shown } from '../../lib/papers/paperNav.svelte';

  let { place, marks, labels }: { place: 'top' | 'bottom'; marks: Record<number, number>; labels?: Record<number, string> } = $props();

  const name = (n: number) => labels?.[n] ?? `Question ${n}`;

  const list = $derived(shown());
  const i = $derived(list.indexOf(qnav.q));
  const prev = $derived(i > 0 ? list[i - 1] : undefined);
  const next = $derived(i >= 0 && i < list.length - 1 ? list[i + 1] : undefined);
  const plural = (m: number) => `${m} mark${m === 1 ? '' : 's'}`;
  // The dropdown hangs just under the question bar. Opening it first scrolls the bar up to where it sticks, so the
  // list has the rest of the screen to itself.
  function openTree(el: HTMLElement) {
    const bar = el.closest<HTMLElement>('.pq-top');
    if (bar && !qnav.exOpen) {
      const dy = bar.getBoundingClientRect().top - parseFloat(getComputedStyle(bar).top || '0');
      if (dy > 1) {
        const c = document.querySelector<HTMLElement>('.flat .canvas');
        if (c && getComputedStyle(c).overflowY === 'auto') c.scrollTop += dy; else scrollTo({ top: scrollY + dy, behavior: 'instant' as ScrollBehavior });
      }
      document.documentElement.style.setProperty('--ex-drop', `${Math.round(bar.getBoundingClientRect().bottom + 8)}px`);
    }
    qnav.exOpen = !qnav.exOpen;
  }
</script>

{#snippet arrow(dir: number)}
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={dir < 0 ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} /></svg>
{/snippet}

{#if place === 'top'}
  <div class="pq-top" data-ready={qnav.q > 0 && i >= 0 ? "true" : "false"}>
    <button type="button" class="pq-nb" disabled={prev === undefined} aria-label="Previous question" onclick={() => step(-1)}>{@render arrow(-1)}</button>
    <button type="button" class="pq-which" title="Choose question" aria-expanded={qnav.exOpen} aria-controls="pq-ex" onclick={(e) => openTree(e.currentTarget)}>
      {#if qnav.q}
        <b class="pq-which-full">{name(qnav.q)}</b><small class="pq-which-full">{plural(marks[qnav.q] ?? 0)} · {i + 1} of {list.length}</small>
        <b class="pq-which-count">{i + 1} of {list.length}</b>
      {:else}<b>Questions</b>{/if}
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
