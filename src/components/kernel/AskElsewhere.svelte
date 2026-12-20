<script lang="ts">
  /* The small button next to an "Ask Kernel" button in a Svelte component: copies the same question for the
     student's own Claude, ChatGPT or Gemini (see handoff.ts), and shows a card saying what was copied. The
     past-paper pages use plain-HTML copies of this markup instead (AskElsewhere.astro), run by
     listenForElsewhere() in handoff.ts, so keep the two in step. */
  import { showCopyCard, type SendAs } from '../../lib/kernel/handoff';
  import type { KContext } from '../../lib/kernel/store.svelte';

  let { prompt, context, cover, label, sm = false }: {
    /** what to ask, worded for how it travels (handoff.ts SendAs). May be async: the copy waits for it. */
    prompt: (as: SendAs) => string | Promise<string>;
    /** a past-paper question: then the copy is one picture with the question and its mark scheme, or a PDF */
    context?: KContext;
    /** a whole chat (handoff.ts handoffCover): words for the PDF that goes with a long one, '' if it has no question */
    cover?: string;
    /** words beside the icon, where there's room */
    label?: string;
    sm?: boolean;
  } = $props();

  let root = $state<HTMLElement>();
</script>

<span class="kx-else" class:sm bind:this={root}>
  <button type="button" class="btn kx-else-go" class:sm title="Copy this for Claude, ChatGPT or Gemini" aria-label={label ? undefined : 'Copy this for Claude, ChatGPT or Gemini'} onclick={() => root && showCopyCard(root, { prompt, context, cover })}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></svg>{#if label}<span>{label}</span>{/if}
  </button>
  <span class="kx-else-card" role="dialog" aria-label="Ask Claude, ChatGPT or Gemini" popover="manual"></span>
</span>
