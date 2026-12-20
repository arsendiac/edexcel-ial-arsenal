<script lang="ts">
  /* The control centre (Ctrl+K, ⌘K, or the search button): one box that finds anything on the site, changes settings,
     runs commands ("mock p1 45 min", "timer 25"), answers sums, and hands the rest to Kernel. This file only draws it
     and works the keys; everything it can do is in lib/control/, loaded once the page has settled. */
  import { onMount, tick } from 'svelte';
  import { focusTrap } from '../../lib/a11y';
  import { panelVisualViewport, watchMobileBetaPanel } from '../../lib/ui/mobileBetaPanels';
  import type { CmdAction, CmdItem } from '../../lib/searchIndex';
  import type { Session } from '../../lib/control';

  type Control = typeof import('../../lib/control');
  let ctl = $state.raw<Control | null>(null);
  let session = $state.raw<Session | null>(null);
  let open = $state(false);
  let mobileBeta = $state(false);
  let overlay = $state<HTMLDivElement>();
  onMount(() => watchMobileBetaPanel((value) => (mobileBeta = value)));
  $effect(() => { if (mobileBeta && overlay) return panelVisualViewport(overlay); });
  let q = $state('');
  let sel = $state(0);
  let inputEl = $state<HTMLInputElement>();
  let list = $state.raw<CmdItem[]>([]);
  let loading = $state(false);
  let failed = $state('');
  let msg = $state('');            // what the last thing did: "Copied", or why it couldn't
  let bad = $state(false);
  let busy = $state(false);
  let sure = $state('');           // the entry waiting for a second press
  let more = $state.raw<CmdItem | null>(null);   // whose other actions are showing
  let turn = $state(0);            // goes up when a setting changes, so the switches are read again

  const acts = $derived.by(() => { void turn; return more && ctl ? ctl.actionsFor(more, q) : []; });
  const count = $derived(more ? acts.length : list.length);

  let getting: Promise<Control> | null = null;
  const load = () => (getting ??= import('../../lib/control').then((m) => (ctl = m)).catch((e) => { getting = null; throw e; }));

  /** Works the list out again for what's typed. `stay`: keep the same row chosen. */
  function refresh(stay = false) {
    if (!ctl || !session) return;
    const was = list[sel]?.id;
    list = ctl.respond(q, session);
    const at = stay ? list.findIndex((x) => x.id === was) : -1;
    sel = at >= 0 ? at : q.trim() ? 0 : ctl.firstSafe(list);
  }
  function typed() { more = null; sure = ''; msg = ''; refresh(); document.getElementById('cmd-list')?.scrollTo(0, 0); }

  async function show() {
    if (document.documentElement.hasAttribute('data-layout-prompt')) return;
    open = true;
    q = ''; sel = 0; more = null; sure = ''; msg = ''; failed = ''; list = []; busy = false;
    loading = true;
    tick().then(() => inputEl?.focus());
    try {
      const c = await load();
      session = c.begin();
      refresh();
      // papers, topics and resources; the rest already works without them
      await c.loadIndex().catch(() => { failed = 'Papers and topics couldn’t load. Check your connection and open this again.'; });
      refresh(true);
    } catch { failed = 'This couldn’t load. Check your connection and try again.'; }
    finally { loading = false; }
  }
  function close() { open = false; }

  /** Runs something and says how it went. It stays open if `keep`, or if it failed. */
  async function perform(run: () => unknown, keep?: boolean) {
    msg = ''; bad = false;
    try {
      const r = run();
      if (r instanceof Promise) { busy = true; const said = await r; busy = false; if (keep && typeof said === 'string') msg = said; }
      else if (keep && typeof r === 'string') msg = r;
      if (!keep) { close(); return; }
      if (session && ctl) { turn++; session = ctl.begin(); refresh(true); }
    } catch (e) {
      busy = false; bad = true;
      msg = e instanceof Error && e.name === 'Error' ? e.message[0].toUpperCase() + e.message.slice(1) : 'That didn’t work. Try again.';
    }
  }

  function pick(it: CmdItem, newTab = false) {
    if (busy) return;
    if (it.fill) { q = it.fill; typed(); inputEl?.focus(); return; }
    if (it.danger && sure !== it.id) { sure = it.id; return; }
    sure = '';
    ctl?.used(it, q);
    if (it.href) { if (!newTab) close(); ctl?.go(it.href, newTab); }
    else if (it.run) void perform(() => it.run!(), it.keep);
  }
  function act(a: CmdAction) {
    if (busy) return;
    if (a.href) { close(); ctl?.go(a.href, a.newTab); }
    else if (a.run) void perform(a.run, a.keep);
  }
  function showMore(it: CmdItem) { more = it; sel = 0; sure = ''; msg = ''; inputEl?.focus(); }
  function back() { const it = more; more = null; sel = Math.max(0, list.findIndex((x) => x.id === it?.id)); }

  function move(to: number) {
    if (!count) return;
    sel = (to + count) % count;
    sure = '';
    tick().then(() => document.getElementById(`cmd-${sel}`)?.scrollIntoView({ block: 'nearest' }));
  }
  const atEnd = () => !!inputEl && inputEl.selectionStart === q.length && inputEl.selectionEnd === q.length;

  function onInputKey(e: KeyboardEvent) {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); move(sel + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(sel - 1); }
    else if (e.key === 'ArrowRight' && !more && atEnd() && list[sel] && ctl?.actionsFor(list[sel], q).length) { e.preventDefault(); showMore(list[sel]); }
    else if (more && (e.key === 'ArrowLeft' || e.key === 'Backspace')) { e.preventDefault(); back(); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (more) { if (acts[sel]) act(acts[sel]); } else if (list[sel]) pick(list[sel], e.ctrlKey || e.metaKey);
    }
  }
  /* Escape goes back one step: out of the other actions, then out of what's typed, then closes. */
  function escape() {
    if (more) back(); else if (sure) sure = ''; else if (q) { q = ''; typed(); inputEl?.focus(); } else close();
  }

  /* Pressing a row leaves the focus in the box, so the keys still work after it. */
  const hold = (e: MouseEvent) => { if ((e.target as Element).closest('button')) e.preventDefault(); };

  onMount(() => {
    const onOpen = () => void show();
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (open) close(); else void show();
      }
    };
    window.addEventListener('arsenal-cmd', onOpen);
    document.addEventListener('keydown', onKey);
    // ready before it's asked for, but after everything the page itself needs
    const soon = setTimeout(() => void load().catch(() => {}), 3500);
    try { if (sessionStorage.getItem('arsenal-timer')) void import('../../lib/control/timer').then((t) => t.resumeTimer()); } catch { /* storage blocked */ }
    return () => {
      clearTimeout(soon);
      window.removeEventListener('arsenal-cmd', onOpen);
      document.removeEventListener('keydown', onKey);
    };
  });
