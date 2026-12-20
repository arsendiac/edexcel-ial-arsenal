<script lang="ts">
  /* One-time welcome dialog announcing the flat redesign (Beta) and letting students pick between Classic and
     New (Beta). Shown only when no layout choice has been saved yet (localStorage 'arsenal-layout' is null).
     Either choice is saved locally and can be switched back and forth any time from Settings (PerfPicker.svelte)
     or Quick Search (Ctrl+K / ⌘K). */
  import { onMount } from 'svelte';
  import { focusTrap, announce } from '../../lib/a11y';
  import { getSavedLayout, getLayout, setLayout, type LayoutChoice } from '../../lib/layoutChoice';

  let open = $state(false);
  let onFlatPage = $state(false);

  onMount(() => {
    onFlatPage = document.documentElement.getAttribute('data-ui') === 'flat';
    if (getSavedLayout() === null) {
      open = true;
    }
    const blockCmd = (e: KeyboardEvent) => {
      if (open && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', blockCmd, true);
    return () => {
      window.removeEventListener('keydown', blockCmd, true);
      document.documentElement.removeAttribute('data-layout-prompt');
    };
  });

  $effect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.toggleAttribute('data-layout-prompt', open);
    }
  });

  function choose(choice: LayoutChoice) {
    const alreadyThere = (choice === 'next') === onFlatPage;
    const saved = setLayout(choice, { navigate: !alreadyThere });
    open = false;
    if (saved) {
      announce(choice === 'next' ? 'Selected new redesign (Beta)' : 'Selected classic layout');
    } else if (!alreadyThere) {
      announce('Could not save layout preference in browser storage');
    }
  }

  function dismiss() {
    // Closing with ✕, Escape or backdrop keeps whichever layout the student is currently viewing so we never nag twice.
    const current = getLayout();
    open = false;
    setLayout(current, { navigate: false });
  }
</script>

