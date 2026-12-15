<script lang="ts">
  /* The one chip in the home bar's empty corner, showing something the rest of the page doesn't:
     - a returning student gets "Continue": the exact page they were last on (a tool, with its view, or a past paper)
       and, on a click, the exact spot on it, down to the question part (src/lib/resume.ts). A tool shows the
       student's score there; a paper shows the question;
     - anyone else gets the newest tool, from the `added` dates in tools.ts.
     It renders nothing on the server and appears once mounted, so a returning student never sees "New" flash first. */
  import { onMount } from 'svelte';
  import { TOOLS } from '../../data/tools';
  import { readProgress } from '../../lib/progress';
  import { readResume, markResumeGo } from '../../lib/resume';
  import { mapHrefToLayout } from '../../lib/layoutChoice';

  let { cls = '' }: { cls?: string } = $props();
  let chip = $state<{ kind: 'continue' | 'new'; href: string; title: string; meta: string } | null>(null);

  const DAY = 864e5;
  function ago(t: number) {
    const d = Math.floor((Date.now() - t) / DAY);
    return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 30 ? `${d} days ago` : 'a while ago';
  }

  onMount(() => {
    const r = readResume();
    if (r?.href && r.title) {
      let meta = ago(r.at);
      if (r.anchor) meta = `Q${r.anchor}`;
      else if (r.tool) {
        const lab = readProgress().labs.find((l) => l.slug === r.tool);
        if (lab && lab.total > 0) meta = `${lab.right}/${lab.total} right`;
        else if (lab?.extra) meta = lab.extra;
      }
      chip = { kind: 'continue', href: mapHrefToLayout(r.href, 'next'), title: r.title, meta };
      return;
    }
    const newest = [...TOOLS].sort((a, b) => b.added.localeCompare(a.added))[0];
    const meta = new Date(newest.added).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    chip = { kind: 'new', href: newest.href, title: newest.title, meta };
  });
</script>

{#if chip}
  <a class="now-chip {cls}" href={chip.href} data-kind={chip.kind}
    title={chip.kind === 'continue' ? 'Go back to exactly where you left off' : undefined}
    onclick={() => chip?.kind === 'continue' && markResumeGo(chip.href)}>
    <span class="now-i" aria-hidden="true">
      {#if chip.kind === 'continue'}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>
      {:else}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/></svg>
      {/if}
    </span>
    <span class="now-l">{chip.kind === 'continue' ? 'Continue' : 'New'}</span>
    <span class="now-t">{chip.title}</span>
    <span class="now-m">{chip.meta}</span>
    <span class="now-go" aria-hidden="true">→</span>
  </a>
{/if}
