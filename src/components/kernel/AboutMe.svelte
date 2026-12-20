<script lang="ts">
  /* "About me" in Kernel's settings: what the student is studying and for when, so Kernel can pitch its answers. Kept on
     this device, and sent to the student's own AI with each message. */
  import { PAPER_SUBJECTS } from '../../data/paperSubjects';
  import { kernel, setMe } from '../../lib/kernel/store.svelte';

  const now = new Date();
  // the next four exam series: January, June and October of each year
  const EXAMS = Array.from({ length: 6 }, (_, i) => ({ y: now.getFullYear() + Math.floor(i / 3), m: i % 3 }))
    .filter(({ y, m }) => y > now.getFullYear() || [0, 5, 9][m] >= now.getMonth()).slice(0, 4).map(({ y, m }) => `${['January', 'June', 'October'][m]} ${y}`);
  const exams = $derived(kernel.me.exam && !EXAMS.includes(kernel.me.exam) ? [kernel.me.exam, ...EXAMS] : EXAMS);
  const any = $derived(!!(kernel.me.units.length || kernel.me.exam || kernel.me.target || kernel.me.note));
  const flip = (u: string) => setMe({ units: kernel.me.units.includes(u) ? kernel.me.units.filter((x) => x !== u) : [...kernel.me.units, u] });
</script>

<section>
  <h3 class="kx-h">About me</h3>
  <p class="kx-fine">Helps Kernel pick the right level and examples. It's all optional. It stays on this device and goes to your AI with each message, so leave out your name and school.</p>
  {#each PAPER_SUBJECTS as s (s.id)}
    <details class="kx-units" open={s.units.some((u) => kernel.me.units.includes(u.code))}>
      <summary>{s.name}{#if s.units.some((u) => kernel.me.units.includes(u.code))}<small>{s.units.filter((u) => kernel.me.units.includes(u.code)).map((u) => u.badge).join(', ')}</small>{/if}</summary>
      <div>{#each s.units as u (u.code)}<button type="button" class="kx-re" title={u.title} aria-pressed={kernel.me.units.includes(u.code)} onclick={() => flip(u.code)}>{u.badge}<small>{u.code}</small></button>{/each}</div>
    </details>
  {/each}
  <label class="kx-field"><span>Next exams</span>
    <select value={kernel.me.exam} onchange={(e) => setMe({ exam: e.currentTarget.value })}><option value="">Not set</option>{#each exams as x (x)}<option value={x}>{x}</option>{/each}</select></label>
  <label class="kx-field"><span>Aiming for</span>
    <select value={kernel.me.target} onchange={(e) => setMe({ target: e.currentTarget.value })}><option value="">Not set</option>{#each ['A*', 'A', 'B', 'C', 'D', 'E'] as g (g)}<option value={g}>{g}</option>{/each}</select></label>
  <label class="kx-note"><span class="kx-fine">Anything else, like what you find hard</span>
    <textarea rows="2" maxlength="300" value={kernel.me.note} onchange={(e) => setMe({ note: e.currentTarget.value })}></textarea></label>
  {#if any}<button type="button" class="btn" onclick={() => setMe({ units: [], exam: '', target: '', note: '' })}>Clear</button>{/if}
</section>