</script>

<button
  class="perf-btn tool-icon cmd-trigger"
  type="button"
  aria-label="Search and control centre (Ctrl+K)"
  title="Search, or do anything (Ctrl+K / ⌘K)"
  onpointerenter={() => void load().catch(() => {})}
  onclick={show}
>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="11" cy="11" r="8" />
    <path d="m21 21-4.3-4.3" />
  </svg>
</button>

{#if open}
  <div class="modal-bg" class:mobile-beta-command={mobileBeta} bind:this={overlay} role="presentation" onclick={close}>
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div class="modal-box glass cmd-modal" role="dialog" aria-modal="true" aria-label="Search and control centre" tabindex="-1" use:focusTrap={escape} onclick={(e) => e.stopPropagation()}>
      <div class="cmd-in">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
        </svg>
        <input
          bind:this={inputEl}
          type="text"
          inputmode="search"
          enterkeyhint="go"
          bind:value={q}
          oninput={typed}
          onkeydown={onInputKey}
          placeholder="Search, or type what you want to do…"
          aria-label="Search, or type what you want to do"
          role="combobox"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls="cmd-list"
          aria-activedescendant={count ? `cmd-${sel}` : undefined}
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
        />
        {#if q}<button type="button" class="cmd-x" aria-label="Clear" onclick={() => { q = ''; typed(); inputEl?.focus(); }}>✕</button>{/if}
        {#if mobileBeta}<button type="button" class="modal-x" aria-label="Close search" onclick={close}>✕</button>{/if}
        <kbd>Esc</kbd>
      </div>

      {#if more}
        <div class="cmd-of">
          <button type="button" class="cmd-back" aria-label="Back to the list" onclick={() => { back(); inputEl?.focus(); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg></button>
          <span class="cmd-txt"><b>{more.title}</b></span>
        </div>
      {/if}

      <div class="cmd-list" id="cmd-list" role="listbox" tabindex="-1" onmousedown={hold} aria-label={more ? `What else you can do with ${more.title}` : 'Results'}>
        {#if more}
          {#each acts as a, i (a.title)}
            <button type="button" id={`cmd-${i}`} class="cmd-row" class:cmd-at={i === sel} role="option" aria-selected={i === sel} tabindex="-1"
              onpointermove={() => (sel = i)} onclick={() => act(a)}>
              <span class="cmd-txt"><b>{a.title}</b>{#if a.sub}<small>{a.sub}</small>{/if}</span>
            </button>
          {/each}
        {:else}
          {#each list as it, i (it.id)}
            {#if it.group && it.group !== list[i - 1]?.group}<p class="cmd-group" role="presentation">{it.group}</p>{/if}
            {@const on = (void turn, it.on?.())}
            <div class="cmd-line" class:cmd-at={i === sel} role="presentation" onpointermove={() => { if (sel !== i) { sel = i; sure = ''; } }}>
              <button type="button" id={`cmd-${i}`} class="cmd-row" class:big={it.big} class:danger={sure === it.id} role="option" aria-selected={i === sel} tabindex="-1" onclick={(e) => pick(it, e.ctrlKey || e.metaKey)}>
                <span class="cmd-txt">
                  <b>{sure === it.id ? it.danger : it.title}</b>
                  <small>{it.sub}</small>
                </span>
                {#if it.on}<span class="cmd-sw" class:on><i aria-hidden="true"></i><span class="sr-only">{on ? 'on' : 'off'}</span></span>
                {:else}<span class="cmd-tag tag-{it.tag.toLowerCase().replace(/\W+/g, '-')}">{it.tag}</span>{/if}
              </button>
              {#if i === sel && !it.fill && ctl?.actionsFor(it, q).length}
                <button type="button" class="cmd-more" tabindex="-1" aria-label={`More for ${it.title}`} title="More (→)" onclick={() => showMore(it)}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg></button>
              {/if}
            </div>
          {:else}
            <p class="db-empty">{loading ? 'Getting ready…' : failed ? '' : `No matches for “${q}”.`}</p>
          {/each}
        {/if}
        {#if failed}<p class="db-empty">{failed}</p>{/if}
      </div>

      <p class="cmd-msg" class:bad class:show={!!msg || busy} role="status">{busy ? 'One moment…' : msg}</p>
      <div class="cmd-foot">
        <span class="cmd-keys"><span><kbd>↑</kbd><kbd>↓</kbd>choose</span><span><kbd>↵</kbd>do it</span><span><kbd>{more ? '←' : '→'}</kbd>{more ? 'back' : 'more'}</span></span>
        <button type="button" onclick={() => { q = 'help'; typed(); inputEl?.focus(); }}>What can I type?</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .modal-bg.mobile-beta-command{inset:var(--beta-panel-top,0px) 0 auto;height:var(--beta-panel-vh,100dvh);
    align-items:start;overflow:hidden;background:color-mix(in srgb,var(--shadow) 48%,transparent);overscroll-behavior:contain}
  .mobile-beta-command .cmd-modal{width:100%;max-height:100%;min-height:0;box-sizing:border-box;
    border-radius:0 0 var(--r-xl) var(--r-xl);padding-top:env(safe-area-inset-top,0px);padding-bottom:0;
    background:var(--solid);backdrop-filter:none;-webkit-backdrop-filter:none;
    animation:beta-command-in 180ms var(--ease-out)}
  .mobile-beta-command .cmd-in,.mobile-beta-command .cmd-of{flex:none}
  .mobile-beta-command .cmd-list{flex:1 1 auto;min-height:0;max-height:none;padding-bottom:8px;
    overscroll-behavior:contain;scrollbar-width:none}
  .mobile-beta-command .cmd-list::-webkit-scrollbar{display:none}
  .mobile-beta-command .cmd-row{flex-shrink:0}
  @keyframes beta-command-in{from{transform:translateY(-16px);opacity:0}to{transform:none;opacity:1}}
  :global(:root[data-motion="reduced"]) .mobile-beta-command .cmd-modal{animation:none}
  @media(prefers-reduced-motion:reduce){.mobile-beta-command .cmd-modal{animation:none}}
</style>
