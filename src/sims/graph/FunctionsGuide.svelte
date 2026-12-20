<script lang="ts">
  /* Beginner-friendly, searchable GeoGebra Functions & Commands Guide modal for Graph Lab.
     Offers quick-start tips, Edexcel syntax notes, and one-click Insert or Plot buttons. */
  import { onMount } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import './guide-sheet.css';
  import SearchInput from '../../components/ui/SearchInput.svelte';
  import type { GraphMode } from './engine';
  import { GGB_CATEGORIES, GGB_FUNCTIONS, GGB_QUICKSTART, type GgbCategory, type GgbFunc } from './ggbGuide';

  let { open = $bindable(false), oninsert, onplot }: {
    open: boolean;
    oninsert: (cmd: string) => void;
    onplot: (cmds: string[], mode: GraphMode) => void;
  } = $props();

  let q = $state('');
  let cat = $state<'all' | GgbCategory>('all');

  const shown = $derived.by(() => {
    const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return GGB_FUNCTIONS.filter((f) => {
      if (cat !== 'all' && f.cat !== cat) return false;
      if (!terms.length) return true;
      const hay = `${f.title} ${f.syntax} ${f.desc} ${f.example} ${f.tip ?? ''} ${(f.units ?? []).join(' ')} ${f.keywords}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  });

  // One tall reading stop: these long examples need the available viewport, while only the
  // header follows a dismiss gesture. The guide body keeps its native search/scroll behavior.
  let sheet = $state<HTMLElement>();
  let offset = $state(0);
  let dragging = $state(false);
  let rememberedScroll = 0;
  let closeWithMotion = true;
  let drag: { id: number; y: number; x: number; lastY: number; time: number; velocity: number } | undefined;

  function isBetaPhone() {
    const { surface, labUi } = document.documentElement.dataset;
    return surface === 'phone' && labUi === 'flat';
  }

  function reducedMotion() {
    return document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function rememberReading(node: HTMLElement) {
    if (!isBetaPhone()) return;
    node.scrollTop = rememberedScroll;
    const remember = () => { rememberedScroll = node.scrollTop; };
    node.addEventListener('scroll', remember, { passive: true });
    return { destroy: () => node.removeEventListener('scroll', remember) };
  }

  function trapOnBetaPhone(node: HTMLElement) {
    if (!isBetaPhone()) return;
    const previous = document.activeElement;
    const controls = () => [...node.querySelectorAll<HTMLElement>(
      'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]'
    )].filter((el) => el.getClientRects().length > 0);
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      } else if (e.key === 'Tab') {
        const list = controls(), first = list[0], last = list[list.length - 1];
        const target = e.shiftKey ? last : first;
        if (!node.contains(document.activeElement) || document.activeElement === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (target || node).focus({ preventScroll: true });
        }
      }
    }
    const frame = requestAnimationFrame(() => {
      if (open && !node.contains(document.activeElement)) (controls()[0] || node).focus({ preventScroll: true });
    });
    node.addEventListener('keydown', key);
    return {
      destroy() {
        cancelAnimationFrame(frame);
        node.removeEventListener('keydown', key);
        // Insert/Plot manage their own return and may already have focused the equation input.
        if (!closeWithMotion) return;
        const fallback = document.querySelector<HTMLElement>(
          '.sim-workspace-layer .dock button[aria-controls="sim-workspace-sheet"]'
        );
        const target = previous instanceof HTMLElement && previous !== document.body && previous.getClientRects().length
          ? previous : fallback;
        target?.focus({ preventScroll: true });
      },
    };
  }

  function resetDrag() { drag = undefined; dragging = false; offset = 0; }
  $effect(() => {
    if (open) {
      closeWithMotion = true;
      resetDrag();
    }
  });

  function close(animate = true) {
    if (!open) return;
    closeWithMotion = animate;
    open = false;
  }

  function guideExit(node: HTMLElement) {
    if (!closeWithMotion || !isBetaPhone() || reducedMotion()) return { duration: 0 };
    const remaining = Math.max(0, node.offsetHeight - offset);
    return { duration: 170, easing: cubicOut, css: (t: number) => `transform:translateY(${(1 - t) * remaining}px)` };
  }

  function startDrag(e: PointerEvent) {
    if (!isBetaPhone() || !e.isPrimary || e.button !== 0 || drag) return;
    if (e.target instanceof Element && e.target.closest('button, a, input, select, textarea')) return;
    drag = { id: e.pointerId, y: e.clientY, x: e.clientX, lastY: e.clientY, time: e.timeStamp, velocity: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function moveDrag(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id || !sheet) return;
    const dy = e.clientY - drag.y;
    if (!dragging && dy > 6 && dy > Math.abs(e.clientX - drag.x)) dragging = true;
    if (!dragging) return;
    offset = Math.max(0, Math.min(sheet.offsetHeight, dy));
    if (e.timeStamp > drag.time) drag.velocity = (e.clientY - drag.lastY) / (e.timeStamp - drag.time);
    drag.lastY = e.clientY;
    drag.time = e.timeStamp;
  }

  function finishDrag(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id || !sheet) return;
    const velocity = e.timeStamp - drag.time < 90 ? Math.max(0, Math.min(1.5, drag.velocity)) : 0;
    const threshold = Math.min(160, sheet.offsetHeight * .28);
    if (dragging && offset > 24 && offset + velocity * 85 > threshold) {
      drag = undefined;
      close();
    } else resetDrag();
  }

  function cancelDrag(e: PointerEvent) {
    if (drag?.id === e.pointerId) resetDrag();
  }

  function pickInsert(f: GgbFunc) {
    close(false);
    oninsert(f.example);
  }

  function pickPlot(f: GgbFunc) {
    close(false);
    onplot(f.plotCmds ?? [f.example], f.mode ?? '2d');
  }

  onMount(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });
</script>

{#if open}
  <div class="modal-bg graph-guide-backdrop" role="presentation" onclick={() => close()}>
    <div
      class="modal-box glass gl-guide-modal"
      class:guide-dragging={dragging}
      bind:this={sheet}
      style:--graph-guide-offset={`${offset}px`}
      use:trapOnBetaPhone
      out:guideExit
      role="dialog"
      aria-modal="true"
      aria-label="GeoGebra functions and commands guide"
      tabindex="-1"
      onclick={(e) => e.stopPropagation()}
      onkeydown={(e) => e.key === 'Escape' && close()}
    >
      <div class="modal-head graph-guide-handle" role="presentation"
        onpointerdown={startDrag} onpointermove={moveDrag} onpointerup={finishDrag}
        onpointercancel={cancelDrag} onlostpointercapture={cancelDrag}>
        <i class="graph-guide-grab" aria-hidden="true"></i>
        <div>
          <span class="eyebrow">Beginner guide · Edexcel IAL syntax</span>
          <h3>GeoGebra Functions &amp; Commands</h3>
        </div>
        <button type="button" class="modal-x" aria-label="Close" onclick={() => close()}>✕</button>
      </div>

      <div class="gl-guide-bar">
        <SearchInput bind:value={q} size="sm" placeholder="Search integral, asymptote, polar, vector, normal…" label="Search GeoGebra functions" />
        <div class="gl-guide-cats" role="group" aria-label="Filter functions by category">
          <button type="button" class="fchip" aria-pressed={cat === 'all'} onclick={() => (cat = 'all')}>All ({GGB_FUNCTIONS.length})</button>
          {#each GGB_CATEGORIES as [id, label] (id)}
            <button type="button" class="fchip" aria-pressed={cat === id} onclick={() => (cat = id)}>{label}</button>
          {/each}
        </div>
      </div>

      <div class="modal-body graph-guide-body" use:rememberReading>
        {#if cat === 'all' && !q.trim()}
          <div class="gl-qs-grid">
            {#each GGB_QUICKSTART as tip (tip.title)}
              <div class="gl-qs-card">
                <b>{tip.title}</b>
                <p>{tip.body}</p>
                <code>{tip.sample}</code>
              </div>
            {/each}
          </div>
        {/if}

        {#if shown.length}
          <div class="gl-guide-grid">
            {#each shown as fn (fn.id)}
              <article class="gl-gcard">
                <div class="gl-gcard-head">
                  <b>{fn.title}</b>
                  <div class="gl-gbadges">
                    {#if fn.mode === '3d'}<span class="gl-3dbadge">3D</span>{/if}
                    {#each fn.units ?? [] as u (u)}<span class="gl-ubadge">{u}</span>{/each}
                  </div>
                </div>
                <code class="gl-gsyntax">{fn.syntax}</code>
                <p class="gl-gdesc">{fn.desc}</p>
                {#if fn.tip}<p class="gl-gtip">{fn.tip}</p>{/if}
                <div class="gl-gfoot">
                  <code class="gl-gex">{fn.example}</code>
                  <div class="gl-gcard-acts">
                    <button type="button" class="btn sm" onclick={() => pickInsert(fn)}>Insert</button>
                    <button type="button" class="btn sm primary" onclick={() => pickPlot(fn)}>Plot</button>
                  </div>
                </div>
              </article>
            {/each}
          </div>
        {:else}
          <p class="db-empty">No GeoGebra functions match “{q}”. Try words like derivative, integral, circle, polar or plane.</p>
        {/if}
      </div>
    </div>
  </div>
{/if}
