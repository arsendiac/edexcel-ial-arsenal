<script lang="ts">
  /* Kernel, the AI helper. On the redesigned pages the "Ask" button in the top bar opens it as a window beside the page
     (shared with the formula booklet, lib/ui/sideWindow.svelte.ts), or popped out as a floating one. Classic pages and the
     labs have the floating bubble and window. On phones it's a full-screen sheet everywhere.
     Every AI interaction on the site lands here: "Ask Kernel" on a question opens that question's chat.
     Mounted once per page (Base.astro, Sim.astro); state lives in src/lib/kernel/store.svelte.ts. */
  import { onMount, tick, untrack } from 'svelte';
  import '../../styles/kernel.css';
  import {
    kernel, initKernel, currentChat, closeKernel, openKernel, newChat, selectChat, deleteChat, undeleteChat, pinChat, renameChat, rememberHere, dockKernel, send, stop, retry, swapAnswer, askFromSearch, lookAt, putAway, setHelp, HELP,
    listenForAsks, allowanceSummary, refreshAccount, MAX_PHOTOS, type KChat, type KMsg,
  } from '../../lib/kernel/store.svelte';
  import { getAI, onAI, keyReady, keyService, puterSignIn, transcribe, type Provider } from '../../lib/ai';
  import { handoffCover, handoffPrompt, listenForElsewhere } from '../../lib/kernel/handoff';
  import AskElsewhere from './AskElsewhere.svelte';
  import {
    getVoiceMode, hasLive, canRecord, markLiveBroken, record, toSpeech16k, toWav, isSilent, onDevice,
    MAX_SECONDS, WHISPER_MB, type Recording,
  } from '../../lib/kernel/voice';
  import { store } from '../../lib/util';
  import { getLayout, mapHrefToLayout } from '../../lib/layoutChoice';
  import { focusTrap } from '../../lib/a11y';
  import { panelVisualViewport, watchMobileBetaPanel } from '../../lib/ui/mobileBetaPanels';
  import { onScreen } from '../../lib/kernel/view';
  import { getPaper } from '../../lib/kernel/data';
  import { side, startSide, sideReady, takeSide, leaveSide, lineUp, sideDrag, sideKey } from '../../lib/ui/sideWindow.svelte';
  import SideTabs from '../ui/SideTabs.svelte';
  import KernelSettings from './KernelSettings.svelte';
  import QuizCard from './QuizCard.svelte';
  import QuizSetup from './QuizSetup.svelte';
  import AskSelection from './AskSelection.svelte';

  let render = $state<((s: string) => string) | null>(null);
  let provider = $state<Provider>('puter');
  let hasKey = $state(false);
  let keyName = $state('');
  let photos = $state.raw<{ blob: Blob; url: string }[]>([]);
  let photoMsg = $state('');
  let dropping = $state(false);     // a picture is being dragged over the panel
  let signingIn = $state(false);
  let signInMsg = $state('');
  let scroller = $state<HTMLElement>();
  let input = $state<HTMLTextAreaElement>();
  let fileIn = $state<HTMLInputElement>();
  /* Voice typing. Two ways in, one mic button, and the student still presses send:
     - live: the browser's own dictation (Web Speech API) writes as you talk. Chrome, Edge, Safari, Android.
     - recorded: tap, speak, tap again; then the student's own Puter account or Gemini key transcribes it, or (the
       "On this device" setting) Whisper running in this browser. Any browser that can record, Firefox and Vivaldi too.
     The live way is used when the browser has it and the setting is Automatic. Recording code: lib/kernel/voice.ts. */
  type Rec = {
    lang: string; continuous: boolean; interimResults: boolean;
    onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
    onerror: ((e: { error: string }) => void) | null;
    onend: (() => void) | null;
    start(): void; stop(): void; abort(): void;
  };
  let canTalk = $state(false);
  let listening = $state(false);    // the mic is on (live or recording)
  let transcribing = $state(false); // a recording is being turned into text
  let micMsg = $state('');          // a problem
  let micNote = $state('');         // what's happening
  let rec: Rec | null = null;
  let recording: Recording | null = null;
  let voiceRun = 0;                 // bumped on every start and send, so a late result for an old recording is dropped
  let transcribeAbort: AbortController | null = null;
  /* The voice-message bar shown in place of the text box while recording, and while that recording is transcribed:
     a timer and a waveform of the last few seconds, newest bar on the right. Not used for live dictation. */
  const BARS = 44;
  const flat = () => Array<number>(BARS).fill(0);
  let recBar = $state(false);
  let levels = $state<number[]>(flat());
  let recSecs = $state(0);
  const clock = (t: number) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  function meter(r: Recording) {
    const t0 = performance.now();
    let last = 0;
    const step = (now: number) => {
      if (recording !== r) return;
      if (now - last >= 70) { last = now; levels = [...levels.slice(1 - BARS), r.level()]; recSecs = Math.floor((now - t0) / 1000); }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  const MIC_ERR: Record<string, string> = {
    'not-allowed': 'Microphone access is blocked. Allow it in your browser’s site settings to use voice typing.',
    'service-not-allowed': 'Voice typing isn’t available in this browser.',
    'audio-capture': 'No microphone found.',
    network: 'You’re offline. Voice typing needs an internet connection in this browser.',
    'language-not-supported': 'Voice typing doesn’t support your language setting.',
  };
  const spaced = (d: string) => (d && !/\s$/.test(d) ? d + ' ' : d);

  function talk() {
    if (transcribing) return;
    if (listening) { stopTalk(); return; }
    micMsg = ''; micNote = '';
    if (getVoiceMode() === 'auto' && hasLive()) listen(); else startRecording();
  }
  /* Android browsers (Chrome, Vivaldi, Samsung…) misbehave in continuous mode: every phrase comes back as a growing
     pile of results ("what is", "what is an", "what is an algorithm"), and a word corrected mid-phrase can't be
     untangled from that. So on Android each session takes one utterance, which arrives once and already corrected,
     and the next session starts when it ends. Elsewhere one continuous session runs until the student stops it. */
  const ANDROID = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
  function listen() {
    const W = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const R = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!R) return;
    const base = spaced(kernel.draft);
    const r = new R();
    let again = ANDROID; // restart after this utterance, unless something says otherwise
    r.lang = navigator.language || 'en-GB';
    r.continuous = !ANDROID;
    r.interimResults = true;
    r.onresult = (e) => {
      // Within a session each result is a separate piece (or, on Android, the one utterance being revised).
      let text = '';
      if (ANDROID) text = e.results[e.results.length - 1]?.[0].transcript.trim() ?? '';
      else for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      kernel.draft = base + text.trim();
      tick().then(grow);
    };
    r.onerror = (e) => {
      if (e.error === 'network' && navigator.onLine) {
        /* Online but "network": a Chromium build without Google's speech service (Vivaldi, Brave, Opera, plain
           Chromium…). Its live dictation can never work, so remember that and record instead from now on. */
        markLiveBroken();
        again = false;
        if (canRecord()) {
          rec = null; // so this session's end doesn't switch the mic off under the recording
          startRecording('This browser can’t do live voice typing, so Kernel is recording you instead. Tap the mic again when you’re done.');
          return;
        } else { micMsg = 'Voice typing doesn’t work in this browser. Try Google Chrome, Edge or Safari.'; canTalk = false; }
      } else if (MIC_ERR[e.error]) micMsg = MIC_ERR[e.error];
      // Silence ends voice typing (no endless restart beeps); real errors stop it too.
      if (e.error !== 'aborted') again = false;
    };
    r.onend = () => {
      if (rec !== r) return; // stopped by the student, a send, or the panel closing
      if (again) { listen(); return; }
      rec = null; listening = false;
    };
    try { r.start(); rec = r; listening = true; }
    catch { rec = null; listening = false; micMsg = 'Couldn’t start voice typing. Try again.'; }
  }

  async function startRecording(note = '') {
    const my = ++voiceRun;
    listening = true;
    try {
      const r = await record(() => { micNote = `Recording stopped at ${MAX_SECONDS / 60} minutes.`; finishRecording(); });
      if (my !== voiceRun || !listening) { r.cancel(); return; } // stopped while the browser was asking for the mic
      recording = r;
      micNote = note;
      levels = flat(); recSecs = 0; recBar = true;
      meter(r);
    } catch (e) {
      if (my === voiceRun) { listening = false; micMsg = (e as Error).message; }
    }
  }
  async function finishRecording() {
    const r = recording;
    if (!r) return;
    recording = null; listening = false; transcribing = true;
    const my = voiceRun;
    const device = getVoiceMode() === 'device';
    micNote = '';
    const ctl = (transcribeAbort = new AbortController());
    try {
      const samples = await toSpeech16k(await r.stop());
      if (isSilent(samples)) { if (my === voiceRun) micNote = 'Didn’t hear anything. Tap the mic and try again.'; return; }
      const text = device
        ? await onDevice(samples, (f) => {
            if (my === voiceRun) micNote = f < 1 ? `Downloading the voice model (once, about ${WHISPER_MB} MB): ${Math.round(f * 100)}%` : '';
          })
        : await transcribe(toWav(samples), ctl.signal);
      if (my !== voiceRun) return;
      micNote = text ? '' : 'Didn’t catch that. Try again.';
      if (text) { kernel.draft = spaced(kernel.draft) + text; await tick(); grow(); }
    } catch (e) {
      if (my === voiceRun) { micNote = ''; micMsg = (e as Error).message; }
    } finally {
      if (my === voiceRun) { transcribing = false; recBar = false; }
    }
  }

  /** Stop the mic. A recording is then transcribed; with `drop` (sending the message) everything in flight is
      thrown away instead. */
  function stopTalk(drop = false) {
    if (drop) {
      voiceRun++;
      transcribeAbort?.abort();
      recording?.cancel(); recording = null;
      transcribing = false; recBar = false; micNote = '';
    } else if (recording) { finishRecording(); return; }
    else if (listening && !rec) voiceRun++; // still waiting for microphone permission
    listening = false;
    const r = rec;
    if (!r) return;
    rec = null;
    if (drop) { r.onresult = null; r.abort(); } else r.stop();
  }

  let stick = $state(true); // keep scrolled to the bottom while an answer streams, unless the student scrolls up

  /* The floating window moves by its header and resizes from every edge and corner, like any window. Until it's first
     moved or resized it sits in its corner (kernel.css). After that its place is kept, and shown pulled back inside the
     browser window whenever that is too small for it, so it can't get lost; the kept place itself doesn't change, so it
     goes back when there's room again. w of 9999 = maximised (kernel.css clamps it). */
  interface Box { w: number; h: number; x?: number; y?: number }
  const MIN_W = 320, MIN_H = 320, EDGE = 8;
  const SHEET = '(max-width:600px),(max-height:500px) and (pointer:coarse)';   // full screen: nothing to move (kernel.css)
  let size = $state<Box | null>(store.get('kernel-size', null));
  let win = $state({ w: 0, h: 0, sheet: false });
  let resizing = $state(false);
  let panel = $state<HTMLElement>();
  let mobileBeta = $state(false);
  onMount(() => watchMobileBetaPanel((value) => (mobileBeta = value)));
  $effect(() => {
    if (!mobileBeta || !kernel.open || !panel) return;
    const node = panel;
    const viewport = panelVisualViewport(node);
    const trap = focusTrap(node);
    void tick().then(() => { if (kernel.open && !node.contains(document.activeElement)) node.focus({ preventScroll: true }); });
    return () => { viewport(); trap.destroy(); };
  });
  const maxed = $derived(!!size && size.w >= 9999);
  const placed = $derived.by(() => {
    if (!size || maxed || size.x === undefined || size.y === undefined || win.sheet || !win.w) return null;
    const w = Math.min(size.w, win.w - 2 * EDGE), h = Math.min(size.h, win.h - 2 * EDGE);
    const inside = (v: number, len: number, all: number) => Math.max(EDGE, Math.min(v, all - len - EDGE));
    return { w, h, x: inside(size.x, w, win.w), y: inside(size.y, h, win.h) };
  });
  const measure = () => { win = { w: document.documentElement.clientWidth, h: innerHeight, sheet: matchMedia(SHEET).matches }; };

  /** A drag of the window: 'move', or the edges being pulled ('n', 'se', …). */
  function startDrag(e: PointerEvent, what: string) {
    if (e.button !== 0 || !panel || docked || win.sheet || mobileBeta) return;
    if (what === 'move' && (e.target as Element).closest('button')) return;
    e.preventDefault();
    measure();
    const r = panel.getBoundingClientRect();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const far = (v: number, lo: number, hi: number) => Math.round(Math.max(lo, Math.min(v, hi)));
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - e.clientX, dy = ev.clientY - e.clientY;
      if (!resizing && Math.hypot(dx, dy) < 3) return;   // a click or double-click on the header isn't a move
      resizing = true;
      let { left, top, right, bottom } = r;
      if (what === 'move') {
        left = far(left + dx, EDGE, win.w - r.width - EDGE); top = far(top + dy, EDGE, win.h - r.height - EDGE);
        right = left + r.width; bottom = top + r.height;
      } else {
        if (what.includes('w')) left = far(left + dx, EDGE, right - MIN_W);
        if (what.includes('e')) right = far(right + dx, left + MIN_W, win.w - EDGE);
        if (what.includes('n')) top = far(top + dy, EDGE, bottom - MIN_H);
        if (what.includes('s')) bottom = far(bottom + dy, top + MIN_H, win.h - EDGE);
      }
      size = { x: Math.round(left), y: Math.round(top), w: Math.round(right - left), h: Math.round(bottom - top) };
    };
    const end = new AbortController();
    const up = () => { end.abort(); if (resizing) store.set('kernel-size', size); resizing = false; };
    el.addEventListener('pointermove', move, { signal: end.signal });
    el.addEventListener('pointerup', up, { signal: end.signal });
    el.addEventListener('pointercancel', up, { signal: end.signal });
  }
  /** Toggle between the largest the screen allows and the place and size before. */
  let before: Box | null = null;
  function toggleMax() {
    if (docked || win.sheet) return;
    if (maxed) { size = before; before = null; }
    else { before = size; size = { w: 9999, h: 9999 }; }
    store.set('kernel-size', size);
  }

  /* Docked, Kernel is a window beside the canvas, sharing that place with the booklet. The panel stays mounted when it's
     hidden, so the chat keeps its scroll position. */
  const docked = $derived(kernel.dock && side.can);
  const asDock = $derived(docked && kernel.open);
  $effect(() => { const d = asDock; untrack(() => (d ? takeSide('kernel') : leaveSide('kernel'))); });
  $effect(() => { if (side.show === 'booklet' && asDock) closeKernel(); });
  $effect(() => { if (asDock) return lineUp(); });
  // the redesign's bar button is plain HTML from the layout: tell screen readers whether it has Kernel open
  $effect(() => { document.querySelector('.bar-kx')?.setAttribute('aria-expanded', String(kernel.open)); });
  /* Students who used the old floating button are told once where Kernel went. */
  let moved = $state<{ top: number; right: number } | null>(null);
  function tellMoved() {
    const b = document.querySelector<HTMLElement>('.flat .bar-kx');
    if (!b || document.documentElement.dataset.surface !== 'desktop' || kernel.open || !past.length || store.get('kernel-moved', false)) return;
    const r = b.getBoundingClientRect();
    moved = { top: Math.round(r.bottom + 10), right: Math.round(Math.max(10, document.documentElement.clientWidth - r.right)) };
  }
  function gotIt() { moved = null; store.set('kernel-moved', true); }
  $effect(() => { if (kernel.open && moved) gotIt(); });

  const chat = $derived(currentChat());
  const signedIn = $derived(kernel.user !== null && kernel.user !== undefined);
  const ready = $derived(provider === 'puter' ? signedIn : hasKey);
  const allowance = $derived(provider === 'puter' ? allowanceSummary(kernel.usage) : null);

  const SUGGEST_Q = ['Explain what this question is asking', 'Give me a hint to start', 'Show a full worked solution', 'How do I get full marks?'];
  const SUGGEST = ['What can you do?', 'Find me a June 2019 physics unit 1 question on moments', 'How do I balance a redox equation?', 'When do I use the chain rule?'];
  // with a question on screen, the first suggestions are about it
  const SUGGEST_PAGE = ['Explain the question on my screen', 'Give me a hint for this question', 'What’s in this paper?', 'What can you do?'];
  let onQuestion = $state(false);
  /* The question on screen, when this chat is about another one: it can be added. Looked up again each time the student
     comes over to Kernel, because the page moves on while the chat stays open. */
  let nearby = $state.raw<{ paper: string; question: number } | null>(null);
  function lookAround() {
    const q = onScreen();
    onQuestion = !!q;
    const ids = [chat?.context, ...(chat?.also ?? [])].map((c) => c?.id ?? '');
    nearby = q && chat?.context && !ids.some((id) => id.startsWith(`${q.paper}_q${q.question}`) || new RegExp(`^${q.paper}_${q.question}(\\(|$)`).test(id)) ? { paper: q.paper, question: q.question } : null;
  }
  $effect(() => { if (kernel.open) { void chat?.id; void chat?.context?.id; lookAround(); } });
  async function addNearby() {
    const q = nearby, c = chat;
    if (!q || !c) return;
    const cx = (await getPaper(q.paper).catch(() => null))?.questions.find((x) => x.number === q.question)?.context;
    if (cx) lookAt(c, cx);
    nearby = null;
  }
  /* The help menu above the text box. */
  let helpOpen = $state(false);
  let helpBox = $state<HTMLElement>();
  const help = $derived(HELP.find((h) => h.id === kernel.help)!);
  $effect(() => { if (!kernel.open || kernel.view !== 'chat') helpOpen = false; });
  function helpKey(e: KeyboardEvent) {
    const all = [...(helpBox?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];
    const i = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); all[(i + 1) % all.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); all[(i - 1 + all.length) % all.length]?.focus(); }
  }
  function toggleHelp() { helpOpen = !helpOpen; if (helpOpen) tick().then(() => helpBox?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()); }

  $effect(() => {
    if (kernel.open && !render) import('../../lib/kernel/render').then((m) => (render = (s) => m.renderKernel(s, true)), () => {});
  });
  $effect(() => { document.documentElement.classList.toggle('kx-open', kernel.open); });
  // the redesign's phone bar has its own Kernel button, which shows the same "still answering" dot
  $effect(() => { document.documentElement.classList.toggle('kx-busy', kernel.busy && !kernel.open); });
  $effect(() => { if (!kernel.open || !ready) untrack(() => stopTalk()); });
  $effect(() => {
    // follow the stream (only while open: closed, measuring the panel would force a layout as every page loads)
    if (!kernel.open) return;
    void chat?.messages.at(-1)?.text; void chat?.id; void kernel.view;
    void kernel.busy; // the buttons appear below the answer once it is finished
    if (untrack(() => stick) && scroller) tick().then(() => scroller && (scroller.scrollTop = scroller.scrollHeight));
  });
  $effect(() => rememberHere(kernel.current, kernel.draft));
  // a draft brought over from the last page can be more than one line
  $effect(() => { if (kernel.open && input) untrack(grow); });
  $effect(() => {
    // (once signed in: until then the box is disabled and can't take the focus)
    if (!mobileBeta && kernel.open && ready && kernel.view === 'chat' && matchMedia('(min-width: 761px)').matches) tick().then(() => input?.focus());
  });

  function onScroll() {
    if (!scroller) return;
    stick = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 60;
  }

  function submit() {
    if (kernel.busy) { stop(); return; }
    const t = kernel.draft;
    if (!t.trim() && !photos.length && !kernel.quote) return;
    stopTalk(true);
    stick = true;
    send(t, photos.map((p) => p.blob), { quote: kernel.quote });
    kernel.quote = '';
    kernel.draft = '';
    clearPhotos();
    if (input) input.style.height = '';
  }
  function keydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
    // the up arrow in an empty box edits the last message, as in other chat apps
    if (e.key === 'ArrowUp' && !kernel.draft && !photos.length && lastAsked && !kernel.busy) { e.preventDefault(); startEdit(lastAsked); }
  }
  function grow() {
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 160) + 'px';
  }
  function pick(e: Event) {
    const el = e.target as HTMLInputElement;
    addPhotos([...(el.files ?? [])]);
    el.value = '';
  }
  /** Pictures chosen, pasted or dropped. They wait above the text box until the message is sent. */
  function addPhotos(files: File[]) {
    if (!files.length) return;
    const pics = files.filter((f) => f.type.startsWith('image/'));
    const room = MAX_PHOTOS - photos.length;
    photoMsg = pics.length < files.length ? 'Kernel can only look at pictures. For a PDF, send a screenshot of the page.'
      : pics.length > room ? `You can send up to ${MAX_PHOTOS} pictures in one message.` : '';
    photos = [...photos, ...pics.slice(0, room).map((blob) => ({ blob, url: URL.createObjectURL(blob) }))];
  }
  function dropPhoto(url: string) { URL.revokeObjectURL(url); photos = photos.filter((p) => p.url !== url); photoMsg = ''; input?.focus(); }
  function clearPhotos() { for (const p of photos) URL.revokeObjectURL(p.url); photos = []; photoMsg = ''; }
  function paste(e: ClipboardEvent) {
    const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
    // Word and spreadsheets put a picture of the text beside the text itself: the words are what's wanted there
    if (!files.length || e.clipboardData?.getData('text/plain')) return;
    e.preventDefault();
    addPhotos(files);
  }
  const hasFiles = (e: DragEvent) => ready && kernel.view === 'chat' && !!e.dataTransfer?.types.includes('Files');
  function dragOver(e: DragEvent) { if (hasFiles(e)) { e.preventDefault(); dropping = true; } }
  function dragLeave(e: DragEvent) { if (!panel?.contains(e.relatedTarget as Node | null)) dropping = false; }
  function drop(e: DragEvent) {
    dropping = false;
    if (!hasFiles(e)) return;
    e.preventDefault();
    addPhotos([...(e.dataTransfer?.files ?? [])]);
    input?.focus();
  }

  /* Under each answer: Copy, and for the newest one Try again and three ways to reword it. Those are sent as ordinary
     messages, so the first answer stays in the chat to compare with. */
  const REWORD = [['Simpler', 'Explain that more simply.'], ['Shorter', 'Make that shorter.'], ['More detail', 'Explain that in more detail.']];
  let copied = $state('');
  let copiedT: ReturnType<typeof setTimeout> | undefined;
  async function copy(m: KMsg) {
    try { await navigator.clipboard.writeText(m.text); copied = m.id; } catch { copied = '!' + m.id; }
    clearTimeout(copiedT);
    copiedT = setTimeout(() => (copied = ''), 2000);
  }
  function toLatest() { stick = true; scroller?.scrollTo({ top: scroller.scrollHeight }); input?.focus(); }

  /* Editing the last message asks it again in the new words, with the same pictures. */
  // (not across a quiz: asking again would throw the quiz away with everything else after the message)
  const lastAsked = $derived.by(() => { const i = chat?.messages.findLastIndex((m) => m.role === 'user') ?? -1; return i >= 0 && !chat!.messages.slice(i + 1).some((m) => m.quiz) ? chat!.messages[i] : undefined; });
  let editing = $state<string | null>(null);
  let editText = $state('');
  function startEdit(m: KMsg) { editing = m.id; editText = m.text; }
  function stopEdit() { editing = null; tick().then(() => input?.focus()); }
  function saveEdit() {
    const t = editText.trim();
    if (!t || kernel.busy) return;
    stopEdit();
    stick = true;
    retry(t);
  }
  $effect(() => { void kernel.current; void kernel.view; editing = null; });
  /** Puts the cursor at the end of a text box that has just appeared, and makes the box fit its words. */
  function typeHere(el: HTMLInputElement | HTMLTextAreaElement) {
    const fit = () => { if (el instanceof HTMLTextAreaElement) { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 220) + 'px'; } };
    fit();
    el.addEventListener('input', fit);
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }

  async function signIn() {
    signingIn = true; signInMsg = '';
    try { kernel.user = await puterSignIn(); refreshAccount(); } catch (e) { signInMsg = (e as Error).message; } finally { signingIn = false; }
  }

  const when = (t: number) => {
    const d = Date.now() - t;
    if (d < 6e4) return 'just now';
    if (d < 36e5) return `${Math.floor(d / 6e4)} min ago`;
    if (d < 864e5) return `${Math.floor(d / 36e5)} h ago`;
    return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  };
  /* Kernel covers a phone's whole screen, so a link to a page here closes it, or the student would see nothing happen. */
  function onLink(e: MouseEvent) {
    const a = (e.target as Element).closest?.<HTMLAnchorElement>('.kx-md a[href]');
    if (!a || a.target || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    if (win.sheet || mobileBeta) closeKernel();
  }
  // a deleted chat can be brought back until the list is left
  let gone = $state.raw<KChat | null>(null);
  $effect(() => { if (kernel.view !== 'history' || !kernel.open) gone = null; });
  const past = $derived(kernel.chats.filter((c) => c.messages.length));
  /* The history: pinned chats first, then by day. Search looks in the titles and in what was said. */
  let find = $state('');
  let naming = $state<string | null>(null);
  let newName = $state('');
  $effect(() => { if (kernel.view !== 'history') { find = ''; naming = null; } });
  const groups = $derived.by(() => {
    if (kernel.view !== 'history') return [];
    const words = find.toLowerCase().split(/\s+/).filter(Boolean);
    const has = (c: KChat) => { const t = [c.title, ...c.messages.map((m) => m.text)].join(' ').toLowerCase(); return words.every((w) => t.includes(w)); };
    const today = new Date().setHours(0, 0, 0, 0);
    const day = (c: KChat) => c.pinned ? 'Pinned' : c.at >= today ? 'Today' : c.at >= today - 864e5 ? 'Yesterday' : c.at >= today - 6 * 864e5 ? 'Last 7 days' : 'Older';
    const by = new Map<string, KChat[]>();
    for (const c of past) if (!words.length || has(c)) by.set(day(c), [...(by.get(day(c)) ?? []), c]);
    return ['Pinned', 'Today', 'Yesterday', 'Last 7 days', 'Older'].flatMap((name) => (by.has(name) ? [{ name, chats: by.get(name)! }] : []));
  });
  function saveName(c: KChat) { if (naming !== c.id) return; naming = null; renameChat(c, newName); }
  const preview = (c: KChat) => c.messages.find((m) => m.role === 'user')?.text ?? (c.context ? 'Past-paper question' : 'Empty chat');

  onMount(() => {
    measure();
    addEventListener('resize', measure);
    startSide();
    initKernel();
    sideReady('kernel');
    const movedT = setTimeout(tellMoved, 1500);
    canTalk = hasLive() || canRecord();
    provider = getAI().provider;
    hasKey = !!keyReady();
    keyName = keyService().name;
    const offAI = onAI((s) => { provider = s.provider; hasKey = !!keyReady(s); keyName = keyService(s).name; });
    const offAsk = listenForAsks();
    const offElse = listenForElsewhere();
    const esc = (e: KeyboardEvent) => {
      // docked, it's part of the page: Escape hides it only from inside
      if (e.key === 'Escape' && helpOpen) { helpOpen = false; helpBox?.querySelector('button')?.focus(); return; }
      if (e.key === 'Escape' && (editing || naming) && panel?.contains(document.activeElement)) { if (editing) stopEdit(); naming = null; return; }
      // Alt+K opens Kernel, or jumps into it when it's open beside the page. (The key's place, not its letter: on a Mac
      // Option+K types a symbol. Ctrl+Alt is how some keyboards type symbols, so that's left alone.)
      if (e.altKey && e.code === 'KeyK' && !e.ctrlKey && !e.metaKey && !document.documentElement.hasAttribute('data-layout-prompt')) {
        e.preventDefault();
        if (!kernel.open) openKernel(); else if (panel?.contains(document.activeElement)) closeKernel(); else input?.focus();
        return;
      }
      if (e.key === 'Escape' && kernel.open && (!docked || panel?.contains(document.activeElement))) closeKernel();
    };
    document.addEventListener('keydown', esc);
    const outside = (e: PointerEvent) => { if (helpOpen && !helpBox?.contains(e.target as Node)) helpOpen = false; };
    document.addEventListener('pointerdown', outside);
    const searched = (e: Event) => { stick = true; askFromSearch(String((e as CustomEvent).detail), ready); };
    addEventListener('arsenal-kernel-ask', searched);
    return () => { removeEventListener('arsenal-kernel-ask', searched); document.removeEventListener('pointerdown', outside); clearTimeout(movedT); removeEventListener('resize', measure); stopTalk(true); offAI(); offAsk(); offElse(); document.removeEventListener('keydown', esc); document.documentElement.classList.remove('kx-open'); };
  });
</script>

<!-- takes the chat, and anything being typed, to the student's own AI app -->
{#snippet elsewhere(c: KChat)}
  <AskElsewhere label="Continue in another AI" prompt={(as) => handoffPrompt(c, as, kernel.draft)} context={c.context} cover={c.context ? handoffCover(c.context) : ''} />
{/snippet}

{#snippet sparkle()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8Z" />
  </svg>
{/snippet}

<AskSelection />

{#if moved}
  <div class="kx-moved" role="status" style:top={`${moved.top}px`} style:right={`${moved.right}px`}>
    <span><b>Kernel moved up here.</b> Press <b>Ask</b> to open your chats.</span>
    <button type="button" class="btn sm" onclick={gotIt}>Got it</button>
  </div>
{/if}

<button type="button" class="kx-fab" class:open={kernel.open} aria-expanded={kernel.open} aria-controls="kernel-panel"
  aria-label={kernel.open ? 'Close Kernel' : 'Ask Kernel, the AI helper'} title={kernel.open ? 'Close' : 'Ask Kernel (beta)'}
  onclick={() => (kernel.open ? closeKernel() : openKernel())}>
  <span class="kx-fab-i chat">{@render sparkle()}</span>
  <span class="kx-fab-i x"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></span>
  {#if kernel.busy && !kernel.open}<i class="kx-fab-dot" aria-hidden="true"></i>{/if}
</button>

{#if mobileBeta && kernel.open}
  <div class="beta-kernel-scrim" role="presentation" onclick={closeKernel}></div>
{/if}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_interactive_supports_focus -->
<div id="kernel-panel" class="kx-panel" class:open={kernel.open} class:docked class:placed={!mobileBeta && !docked && !!placed} class:resizing class:mobile-beta-kernel={mobileBeta}
  role="dialog" aria-modal={mobileBeta && kernel.open ? true : undefined} aria-label="Kernel, the AI helper"
  tabindex={mobileBeta ? -1 : undefined} inert={!kernel.open}
  onpointerenter={lookAround} onfocusin={lookAround}
  ondragover={dragOver} ondragleave={dragLeave} ondrop={drop}
  bind:this={panel} style:--kx-w={size ? size.w + 'px' : null} style:--kx-h={size ? size.h + 'px' : null}
  style:--kx-x={placed ? placed.x + 'px' : null} style:--kx-y={placed ? placed.y + 'px' : null} style:--kx-pw={placed ? placed.w + 'px' : null} style:--kx-ph={placed ? placed.h + 'px' : null}>
  {#if asDock}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div class="db-resize" class:on={side.dragging} role="separator" aria-orientation="vertical" aria-label="Resize Kernel (left and right arrow keys)"
      aria-valuenow={side.w || undefined} tabindex="0" onpointerdown={(e) => sideDrag(e, panel!)} onkeydown={(e) => sideKey(e, panel!)}></div>
  {/if}
  {#if !docked}
    {#each ['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se'] as edge (edge)}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="kx-grip {edge}" onpointerdown={(e) => startDrag(e, edge)}></div>
    {/each}
  {/if}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <header class="kx-head" onpointerdown={(e) => startDrag(e, 'move')} ondblclick={(e) => { if (!mobileBeta && !(e.target as Element).closest('button')) toggleMax(); }}>
    {#if docked}<SideTabs me="kernel" />{/if}
    <div class="kx-title" class:sr-only={docked}>
      <span class="kx-logo">{@render sparkle()}<i class="kx-online" class:off={!ready} aria-hidden="true"></i></span>
      <div>
        <b>Kernel <span class="kx-beta">Beta</span></b>
        <small>{kernel.view === 'history' ? 'Your chats' : kernel.view === 'settings' ? 'Settings' : kernel.view === 'quiz' ? 'Quiz' : !ready ? 'Sign in to start' : kernel.busy ? 'Typing…' : 'Your AI study buddy'}</small>
      </div>
    </div>
    <div class="kx-actions">
      <button type="button" class="kx-icon-btn" title="New chat" aria-label="New chat" onclick={() => newChat()}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      </button>
      <button type="button" class="kx-icon-btn" class:on={kernel.view === 'history'} title="Chat history" aria-label="Chat history" aria-pressed={kernel.view === 'history'}
        onclick={() => (kernel.view = kernel.view === 'history' ? 'chat' : 'history')}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></svg>
      </button>
      <button type="button" class="kx-icon-btn" class:on={kernel.view === 'settings'} title="Settings" aria-label="Kernel settings" aria-pressed={kernel.view === 'settings'}
        onclick={() => (kernel.view = kernel.view === 'settings' ? 'chat' : 'settings')}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" /></svg>
      </button>
      <button type="button" class="kx-icon-btn kx-maxbtn" title={maxed ? 'Restore size' : 'Maximise'} aria-label={maxed ? 'Restore size' : 'Maximise'} aria-pressed={maxed} onclick={toggleMax}>
        {#if maxed}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" /></svg>
        {:else}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" /></svg>
        {/if}
      </button>
      {#if side.can}
        <button type="button" class="kx-icon-btn" title={docked ? 'Pop out' : 'Dock to the side'} aria-label={docked ? 'Pop out as a floating window' : 'Keep it open beside the page'} onclick={() => dockKernel(!docked)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5" />{#if docked}<rect x="11" y="11" width="7" height="6" rx="1" />{:else}<path d="M14 4v16M7 10l2 2-2 2" />{/if}</svg>
        </button>
      {/if}
      <button type="button" class="kx-icon-btn" title={docked ? 'Hide' : 'Minimise'} aria-label={docked ? 'Hide Kernel (it keeps your place)' : 'Close Kernel'} onclick={closeKernel}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{#if docked}<path d="M6 6l6 6-6 6M13 6l6 6-6 6" />{:else}<path d="M6 9l6 6 6-6" />{/if}</svg>
      </button>
    </div>
  </header>

  {#if allowance}
    <div class="kx-meter" title="Puter's free allowance is monthly and doesn't roll over">
      <div class="kx-bar" class:low={allowance.share < 0.15}><i style:width="{Math.round(allowance.share * 100)}%"></i></div>
      <span>
        <b>{Math.round(allowance.share * 100)}%</b> left this month
        {#if allowance.questions !== null} · ≈ {allowance.questions} question{allowance.questions === 1 ? '' : 's'} (≈ {allowance.perDay}/day){/if}
      </span>
    </div>
  {/if}

  {#if kernel.view === 'settings'}
    <div class="kx-body"><KernelSettings /></div>
  {:else if kernel.view === 'quiz'}
    <div class="kx-body"><QuizSetup /></div>
  {:else if kernel.view === 'history'}
    <div class="kx-body">
      <div role="status">
        {#if gone}
          <div class="kx-undo"><span>Deleted “{gone.title}”</span>
            <button type="button" class="btn sm" onclick={() => { if (gone) undeleteChat(gone); gone = null; }}>Undo</button></div>
        {/if}
      </div>
      {#if past.length}
        {#if past.length > 4 || find}
          <input class="kx-find" type="search" placeholder="Search your chats" aria-label="Search your chats" bind:value={find} />
        {/if}
        {#each groups as g (g.name)}
          <h3 class="kx-h kx-day">{g.name}</h3>
          <ul class="kx-history">
            {#each g.chats as c (c.id)}
              <li class:current={c.id === kernel.current}>
                {#if naming === c.id}
                  <form class="kx-name" onsubmit={(e) => { e.preventDefault(); saveName(c); }}>
                    <input use:typeHere bind:value={newName} maxlength="80" aria-label="Chat name" onblur={() => saveName(c)} />
                  </form>
                {:else}
                  <button type="button" class="kx-hrow" onclick={() => selectChat(c.id)}>
                    <b>{c.title}</b>
                    <small>{c.title !== preview(c) && (c.context || c.named) ? preview(c) + ' · ' : ''}{when(c.at)}</small>
                  </button>
                  <button type="button" class="kx-icon-btn sm" class:on={c.pinned} aria-pressed={!!c.pinned} aria-label={`Pin chat: ${c.title}`} title={c.pinned ? 'Unpin' : 'Pin to the top'} onclick={() => pinChat(c)}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4h6l-1 6 3 3v2H7v-2l3-3ZM12 15v5" /></svg>
                  </button>
                  <button type="button" class="kx-icon-btn sm" aria-label={`Rename chat: ${c.title}`} title="Rename" onclick={() => { newName = c.title; naming = c.id; }}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19Z" /></svg>
                  </button>
                  <button type="button" class="kx-icon-btn sm" aria-label={`Delete chat: ${c.title}`} title="Delete" onclick={() => (gone = deleteChat(c.id))}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
                  </button>
                {/if}
              </li>
            {/each}
          </ul>
        {:else}
          <p class="kx-empty">No chats with “{find}”.</p>
        {/each}
      {:else}
        <p class="kx-empty">No chats yet. Ask Kernel something, or press <b>Ask Kernel</b> on any past-paper question.</p>
      {/if}
    </div>
  {:else}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="kx-body kx-chat" bind:this={scroller} onscroll={onScroll} onclick={onLink}>
      {#if chat?.context}
        {@const cx = chat.context}
        {#if chat.also?.length || nearby}
          <div class="kx-qs" role="group" aria-label="Questions in this chat">
            {#each [cx, ...(chat.also ?? [])].sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true })) as c (c.id)}
              <span class="kx-q" class:on={c.id === cx.id}>
                <button type="button" aria-pressed={c.id === cx.id} disabled={kernel.busy} onclick={() => { if (chat && c.id !== cx.id) lookAt(chat, $state.snapshot(c)); }}>{c.title}</button>
                <button type="button" aria-label={`Take ${c.title} out of this chat`} title="Remove" disabled={kernel.busy} onclick={() => chat && putAway(chat, c.id)}>×</button>
              </span>
            {/each}
            {#if nearby}<button type="button" class="kx-re" disabled={kernel.busy} onclick={addNearby}>+ Add Q{nearby.question}, on your screen</button>{/if}
          </div>
        {/if}
        <div class="kx-context">
          <div class="kx-ctx-head">
            <div><b>{cx.title}</b><small>{cx.subtitle ? cx.subtitle + ' · ' : ''}{cx.marks} mark{cx.marks === 1 ? '' : 's'}</small></div>
            <a class="kx-ctx-link" href={mapHrefToLayout(cx.href, getLayout())}>Open</a>
          </div>
          <div class="kx-crops">
            {#each cx.qp as u (u)}<img src={u} alt="" loading="lazy" decoding="async" />{/each}
          </div>
          <p class="kx-fine">{cx.unanswered ? 'Kernel can see this question. It gets the answer once you have picked one.' : cx.noMs ? 'Kernel can see this question. Pearson hasn’t published its mark scheme yet.' : 'Kernel can see this question and its official mark scheme.'}</p>
        </div>
      {/if}

      {#if provider === 'puter' && kernel.user === null}
        <div class="kx-gate">
          <p><b>Sign in to use Kernel.</b> It's free: Kernel runs on your own free Puter account, so the site never pays and never sees a key.</p>
          <button type="button" class="btn primary" disabled={signingIn} onclick={signIn}>{signingIn ? 'Opening…' : 'Sign in with Puter'}</button>
          {#if signInMsg}<p class="kx-msg bad" role="alert">{signInMsg}</p>{/if}
          <button type="button" class="kx-link" onclick={() => (kernel.view = 'settings')}>Or use your own free Gemini, OpenRouter or Groq key</button>
        </div>
      {:else if provider !== 'puter' && !ready}
        <div class="kx-gate">
          <p><b>{provider === 'gemini' ? 'Add your Gemini key' : keyName === 'Another address' ? 'Add your AI service’s address' : `Add your ${keyName} key`}</b> in settings to use Kernel.</p>
          <button type="button" class="btn primary" onclick={() => (kernel.view = 'settings')}>Open settings</button>
        </div>
      {/if}

      {#if !chat || chat.messages.length === 0}
        <div class="kx-hello">
          {#if !chat?.context}
            <p class="kx-hi"><b>Hi, I'm Kernel.</b> Ask me about anything in IAL Physics, Chemistry, Biology or Maths, or send a photo of a question or your working.</p>
          {/if}
          <div class="kx-suggest">
            {#each chat?.context ? SUGGEST_Q : onQuestion ? SUGGEST_PAGE : SUGGEST as sgt (sgt)}
              <button type="button" disabled={!ready || kernel.busy} onclick={() => { stick = true; send(sgt); }}>{sgt}</button>
            {/each}
            {#if !chat?.context}<button type="button" onclick={() => (kernel.view = 'quiz')}>Quiz me with past-paper questions</button>{/if}
          </div>
        </div>
      {:else}
        <ol class="kx-msgs" role="log" aria-live="polite" aria-relevant="additions" aria-busy={kernel.busy} aria-label="Kernel conversation">
          {#each chat.messages as m (m.id)}
            <li class="kx-msg-row {m.role}">
              {#if m.role === 'user'}
                {#if editing === m.id}
                  <form class="kx-edit" onsubmit={(e) => { e.preventDefault(); saveEdit(); }}>
                    <textarea use:typeHere bind:value={editText} rows="1" aria-label="Edit your message"
                      onkeydown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); saveEdit(); } }}></textarea>
                    <div><button type="button" class="btn sm" onclick={stopEdit}>Cancel</button><button type="submit" class="btn sm primary" disabled={!editText.trim()}>Ask again</button></div>
                  </form>
                {:else}
                  {#if m === lastAsked && !kernel.busy && ready}
                    <button type="button" class="kx-icon-btn sm kx-pen" aria-label="Edit your message" title="Edit" onclick={() => startEdit(m)}>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19Z" /></svg>
                    </button>
                  {/if}
                  <div class="kx-bubble">
                    {#if m.photo}
                      <div class="kx-photos" class:many={m.more?.length}>{#each [m.photo, ...(m.more ?? [])] as src, i (i)}<img class="kx-photo" {src} alt={m.more?.length ? `Attached, ${i + 1}` : 'Attached'} />{/each}</div>
                    {/if}
                    {#if m.quote}<blockquote class="kx-quoted">{m.quote}</blockquote>{/if}
                    <!-- a typed answer carried in from a paper has its maths in $...$: shown set out, as on the paper page -->
                    {#if render && /\$[^$]+\$/.test(m.text)}<div class="kx-md">{@html render(m.text)}</div>{:else}<p>{m.text}</p>{/if}
                  </div>
                {/if}
              {:else}
                <div class="kx-answer">
                  {#if m.follow}<p class="kx-follow">Carried on in {m.follow}</p>{/if}
                  {#if m.tools?.length}
                    <ul class="kx-tools" aria-label="What Kernel did">
                      {#each m.tools as t, i (i)}<li>{t}</li>{/each}
                    </ul>
                  {/if}
                  {#if m.text}
                    {#if render}<div class="kx-md">{@html render(m.text)}</div>{:else}<p class="kx-plain">{m.text}</p>{/if}
                  {:else if !m.error && (!m.quiz || m.live)}
                    <span class="kx-typing" aria-label="Kernel is thinking"><i></i><i></i><i></i></span>
                  {/if}
                  {#if m.quiz}<QuizCard quiz={m.quiz} {ready} again={() => (kernel.view = 'quiz')} />{/if}
                  {#if m.error}
                    <p class="kx-msg bad" role="alert">{m.error}</p>
                    {#if m === chat.messages.at(-1)}
                      <button type="button" class="btn" onclick={() => { stick = true; retry(); }}>Try again</button>
                      {#if m.before}<button type="button" class="btn" onclick={() => swapAnswer(m)}>Back to the earlier answer</button>{/if}
                      <div class="kx-handoff">
                        <p class="kx-fine">Have Claude, ChatGPT or Gemini? Carry on there with your own account:</p>
                        {@render elsewhere(chat)}
                      </div>
                    {/if}
                  {/if}
                </div>
                {#if m.text && !m.live}
                  {@const last = m === chat.messages.at(-1) && !m.error && !kernel.busy && !m.quiz}
                  <div class="kx-acts" aria-live="off">
                    <button type="button" class="kx-icon-btn sm" aria-label="Copy this answer" title="Copy" onclick={() => copy(m)}>
                      {#if copied === m.id}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>{:else}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></svg>{/if}
                    </button>
                    <span class="kx-fine" role="status">{copied === m.id ? 'Copied' : copied === '!' + m.id ? 'Couldn’t copy' : ''}</span>
                    {#if last}
                      {#if ready}
                        <button type="button" class="kx-icon-btn sm" aria-label="Try again" title="Try again" onclick={() => { stick = true; retry(); }}>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.5-5.8L20 8.5" /><path d="M20 3.5v5h-5" /></svg>
                        </button>
                        {#each REWORD as [label, ask] (label)}<button type="button" class="kx-re" title={ask} onclick={() => { stick = true; send(ask); }}>{label}</button>{/each}
                      {/if}
                      {#if m.before}<button type="button" class="kx-re" onclick={() => swapAnswer(m)}>Other version</button>{/if}
                      {@render elsewhere(chat)}
                    {/if}
                  </div>
                {/if}
              {/if}
            </li>
          {/each}
        </ol>
      {/if}
    </div>

    <form class="kx-composer" onsubmit={(e) => { e.preventDefault(); submit(); }}>
      {#if !stick && chat?.messages.length}
        <button type="button" class="kx-latest" aria-label="Jump to the latest message" title="Latest" onclick={toLatest}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12l7 7 7-7" /></svg>
        </button>
      {/if}
      {#if kernel.quote}
        <div class="kx-quote"><span><b>About:</b> {kernel.quote}</span><button type="button" aria-label="Remove the selected words" onclick={() => { kernel.quote = ''; input?.focus(); }}>×</button></div>
      {/if}
      {#if photos.length}
        <div class="kx-attached">
          {#each photos as p, i (p.url)}
            <div class="kx-attach"><img src={p.url} alt={`Picture ${i + 1} to send`} /><button type="button" aria-label={`Remove picture ${i + 1}`} onclick={() => dropPhoto(p.url)}>×</button></div>
          {/each}
        </div>
      {/if}
      <div class="kx-tools-row">
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="kx-help" bind:this={helpBox} onkeydown={helpKey}>
          <button type="button" class="kx-re" aria-haspopup="menu" aria-expanded={helpOpen} title="How should Kernel help?" onclick={toggleHelp}>{help.label}
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6" /></svg></button>
          {#if helpOpen}
            <div class="kx-menu" role="menu" aria-label="How should Kernel help?">
              {#each HELP as h (h.id)}
                <button type="button" role="menuitemradio" aria-checked={h.id === kernel.help} onclick={() => { setHelp(h.id); helpOpen = false; input?.focus(); }}><b>{h.label}</b><small>{h.about}</small></button>
              {/each}
            </div>
          {/if}
        </div>
        <button type="button" class="kx-re" onclick={() => (kernel.view = 'quiz')}>Quiz me</button>
      </div>
      <div class="kx-inputrow">
        {#if recBar}
          <button type="button" class="kx-icon-btn kx-rec-bin" title="Discard recording" aria-label="Discard recording" onclick={() => stopTalk(true)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
          </button>
          <div class="kx-rec" class:done={transcribing} role="status" aria-label={transcribing ? 'Transcribing your recording' : `Recording, ${clock(recSecs)}`}>
            {#if transcribing}
              <span class="kx-rec-label">Transcribing…</span>
            {:else}
              <i class="kx-rec-dot" aria-hidden="true"></i><span class="kx-rec-time">{clock(recSecs)}</span>
            {/if}
            <span class="kx-wave" aria-hidden="true">{#each levels as l, i (i)}<i style:--l={l}></i>{/each}</span>
          </div>
        {:else}
        <button type="button" class="kx-icon-btn" title="Attach photos (or paste or drop them)" aria-label="Attach photos" disabled={!ready || photos.length >= MAX_PHOTOS} onclick={() => fileIn?.click()}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4Z" /><circle cx="12" cy="13" r="3.5" /></svg>
        </button>
        <textarea
          bind:this={input}
          bind:value={kernel.draft}
          rows="1"
          placeholder={chat?.context ? 'Ask about this question…' : 'Ask Kernel anything…'}
          aria-label="Message Kernel"
          disabled={!ready}
          oninput={grow}
          onpaste={paste}
          onkeydown={keydown}
        ></textarea>
        {/if}
        {#if canTalk}
          {#if recBar}
            <button type="button" class="kx-icon-btn kx-mic kx-rec-done" class:busy={transcribing} disabled={transcribing} onclick={talk}
              aria-label="Done: transcribe the recording" title="Done: transcribe it">
              {#if transcribing}
                <span class="kx-spin" aria-hidden="true"></span>
              {:else}
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              {/if}
            </button>
          {:else}
            <button type="button" class="kx-icon-btn kx-mic" class:on={listening} disabled={!ready || transcribing} onclick={talk}
              aria-pressed={listening} aria-label={listening ? 'Stop voice typing' : 'Voice typing'}
              title={listening ? 'Listening… click to stop' : 'Voice typing'}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
            </button>
          {/if}
        {/if}
        <button type="submit" class="kx-send" class:stop={kernel.busy} disabled={!ready || recBar || (!kernel.busy && !kernel.draft.trim() && !photos.length && !kernel.quote)}
          aria-label={kernel.busy ? 'Stop' : 'Send'} title={kernel.busy ? 'Stop' : 'Send'}>
          {#if kernel.busy}
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" /></svg>
          {:else}
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
          {/if}
        </button>
      </div>
      {#if photoMsg}<p class="kx-fine kx-micmsg" role="alert">{photoMsg}</p>{/if}
      {#if micMsg}<p class="kx-fine kx-micmsg" role="alert">{micMsg}</p>
      {:else if micNote}<p class="kx-fine kx-micnote" role="status">{micNote}</p>{/if}
      <input bind:this={fileIn} type="file" accept="image/*" multiple hidden onchange={pick} />
      <p class="kx-fine kx-disclaim">Kernel is in beta and can make mistakes. Check important answers against the mark scheme.</p>
    </form>
  {/if}
  {#if dropping}<div class="kx-drop" aria-hidden="true"><b>Drop your pictures here</b></div>{/if}
</div>

<style>
  .beta-kernel-scrim{position:fixed;inset:0;z-index:124;background:color-mix(in srgb,var(--shadow) 48%,transparent)}
  .kx-panel.mobile-beta-kernel{inset:var(--beta-panel-top,0px) 0 auto;width:100%;
    height:min(90dvh,var(--beta-panel-vh,100dvh));z-index:125;box-sizing:border-box;
    border:0;border-bottom:1px solid var(--rim);border-radius:0 0 var(--r-xl) var(--r-xl);
    padding-top:env(safe-area-inset-top,0px);transform-origin:50% 0;transform:translateY(-20px);
    transition:transform 180ms var(--ease-out),opacity 180ms,visibility 0s 180ms}
  .kx-panel.mobile-beta-kernel.open{transform:none;transition-delay:0s}
  .kx-panel.mobile-beta-kernel .kx-head{cursor:auto;touch-action:auto}
  .mobile-beta-kernel :is(.kx-grip,.kx-maxbtn){display:none}
  .mobile-beta-kernel .kx-body{min-height:0;overscroll-behavior:contain;scrollbar-width:none}
  .mobile-beta-kernel .kx-body::-webkit-scrollbar{display:none}
  .mobile-beta-kernel .kx-composer textarea{font-size:16px}
  :global(:root[data-motion="reduced"]) .kx-panel.mobile-beta-kernel{transition:none}
  @media(prefers-reduced-motion:reduce){.kx-panel.mobile-beta-kernel{transition:none}}
</style>
