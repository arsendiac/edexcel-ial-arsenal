<script lang="ts">
  /* Keyboard shortcuts help modal, opened with ? (outside text inputs) or from Settings / Ctrl+K.
     Lists site-wide navigation keys, lab 3D/canvas controls, and past-paper shortcuts. */
  import { onMount } from 'svelte';
  import { focusTrap } from '../../lib/a11y';
  import { rememberSheetScroll } from './settingsHelpSheet';

  let open = $state(false);
  let onSim = $state(false);
  const rememberScroll = rememberSheetScroll();

  function close() { open = false; }

  onMount(() => {
    onSim = document.body.classList.contains('sim');
    const onOpen = () => { open = true; };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable || t.tagName === 'MATH-FIELD')) return;
      e.preventDefault();
      open = !open;
    };
    window.addEventListener('arsenal-shortcuts', onOpen);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('arsenal-shortcuts', onOpen);
      document.removeEventListener('keydown', onKey);
    };
  });
</script>

{#if open}
  <div class="modal-bg beta-reference-scrim" role="presentation" onclick={close}>
    <div
      class="modal-box glass kb-modal beta-reference-sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kb-title"
      tabindex="-1"
      use:focusTrap={close}
      onclick={(e) => e.stopPropagation()}
      onkeydown={(e) => e.key === 'Escape' && close()}
    >
      <div class="kb-head">
        <h2 id="kb-title">Keyboard shortcuts</h2>
        <button type="button" class="modal-x" aria-label="Close keyboard shortcuts" onclick={close}>✕</button>
      </div>

      <div class="beta-reference-content" use:rememberScroll>
      <section class="kb-sec">
        <h3>Site-wide</h3>
        <ul class="kb-list">
          <li><span>Search, or do anything</span><span class="kb-keys"><kbd>Ctrl</kbd><kbd>K</kbd> / <kbd>⌘</kbd><kbd>K</kbd></span></li>
          <li><span>In search: what else a result can do</span><span class="kb-keys"><kbd>→</kbd></span></li>
          <li><span>Formula &amp; Data Booklet</span><span class="kb-keys"><kbd>Alt</kbd><kbd>B</kbd></span></li>
          <li><span>Kernel, the AI helper</span><span class="kb-keys"><kbd>Alt</kbd><kbd>K</kbd></span></li>
          <li><span>Show / hide this help</span><span class="kb-keys"><kbd>?</kbd></span></li>
          <li><span>Close open dialog or panel</span><span class="kb-keys"><kbd>Esc</kbd></span></li>
          <li><span>Move between controls</span><span class="kb-keys"><kbd>Tab</kbd> / <kbd>Shift</kbd><kbd>Tab</kbd></span></li>
          <li><span>Skip to main content (at top of page)</span><span class="kb-keys"><kbd>Tab</kbd> then <kbd>Enter</kbd></span></li>
        </ul>
      </section>

      <section class="kb-sec">
        <h3>3D &amp; interactive labs{onSim ? ' (this page)' : ''}</h3>
        <ul class="kb-list">
          <li><span>Rotate 3D view (when canvas is focused)</span><span class="kb-keys"><kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd></span></li>
          <li><span>Zoom in / out in 3D view</span><span class="kb-keys"><kbd>+</kbd> / <kbd>−</kbd></span></li>
          <li><span>Reset 3D camera</span><span class="kb-keys"><kbd>R</kbd></span></li>
          <li><span>Move focused point or component</span><span class="kb-keys"><kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd></span></li>
        </ul>
      </section>

      <div class="kb-foot">
        <a href="/accessibility/">Accessibility statement</a>
        <button type="button" class="btn" onclick={() => { close(); setTimeout(() => window.dispatchEvent(new CustomEvent('arsenal-a11y')), 0); }}>Accessibility settings</button>
      </div>
      </div>
    </div>
  </div>
{/if}
