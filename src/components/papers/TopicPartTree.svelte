<script lang="ts" module>
  export interface TreeTopicPart {
    /** 1-based index matching #q1, #q2… on the topic page */
    n: number;
    /** short paper + part label, e.g. "Jun 2026 · 3(b)" */
    label: string;
    /** unit code if the part comes from another unit's paper */
    unit?: string;
    marks: number;
    hasMs: boolean;
  }
</script>

<script lang="ts">
  /* The redesigned topic page's part browser: every past-paper part on this spec point, newest first, in the same
     left-hand window as the paper page's question tree (flat.css .pq-ex). Shares paperNav.svelte.ts with
     QuestionPager so one part shows at a time, #q3 links work, the type filter hides matching rows, and phones get
     the sticky dropdown bar. Keys: up and down move between rows. */
  import { onMount } from 'svelte';
  import { qnav, openQuestion } from '../../lib/papers/paperNav.svelte';

  let { parts }: { parts: TreeTopicPart[] } = $props();

  // phones and tablets: the tree's dropdown is open (for the stylesheet: <html data-ex-open>);
  // if closing it hides the focused control inside the dropdown, return focus to the selector bar.
  let wasExOpen = false;
  $effect(() => {
    const open = qnav.exOpen;
    const restore = wasExOpen && !open && !document.documentElement.hasAttribute('data-explorer')
      && !!document.getElementById('pq-ex')?.contains(document.activeElement);
    wasExOpen = open;
    document.documentElement.toggleAttribute('data-ex-open', open);
    if (restore) document.querySelector<HTMLElement>('.pq-which')?.focus();
  });

  let tree = $state<HTMLElement>();
  function keys(e: KeyboardEvent) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = [...(tree?.querySelectorAll<HTMLButtonElement>('button.qt-row') ?? [])].filter((b) => b.offsetParent);
    const i = rows.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    rows[Math.min(rows.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  }

  onMount(() => {
    qnav.order = parts.map((p) => p.n);
    const fromHash = (scroll: boolean) => {
      const m = /^#q(\d+)$/.exec(location.hash);
      let n = m ? Number(m[1]) : qnav.q || parts[0]?.n;
      if (n === undefined) return;
      if (!qnav.order.includes(n)) n = parts[0].n;
      if (qnav.hidden.includes(n)) n = qnav.order.find((x) => !qnav.hidden.includes(x)) ?? n;
      // no #q in the link: leave the URL alone. Writing one while the page is still loading makes the browser jump to
      // that question, past the title, Solve and the paper's credit.
      openQuestion(n, undefined, { scroll, hash: !!m });
    };
    const onHash = () => fromHash(true);
    const onFilter = () => {
      qnav.hidden = [...document.querySelectorAll<HTMLElement>('.pq-one .qcard[data-kinds]')].filter((c) => c.hidden).map((c) => Number(c.id.slice(1)));
      if (qnav.hidden.includes(qnav.q)) { const n = qnav.order.find((x) => !qnav.hidden.includes(x)); if (n !== undefined) openQuestion(n); }
    };
    qnav.hidden = [...document.querySelectorAll<HTMLElement>('.pq-one .qcard[data-kinds]')].filter((c) => c.hidden).map((c) => Number(c.id.slice(1)));
    fromHash(false);
    addEventListener('hashchange', onHash);
    document.addEventListener('papers:filter', onFilter);
    return () => { removeEventListener('hashchange', onHash); document.removeEventListener('papers:filter', onFilter); };
  });
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<ul class="qt" bind:this={tree} onkeydown={keys} aria-label="Question parts">
  {#each parts as p (p.n)}
    <li hidden={qnav.hidden.includes(p.n) || undefined}>
      <button type="button" class="qt-row qt-tp" class:on={qnav.q === p.n} data-q={p.n}
        aria-current={qnav.q === p.n ? 'true' : undefined} onclick={() => openQuestion(p.n)}>
        <span class="qt-name">{p.label}</span>
        {#if p.unit}<span class="qt-note">{p.unit}</span>{/if}
        <span class="qt-end">
          {#if !p.hasMs}<i class="pp-dot" title="No mark scheme yet"><span class="sr-only"> (no mark scheme yet)</span></i>{/if}
          <span class="qt-m">{p.marks}m</span>
        </span>
      </button>
    </li>
  {/each}
</ul>
