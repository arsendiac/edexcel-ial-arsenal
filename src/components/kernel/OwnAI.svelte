<script lang="ts">
  /* "Use in your own AI" on a paper, a topic or the question bank: takes those questions to the student's own Claude, ChatGPT or Gemini. This is
     only the button and the card's frame; what's in the card (OwnAICard.svelte) and the PDF maker (ownAi.ts) load when
     it's first pointed at or opened, so a page nobody uses it on pays nothing for it.

     The card is a popover, so the browser closes it on Escape or a click elsewhere, and nothing on the page can cut it off. */
  import type { OwnPaper } from '../../lib/kernel/ownAi';

  let { paper }: { paper: OwnPaper } = $props();
  type Card = typeof import('./OwnAICard.svelte').default;
  let Card = $state.raw<Card | null>(null);
  let open = $state(false);
  let failed = $state(false);
  let btn = $state<HTMLButtonElement>();
  let box = $state<HTMLDivElement>();

  const load = () => import('./OwnAICard.svelte').then((m) => { Card = m.default; failed = false; }, () => { failed = true; });
  /* Under the button, kept on the screen; where there's little room below, it
     scrolls inside itself, and only moves up over the button when there's hardly any. */
  function place() {
    if (!btn || !box) return;
    const r = btn.getBoundingClientRect(), w = document.documentElement.clientWidth;
    box.style.maxHeight = `${Math.round(Math.min(innerHeight - 16, Math.max(300, innerHeight - r.bottom - 14)))}px`;
    box.style.left = `${Math.round(Math.max(8, Math.min(r.left, w - box.offsetWidth - 8)))}px`;
    box.style.top = `${Math.round(Math.max(8, Math.min(r.bottom + 6, innerHeight - box.offsetHeight - 8)))}px`;
  }
  function toggle() {
    void load();
    // popovertarget opens and closes it; browsers without popovers show it by its class alone
    if (typeof box?.showPopover !== 'function') open = !open;
  }
  function close() {
    if (typeof box?.hidePopover === 'function') box.hidePopover(); else open = false;
    btn?.focus();
  }
  $effect(() => {
    if (!open || !box) return;
    const ro = new ResizeObserver(place);
    ro.observe(box);
    addEventListener('scroll', place, true);
    addEventListener('resize', place);
    place();
    return () => { ro.disconnect(); removeEventListener('scroll', place, true); removeEventListener('resize', place); };
  });
</script>

<div class="own-ai">
  <button type="button" class="btn" bind:this={btn} popovertarget="own-card" aria-expanded={open} aria-haspopup="dialog" onpointerenter={() => void load()} onclick={toggle}>Use in your own AI</button>
  <div class="kx-else-card own-card" class:on={open} id="own-card" bind:this={box} popover="auto" role="dialog" aria-label="Use {paper.set ? 'these questions' : 'this paper'} in Claude, ChatGPT or Gemini"
    ontoggle={(e) => { open = e.newState === 'open'; }}>
    {#if Card}<Card {paper} {close} />
    {:else}<p class="kx-cc-msg" role="status">{failed ? 'This couldn’t load. Check your connection and try again.' : 'Getting ready…'}</p>{/if}
  </div>
</div>
