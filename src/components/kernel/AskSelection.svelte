<script lang="ts">
  /* Select any words on a page, or in one of Kernel's answers, and a small "Ask Kernel" button appears under them. The
     words go above Kernel's text box, to be sent with the question. Not inside text boxes, where selecting is editing. */
  import { onMount } from 'svelte';
  import { kernel, openKernel } from '../../lib/kernel/store.svelte';

  const MAX = 1500;
  let at = $state<{ x: number; y: number } | null>(null);
  let words = '';

  /** The selected words. Typeset maths comes out as its LaTeX: the letters on screen would be in the page twice, jumbled. */
  function selected(r: Range): string {
    const box = document.createElement('div');
    box.append(r.cloneContents());
    for (const k of box.querySelectorAll('.katex')) { const tex = k.querySelector('annotation')?.textContent; if (tex) k.replaceWith(` $${tex}$ `); }
    for (const x of box.querySelectorAll('script, style, button, [aria-hidden="true"], .sr-only')) x.remove();
    for (const b of box.querySelectorAll('p, li, h1, h2, h3, h4, td, th, div, br')) b.append(' ');
    return (box.textContent ?? '').replace(/\s+/g, ' ').trim();
  }
  function look() {
    const s = getSelection();
    at = null;
    if (!s || s.isCollapsed || !s.rangeCount) return;
    const r = s.getRangeAt(0);
    const el = r.commonAncestorContainer instanceof Element ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement;
    if (!el?.closest('#content, main, .kx-md, .db-modal') || el.closest('input, textarea, math-field, [contenteditable="true"], .kx-composer')) return;
    words = selected(r);
    if (words.length < 3) return;
    const b = r.getBoundingClientRect();
    if (b.bottom < 0 || b.top > innerHeight || !b.width) return;
    // under the words: phones put their own copy menu above them
    const y = b.bottom + 10 + 34 < innerHeight ? b.bottom + 10 : Math.max(8, b.top - 44);
    at = { x: Math.max(8, Math.min(b.left + b.width / 2 - 60, document.documentElement.clientWidth - 130)), y };
  }
  function ask() {
    kernel.quote = words.length > MAX ? words.slice(0, MAX) + '…' : words;
    at = null;
    getSelection()?.removeAllRanges();
    openKernel('chat');
    setTimeout(() => document.querySelector<HTMLElement>('.kx-inputrow textarea')?.focus(), 80);
  }
  onMount(() => {
    let t: ReturnType<typeof setTimeout>;
    let down = false;
    const soon = () => { clearTimeout(t); if (!down) t = setTimeout(look, 250); };
    const press = (e: PointerEvent) => { down = !(e.target as Element).closest?.('.kx-asksel'); };
    const lift = () => { down = false; soon(); };
    const hide = () => { if (at) at = null; };
    document.addEventListener('selectionchange', soon);
    document.addEventListener('pointerdown', press);
    document.addEventListener('pointerup', lift);
    document.addEventListener('pointercancel', lift);
    document.addEventListener('scroll', hide, { capture: true, passive: true });
    return () => {
      clearTimeout(t);
      document.removeEventListener('selectionchange', soon); document.removeEventListener('pointerdown', press);
      document.removeEventListener('pointerup', lift); document.removeEventListener('pointercancel', lift);
      document.removeEventListener('scroll', hide, { capture: true });
    };
  });
</script>

{#if at}
  <button type="button" class="btn sm kx-asksel" style:left={`${at.x}px`} style:top={`${at.y}px`} onpointerdown={(e) => e.preventDefault()} onclick={ask}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z" /></svg>Ask Kernel
  </button>
{/if}
