<script lang="ts">
  /* The header of the question list's window (<aside id="pq-ex">): what it lists, its buttons, and the resize handle
     in the gutter beside it. Plain markup, so the paper and topic pages can render it without hydrating it; the
     clicks and drags are handled by explorerDock.ts, through the data-ex-* attributes. */
  let { cap, title, noun }: { cap: string; title: string; noun: string } = $props();
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div class="pq-ex-resize" data-ex-resize role="separator" aria-orientation="vertical" tabindex="0" aria-valuenow="240" aria-valuemin="208" aria-valuemax="560"
  aria-label={`Resize the ${noun} (left and right arrow keys)`}></div>
<div class="pq-ex-head">
  <div><span class="pq-ex-cap">{cap}</span><b>{title}</b></div>
  <div class="pq-ex-btns">
    <button type="button" class="modal-x pq-ex-dock" data-ex-dock aria-label={`Keep the ${noun} open beside the page`} title="Keep open beside the page">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M10 4v16M17 10l-2 2 2 2" /></svg>
    </button>
    <button type="button" class="modal-x pq-ex-drop" data-ex-drop aria-label={`Open the ${noun} as a dropdown instead`} title="Dropdown instead">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M10 4v16M14.5 10l2 2-2 2" /></svg>
    </button>
    <button type="button" class="modal-x pq-ex-hide" data-ex-hide aria-label={`Hide the ${noun}`} title="Hide">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6l-6 6 6 6M11 6l-6 6 6 6" /></svg>
    </button>
    <button type="button" class="modal-x pq-ex-x" data-ex-close aria-label="Close">✕</button>
  </div>
</div>