{#if open}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="modal-bg lp-bg" role="presentation" onclick={dismiss}>
    <div
      class="modal-box glass lp-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lp-title"
      aria-describedby="lp-desc"
      tabindex="-1"
      use:focusTrap={dismiss}
      onclick={(e) => e.stopPropagation()}
      onkeydown={(e) => e.key === 'Escape' && dismiss()}
    >
      <div class="modal-head lp-head">
        <div class="lp-title-wrap">
          <div class="lp-eyebrow-row">
            <span class="lp-pill">Redesign · Beta</span>
          </div>
          <h2 id="lp-title">A calmer, faster Arsenal is here</h2>
        </div>
        <button type="button" class="modal-x" aria-label="Close and keep current layout" onclick={dismiss}>✕</button>
      </div>

      <div class="modal-body lp-body">
        <p id="lp-desc" class="lp-lede">
          Every study view now has a redesigned layout — one unit and one question at a time, with a docked explorer
          and instant search. Pick which version you want to revise in:
        </p>

        <div class="lp-grid" role="group" aria-label="Choose a site layout">
          <button type="button" class="lp-card recommended" onclick={() => choose('next')}>
            <div class="lp-thumb flat-thumb" aria-hidden="true">
              <svg viewBox="0 0 220 120" fill="none">
                <rect x="4" y="4" width="212" height="112" rx="12" class="lt-frame" />
                <rect x="12" y="10" width="44" height="100" rx="8" class="lt-side" />
                <rect x="18" y="18" width="24" height="5" rx="2.5" class="lt-muted" />
                <rect x="18" y="29" width="32" height="7" rx="3.5" class="lt-accent-soft" />
                <rect x="18" y="40" width="28" height="5" rx="2.5" class="lt-line" />
                <rect x="18" y="49" width="30" height="5" rx="2.5" class="lt-line" />
                <rect x="62" y="10" width="146" height="100" rx="8" class="lt-canvas" />
                <rect x="72" y="18" width="26" height="6" rx="3" class="lt-accent" />
                <rect x="103" y="18" width="22" height="6" rx="3" class="lt-line" />
                <rect x="129" y="18" width="22" height="6" rx="3" class="lt-line" />
                <rect x="72" y="34" width="84" height="10" rx="4" class="lt-ink" />
                <rect x="72" y="52" width="126" height="40" rx="6" class="lt-card" />
                <rect x="80" y="60" width="96" height="5" rx="2.5" class="lt-muted" />
                <rect x="80" y="70" width="74" height="5" rx="2.5" class="lt-line" />
                <rect x="72" y="97" width="32" height="7" rx="3.5" class="lt-line" />
                <rect x="166" y="97" width="32" height="7" rx="3.5" class="lt-accent-soft" />
              </svg>
            </div>
            <div class="lp-card-head">
              <b>New layout</b>
              <span class="lp-badge">Beta</span>
            </div>
            <span class="lp-card-desc">Flat, distraction-free canvas · side question explorer · instant topic &amp; resource search.</span>
          </button>

          <button type="button" class="lp-card" onclick={() => choose('classic')}>
            <div class="lp-thumb classic-thumb" aria-hidden="true">
              <svg viewBox="0 0 220 120" fill="none">
                <rect x="4" y="4" width="212" height="112" rx="12" class="lt-classic-bg" />
                <circle cx="48" cy="28" r="34" class="lt-blob" />
                <circle cx="176" cy="92" r="38" class="lt-blob" />
                <rect x="16" y="14" width="76" height="9" rx="4" class="lt-ink" />
                <rect x="134" y="14" width="70" height="9" rx="4.5" class="lt-card" />
                <rect x="16" y="30" width="188" height="11" rx="5" class="lt-card" />
                <rect x="16" y="48" width="90" height="28" rx="6" class="lt-card" />
                <rect x="114" y="48" width="90" height="28" rx="6" class="lt-card" />
                <rect x="16" y="82" width="188" height="26" rx="6" class="lt-card" />
              </svg>
            </div>
            <div class="lp-card-head">
              <b>Classic layout</b>
            </div>
            <span class="lp-card-desc">The original Liquid Glass panels and full-page scroll you already know.</span>
          </button>
        </div>

        <p class="lp-note">
          Your saved answers, scores and palette stay the same in both. You can switch between them any time in
          <b>Settings</b> (the gear icon at the top right).
        </p>

        <div class="lp-actions">
          <button type="button" class="btn" onclick={() => choose('classic')}>Keep Classic</button>
          <button type="button" class="btn primary" onclick={() => choose('next')}>
            Try New Layout (Beta) <span aria-hidden="true">→</span>
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}

