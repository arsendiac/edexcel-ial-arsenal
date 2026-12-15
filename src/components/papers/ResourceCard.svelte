<script lang="ts">
  /* A single community resource card inside ResourceBrowser.svelte. Owns its own local YouTube click-to-play and
     PDF/Drive preview state so opening a preview or starting a video on one mounted card never persists onto another
     unit's copy or activates a second placement on the same page. */
  import RecallQuiz from './RecallQuiz.svelte';
  import type { ResourcePoint, ResourceView } from './ResourceBrowser.svelte';

  let {
    r,
    subject,
    unitBadges = [],
    hitPoints = [],
    anchor = false,
  }: {
    r: ResourceView;
    subject: string;
    unitBadges?: string[];
    hitPoints?: ResourcePoint[];
    anchor?: boolean;
  } = $props();

  let playing = $state(false);
  let previewing = $state(false);

  const topicHref = (id: string) => `/next/${subject}/topics/${encodeURIComponent(id)}/`;
</script>

<li class="res-card" id={anchor ? `r-${r.id}` : undefined}>
  <div class="res-card-meta">
    <span class="res-kind">{r.typeLabel}</span>
    {#if r.time}<span class="res-time">from {r.time}</span>{/if}
    {#each unitBadges as code (code)}<span class="res-ubadge">{code}</span>{/each}
    <span class="res-creator">{`${r.creator}${r.site && !r.yt ? ` · ${r.site}` : ''}`}</span>
  </div>

  <a class="res-title" href={r.href} target="_blank" rel="noopener nofollow">
    {r.title} <span class="res-ext" aria-hidden="true">↗</span>
  </a>

  <p class="res-why">{r.why}</p>

  {#if r.yt}
    <div class="res-embed res-yt">
      {#if playing}
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${r.yt}?autoplay=1&rel=0${r.start ? `&start=${r.start}` : ''}`}
          title={r.title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowfullscreen
          referrerpolicy="strict-origin-when-cross-origin"
        ></iframe>
      {:else}
        <button
          type="button"
          class="res-play"
          aria-label={`Play “${r.title}” here${r.time ? `, from ${r.time}` : ''}`}
          onclick={() => (playing = true)}
        >
          <img src={`https://i.ytimg.com/vi/${r.yt}/hqdefault.jpg`} alt="" loading="lazy" decoding="async" width="480" height="360" />
          <span class="res-play-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5Z" fill="currentColor" /></svg></span>
          <span class="res-play-note">Plays on YouTube’s player{r.time ? `, from ${r.time}` : ''}</span>
        </button>
      {/if}
    </div>
  {/if}

  {#if r.pdf}
    <div class="res-pdf" class:drive={r.pdf.drive}>
      <button
        type="button"
        class="btn res-pdf-btn"
        aria-expanded={previewing}
        onclick={() => (previewing = !previewing)}
      >
        {previewing ? 'Close preview' : 'Preview here'}
      </button>
      {#if previewing}
        <div class="res-pdf-frame">
          <iframe src={r.pdf.src} title={r.title} loading="lazy" referrerpolicy="no-referrer" sandbox={r.pdf.drive ? 'allow-scripts allow-same-origin' : ''}></iframe>
          <p>Not loading? Use the title link above to open it directly.</p>
        </div>
      {/if}
    </div>
  {/if}

  {#if hitPoints.length > 0}
    <div class="res-pt-chips" aria-label="Matching spec points">
      {#each hitPoints as p (p.id)}
        {#if p.parts > 0}
          <a class="res-pt-chip" href={topicHref(p.id)} title={p.text}>
            <span class="tp-id">{p.id}</span><span>{p.short}</span><span class="tp-n">{p.parts}</span>
          </a>
        {:else}
          <span class="res-pt-chip none" title={p.text}>
            <span class="tp-id">{p.id}</span><span>{p.short}</span>
          </span>
        {/if}
      {/each}
    </div>
  {/if}

  {#if r.recall.length > 0}
    <RecallQuiz items={r.recall} addUrl={r.recallAddUrl} />
  {/if}

  <p class="res-by">
    {#if r.by}
      <span>Suggested by {' '}{#if r.by.github}<a href={`https://github.com/${r.by.github}`} target="_blank" rel="noopener">{r.by.name}</a>{:else}{r.by.name}{/if}</span>
    {/if}
    {#if r.recall.length === 0}
      <a
        class="res-recall-add"
        href={r.recallAddUrl}
        target="_blank"
        rel="noopener"
        title="Write a few questions that help others check what they learnt from this"
      >
        Add questions to check yourself <span aria-hidden="true">↗</span>
      </a>
    {/if}
  </p>
</li>
