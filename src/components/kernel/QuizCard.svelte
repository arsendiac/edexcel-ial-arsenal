<script lang="ts">
  /* A quiz inside a Kernel chat: one real multiple-choice question at a time, marked with the key from Pearson's mark
     scheme. The site does all of it (lib/kernel/quiz.ts); Kernel is only asked for a hint or an explanation. */
  import { kernel, answerQuiz, turnQuiz, askQuiz } from '../../lib/kernel/store.svelte';
  import { cropSrc, quizScore, LETTERS, type Quiz } from '../../lib/kernel/quiz';
  import { getLayout, mapHrefToLayout } from '../../lib/layoutChoice';

  let { quiz, ready, again }: { quiz: Quiz; ready: boolean; again: () => void } = $props();
  const x = $derived(quiz.items[quiz.at]);
  const score = $derived(quizScore(quiz));
  const over = $derived(score.done === quiz.items.length);
  const next = $derived(quiz.items.findIndex((i, k) => k > quiz.at && !i.pick));
  let options = $state<HTMLElement>();
  function go(at: number) { turnQuiz(quiz, at); options?.querySelector('button')?.focus(); }
</script>

<section class="kx-quiz" aria-label={`Quiz on ${quiz.unit}`}>
  <header>
    <b>{quiz.unit}{quiz.topic ? ` · ${quiz.topic}` : ''}</b>
    <span role="status">{score.right} / {score.done} right</span>
  </header>
  <div class="kx-qdots" role="group" aria-label="Questions">
    {#each quiz.items as it, i (i)}
      <button type="button" class:on={i === quiz.at} class:right={it.pick && it.pick === it.answer} class:wrong={it.pick && it.pick !== it.answer} aria-current={i === quiz.at ? 'step' : undefined}
        aria-label={`Question ${i + 1}${it.pick ? (it.pick === it.answer ? ', right' : ', wrong') : ', not answered'}`} onclick={() => go(i)}>{i + 1}</button>
    {/each}
  </div>
  {#key x.id}
    <div class="kx-qpaper">{#each x.qp as p (p)}<img src={cropSrc(p)} alt={`${x.source} question ${x.label}`} decoding="async" />{/each}</div>
  {/key}
  {#if x.note}<p class="kx-fine">{x.note}</p>{/if}
  <div class="kx-qopts" role="group" aria-label="Your answer" bind:this={options}>
    {#each LETTERS as l (l)}
      <button type="button" class:right={x.pick && l === x.answer} class:wrong={x.pick === l && l !== x.answer} aria-disabled={!!x.pick} aria-pressed={x.pick === l} onclick={() => answerQuiz(x, l)}>{l}</button>
    {/each}
  </div>
  {#if x.pick}
    <p class="kx-qres" role="status"><b class:bad={x.pick !== x.answer}>{x.pick === x.answer ? 'Right.' : `Not this time. It's ${x.answer}.`}</b> From Pearson's mark scheme.</p>
  {/if}
  <div class="kx-acts">
    {#if x.pick && next >= 0}<button type="button" class="btn sm primary" onclick={() => go(next)}>Next question</button>{/if}
    {#if over}<button type="button" class="btn sm primary" onclick={again}>New quiz</button>{/if}
    {#if ready}<button type="button" class="kx-re" disabled={kernel.busy} onclick={() => askQuiz(x)}>{x.pick ? 'Explain this' : 'Give me a hint'}</button>{/if}
    <a class="kx-fine" href={mapHrefToLayout(x.href, getLayout())}>{x.source} · {x.label}</a>
  </div>
  {#if over}<p class="kx-qend"><b>{score.right} out of {quiz.items.length}.</b> {score.right === quiz.items.length ? 'Every one right.' : 'Press a red number above to go back to one you missed.'}</p>{/if}
  <p class="kx-fine">Questions © Pearson Education Ltd. Papers shared by <a href="https://www.physicsandmathstutor.com/" target="_blank" rel="noopener">Physics &amp; Maths Tutor</a> and <a href="https://www.paperlords.org/ial" target="_blank" rel="noopener">PaperLords</a>.</p>
</section>
