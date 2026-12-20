<script lang="ts">
  /* Settings popover: Theme (incl. High Contrast), Accessibility, Performance & Layout controls.
     Shared by the hub and every simulation. Reachable by keyboard and from Ctrl+K. */
  import { onMount, tick } from 'svelte';
  import { PALETTES, type PaletteId } from '../../data/palettes';
  import { initTheme, onTheme, getTheme, setTheme, type ThemeState, type Mode } from '../../lib/theme';
  import { initPerf, onPerf, getPerf, setPerf, setPreset, resetPerf, type PerfState, type ResScale, type FpsCap } from '../../lib/perf';
  import { initSurface, onSurface, getSurface, setSurfacePref, type SurfaceState, type SurfacePref } from '../../lib/surface';
  import {
    initA11y, onA11y, getA11y, setA11y, resetA11y, hasCustomA11y, TEXT_SIZES, announce, focusTrap,
    type A11ySettings, type FontPref, type SpacingPref,
  } from '../../lib/a11y';
  import { indicator } from '../../lib/motion';
  import { initLayout, onLayout, getLayout, setLayout, mapHrefToLayout, type LayoutChoice } from '../../lib/layoutChoice';
  import { checkVersion, refresh } from '../../lib/update';
  import ProgressModal from './ProgressModal.svelte';
  import KeyboardHelp from './KeyboardHelp.svelte';
  import { isPhoneBeta } from './settingsHelpSheet';
  import '../../styles/settings-help-sheet.css';

  let t = $state<ThemeState | null>(null);
  let p = $state<PerfState | null>(null);
  let sf = $state<SurfaceState | null>(null);
  let a = $state<A11ySettings | null>(null);
  let ly = $state<LayoutChoice>('classic');
  // the redesign has no glass or blur, in its pages or its labs, so it needs no switch for them. Its glow holds still,
  // and its labs have none.
  let flat = $state(false);
  let flatLab = $state(false);
  onMount(() => { const d = document.documentElement.dataset; flat = d.ui === 'flat'; flatLab = d.labUi === 'flat'; });
  let open = $state(false);
  let upd = $state<'' | 'busy' | 'new' | 'same' | 'offline'>('');
  let updDate = $state('');
  async function checkUpdate() {
    upd = 'busy';
    const { state, version } = await checkVersion();
    upd = state;
    updDate = version ? new Date(version.at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  }
  let host: HTMLElement;
  let a11yHeading = $state<HTMLElement>();

  const ids = Object.keys(PALETTES) as PaletteId[];

  const PRESET_OPTS = [
    ['full', 'Full'],
    ['balanced', 'Balanced'],
    ['eco', 'Eco'],
  ] as const;

  const RES_OPTS: [ResScale, string][] = [
    ['full', 'Full'],
    ['standard', '1.25×'],
    ['eco', '1×'],
  ];

  const FPS_OPTS: [FpsCap, string][] = [
    [60, '60 fps'],
    [30, '30 fps'],
  ];

  const MODE_OPTS: [Mode, string][] = [
    ['auto', 'Auto'],
    ['light', 'Light'],
    ['dark', 'Dark'],
  ];

  const FONT_OPTS: [FontPref, string][] = [
    ['default', 'Default'],
    ['dyslexia', 'Dyslexia'],
  ];

  const SPACING_OPTS: [SpacingPref, string][] = [
    ['default', 'Normal'],
    ['relaxed', 'Relaxed'],
  ];

  const SURFACE_OPTS: [SurfacePref, string][] = [
    ['auto', 'Auto'],
    ['app', 'App'],
    ['desktop', 'Desktop'],
  ];

  const active = $derived(
    (p ? p.preset !== 'full' || p.showFps : false) ||
    (sf ? sf.pref !== 'auto' : false) ||
    (a ? hasCustomA11y(a) : false) ||
    (t ? t.palette === 'hc' : false)
  );
  const presetLabel = $derived(
    !p ? '' : p.preset === 'full' ? 'Full' : p.preset === 'balanced' ? 'Balanced' : p.preset === 'eco' ? 'Eco' : 'Custom'
  );

  function toggle(e: MouseEvent) {
    e.stopPropagation();
    open = !open;
    if (open) window.dispatchEvent(new CustomEvent('arsenal-pop', { detail: host }));
  }

  function flip(k: 'glass' | 'aurora' | 'bloom' | 'reducedMotion' | 'showFps') {
    if (p) setPerf({ [k]: !p[k] });
  }

  function flipA11y(k: 'colorBlind' | 'readingGuide' | 'readAsText') {
    if (!a) return;
    const next = !a[k];
    setA11y({ [k]: next });
    const labels: Record<typeof k, string> = {
      colorBlind: 'Colour-blind mode',
      readingGuide: 'Reading guide',
      readAsText: 'Read questions as text',
    };
    announce(`${labels[k]} ${next ? 'on' : 'off'}`);
  }

  function resetAll(e: MouseEvent) {
    resetPerf();
    resetA11y();
    setSurfacePref('auto');
    setTheme({ palette: 'catppuccin', mode: 'auto' }, e);
    announce('All display, performance and accessibility settings reset to defaults');
  }

  async function openAtA11y() {
    open = true;
    window.dispatchEvent(new CustomEvent('arsenal-pop', { detail: host }));
    await tick();
    a11yHeading?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  async function openReference(name: 'arsenal-progress' | 'arsenal-shortcuts') {
    open = false;
    // Release this sheet's focus trap before focusing the next one.
    if (isPhoneBeta()) await tick();
    window.dispatchEvent(new CustomEvent(name));
  }

  function pickLayout(next: LayoutChoice) {
    if (ly === next && document.documentElement.hasAttribute('data-ui') === (next === 'next')) {
      if (!setLayout(next, { navigate: false })) {
        announce('Could not save layout preference in browser storage');
      }
      return;
    }
    const ok = setLayout(next);
    if (!ok) {
      if (getLayout() !== next) announce('Layout switch cancelled or browser storage unavailable');
      return;
    }
    open = false;
    announce(next === 'next' ? 'Switching to new redesign (Beta)' : 'Switching to classic layout');
  }

  onMount(() => {
    initTheme();
    initPerf();
    initSurface();
    initA11y();
    initLayout();
    t = getTheme();
    p = getPerf();
    sf = getSurface();
    a = getA11y();
    ly = getLayout();
    const offT = onTheme((s) => (t = s));
    const offP = onPerf((s) => (p = s));
    const offS = onSurface((s) => (sf = s));
    const offA = onA11y((s) => (a = s));
    const offL = onLayout((s) => (ly = s));
    const close = (e: Event) => { if (!host.contains(e.target as Node)) open = false; };
    const otherPop = (e: Event) => { if ((e as CustomEvent).detail !== host) open = false; };
    const onOpenSettings = () => {
      open = true;
      window.dispatchEvent(new CustomEvent('arsenal-pop', { detail: host }));
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') open = false; };
    document.addEventListener('click', close);
    window.addEventListener('arsenal-pop', otherPop);
    window.addEventListener('arsenal-settings', onOpenSettings);
    window.addEventListener('arsenal-a11y', openAtA11y);
    document.addEventListener('keydown', esc);
    return () => {
      offT();
      offP();
      offS();
      offA();
      offL();
      document.removeEventListener('click', close);
      window.removeEventListener('arsenal-pop', otherPop);
      window.removeEventListener('arsenal-settings', onOpenSettings);
      window.removeEventListener('arsenal-a11y', openAtA11y);
      document.removeEventListener('keydown', esc);
    };
  });
</script>

<div class="perf-wrap" bind:this={host}>
  <button
    class="perf-btn"
    class:active
    type="button"
    aria-haspopup="true"
    aria-expanded={open}
    aria-label={p ? `Settings (${presetLabel})` : 'Settings'}
    title="Settings, themes & accessibility"
    onclick={toggle}
  >
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
    {#if active}<i class="perf-dot" aria-hidden="true"></i>{/if}
  </button>

  {#if open && p && t && a}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="perf-scrim beta-settings-scrim" onclick={() => (open = false)}></div>
    <div class="perf-pop beta-settings-sheet" role="dialog" aria-modal="true" aria-label="Settings and accessibility" tabindex="-1" use:focusTrap={() => (open = false)}>
      <div class="beta-reference-head">
        <h2>Settings &amp; Accessibility</h2>
        <button type="button" class="btn" onclick={() => (open = false)}>Done</button>
      </div>
      <div class="beta-reference-content">
      <div class="tp-h">
        <b>Site design</b>
        <b class="tp-note">{ly === 'next' ? 'New · Beta' : 'Classic'}</b>
      </div>

      <div class="pp-group" style="margin-top:0;margin-bottom:4px">
        <span class="pp-lbl">Layout</span>
        <div class="seg pp-seg" role="group" aria-label="Site design layout" use:indicator>
          <button type="button" aria-pressed={ly === 'classic'} onclick={() => pickLayout('classic')}>Classic</button>
          <button type="button" aria-pressed={ly === 'next'} onclick={() => pickLayout('next')}>
            New <span class="pp-beta">Beta</span>
          </button>
        </div>
      </div>

      <div class="pp-sep" aria-hidden="true"></div>

      <div class="tp-h">
        <b>Theme</b>
        <b class="tp-note">{t.name} · {t.variant}</b>
      </div>

      <div class="pp-group pp-mode-row" style="margin-top:0;margin-bottom:10px">
        <span class="pp-lbl">Appearance</span>
        <div class="seg pp-seg" role="group" aria-label="Appearance mode" use:indicator>
          {#each MODE_OPTS as [val, label]}
            <button type="button" aria-pressed={t.mode === val} onclick={(e) => setTheme({ mode: val }, e)}>{label}</button>
          {/each}
        </div>
      </div>

      <div class="pp-palettes" role="group" aria-label="Colour palette">
        {#each ids as k}
          {@const P = PALETTES[k]}
          {@const c = P[t.effective]}
          {@const selected = t.palette === k}
          <button
            type="button"
            class="pp-pal"
            aria-pressed={selected}
            title={`${P.name} (${c.v})`}
            onclick={(e) => setTheme({ palette: k }, e)}
          >
            <span
              class="pp-orb"
              style:--obg={c.bg}
              style:--oac={c.accent}
              style:--oc2={c.redox}
              style:--oc3={c.acidbase}
            >
              {#if selected}
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M5 13l4 4L19 7" />
                </svg>
              {/if}
            </span>
            <span class="pp-pname">{P.name}</span>
          </button>
        {/each}
      </div>

      <div class="pp-sep" aria-hidden="true"></div>

      <div class="tp-h" bind:this={a11yHeading}>
        <b>Accessibility</b>
        <b class="tp-note">{a.textSize}%{a.font === 'dyslexia' ? ' · Dyslexia' : ''}{t.palette === 'hc' ? ' · AAA' : ''}</b>
      </div>

      <div class="pp-group">
        <span class="pp-lbl">Text size</span>
        <div class="seg pp-seg pp-seg-xs" role="group" aria-label="Text size percentage" use:indicator>
          {#each TEXT_SIZES as pct}
            <button type="button" aria-pressed={a.textSize === pct} onclick={() => setA11y({ textSize: pct })}>{pct}%</button>
          {/each}
        </div>
      </div>

      <div class="pp-group">
        <span class="pp-lbl">Font</span>
        <div class="seg pp-seg" role="group" aria-label="Reading font" use:indicator>
          {#each FONT_OPTS as [val, label]}
            <button type="button" aria-pressed={a.font === val} onclick={() => setA11y({ font: val })}>{label}</button>
          {/each}
        </div>
      </div>

      <div class="pp-group">
        <span class="pp-lbl">Spacing</span>
        <div class="seg pp-seg" role="group" aria-label="Text spacing" use:indicator>
          {#each SPACING_OPTS as [val, label]}
            <button type="button" aria-pressed={a.spacing === val} onclick={() => setA11y({ spacing: val })}>{label}</button>
          {/each}
        </div>
      </div>

      <div class="pp-list" style="margin-top:8px">
        <button type="button" class="pp-row" role="switch" aria-checked={p.reducedMotion} onclick={() => flip('reducedMotion')}>
          <span class="pp-txt">
            <span class="nm">Reduce motion</span>
            <span class="vn">{p.reducedMotion ? 'Stops animations, spin & transitions' : 'Smooth animations (follows OS)'}</span>
          </span>
          <span class="sw-track" aria-hidden="true"><i></i></span>
        </button>

        {#if !flat && !flatLab}
          <button type="button" class="pp-row" role="switch" aria-checked={!p.glass} onclick={() => flip('glass')}>
            <span class="pp-txt">
              <span class="nm">Reduce transparency</span>
              <span class="vn">{!p.glass ? 'Solid panels, no blur' : 'Some panels are see-through'}</span>
            </span>
            <span class="sw-track" aria-hidden="true"><i></i></span>
          </button>
        {/if}

        <button type="button" class="pp-row" role="switch" aria-checked={a.colorBlind} onclick={() => flipA11y('colorBlind')}>
          <span class="pp-txt">
            <span class="nm">Colour-blind mode</span>
            <span class="vn">{a.colorBlind ? 'Blue & orange right/wrong + Okabe–Ito charts' : 'Standard palette colours'}</span>
          </span>
          <span class="sw-track" aria-hidden="true"><i></i></span>
        </button>

        <button type="button" class="pp-row" role="switch" aria-checked={a.readingGuide} onclick={() => flipA11y('readingGuide')}>
          <span class="pp-txt">
            <span class="nm">Reading guide</span>
            <span class="vn">{a.readingGuide ? 'Horizontal ruler follows pointer & focus' : 'Off'}</span>
          </span>
          <span class="sw-track" aria-hidden="true"><i></i></span>
        </button>

        <button type="button" class="pp-row" role="switch" aria-checked={a.readAsText} onclick={() => flipA11y('readAsText')}>
          <span class="pp-txt">
            <span class="nm">Read questions as text</span>
            <span class="vn">{a.readAsText ? 'Shows extracted text under paper crops' : 'Show printed paper crops only'}</span>
          </span>
          <span class="sw-track" aria-hidden="true"><i></i></span>
        </button>
      </div>

      <div class="pp-a11y-links">
        <button type="button" class="pp-reset" onclick={() => openReference('arsenal-shortcuts')}>Keyboard shortcuts (?)</button>
        <a class="pp-reset" href={mapHrefToLayout('/accessibility/', ly)}>Accessibility statement</a>
      </div>

      <div class="pp-sep" aria-hidden="true"></div>

      <div class="tp-h">
        <b>Performance</b>
        <b class="tp-note">{presetLabel}{p.autoTuned ? ' · Auto' : ''}</b>
      </div>

      {#if p.autoTuned}
        <p class="pp-hint">Auto-tuned to Balanced for this device. Pick any preset below to override.</p>
      {/if}

      <div class="pp-presets">
        <div class="seg" role="group" aria-label="Performance preset" use:indicator>
          {#each PRESET_OPTS as [id, label]}
            <button type="button" aria-pressed={p.preset === id} onclick={() => setPreset(id)}>{label}</button>
          {/each}
        </div>
      </div>

      <div class="pp-list">
        {#if !flatLab}
          <button type="button" class="pp-row" role="switch" aria-checked={p.aurora} onclick={() => flip('aurora')}>
            <span class="pp-txt">
              <span class="nm">{flat ? 'Background glow' : 'Aurora glow'}</span>
              <span class="vn">{flat ? (p.aurora ? 'Soft colour behind the page' : 'Plain background') : p.aurora ? 'Drifting ambient blobs' : 'Clean static background'}</span>
            </span>
            <span class="sw-track" aria-hidden="true"><i></i></span>
          </button>
        {/if}

        <button type="button" class="pp-row" role="switch" aria-checked={p.bloom} onclick={() => flip('bloom')}>
          <span class="pp-txt">
            <span class="nm">3D bloom</span>
            <span class="vn">{p.bloom ? 'Post-processing glow pass' : 'Direct render · lighter 3D'}</span>
          </span>
          <span class="sw-track" aria-hidden="true"><i></i></span>
        </button>

        <button type="button" class="pp-row" role="switch" aria-checked={p.showFps} onclick={() => flip('showFps')}>
          <span class="pp-txt">
            <span class="nm">FPS counter</span>
            <span class="vn">{p.showFps ? 'Live badge on 3D views' : 'Hidden'}</span>
          </span>
          <span class="sw-track" aria-hidden="true"><i></i></span>
        </button>
      </div>

      <div class="pp-group">
        <span class="pp-lbl">3D resolution</span>
        <div class="seg pp-seg" role="group" aria-label="3D resolution scale" use:indicator>
          {#each RES_OPTS as [val, label]}
            <button type="button" aria-pressed={p.resolution === val} onclick={() => setPerf({ resolution: val })}>{label}</button>
          {/each}
        </div>
      </div>

      <div class="pp-group">
        <span class="pp-lbl">Frame cap</span>
        <div class="seg pp-seg" role="group" aria-label="Animation frame rate cap" use:indicator>
          {#each FPS_OPTS as [val, label]}
            <button type="button" aria-pressed={p.fps === val} onclick={() => setPerf({ fps: val })}>{label}</button>
          {/each}
        </div>
      </div>

      {#if sf}
        <div class="pp-group">
          <span class="pp-lbl">Screen</span>
          <div class="seg pp-seg" role="group" aria-label="Screen mode" use:indicator>
            {#each SURFACE_OPTS as [val, label]}
              <button type="button" aria-pressed={sf.pref === val} onclick={() => setSurfacePref(val)}>{label}</button>
            {/each}
          </div>
        </div>
        {#if sf.desktopModeBypass}
          <p class="pp-hint" style="margin-top:6px">Browser Desktop Mode detected · showing desktop layout.</p>
        {/if}
      {/if}

      <div class="pp-sep" aria-hidden="true"></div>
      <div class="pp-updates">
        <span class="pp-lbl">Updates</span>
        <div class="pp-upd">
          {#if upd === 'new'}
            <button type="button" class="btn sm primary" onclick={() => refresh()}>Refresh to update</button>
          {:else}
            <button type="button" class="btn sm" disabled={upd === 'busy'} onclick={checkUpdate}>{upd === 'busy' ? 'Checking…' : 'Check for updates'}</button>
          {/if}
          <button type="button" class="btn sm" title="Throws away this browser's copies of pages and files and loads them again" onclick={() => refresh(true)}>Reload everything</button>
        </div>
        <p class="pp-hint" role="status">{upd === 'new' ? `A newer version is ready, from ${updDate}.` : upd === 'same' ? `You have the newest version, from ${updDate}.` : upd === 'offline' ? 'Couldn’t check. Are you online?' : 'If something looks wrong, reload everything. Your saved answers, chats and scores stay.'}</p>
      </div>

      <div class="pp-foot">
        <button type="button" class="pp-reset" onclick={() => openReference('arsenal-progress')}>Progress &amp; backup</button>
        <button type="button" class="pp-reset" onclick={resetAll}>Reset defaults</button>
      </div>
      </div>
    </div>
  {/if}
</div>

<ProgressModal />
<KeyboardHelp />
