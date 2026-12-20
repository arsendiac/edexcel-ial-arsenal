<script lang="ts">
  /* What's in the "Use in your own AI" card: the study pack (of a paper, a topic or a selection), the paper's link (where it has a text page), and setting
     the app up as a tutor. Every step says what to do next in the other app, because the site can't do it for them. */
  import { LOGOS, canSharePdf, copyText, download } from '../../lib/kernel/handoff';
  import { countShown, linkPrompt, packPrompt, studyPack, type OwnPaper, type Pack } from '../../lib/kernel/ownAi';
  import TutorSetup from './TutorSetup.svelte';
  import { onMount } from 'svelte';

  let { paper, close }: { paper: OwnPaper; close: () => void } = $props();
  let share = $state(-1);            // how much of the PDF is made, 0 to 1; -1 when it isn't being made
  let pdf = $state.raw<Pack | null>(null);
  let msg = $state('');
  let linkMsg = $state('');
  let hand = $state('');             // text to copy by hand, when the browser won't
  const canShare = canSharePdf();
  // a topic's pack holds the questions its type filter shows, so a change there means a new pack
  const fromPage = $derived(!!paper.set && !paper.set.items);
  let count = $state(0);
  onMount(() => {
    const look = () => { if (fromPage) count = countShown(); pdf = null; msg = ''; };
    look();
    document.addEventListener('papers:filter', look);
    return () => document.removeEventListener('papers:filter', look);
  });
  const name = $derived(`${paper.id}_study_pack.pdf`);
  const NO_COPY = 'Your browser didn’t let the site copy. Select the text below and copy it.';

  async function make() {
    if (share >= 0) return;
    msg = ''; hand = '';
    const copied = copyText(packPrompt(paper));   // before anything is waited for, or the browser refuses
    try {
      if (!pdf) { share = 0; pdf = await studyPack(paper, (n) => (share = n)); }
      download(pdf.blob, name);
      const cut = pdf.used < pdf.of ? `It has the first ${pdf.used} of ${pdf.of}, as many as an AI app can look at. ` : '';
      if (await copied) msg = cut + 'Saved, and the message to send with it is copied. In your AI app, attach the PDF with the + or paperclip button, paste, and send.';
      else { msg = `${cut}PDF saved. ${NO_COPY}`; hand = packPrompt(paper); }
    } catch { msg = 'Couldn’t load all the pictures. Check your connection and try again.'; }
    finally { share = -1; }
  }
  async function send() {
    if (!pdf) return;
    try {
      await navigator.share({ files: [new File([pdf.blob], name, { type: 'application/pdf' })], text: packPrompt(paper), title: paper.title });
      msg = 'Sent. If the app shows only the PDF, paste the message too: it’s still copied.';
    } catch (e) { if ((e as Error).name !== 'AbortError') msg = 'Sharing didn’t work here. Attach the saved PDF instead.'; }
  }
  async function again() { if (await copyText(packPrompt(paper))) msg = 'Message copied again. Paste it next to the PDF.'; else { msg = NO_COPY; hand = packPrompt(paper); } }
  async function link() {
    hand = '';
    if (await copyText(linkPrompt(paper))) linkMsg = 'Copied. Paste it into your AI app and send.';
    else { linkMsg = NO_COPY; hand = linkPrompt(paper); }
  }
</script>

<div class="kx-cc-head"><span class="kx-cc-logos">{@html LOGOS}</span><b>Use {paper.set ? 'these questions' : 'this paper'} in your own AI</b><button type="button" class="kx-cc-x" aria-label="Close" onclick={close}>×</button></div>

<section>
  <h3>Study pack</h3>
  <p>One PDF: {paper.set ? (fromPage ? `the ${count} question part${count === 1 ? '' : 's'} on this page,` : 'the questions you found,') : 'every question'} as printed{paper.ms ? ', each with its official mark scheme' : '. There’s no mark scheme yet'}. {paper.set ? 'Your AI can teach you, or test you with real questions.' : 'Best for marking and for questions with diagrams.'}</p>
  <div class="kx-cc-row">
    <button type="button" class="btn sm primary" disabled={share >= 0 || (fromPage && !count)} onclick={make}>{share >= 0 ? `Making it… ${Math.round(share * 100)}%` : pdf ? 'Save it again' : 'Make the PDF'}</button>
    {#if pdf && share < 0}
      {#if canShare}<button type="button" class="btn sm" onclick={send}>Share to app</button>{/if}
      <button type="button" class="btn sm" onclick={again}>Copy the message</button>
    {/if}
  </div>
  <p class="own-msg" role="status">{msg}</p>
  <p class="kx-cc-why">Some ChatGPT plans read only the words in a PDF, not the pictures. If it says it can’t see them, {paper.set?.items ? 'open the question’s own paper and ' : ''}use the copy button beside “Ask Kernel” on the question instead: that sends a picture.</p>
</section>

{#if paper.text}
  <section>
    <h3>Link</h3>
    <p>A message with a link your AI can open and read. Quick, but no diagrams, and only multiple-choice answers.</p>
    <div class="kx-cc-row"><button type="button" class="btn sm" onclick={link}>Copy message with link</button></div>
    <p class="own-msg" role="status">{linkMsg}</p>
  </section>
{/if}
{#if hand}<textarea class="kx-cc-text" readonly rows="5" aria-label="The message, to copy by hand" onfocus={(e) => e.currentTarget.select()}>{hand}</textarea>{/if}

<details>
  <summary>Set up your AI as a tutor</summary>
  <TutorSetup />
</details>