<style>
  .lp-bg { z-index: 160; align-items: center; padding-block: 20px; }
  .lp-modal { width: min(600px, 100%); border-radius: var(--r-lg); }
  .lp-head { align-items: flex-start; padding: 18px 20px 14px; }
  .lp-title-wrap { min-width: 0; }
  .lp-eyebrow-row { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
  .lp-pill, .lp-badge {
    display: inline-flex; align-items: center; padding: 3px 8px; border-radius: 999px;
    background: var(--accent-soft); color: var(--ink); border: 1px solid color-mix(in srgb, var(--accent) 38%, transparent);
    font: 700 10.5px/1.1 var(--f-mono); letter-spacing: .08em; text-transform: uppercase;
  }
  #lp-title { margin: 0; font-size: clamp(21px, 3vw, 25px); line-height: 1.15; letter-spacing: -.015em; }
  .lp-body { padding: 14px 20px 20px; display: flex; flex-direction: column; gap: 14px; }
  .lp-lede { margin: 0; font-size: 14px; line-height: 1.55; color: var(--muted); }
  .lp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .lp-card {
    display: flex; flex-direction: column; align-items: stretch; gap: 9px; padding: 12px;
    border-radius: var(--r-md); border: 1.5px solid var(--rim); background: var(--raised);
    color: var(--ink); text-align: left; font: inherit; cursor: pointer;
    transition: border-color .2s, background-color .2s, transform .22s var(--spring);
  }
  .lp-card.recommended { border-color: color-mix(in srgb, var(--accent) 55%, var(--rim)); }
  .lp-card:hover { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 6%, var(--raised)); transform: translateY(-2px); }
  .lp-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .lp-thumb {
    width: 100%; aspect-ratio: 220 / 120; border-radius: calc(var(--r-md) - 2px); overflow: hidden;
    border: 1px solid var(--rim); background: var(--bg);
  }
  .lp-thumb svg { display: block; width: 100%; height: 100%; }
  .lt-frame { fill: color-mix(in srgb, var(--accent) 16%, var(--bg)); }
  .lt-classic-bg { fill: var(--bg); }
  .lt-blob { fill: color-mix(in srgb, var(--accent) 16%, transparent); }
  .lt-side, .lt-canvas { fill: var(--surf); stroke: var(--rim); stroke-width: 1; }
  .lt-card { fill: color-mix(in srgb, var(--ink) 5%, var(--surf)); stroke: var(--rim); stroke-width: 1; }
  .lt-ink { fill: color-mix(in srgb, var(--ink) 78%, transparent); }
  .lt-muted { fill: color-mix(in srgb, var(--muted) 60%, transparent); }
  .lt-line { fill: color-mix(in srgb, var(--ink) 13%, transparent); }
  .lt-accent { fill: var(--accent); }
  .lt-accent-soft { fill: color-mix(in srgb, var(--accent) 26%, transparent); }
  .lp-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .lp-card-head b { font-size: 15px; font-weight: 700; }
  .lp-card-desc { font-size: 12.8px; line-height: 1.45; color: var(--muted); }
  .lp-note {
    margin: 0; padding: 10px 12px; border-radius: var(--r-md);
    background: color-mix(in srgb, var(--ink) 5%, transparent); font-size: 12.8px; line-height: 1.5; color: var(--muted);
  }
  .lp-note b { color: var(--ink); }
  .lp-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 2px; }
  /* phones, either way up: each choice is one row with a small picture, so both, and the buttons, fit on the screen */
  :global(:root[data-surface="phone"]) .lp-modal { max-height: 96dvh; }
  :global(:root[data-surface="phone"]) .lp-lede { font-size: 13.5px; line-height: 1.45; }
  :global(:root[data-surface="phone"]) .lp-body { gap: 10px; }
  :global(:root[data-surface="phone"]) .lp-card { display: grid; grid-template-columns: 84px minmax(0, 1fr); gap: 3px 12px; align-items: center; padding: 10px; }
  :global(:root[data-surface="phone"]) .lp-thumb { grid-row: 1 / span 2; }
  :global(:root[data-surface="phone"]) .lp-actions { position: sticky; bottom: -16px; margin: 0 -16px -16px; padding: 10px 16px 16px; background: var(--solid, var(--surf)); }
  @media (max-height: 500px) {
    :global(:root[data-surface="phone"]) .lp-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    :global(:root[data-surface="phone"]) .lp-actions { flex-direction: row; }
    :global(:root[data-surface="phone"]) .lp-actions .btn { width: auto; flex: 1; justify-content: center; }
  }
  @media (max-width: 560px) {
    .lp-grid { grid-template-columns: minmax(0, 1fr); }
    .lp-head { padding: 16px 16px 12px; }
    .lp-body { padding: 12px 16px 16px; }
    .lp-actions { flex-direction: column-reverse; }
    .lp-actions .btn { width: 100%; justify-content: center; }
  }
  :global(:root[data-motion="reduced"]) .lp-card { transition: none; }
  :global(:root[data-motion="reduced"]) .lp-card:hover { transform: none; }
</style>
