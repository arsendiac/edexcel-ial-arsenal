<script lang="ts">
  /* One part's answer area on a past-paper page, shown while "Solve" is on: A–D for a multiple-choice part, otherwise
     a text box or the pen pad (InkPad), whichever the student picks, and photos of working done on paper (taken
     with the camera, picked, dropped or pasted in). "Check with Kernel" marks it against the mark
     scheme with the student's own AI; "Mark it myself" shows the mark scheme and takes their own score; an MCQ with
     a key checks itself. Answers and marks are kept in this browser (solve.svelte.ts). */
  import { carousel } from '../../lib/ui/jumpCarousel';
  import { onMount } from 'svelte';
  import type { PartKind } from '../../lib/papers/types';
  import type { McqWhy } from '../../lib/papers/registry';
  import type { KContext } from '../../lib/kernel/store.svelte';
  import type { BgCrop, Ink } from '../../lib/papers/ink';
  import {
    solve, parts, initSolve, edited, answerFor, save, setResult, answered, stale, inkPrefs, loadInkPrefs, rawInk,
    type AnswerMode, type Letter, type PartInfo,
  } from '../../lib/papers/solve.svelte';
  import { checkOrQueue, unqueue } from '../../lib/papers/marker';
  import InkPad from './InkPad.svelte';
  import AskElsewhere from '../kernel/AskElsewhere.svelte';
  import { askPrompt } from '../../lib/kernel/handoff';
  import { PHOTOS_MAX, photoToJpeg, turnPhoto } from '../../lib/papers/photo';
  import { hasMath, mathify, toTex } from '../../lib/papers/typedMath';
  import EquationEditor from './EquationEditor.svelte';
  import { explainUrl, isPaperId } from '../../lib/contribute';

  /* `id` is where the answer is kept (the label on a paper page; a mock passes paper and label) and `q` the question
     it belongs to, for marking a question's parts together. `topics` are the part's spec points with their pages,
     offered as "Learn it" links once a student has lost marks on it (each page has its videos, notes and questions). */
  let { paper, q, label, id = label, kind, marks, answer, why, ctx, over = [], order, topics = [] }: {
    paper: string; q: number | string; label: string; id?: string; kind: PartKind; marks: number; answer?: Letter;
    why?: McqWhy;
    ctx: KContext; over?: BgCrop[]; order: number; topics?: { id: string; short: string; href: string }[];
  } = $props();

  // svelte-ignore state_referenced_locally
  const info: PartInfo = { key: id, label, q: String(q), order, kind, marks, answer, ctx, over };
  const a = $derived(solve.answers[id]);
  const isMcq = $derived(kind === 'mcq');
  const startOver = $derived(kind === 'draw' && over.length > 0);

  let root: HTMLDivElement | undefined = $state();
  let coarse = $state(false);
  const mode = $derived<AnswerMode>(a?.mode ?? (kind === 'draw' || (kind === 'calc' && (coarse || inkPrefs.penSeen)) ? 'write' : 'type'));
  const overOn = $derived(a?.ink ? !!a.ink.over : startOver);
  const stage = $derived(solve.busy[id]);
  const busy = $derived(!!stage);
  const STAGE = { prep: 'Getting it ready', read: 'Kernel is reading', write: 'Writing feedback' } as const;
  /* seconds since marking started, so a slow model is visibly working rather than stuck */
  let secs = $state(0);
  $effect(() => {
    if (!busy) return;
    secs = 0;
    const t = setInterval(() => secs++, 1000);
    return () => clearInterval(t);
  });
  const err = $derived(solve.errors[id] ?? '');
  const res = $derived(a?.result);
  const old = $derived(stale(a));
  const has = $derived(answered(a, kind));
  const photos = $derived(a?.photos ?? []);
  const otherToo = $derived(!isMcq && !!a && (mode === 'type' ? !!a.ink?.strokes.length : !!a.text?.trim()));

  /* ---------- photos of working on paper ---------- */
  let picker: HTMLInputElement | undefined = $state();
  let photoErr = $state('');
  let photoBusy = $state(false);
  let bigPhoto = $state(-1);
  let dropping = $state(false);
  async function addPhotos(files: Iterable<File>) {
    photoErr = '';
    const list = [...files].filter((f) => f.type.startsWith('image/') || f.type === '');
    if (!list.length) return;
    const room = PHOTOS_MAX - photos.length;
    if (room <= 0) { photoErr = `Up to ${PHOTOS_MAX} photos per part.`; return; }
    photoBusy = true;
    try {
      const made: string[] = [];
      for (const f of list.slice(0, room)) made.push(await photoToJpeg(f));
      edited(id, (x) => { x.photos = [...(x.photos ?? []), ...made]; });
      if (list.length > room) photoErr = `Only the first ${room} added: up to ${PHOTOS_MAX} photos per part.`;
    } catch (e) { photoErr = (e as Error).message; }
    finally { photoBusy = false; if (picker) picker.value = ''; }
  }
  function dropPhoto(i: number) {
    if (!confirm('Remove this photo?')) return;
    bigPhoto = -1;
    edited(id, (x) => { x.photos = (x.photos ?? []).filter((_, k) => k !== i); });
  }
  async function turn(i: number) {
    const next = await turnPhoto(photos[i]);
    edited(id, (x) => { if (x.photos) x.photos[i] = next; });
  }
  function onDrop(e: DragEvent) {
    dropping = false;
    if (isMcq || !e.dataTransfer?.files.length) return;
    e.preventDefault();
    void addPhotos(e.dataTransfer.files);
  }
  function onDrag(e: DragEvent) {
    if (isMcq || !e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    dropping = e.type !== 'dragleave';
  }
  /* a screenshot or a copied picture pasted into the answer box */
  function onPaste(e: ClipboardEvent) {
    const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    e.preventDefault();
    void addPhotos(files);
  }

  let selfOpen = $state(false);
  let selfScore = $state(0);
  let ctl: AbortController | null = null;

  // switching between typing and writing changes how it's shown, not the answer: no new revision
  function setMode(m: AnswerMode) { answerFor(id).mode = m; save(); }
  function pickLetter(l: Letter) { edited(id, (x) => { x.pick = x.pick === l ? undefined : l; }); }
  function onText(e: Event) {
    const t = e.currentTarget as HTMLTextAreaElement;
    edited(id, (x) => { x.text = t.value; });
    fit(t);
  }
  function fit(t: HTMLTextAreaElement) { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; }
  function onInk(ink: Ink) { edited(id, (x) => { x.ink = rawInk(ink); }); }

  /* The symbol bar. Shapes (fraction, root, power…) go in as a skeleton with the cursor where the first thing is typed
     (¦ marks the spot); selected text goes inside the skeleton. Quick syntax where it exists, so the box stays
     readable; LaTeX between dollar signs for what quick syntax can't say (vectors, matrices, limits, chemistry).
     The preview shows each one set out. Maths papers get the shapes first, Chemistry the chemistry. */
  type Tool = { label: string; title: string; ins: string };
  const SHAPES: Tool[] = [
    { label: 'a⁄b', title: 'Fraction: (top)/(bottom)', ins: '(¦)/()' },
    { label: '√', title: 'Square root', ins: 'sqrt(¦)' },
    { label: 'xⁿ', title: 'Power', ins: '^(¦)' },
    { label: 'xₙ', title: 'Subscript', ins: '_(¦)' },
    { label: '∫ab', title: 'Integral with limits', ins: '$\\int_{¦}^{} \\, dx$' },
    { label: 'Σ', title: 'Sum with limits', ins: '$\\sum_{r=1}^{n} ¦$' },
    { label: '(x y)', title: 'Column vector', ins: '$\\begin{pmatrix} ¦ \\\\  \\end{pmatrix}$' },
    { label: '[2×2]', title: '2 × 2 matrix', ins: '$\\begin{pmatrix} ¦ &  \\\\  &  \\end{pmatrix}$' },
  ];
  const CHEM: Tool[] = [
    { label: 'H₂O', title: 'Formula or equation, set out properly: \\ce{2H2 + O2 -> 2H2O}, state symbols like (aq) work inside', ins: '\\ce{¦}' },
    { label: '⇌', title: 'Equilibrium arrow', ins: '⇌' },
  ];
  // on a phone the symbols are one row that scrolls sideways with arrows, like every pill row; wider screens wrap them
  const symCarousel = (track: HTMLElement) => { const c = carousel(track, { list: '.car-list', arrow: '.car-arrow' }); return () => c.destroy(); };
  const SYMBOLS = ['²', '³', '⁻¹', '×', '÷', '±', 'π', '°', 'Ω', 'μ', 'λ', 'θ', 'Δ', '→', '≈', '≤', '≥', '≠', '∝', '½']
    .map((s): Tool => ({ label: s, title: s, ins: s }));
  // a mock's q starts with the paper it came from
  const unit = $derived(isPaperId(paper) ? paper : String(q));
  const subject = $derived(/^W(MA|FM|ME|ST|DM)/.test(unit) ? 'maths' : /^WCH/.test(unit) ? 'chem' : 'other');
  const tools = $derived(subject === 'chem' ? [...CHEM, ...SYMBOLS, ...SHAPES] : [...SHAPES, ...(subject === 'maths' ? [] : CHEM), ...SYMBOLS]);
  let box: HTMLTextAreaElement | undefined = $state();
  function insert(ins: string) {
    if (!box) return;
    const [s, e] = [box.selectionStart ?? box.value.length, box.selectionEnd ?? box.value.length];
    const [before, after = ''] = ins.split('¦');
    const picked = box.value.slice(s, e);
    box.setRangeText(before + picked + after, s, e, 'end');
    // the cursor goes where the student types next: after what was selected, or into the empty slot
    const at = s + before.length + picked.length;
    box.setSelectionRange(at, at);
    box.focus();
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /* ---------- the equation panel (#42): a visual editor whose LaTeX goes into the text between dollar signs ---------- */
  let eqOpen = $state(false);
  let eqLatex = $state('');
  let eqEditing = $state(false);
  let eqSeq = $state(0);
  /** the stretch of the text the equation replaces: an equation being edited (dollars and all), the selection, or the cursor */
  let eqRange: [number, number] = [0, 0];
  let eqDisplay = false;
  const MATH_IN_TEXT = /\$\$([\s\S]+?)\$\$|\$([^$\n]+)\$/g;
  function openEquation() {
    if (!box) return;
    if (eqOpen) { eqOpen = false; return; }
    const v = box.value, s = box.selectionStart ?? v.length, e = box.selectionEnd ?? v.length;
    // the cursor inside an equation already in the text: edit that one
    for (const m of v.matchAll(MATH_IN_TEXT)) {
      const from = m.index, to = m.index + m[0].length;
      if (s > from && s < to) { showEquation((m[1] ?? m[2]).trim(), [from, to], m[1] !== undefined); return; }
    }
    // selected quick syntax ("sqrt(2)/2") starts the editor off with that maths
    showEquation(e > s ? toTex(v.slice(s, e)) : '', [s, e], false, e > s);
  }
  function showEquation(tex: string, range: [number, number], display: boolean, editing = true) {
    eqLatex = tex; eqRange = range; eqDisplay = display; eqEditing = editing && !!tex;
    eqSeq++; eqOpen = true;
  }
  function putEquation(tex: string) {
    eqOpen = false;
    if (!box) return;
    const [s, e] = eqRange;
    const v = box.value;
    // several rows (aligned working, a matrix written row by row) read better as a block of their own
    const block = eqDisplay || /\\begin\{(?:aligned|align|gathered)/.test(tex);
    const pad = (c: string | undefined) => (c && /\S/.test(c) ? ' ' : '');
    const ins = `${pad(v[s - 1])}${block ? `$$${tex}$$` : `$${tex}$`}${pad(v[e])}`;
    box.setRangeText(ins, s, e, 'end');
    box.focus();
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function closeEquation() { eqOpen = false; box?.focus(); }

  /* Tapping an equation in "How it reads" opens it in the editor, when it is one written between dollar signs in the
     text (KaTeX keeps each equation's LaTeX in its MathML annotation, so the two can be matched up). Equations the
     site worked out from quick syntax have no LaTeX in the text to edit, so they aren't offered. */
  function editableMath(el: HTMLElement) {
    const find = (tex: string): [number, number, boolean] | null => {
      const v = box?.value ?? '';
      for (const [w, d] of [['$$', true], ['$', false]] as const) {
        const at = v.indexOf(`${w}${tex}${w}`);
        if (at >= 0) return [at, at + tex.length + 2 * w.length, d];
      }
      return null;
    };
    const mark = () => {
      for (const k of el.querySelectorAll<HTMLElement>('.katex')) {
        const tex = k.querySelector('annotation[encoding="application/x-tex"]')?.textContent ?? '';
        if (!tex || !find(tex)) continue;
        k.classList.add('pa-eq');
        k.tabIndex = 0;
        k.setAttribute('role', 'button');
        k.dataset.tex = tex;
        k.title = 'Edit this equation';
      }
    };
    const open = (t: EventTarget | null) => {
      const k = (t as HTMLElement | null)?.closest<HTMLElement>('.katex.pa-eq');
      const hit = k?.dataset.tex !== undefined ? find(k.dataset.tex) : null;
      if (!k || !hit) return false;
      showEquation(k.dataset.tex!, [hit[0], hit[1]], hit[2]);
      return true;
    };
    const click = (e: MouseEvent) => { open(e.target); };
    const key = (e: KeyboardEvent) => { if ((e.key === 'Enter' || e.key === ' ') && open(e.target)) e.preventDefault(); };
    mark();
    const watch = new MutationObserver(mark);
    watch.observe(el, { childList: true, subtree: true });
    el.addEventListener('click', click);
    el.addEventListener('keydown', key);
    return () => { watch.disconnect(); el.removeEventListener('click', click); el.removeEventListener('keydown', key); };
  }

  const queued = $derived(!!solve.queued[id]);
  async function check() {
    if (busy) { ctl?.abort(); return; }
    if (queued) { unqueue(id); return; }
    if (isMcq && answer) { await checkOrQueue([info]); return; }
    ctl = new AbortController();
    try { await checkOrQueue([info], ctl.signal); } catch { /* the error is shown from solve.errors */ } finally { ctl = null; }
  }

  /* for screen readers: say when marking starts, and the mark when it comes (the pill alone is silent) */
  let announce = $state('');
  let wasBusy = false;
  $effect(() => {
    if (busy && !wasBusy) announce = `Kernel is marking ${label}.`;
    if (!busy && wasBusy) announce = err ? `Marking ${label} failed: ${err}` : res ? `${label} marked: ${res.got} out of ${res.max}.` : '';
    wasBusy = busy;
  });
  $effect(() => { if (queued) announce = `${label} will be marked when you're back online.`; });

  /* A–D as a radio group: arrow keys move and choose, as in any radio group */
  function mcqKeys(e: KeyboardEvent) {
    const order: Letter[] = ['A', 'B', 'C', 'D'];
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    const letter = /^[a-d]$/i.test(e.key) ? (e.key.toUpperCase() as Letter) : null;
    if (!step && !letter) return;
    e.preventDefault();
    const next = letter ?? order[(order.indexOf(a?.pick ?? (step > 0 ? 'D' : 'A')) + step + 4) % 4];
    if (a?.pick !== next) edited(id, (x) => { x.pick = next; });
    (e.currentTarget as HTMLElement).querySelector<HTMLButtonElement>(`[data-l="${next}"]`)?.focus();
  }
  function openSelf() { selfOpen = !selfOpen; selfScore = res?.by === 'self' ? res.got : 0; }
  function saveSelf() { setResult(id, { got: selfScore, max: marks, by: 'self' }); selfOpen = false; }

  async function discuss() {
    const k = await import('../../lib/kernel/store.svelte');
    const { inkPicture } = await import('../../lib/papers/ink');
    const { photoBlob } = await import('../../lib/papers/photo');
    const pic = a?.ink?.strokes.length ? await inkPicture(a.ink, a.ink.over ? over : []) : photos.length ? await photoBlob(photos[0]) : null;
    const lines = [`Here is my answer to ${label}.`];
    if (isMcq && a?.pick) lines.push(`I chose ${a.pick}.`);
    // the maths as the preview set it out (LaTeX), so Kernel reads a fraction as a fraction
    if (a?.text?.trim()) lines.push(`My typed answer:\n\n${mathify(a.text.trim(), { md: false })}`);
    if (pic) lines.push(a?.ink?.strokes.length ? 'My handwritten working is in the attached picture.' : 'A photo of my working on paper is attached.');
    if (res && !old) lines.push(`It was marked ${res.got}/${res.max}${res.by === 'kernel' && res.feedback ? ` with this feedback: ${res.feedback}` : ''}.`);
    if (topics.length) lines.push(`This part is on spec point${topics.length === 1 ? '' : 's'} ${topics.map((t) => `${t.id} (${t.short})`).join(', ')}.`);
    lines.push(res && res.got < res.max ? 'Help me understand what I missed and how to get full marks.' : 'Go through it with me: is my method right, and how could I make it better?');
    k.askAbout(ctx);
    await k.send(lines.join('\n\n'), pic ? [pic] : []);
  }
  /* An MCQ with a written reason: after a wrong pick, why the key is right and why the pick is not; after a right
     pick, the same behind a "Why" toggle. "Ask Kernel" carries it all into a chat. */
  let whyOpen = $state(false);
  /* the past paper this part is from (a mock's q is "<paper>_q<n>"), for "Improve / write an explanation" */
  const srcPaper = $derived(isPaperId(paper) ? paper : String(q).replace(/_q\d+$/, ''));
  function whyAsk(): string {
    if (!why || !answer) return '';
    const pick = a?.pick as Letter | undefined;
    const lines = [`For ${label}, the answer is ${answer}.`];
    if (pick && pick !== answer) lines.push(`I chose ${pick}.`, `The site says ${pick} is wrong because: ${why.wrong[pick] ?? '(no reason given)'}`);
    lines.push(`It says ${answer} is right because: ${why.right}`);
    lines.push(pick && pick !== answer ? `Explain simply why ${answer} is right and ${pick} is wrong. Check my thinking step by step.` : `Explain simply why ${answer} is right and the others are wrong.`);
    return lines.join('\n\n');
  }
  async function askWhy() {
    if (!why || !answer) return;
    const k = await import('../../lib/kernel/store.svelte');
    k.askAbout(ctx);
    await k.send(whyAsk());
  }
  async function settings() { (await import('../../lib/kernel/store.svelte')).openKernel('settings'); }

  /* Kernel's feedback is Markdown with LaTeX: the renderer (KaTeX, marked) loads only once there is some to show. */
  let render = $state<((s: string) => string) | null>(null);
  /* a typed answer with maths in it is shown back, set properly, under the box */
  const preview = $derived(!isMcq && mode === 'type' && !!a?.text && hasMath(a.text));
  $effect(() => {
    if (solve.on && (res?.feedback || preview || selfOpen) && !render) import('../../lib/kernel/render').then((m) => (render = m.renderKernel), () => {});
  });

  /* While the student writes on the question, the pad shows the question's crops: hide the printed copy above it. */
  $effect(() => {
    root?.closest('.part')?.classList.toggle('inking', solve.on && !isMcq && mode === 'write' && overOn);
  });

  onMount(() => {
    initSolve(paper);
    loadInkPrefs();
    coarse = matchMedia('(pointer: coarse)').matches;
    parts.set(id, info);
    return () => { parts.delete(id); };
  });

  const scoreClass = (got: number, max: number) => (got >= max ? 'full' : got > 0 ? 'some' : 'none');
</script>

<div class="pa" bind:this={root}>
  {#if solve.on && !solve.loaded}
    <div class="pa-box pa-wait" aria-busy="true">Loading your answer…</div>
  {:else if solve.on}
    <div class="pa-box" class:done={res && !old} class:dropping role="group" aria-label={`Your answer to ${label}`}
      ondragover={onDrag} ondragenter={onDrag} ondragleave={onDrag} ondrop={onDrop}>
      <div class="pa-head">
        <span class="pa-title">Your answer <small>{label} · {marks} mark{marks === 1 ? '' : 's'}</small></span>
        {#if !isMcq}
          <div class="pa-mode" role="group" aria-label="Answer by">
            <button type="button" aria-pressed={mode === 'type'} onclick={() => setMode('type')}>Type</button>
            <button type="button" aria-pressed={mode === 'write'} onclick={() => setMode('write')}>Write</button>
          </div>
        {/if}
      </div>

      {#if isMcq}
        <div class="pa-mcq" role="radiogroup" tabindex="-1" aria-label={`Answer to ${label}`} onkeydown={mcqKeys}>
          {#each ['A', 'B', 'C', 'D'] as l (l)}
            {@const right = res && !old && answer && l === answer}
            {@const wrong = res && !old && a?.pick === l && l !== answer}
            <button type="button" role="radio" data-l={l} aria-checked={a?.pick === l} tabindex={(a?.pick ?? 'A') === l ? 0 : -1}
              aria-label={`${l}${right ? ', the right answer' : wrong ? ', wrong' : ''}`} class:right class:wrong onclick={() => pickLetter(l as Letter)}>{l}</button>
          {/each}
        </div>
      {:else if mode === 'type'}
        <textarea bind:this={box} class="pa-text" rows={Math.min(8, 2 + marks)} value={a?.text ?? ''} oninput={onText}
          placeholder={kind === 'calc' ? 'Show your working, one step per line, then your answer with its unit… (x^2, sqrt(2), 3x10^8 all work)' : 'Write your answer…'}
          aria-label={`Answer to ${label}`} spellcheck="true" onpaste={onPaste} {@attach (t) => { fit(t); }}></textarea>
        {#if eqOpen}
          {#key eqSeq}
            <EquationEditor latex={eqLatex} editing={eqEditing} label={`Equation for ${label}`} ondone={putEquation} oncancel={closeEquation} />
          {/key}
        {/if}
        {#if preview && render}
          <div class="pa-preview" aria-label="How your answer reads">
            <span class="pa-cap">How it reads</span>
            <div class="kx-md" {@attach editableMath}>{@html render(mathify(a?.text ?? ''))}</div>
          </div>
        {/if}
        <div class="car-track pa-track" {@attach symCarousel}>
        <button type="button" class="car-arrow" data-dir="-1" aria-label="Earlier symbols" tabindex="-1" onmousedown={(e) => e.preventDefault()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg></button>
        <div class="pa-syms car-list" role="toolbar" aria-label="Insert maths">
          <button type="button" class="pa-eqbtn" class:lead={subject === 'maths'} aria-expanded={eqOpen} onmousedown={(e) => e.preventDefault()} onclick={openEquation}
            title="Write an equation that looks like it does on paper (with the cursor in an equation, edit that one)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 4H6l6 8-6 8h12" /></svg>Equation</button>
          {#each tools as t (t.label)}<button type="button" title={t.title} aria-label={t.title} onmousedown={(e) => e.preventDefault()} onclick={() => insert(t.ins)}>{t.label}</button>{/each}
        </div>
        <button type="button" class="car-arrow" data-dir="1" aria-label="More symbols" tabindex="-1" onmousedown={(e) => e.preventDefault()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></button>
        </div>
      {:else}
        {#key solve.answers}
          <InkPad ink={a?.ink} {over} refs={ctx.qp} {label} {startOver}
            height={Math.min(1400, 300 + marks * 90)} onchange={onInk} />
        {/key}
      {/if}
      {#if !isMcq}
        <div class="pa-photos">
          {#each photos as src, i (i + src.slice(-24))}
            <figure class="pa-ph" class:big={bigPhoto === i}>
              <button type="button" class="pa-ph-img" onclick={() => (bigPhoto = bigPhoto === i ? -1 : i)}
                aria-label={bigPhoto === i ? 'Make the photo small' : 'Make the photo bigger'}><img {src} alt={`Photo ${i + 1} of your working for ${label}`} /></button>
              <figcaption>
                <button type="button" onclick={() => turn(i)} aria-label="Turn the photo" title="Turn a quarter turn">⟳</button>
                <button type="button" onclick={() => dropPhoto(i)} aria-label="Remove the photo" title="Remove">✕</button>
              </figcaption>
            </figure>
          {/each}
          {#if photos.length < PHOTOS_MAX}
            <button type="button" class="btn pa-add" disabled={photoBusy} onclick={() => picker?.click()}
              title="Worked it out on paper? Take a photo (or pick, drop or paste one) and Kernel marks that">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 100-8 4 4 0 000 8z" /></svg>
              {photoBusy ? 'Adding…' : photos.length ? 'Add another photo' : 'Photo of paper working'}
            </button>
          {/if}
          <input bind:this={picker} type="file" accept="image/*" multiple hidden onchange={(e) => addPhotos(e.currentTarget.files ?? [])} />
        </div>
        {#if photoErr}<p class="pa-err" role="alert">{photoErr}</p>{/if}
      {/if}
      {#if otherToo}
        <p class="pa-hint">You also have {mode === 'type' ? 'handwritten working' : 'a typed answer'} for this part; Kernel marks both.</p>
      {/if}

      <div class="pa-actions">
        {#if isMcq && answer}
          <button type="button" class="btn" disabled={!has} onclick={check}>Check</button>
        {:else}
          <button type="button" class="btn primary" disabled={!has && !busy && !queued} onclick={check} aria-busy={busy}>
            {#if queued}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M2 8.5a15 15 0 0120 0M5 12a10 10 0 0114 0M8.5 15.5a5 5 0 017 0M12 19h.01M3 3l18 18" /></svg>Waiting for a connection · Cancel
            {:else if busy}<span class="pa-spin" aria-hidden="true"></span>{STAGE[stage!]}… {secs}s · Stop{:else}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z" /></svg>{res?.by === 'kernel' ? 'Mark again' : 'Check with Kernel'}{/if}
          </button>
          {#if ctx.ms.length && !isMcq}
            <button type="button" class="btn" aria-expanded={selfOpen} onclick={openSelf}>Mark it myself</button>
          {/if}
        {/if}
        {#if has || res}
          <button type="button" class="btn pa-discuss" onclick={discuss}>Discuss with Kernel</button>
        {/if}
      </div>

      {#if queued}
        <p class="pa-hint">You're offline. Your answer is saved; Kernel marks it as soon as you're back online.</p>
      {/if}
      <p class="sr-only" aria-live="polite">{announce}</p>
      {#if err}
        <p class="pa-err" role="alert">{err}
          {#if /sign in|key|allowance|Puter|Gemini/i.test(err)}<button type="button" class="linkish" onclick={settings}>Kernel settings</button>{/if}</p>
      {/if}

      {#if selfOpen}
        <div class="pa-self">
          {#if a?.text?.trim()}
            <p class="pa-cap">Your answer</p>
            <div class="pa-yours kx-md">{#if render}{@html render(mathify(a.text))}{:else}<p>{a.text}</p>{/if}</div>
          {/if}
          <p class="pa-cap">Mark scheme</p>
          {#each ctx.ms as src (src)}<img class="crop" {src} alt={`Mark scheme for ${label}`} loading="lazy" />{/each}
          <div class="pa-score">
            <span>Your mark</span>
            <button type="button" class="btn" disabled={selfScore <= 0} onclick={() => selfScore--} aria-label="One mark less">−</button>
            <b aria-live="polite">{selfScore} / {marks}</b>
            <button type="button" class="btn" disabled={selfScore >= marks} onclick={() => selfScore++} aria-label="One mark more">+</button>
            <button type="button" class="btn primary" onclick={saveSelf}>Save</button>
          </div>
        </div>
      {/if}

      {#if res}
        <div class="pa-result" class:old>
          <span class={`pa-pill ${scoreClass(res.got, res.max)}`}>{res.got}/{res.max}</span>
          <span class="pa-by">{res.by === 'auto' ? (res.got ? 'Correct' : `Not quite: the answer is ${answer}`) : res.by === 'self' ? 'Your own mark' : res.noMs ? "Kernel's mark (no official mark scheme yet)" : "Kernel's mark"}</span>
          {#if old}<span class="pa-old">You've changed your answer since: check again.</span>{/if}
        </div>
        {#if why && res.by === 'auto' && !old}
          {@const pick = a?.pick as Letter | undefined}
          {@const wrongPick = !!pick && pick !== answer}
          {#if wrongPick || whyOpen}
            <div class="pa-why">
              {#if why.idea}<p class="pa-idea"><b>Key idea</b> {why.idea}</p>{/if}
              {#if wrongPick && pick && why.wrong[pick]}<p class="pa-not"><b>Why not {pick}</b> {why.wrong[pick]}</p>{/if}
              <p class="pa-yes"><b>Why {answer}</b> {why.right}</p>
              <div class="pa-whyrow">
                <span class="kx-ask-pair"><button type="button" class="btn" onclick={askWhy}>Ask Kernel about this</button><AskElsewhere prompt={(as) => askPrompt({ ask: whyAsk(), context: ctx, as })} context={ctx} /></span>
                {#if isPaperId(srcPaper)}<a class="pa-contrib" href={explainUrl(srcPaper, label)} target="_blank" rel="noopener" data-explanation={JSON.stringify({ idea: why.idea, right: why.right, wrong: why.wrong })}>Improve this explanation</a>{/if}
              </div>
              {#if why.by}<p class="pa-by-credit">Explained by {#if why.by.github}<a href={`https://github.com/${why.by.github}`} rel="noopener">{why.by.name}</a>{:else}{why.by.name}{/if}</p>{/if}
            </div>
          {:else}
            <button type="button" class="btn pa-whybtn" onclick={() => (whyOpen = true)}>Why {answer}?</button>
          {/if}
        {:else if res.by === 'auto' && !old && answer && isPaperId(srcPaper)}
          <a class="pa-contrib" href={explainUrl(srcPaper, label)} target="_blank" rel="noopener">Know why it's {answer}? Explain it for others</a>
        {/if}
        {#if res.feedback}
          <div class="pa-fb kx-md">
            {#if render}{@html render(res.feedback)}{:else}<p>{res.feedback}</p>{/if}
          </div>
        {/if}
        {#if !old && res.got < res.max && topics.length}
          <p class="pa-learn"><span>Learn it</span>{#each topics as t (t.id)}<a href={t.href} title="Videos, notes and every past-paper question on this">{t.short}</a>{/each}</p>
        {/if}
      {/if}
    </div>
  {/if}
</div>

<style>
  .pa:empty { display: none; }
  .pa-why { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--rim);
    background: color-mix(in srgb, var(--accent) 5%, transparent); font-size: 14px; line-height: 1.5; }
  .pa-why p { margin: 0; }
  .pa-why b { display: block; font-size: 12px; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); }
  .pa-why .pa-not b { color: var(--bad); }
  .pa-why .pa-yes b { color: var(--good); }
  .pa-why .btn, .pa-whybtn { align-self: flex-start; }
  .pa-whyrow { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; }
  .pa-whyrow .kx-ask-pair { margin-left: 0; }
  .pa-contrib { font-size: 12.5px; color: var(--muted); }
  .pa-contrib:hover { color: var(--accent); }
  .pa-why .pa-by-credit { font-size: 12px; color: var(--muted); }
  .pa-box { margin: 10px 0 6px; padding: 12px; border-radius: var(--r-md, 12px); border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--rim));
    background: color-mix(in srgb, var(--accent) 4%, transparent); display: flex; flex-direction: column; gap: 8px; }
  .pa-box.done { border-color: var(--rim); }
  .pa-box.dropping { outline: 2px dashed var(--accent); outline-offset: 2px; }
  .pa-wait { color: var(--muted); font-size: 13px; }
  .pa-photos { display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-end; }
  .pa-ph { position: relative; margin: 0; }
  .pa-ph-img { display: block; padding: 0; border: 1px solid var(--rim); border-radius: 8px; overflow: hidden; background: #fff; cursor: zoom-in; }
  .pa-ph-img img { display: block; height: 96px; width: auto; max-width: 160px; object-fit: cover; }
  .pa-ph.big { flex: 1 1 100%; }
  .pa-ph.big .pa-ph-img { width: 100%; cursor: zoom-out; }
  .pa-ph.big .pa-ph-img img { height: auto; width: 100%; max-width: none; }
  .pa-ph figcaption { position: absolute; top: 4px; right: 4px; display: flex; gap: 4px; }
  .pa-ph figcaption button { width: 28px; height: 28px; border-radius: 50%; border: 0; background: rgba(0,0,0,.6); color: #fff; font-size: 14px; cursor: pointer; }
  .pa-add { gap: 6px; }
  .pa-add svg { width: 16px; height: 16px; }
  .pa-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .pa-title { font-weight: 700; font-size: 14px; }
  .pa-title small { margin-left: 6px; font: 600 11.5px/1 var(--f-mono); color: var(--muted); }
  .pa-mode { margin-left: auto; display: inline-flex; padding: 2px; border-radius: 999px; background: color-mix(in srgb, var(--ink) 6%, transparent); }
  .pa-mode button { border: 0; background: none; padding: 5px 14px; border-radius: 999px; font: 600 12.5px/1 var(--f-body); color: var(--muted); cursor: pointer; }
  .pa-mode button[aria-pressed="true"] { background: var(--raised); color: var(--ink); box-shadow: 0 1px 3px rgba(0,0,0,.12); }

  .pa-mcq { display: flex; gap: 8px; flex-wrap: wrap; }
  .pa-mcq button { width: 46px; height: 46px; border-radius: 50%; border: 1.5px solid var(--rim); background: var(--raised); color: var(--ink);
    font: 700 16px/1 var(--f-display); cursor: pointer; transition: transform .15s var(--spring, ease), background-color .15s; }
  .pa-mcq button:hover { border-color: var(--accent); }
  .pa-mcq button:active { transform: scale(.94); }
  .pa-mcq button[aria-checked="true"] { background: var(--accent); border-color: transparent; color: var(--accent-ink); }
  .pa-mcq button.right { background: color-mix(in srgb, var(--good) 12%, var(--raised)); border-color: var(--good); color: color-mix(in srgb, var(--good) 40%, var(--pk)); }
  .pa-mcq button.wrong { background: color-mix(in srgb, var(--bad) 12%, var(--raised)); border-color: var(--bad); color: color-mix(in srgb, var(--bad) 40%, var(--pk)); }
  .pa-mcq button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

  .pa-text { width: 100%; min-height: 72px; resize: vertical; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--rim);
    background: var(--raised); color: var(--ink); font: 500 15px/1.5 var(--f-body); }
  .pa-text:focus { outline: 2px solid color-mix(in srgb, var(--accent) 60%, transparent); outline-offset: 0; border-color: transparent; }
  .pa-syms { display: flex; flex-wrap: wrap; gap: 4px; }
  .pa-syms .pa-eqbtn { display: inline-flex; align-items: center; gap: 4px; padding: 0 10px; font-weight: 600; font-size: 13px; }
  :global(:root[data-surface="phone"]) .pa-syms { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; padding: 2px 0; }
  :global(:root[data-surface="phone"]) .pa-syms button { flex: none; min-width: 36px; height: 34px; }
  .pa-eqbtn svg { width: 14px; height: 14px; }
  .pa-syms .pa-eqbtn.lead, .pa-syms .pa-eqbtn[aria-expanded="true"] { border-color: var(--accent); color: var(--accent);
    background: color-mix(in srgb, var(--accent) 8%, var(--raised)); }
  .pa-preview :global(.katex.pa-eq) { cursor: pointer; border-radius: 4px; }
  .pa-preview :global(.katex.pa-eq:hover) { background: color-mix(in srgb, var(--accent) 10%, transparent); }
  .pa-preview :global(.katex.pa-eq:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
  .pa-syms button { min-width: 30px; height: 28px; padding: 0 6px; border-radius: 7px; border: 1px solid var(--rim); background: var(--raised);
    color: var(--ink); font: 500 14px/1 var(--f-body); cursor: pointer; }
  .pa-syms button:hover { border-color: var(--accent); color: var(--accent); }
  .pa-hint { margin: 0; font-size: 12.5px; color: var(--muted); }
  .pa-preview { padding: 8px 12px; border-radius: 10px; border: 1px dashed var(--rim); font-size: 15px; overflow-x: auto; }
  .pa-preview .pa-cap { display: block; margin-bottom: 2px; }
  .pa-preview :global(p) { margin: 0; }
  /* working is set out from the left, as on paper, not centred like a formula in a book */
  .pa-preview :global(.katex-display), .pa-yours :global(.katex-display) { text-align: left; margin: 4px 0; }
  .pa-preview :global(.katex-display > .katex), .pa-yours :global(.katex-display > .katex) { text-align: left; }
  .pa-yours { padding: 8px 12px; border-radius: 10px; border: 1px solid var(--rim); background: var(--raised); font-size: 15px; overflow-x: auto; }
  .pa-yours :global(p) { margin: 0; }
  .pa-yours :global(p + p) { margin-top: 6px; }

  .pa-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .pa-discuss { margin-left: auto; }
  .pa-spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: pa-spin .8s linear infinite; }
  @keyframes pa-spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .pa-spin { animation-duration: 2.4s; } .pa-mcq button { transition: none; } }
  .btn svg { width: 16px; height: 16px; }
  .pa-err { margin: 0; font-size: 13px; color: var(--bad); display: flex; gap: 8px; flex-wrap: wrap; align-items: baseline; }

  .pa-self { display: flex; flex-direction: column; gap: 6px; padding-top: 6px; border-top: 1px dashed var(--line); }
  .pa-cap { margin: 0; font: 600 12px/1.3 var(--f-mono); color: var(--muted); }
  .pa-score { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 14px; }
  .pa-score b { min-width: 4ch; text-align: center; font-family: var(--f-mono); }

  .pa-result { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding-top: 6px; border-top: 1px dashed var(--line); }
  .pa-result.old { opacity: .7; }
  .pa-learn { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin: 0; font-size: 13px; }
  .pa-learn span { font: 600 11px/1 var(--f-mono); letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
  .pa-learn a { padding: 4px 8px; border-radius: var(--r-sm); border: 1px solid var(--rim); color: inherit; text-decoration: none; }
  .pa-learn a:hover { border-color: var(--accent); color: var(--accent); }
  /* tinted, with the text mixed towards the page's ink: readable (4.5:1) on every palette, light and dark, where
     white on amber or on a pastel dark-mode colour was not */
  .pa-box { --pk: #141414; }
  :global(:root[data-mode="dark"]) .pa-box { --pk: #fff; }
  .pa-pill { --pc: var(--muted); padding: 5px 11px; border-radius: 999px; font: 700 14px/1 var(--f-mono);
    color: color-mix(in srgb, var(--pc) 40%, var(--pk)); background: color-mix(in srgb, var(--pc) 12%, var(--raised));
    border: 1.5px solid color-mix(in srgb, var(--pc) 70%, transparent); }
  .pa-pill.full { --pc: var(--good); }
  .pa-pill.some { --pc: var(--amph); }
  .pa-pill.none { --pc: var(--bad); }
  .pa-by { font-size: 13.5px; font-weight: 600; }
  .pa-old { font-size: 12.5px; color: var(--amph); }
  .pa-fb { font-size: 14px; }

  /* the printed copy of a part the student is writing on (the pad shows it under the ink) */
  :global(.part.inking > img.crop) { display: none; }
  @media print { .pa { display: none !important; } }
</style>
