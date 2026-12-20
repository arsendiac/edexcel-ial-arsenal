<script lang="ts" module>
  export interface TreePart { label: string; marks: number; kind: import('../../lib/papers/types').PartKind }
  export interface TreeQuestion { n: number; marks: number; ready: boolean; star: boolean; parts: TreePart[] }
</script>

<script lang="ts">
  /* The redesigned paper page's question browser: the paper as a file tree, like a code editor's explorer. Each
     question is a row; one with several parts opens into a sub-tree of its parts ((a), (b)(i)…), and picking a part
     opens its question scrolled to that part. Rows carry what a student wants at a glance: the marks, a star when it
     has been asked before, and, once they've used Solve, a dot for a part they've answered and their mark once
     marked (the same answers the marking bar counts, solve.svelte.ts).
     The open question lives in paperNav.svelte.ts, shared with the pager under the question. The type filter
     (TypeFilter.astro, above the tree) hides question cards; it says when it has, and the tree hides those rows too.
     Keys: up and down move between rows, right opens a question's parts, left closes them. */
  import { onMount } from 'svelte';
  import { qnav, openQuestion } from '../../lib/papers/paperNav.svelte';
  import { solve, answered, stale } from '../../lib/papers/solve.svelte';

  let { questions }: { questions: TreeQuestion[] } = $props();

  // questions whose parts are showing; the open one always is
  let opened = $state<number[]>([]);
  const isOpen = (q: TreeQuestion) => q.parts.length > 1 && (opened.includes(q.n) || qnav.q === q.n);
  function toggle(q: TreeQuestion, want?: boolean) {
    const now = showParts(q);
    const next = want ?? !now;
    if (next === now) return;
    if (next) { if (shut === q.n) shut = 0; if (!opened.includes(q.n)) opened = [...opened, q.n]; }
    else { opened = opened.filter((n) => n !== q.n); if (qnav.q === q.n) shut = q.n; }
  }
  // the open question can be folded too: remember that, until another question opens
  let shut = $state(0);
  const showParts = (q: TreeQuestion) => isOpen(q) && shut !== q.n;
  $effect(() => { if (qnav.q !== shut) shut = 0; });
  // phones and tablets: the tree's dropdown is open (for the stylesheet: <html data-ex-open>)
  $effect(() => { document.documentElement.toggleAttribute('data-ex-open', qnav.exOpen); });

  const sub = (label: string) => label.replace(/^\d+/, '') || label;

  // Solve progress for a part (its answer is kept under its label on a paper page), and summed for a question
  const partState = (p: TreePart) => {
    const a = solve.answers[p.label];
    if (a?.result && !stale(a)) return { done: true, got: a.result.got, max: a.result.max };
    return { done: answered(a, p.kind) };
  };
  const qState = (q: TreeQuestion) => {
    let got = 0, max = 0, n = 0, marked = 0;
    for (const p of q.parts) { const s = partState(p); if (s.done) n++; if (s.max !== undefined) { got += s.got!; max += s.max; marked++; } }
    return { any: n > 0, all: n === q.parts.length, marked: marked === q.parts.length && marked > 0, got, max };
  };

  let tree = $state<HTMLElement>();
  function keys(e: KeyboardEvent) {
    const rows = [...(tree?.querySelectorAll<HTMLButtonElement>('button.qt-row') ?? [])].filter((b) => b.offsetParent);
    const i = rows.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const el = rows[i];
    const q = questions.find((x) => x.n === Number(el.dataset.q));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      rows[Math.min(rows.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
    } else if (q && !el.dataset.part && q.parts.length > 1 && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      toggle(q, e.key === 'ArrowRight');
    }
  }

  onMount(() => {
    qnav.order = questions.map((q) => q.n);
    const fromHash = (scroll: boolean) => {
      const m = /^#q(\d+)$/.exec(location.hash);
      let n = m ? Number(m[1]) : qnav.q || questions[0]?.n;
      if (n === undefined) return;
      if (!qnav.order.includes(n)) n = questions[0].n;
      // a link to a question the type filter hides opens the first one it shows instead (and says so in the hash)
      if (qnav.hidden.includes(n)) n = qnav.order.find((x) => !qnav.hidden.includes(x)) ?? n;
      // no #q in the link: leave the URL alone. Writing one while the page is still loading makes the browser jump to
      // that question, past the title, Solve and the paper's credit.
      openQuestion(n, undefined, { scroll, hash: !!m });
    };
    const onHash = () => fromHash(true);
    // the type filter has just hidden or shown question cards: hide their rows, and leave a question it hid
    const onFilter = () => {
      qnav.hidden = [...document.querySelectorAll<HTMLElement>('.pq-one .qcard[data-kinds]')].filter((c) => c.hidden).map((c) => Number(c.id.slice(1)));
      if (qnav.hidden.includes(qnav.q)) { const n = qnav.order.find((x) => !qnav.hidden.includes(x)); if (n !== undefined) openQuestion(n); }
    };
    // read the filter's choice first, so a linked question it hides isn't opened
    qnav.hidden = [...document.querySelectorAll<HTMLElement>('.pq-one .qcard[data-kinds]')].filter((c) => c.hidden).map((c) => Number(c.id.slice(1)));
    fromHash(false);
    addEventListener('hashchange', onHash);
    document.addEventListener('papers:filter', onFilter);
    return () => { removeEventListener('hashchange', onHash); document.removeEventListener('papers:filter', onFilter); };
  });
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<ul class="qt" bind:this={tree} onkeydown={keys} aria-label="Questions">
  {#each questions as q (q.n)}
    {@const st = qState(q)}
    <li hidden={qnav.hidden.includes(q.n) || undefined}>
      <button type="button" class="qt-row qt-q" class:on={qnav.q === q.n} class:pending={!q.ready} data-q={q.n}
        aria-current={qnav.q === q.n ? 'true' : undefined} aria-expanded={q.parts.length > 1 ? showParts(q) : undefined}
        onclick={() => { if (qnav.q === q.n && q.parts.length > 1) toggle(q); else { shut = 0; openQuestion(q.n); } }}>
        <span class="qt-tw" aria-hidden="true">{#if q.parts.length > 1}<svg viewBox="0 0 24 24" class:down={showParts(q)}><path d="M9 6l6 6-6 6" /></svg>{/if}</span>
        <span class="qt-name">Question {q.n}</span>
        {#if q.star}<span class="qt-star" title="Asked before">★<span class="sr-only"> asked before</span></span>{/if}
        {#if !q.ready}<span class="qt-note">checking</span>{/if}
        <span class="qt-end">
          {#if st.marked}<span class="qt-score" class:full={st.got === st.max}>{st.got}/{st.max}</span>
          {:else}{#if st.any}<i class="qt-dot" class:all={st.all} title={st.all ? 'Answered' : 'Partly answered'}><span class="sr-only">{st.all ? ' answered' : ' partly answered'}</span></i>{/if}<span class="qt-m">{q.marks}m</span>{/if}
        </span>
      </button>
      {#if showParts(q)}
        <ul class="qt-sub">
          {#each q.parts as p (p.label)}
            {@const ps = partState(p)}
            <li>
              <button type="button" class="qt-row qt-p" data-q={q.n} data-part={p.label} onclick={() => openQuestion(q.n, p.label)}>
                <span class="qt-name">{sub(p.label)}<span class="sr-only"> of question {q.n}</span></span>
                <span class="qt-end">
                  {#if ps.max !== undefined}<span class="qt-score" class:full={ps.got === ps.max}>{ps.got}/{ps.max}</span>
                  {:else}{#if ps.done}<i class="qt-dot all" title="Answered"><span class="sr-only"> answered</span></i>{/if}<span class="qt-m">{p.marks}m</span>{/if}
                </span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </li>
  {/each}
</ul>
