<script lang="ts">
  /* The parts bin. Tap (or click) a part to put it on the board in a free spot; with a mouse you can also drag it
     straight to where you want it. Below the parts: the ready-made example circuits. */
  import { onMount } from 'svelte';
  import Symbol from './Symbol.svelte';
  import { BIN, KINDS, type Kind } from './parts';
  import { EXAMPLES, type Example } from './examples';

  let { adv = false, onadd, ondrop, onexample, onhold, onfinish, current = '' }: {
    adv?: boolean;
    onadd: (k: Kind) => void;
    ondrop: (k: Kind, x: number, y: number) => boolean;   // true if it landed on the board
    onexample: (ex: Example) => void;
    onhold?: () => void;
    onfinish?: (placed: boolean) => void;
    current?: string;
  } = $props();

  const VB: Partial<Record<Kind, string>> = { pot: '-58 -22 116 66', ldr: '-56 -34 112 66', switch2: '-62 -46 124 92' };
  let ghost = $state<{ k: Kind; x: number; y: number } | null>(null);
  let press: { k: Kind; x: number; y: number; id: number; touch: boolean; ready: boolean; timer: number; el: HTMLElement | null } | null = null;
  let suppress = false;

  /* the ghost lives on <body>: inside the glass panel (backdrop-filter makes a stacking context) it would slide
     under the board panel however high its z-index */
  function portal(el: HTMLElement) { document.body.appendChild(el); return { destroy() { el.remove(); } }; }

  onMount(() => {
    // Prevent native sheet scroll from firing pointercancel once a touch press-and-hold drag is active
    const onTouchMove = (e: TouchEvent) => { if (press?.ready) e.preventDefault(); };
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => { window.removeEventListener('touchmove', onTouchMove); clearPress(); };
  });

  function clearPress() {
    if (press?.timer) clearTimeout(press.timer);
    press = null;
    ghost = null;
  }

  function down(e: PointerEvent, k: Kind) {
    if (e.pointerType === 'mouse' && e.button > 0) return;
    clearPress();
    const touch = e.pointerType !== 'mouse';
    const el = e.currentTarget as HTMLElement | null;
    const p = { k, x: e.clientX, y: e.clientY, id: e.pointerId, touch, ready: !touch, timer: 0, el };
    if (touch) {
      // Press-and-hold (180ms) starts touch drag-and-drop; quick tap adds, immediate swipe scrolls the sheet
      p.timer = window.setTimeout(() => {
        if (press !== p) return;
        p.ready = true;
        ghost = { k: p.k, x: p.x, y: p.y };
        try { p.el?.setPointerCapture(p.id); } catch { /* ignore */ }
        onhold?.();
        try { navigator.vibrate?.(12); } catch { /* ignore */ }
      }, 180);
    }
    press = p;
  }
  function move(e: PointerEvent) {
    if (!press || e.pointerId !== press.id) return;
    if (!press.ready) {
      // User moved before hold completed: cancel hold so vertical sheet scrolling stays native
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) clearPress();
      return;
    }
    if (!ghost && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return;
    if (press.touch) e.preventDefault();
    if (!ghost) onhold?.();
    ghost = { k: press.k, x: e.clientX, y: e.clientY };
  }
  function up(e: PointerEvent) {
    if (!press || e.pointerId !== press.id) return;
    const g = ghost;
    clearPress();
    if (g) {
      suppressClick();
      const placed = ondrop(g.k, e.clientX, e.clientY);
      onfinish?.(placed);
    }
  }
  function suppressClick() { suppress = true; setTimeout(() => (suppress = false), 80); }
  function abort(e?: PointerEvent) {
    if (!press || (e && press.id !== e.pointerId)) return;
    const held = !!ghost;
    clearPress();
    if (held) { suppressClick(); onfinish?.(false); }
  }
  function cancel(e: PointerEvent) {
    if (onfinish) abort(e);
    else if (!press?.ready) clearPress();
  }
</script>

<svelte:window onpointermove={move} onpointerup={up} onpointercancel={cancel}
  onblur={() => { if (onfinish) abort(); }}
  onkeydown={(e) => { if (onfinish && e.key === 'Escape') abort(); }} />

<div class="bin">
  {#each BIN.filter((g) => adv || !g.adv) as g (g.g)}
    <div class="bin-g">
      <h3>{g.g}</h3>
      <div class="bin-items">
        {#each g.kinds as k (k)}
          <button type="button" class="pbtn" title={KINDS[k].note} onpointerdown={(e) => down(e, k)} onlostpointercapture={(e) => { if (onfinish) abort(e); }} onclick={() => { if (!suppress) onadd(k); }}>
            <svg viewBox={VB[k] ?? '-46 -26 92 52'} aria-hidden="true"><Symbol kind={k} p={KINDS[k].defaults} /></svg>
            <span>{KINDS[k].label}</span>
          </button>
        {/each}
      </div>
    </div>
  {/each}
</div>

<div class="ph"><h2>Examples</h2></div>
<div class="exlist">
  {#each EXAMPLES.filter((ex) => adv || !ex.adv) as ex (ex.id)}
    <button type="button" class="exbtn" aria-pressed={current === ex.id} onclick={() => onexample(ex)}>{ex.name}</button>
  {/each}
</div>

{#if ghost}
  <div class="pghost" use:portal style:transform="translate({ghost.x - 46}px,{ghost.y - 26}px)" aria-hidden="true">
    <svg viewBox="-46 -26 92 52" width="92" height="52"><Symbol kind={ghost.k} p={KINDS[ghost.k].defaults} /></svg>
  </div>
{/if}
