<script lang="ts">
  /* Global Command Palette (Ctrl+K / ⌘K or top-bar search button).
     Jump to any simulation, topic/sub-tab, past paper hub, or quick action. */
  import { onMount, tick } from 'svelte';
  import { TOOLS } from '../../data/tools';
  import { SUBJECTS } from '../../data/subjects';
  import { PAPER_SUBJECTS } from '../../data/paperSubjects';
  import { getPerf, setPerf, setPreset } from '../../lib/perf';
  import { getTheme, setTheme } from '../../lib/theme';
  import { getA11y, setA11y, focusTrap } from '../../lib/a11y';
  import { getLayout, setLayout, mapHrefToLayout } from '../../lib/layoutChoice';

  interface CmdItem {
    id: string;
    title: string;
    sub: string;
    tag: string;
    keywords: string;
    href?: string;
    run?: () => void;
  }

  let open = $state(false);
  let q = $state('');
  let sel = $state(0);
  let inputEl = $state<HTMLInputElement>();

  const SUBTABS: Omit<CmdItem, 'id'>[] = [
    { title: '2D Grapher, Presets & Equation Tester', sub: 'Graph Lab', tag: 'Maths', keywords: '2d graph curve cubic trig parametric polar implicit asymptotes roots turning points test equation geogebra photo', href: '/maths/graph-lab/#2d' },
    { title: '3D Grapher (Vectors, Planes & Surfaces)', sub: 'Graph Lab', tag: 'Maths', keywords: '3d graph vector line plane surface fp3 p4 intersection geogebra', href: '/maths/graph-lab/#3d' },
    { title: 'Bubble Sort, Quick Sort & Binary Search', sub: 'Decision Lab', tag: 'Maths', keywords: 'd1 sorting bubble quick sort pivot binary search algorithm', href: '/maths/decision-lab/#sort' },
    { title: 'Bin Packing', sub: 'Decision Lab', tag: 'Maths', keywords: 'd1 bin packing first fit decreasing full bin lower bound', href: '/maths/decision-lab/#bins' },
    { title: 'Kruskal & Prim (Minimum Spanning Tree)', sub: 'Decision Lab', tag: 'Maths', keywords: 'd1 mst minimum spanning tree kruskal prim matrix', href: '/maths/decision-lab/#trees' },
    { title: 'Dijkstra’s Algorithm', sub: 'Decision Lab', tag: 'Maths', keywords: 'd1 dijkstra shortest path working values', href: '/maths/decision-lab/#dijkstra' },
    { title: 'Route Inspection & Travelling Salesman', sub: 'Decision Lab', tag: 'Maths', keywords: 'd1 chinese postman route inspection odd vertices tsp nearest neighbour lower bound', href: '/maths/decision-lab/#routes' },
    { title: 'Critical Path Analysis & Gantt Charts', sub: 'Decision Lab', tag: 'Maths', keywords: 'd1 cpa critical path float early late event gantt cascade', href: '/maths/decision-lab/#cpa' },
    { title: 'Linear Programming', sub: 'Decision Lab', tag: 'Maths', keywords: 'd1 lp linear programming feasible region objective line vertex method', href: '/maths/decision-lab/#lp' },
    { title: 'Distributions & S2 Approximations', sub: 'Stats Lab', tag: 'Maths', keywords: 's1 s2 normal binomial poisson uniform continuity correction approximation z score', href: '/maths/stats-lab/#dist' },
    { title: 'Hypothesis Testing & χ² Tables', sub: 'Stats Lab', tag: 'Maths', keywords: 's2 s3 hypothesis test critical region actual significance chi squared goodness of fit contingency pooling', href: '/maths/stats-lab/#tests' },
    { title: 'Correlation, Regression & Spearman', sub: 'Stats Lab', tag: 'Maths', keywords: 's1 s3 pmcc regression line residuals coding spearman rank correlation scatter', href: '/maths/stats-lab/#corr' },
    { title: 'Box Plots, Outliers & Coding', sub: 'Stats Lab', tag: 'Maths', keywords: 's1 box plot quartiles iqr outliers fences skewness linear coding variance standard deviation', href: '/maths/stats-lab/#data' },
    { title: 'Venn Diagrams & Bayes Trees', sub: 'Stats Lab', tag: 'Maths', keywords: 's1 probability venn diagram tree bayes conditional independence mutually exclusive', href: '/maths/stats-lab/#prob' },
    { title: 'Central Limit Theorem & Confidence Intervals', sub: 'Stats Lab', tag: 'Maths', keywords: 's3 clt central limit theorem sampling distribution standard error unbiased variance confidence interval', href: '/maths/stats-lab/#clt' },
    { title: 'Stats Practice (S1–S3)', sub: 'Stats Lab', tag: 'Maths', keywords: 's1 s2 s3 statistics quiz exam questions', href: '/maths/stats-lab/#practice' },
    { title: 'Inclined Planes, Friction & Work–Energy', sub: 'Mechanics Lab', tag: 'Maths', keywords: 'm1 m2 inclined plane slope friction coefficient limiting equilibrium work energy power', href: '/maths/mechanics-lab/#inclined' },
    { title: 'Pulleys & Connected Particles', sub: 'Mechanics Lab', tag: 'Maths', keywords: 'm1 pulley atwood table slope tension connected particles slack string', href: '/maths/mechanics-lab/#pulleys' },
    { title: 'Moments, Tilting Beams & Ladders', sub: 'Mechanics Lab', tag: 'Maths', keywords: 'm1 m2 moments rigid body beam supports tilting ladder friction equilibrium', href: '/maths/mechanics-lab/#moments' },
    { title: 'Collisions, Restitution & 2D Impulse', sub: 'Mechanics Lab', tag: 'Maths', keywords: 'm1 m2 collisions impulse momentum restitution wall rebound successive impacts', href: '/maths/mechanics-lab/#collisions' },
    { title: 'Centres of Mass (2D Laminas & 3D Solids)', sub: 'Mechanics Lab', tag: 'Maths', keywords: 'm2 m3 centre of mass lamina triangle cone hemisphere hanging toppling', href: '/maths/mechanics-lab/#com' },
    { title: 'Circular Motion (Vertical, Conical, Banked)', sub: 'Mechanics Lab', tag: 'Maths', keywords: 'm3 circular motion vertical circle slack string rod conical pendulum banked track', href: '/maths/mechanics-lab/#circle' },
    { title: 'Elastic Strings, Springs & SHM', sub: 'Mechanics Lab', tag: 'Maths', keywords: 'm3 hookes law modulus elastic potential energy shm simple harmonic motion', href: '/maths/mechanics-lab/#elastic' },
    { title: 'Mechanics Practice (M1–M3)', sub: 'Mechanics Lab', tag: 'Maths', keywords: 'm1 m2 m3 mechanics quiz exam questions', href: '/maths/mechanics-lab/#practice' },
    { title: 'VSEPR Shapes & Polarity', sub: 'Atoms & Bonding Lab', tag: 'Chem', keywords: 'vsepr bond angle lone pair dipole tetrahedral', href: '/chemistry/atoms-bonding-lab/#shapes' },
    { title: 'Quantum Orbitals & Electron Config', sub: 'Atoms & Bonding Lab', tag: 'Chem', keywords: 'orbitals s p d cr cu aufbau hunds', href: '/chemistry/atoms-bonding-lab/#orbitals' },
    { title: 'Ionisation Energies', sub: 'Atoms & Bonding Lab', tag: 'Chem', keywords: 'ionisation ie successive period 3', href: '/chemistry/atoms-bonding-lab/#ie' },
    { title: '3D Crystal Lattices', sub: 'Atoms & Bonding Lab', tag: 'Chem', keywords: 'lattice diamond graphite nacl metallic shear', href: '/chemistry/atoms-bonding-lab/#lattices' },
    { title: 'Intermolecular Forces', sub: 'Atoms & Bonding Lab', tag: 'Chem', keywords: 'imf hydrogen bonding london dispersion boiling point', href: '/chemistry/atoms-bonding-lab/#imf' },
    { title: '3D Mass Spectrometer', sub: 'Atoms & Bonding Lab', tag: 'Chem', keywords: 'mass spec isotope m/z fragmentation', href: '/chemistry/atoms-bonding-lab/#ms' },
    { title: 'Calorimetry & Cooling Curves', sub: 'Energetics Lab', tag: 'Chem', keywords: 'calorimetry cp2 q=mcdt enthalpy cooling curve', href: '/chemistry/energetics-lab/#calorimetry' },
    { title: 'Hess’s Law Cycles', sub: 'Energetics Lab', tag: 'Chem', keywords: 'hess formation combustion cycle', href: '/chemistry/energetics-lab/#hess' },
    { title: 'Born–Haber Staircase', sub: 'Energetics Lab', tag: 'Chem', keywords: 'born haber lattice energy polarisation covalent character', href: '/chemistry/energetics-lab/#bh' },
    { title: 'Entropy & Gibbs Free Energy (ΔG)', sub: 'Energetics Lab', tag: 'Chem', keywords: 'entropy gibbs dg dh tds feasible', href: '/chemistry/energetics-lab/#entropy' },
    { title: 'Maxwell–Boltzmann & Collisions', sub: 'Kinetics Lab', tag: 'Chem', keywords: 'maxwell boltzmann activation energy collision', href: '/chemistry/kinetics-lab/#collide' },
    { title: 'Rate Equations, Orders & Arrhenius', sub: 'Kinetics Lab', tag: 'Chem', keywords: 'orders half-life arrhenius rate constant', href: '/chemistry/kinetics-lab/#orders' },
    { title: 'SN1 & SN2 Mechanisms', sub: 'Kinetics Lab', tag: 'Chem', keywords: 'sn1 sn2 nucleophilic substitution rds', href: '/chemistry/kinetics-lab/#mechanism' },
    { title: 'Dynamic Equilibrium & Le Chatelier', sub: 'Kinetics Lab', tag: 'Chem', keywords: 'equilibrium kc kp le chatelier haber', href: '/chemistry/kinetics-lab/#equil' },
    { title: 'Organic Synthesis & Identification', sub: 'Carbon Alchemy', tag: 'Chem', keywords: 'organic synthesis reflux tollens fehling bromine', href: '/chemistry/carbon-alchemy/' },
    { title: 'Transition Metal Ion Bench', sub: 'd-Block Colour Bench', tag: 'Chem', keywords: 'transition metal ligand complex precipitate colour', href: '/chemistry/d-block-colour-bench/' },
    { title: 'Capacitor Discharge Lab', sub: 'Circuit Builder', tag: 'Phys', keywords: 'capacitor rc time constant exponential discharge', href: '/physics/circuit-builder/#capacitor' },
    { title: 'I–V Characteristics & Internal Resistance', sub: 'Circuit Builder', tag: 'Phys', keywords: 'iv diode filament lamp emf internal resistance', href: '/physics/circuit-builder/#iv' },
    { title: 'Standing Waves & Resonance', sub: 'Waves Lab', tag: 'Phys', keywords: 'standing wave harmonic node antinode cp5', href: '/physics/waves-lab/#standing' },
    { title: 'Diffraction Grating & de Broglie', sub: 'Waves Lab', tag: 'Phys', keywords: 'grating nlambda d sin theta electron diffraction', href: '/physics/waves-lab/#grating' },
    { title: 'Photoelectric Effect & Line Spectra', sub: 'Waves Lab', tag: 'Phys', keywords: 'photoelectric work function stopping potential photon', href: '/physics/waves-lab/#photon' },
    { title: 'Ripple Tank Interference', sub: 'Waves Lab', tag: 'Phys', keywords: 'ripple tank double slit huygens path difference', href: '/physics/waves-lab/#ripple' },
    { title: 'Linac & Cyclotron Accelerators', sub: 'Particle Lab', tag: 'Phys', keywords: 'accelerator linac cyclotron electron gun', href: '/physics/particle-lab/#accel' },
    { title: 'Cloud & Bubble Chamber Detectors', sub: 'Particle Lab', tag: 'Phys', keywords: 'detector magnetic track r=p/bq pair production', href: '/physics/particle-lab/#detect' },
    { title: 'Quarks, Leptons & Conservation Rules', sub: 'Particle Lab', tag: 'Phys', keywords: 'quark lepton baryon meson baryon number strangeness', href: '/physics/particle-lab/#zoo' },
    { title: 'HR Diagram & Star Life Cycle', sub: 'Star Lab', tag: 'Phys', keywords: 'hr diagram supernova white dwarf black hole cepheid', href: '/physics/star-lab/#life' },
    { title: 'Binary Stars & Eclipsing Curves', sub: 'Star Lab', tag: 'Phys', keywords: 'binary star doppler shift type ia', href: '/physics/star-lab/#binary' },
    { title: 'Hubble’s Law & Dark Matter', sub: 'Star Lab', tag: 'Phys', keywords: 'hubble redshift cosmology dark matter fate', href: '/physics/star-lab/#hubble' },
  ];

  const PAGES: Omit<CmdItem, 'id'>[] = [
    { title: 'Past Papers Hub', sub: 'Physics, Chemistry, Biology & Maths papers', tag: 'Papers', keywords: 'past papers mark schemes wph wch wbi wma', href: '/papers/' },
    { title: 'Physics Past Papers & Mock Generator', sub: 'WPH11 – WPH16', tag: 'Papers', keywords: 'physics papers wph11 wph12 wph13 wph14 wph15 wph16 mock', href: '/papers/physics/' },
    { title: 'Chemistry Past Papers & Mock Generator', sub: 'WCH11 – WCH16', tag: 'Papers', keywords: 'chemistry papers wch11 wch12 wch13 wch14 wch15 wch16 mock', href: '/papers/chemistry/' },
    { title: 'Biology Past Papers & Mock Generator', sub: 'WBI11 – WBI16', tag: 'Papers', keywords: 'biology papers wbi11 wbi12 wbi13 wbi14 wbi15 wbi16 mock', href: '/papers/biology/' },
    { title: 'Maths Past Papers & Mock Generator', sub: 'WMA, WFM, WME, WST, WDM', tag: 'Papers', keywords: 'maths papers wma11 wma12 wma13 wma14 pure mechanics stats mock', href: '/papers/maths/' },
    ...(['physics', 'chemistry', 'biology', 'maths'] as const).map((id) => ({ title: `${PAPER_SUBJECTS.find((x) => x.id === id)?.name ?? id} Past-Paper Insights`,
      sub: 'Topic frequency, repeated questions, heatmap', tag: 'Papers', keywords: `${id} insights heuristics analysis repeats recurring frequency trends heatmap`, href: `/papers/${id}/insights/` })),
    ...SUBJECTS.map((s) => {
      const n = TOOLS.filter((t) => t.subject === s.id).length;
      return { title: `${s.name} Hub`, sub: n ? `All ${n} ${s.name} ${n === 1 ? 'tool' : 'tools'} & unit map` : 'Unit map & past papers (tools on the way)', tag: 'Hub', keywords: `${s.id} ${s.short} subject units`, href: `/${s.id}/` };
    }),
  ];

  const ITEMS: CmdItem[] = [
    {
      id: 'act-layout',
      title: 'Switch Site Design: Classic / New (Beta)',
      sub: 'Switch between Classic Liquid Glass and the flat redesign (Beta)',
      tag: 'Action',
      keywords: 'redesign beta new classic layout design flat glass switch version',
      run: () => setLayout(getLayout() === 'next' ? 'classic' : 'next'),
    },
    {
      id: 'act-booklet',
      title: 'Open Formula & Data Booklet',
      sub: 'Constants, equations, IR peaks & periodic table (Alt+B)',
      tag: 'Action',
      keywords: 'formula data booklet constants periodic table equations',
      run: () => window.dispatchEvent(new CustomEvent('arsenal-booklet')),
    },
    {
      id: 'act-maths-booklet',
      title: 'Open Maths Formulae & Statistical Tables',
      sub: 'P1–P4, FP1–FP3, M1–M3, S1–S3 formulae, normal, binomial, Poisson & χ² tables',
      tag: 'Action',
      keywords: 'maths formula book formulae statistical tables normal binomial poisson chi squared critical values pure further mechanics statistics',
      run: () => window.dispatchEvent(new CustomEvent('arsenal-booklet', { detail: 'maths' })),
    },
    {
      id: 'act-progress',
      title: 'Open Revision Progress & Backup',
      sub: `Scores across all ${TOOLS.length} labs + JSON export/import`,
      tag: 'Action',
      keywords: 'progress scores stats mastery export import backup',
      run: () => window.dispatchEvent(new CustomEvent('arsenal-progress')),
    },
    {
      id: 'act-eco',
      title: 'Switch to Eco / Battery Saver Mode',
      sub: 'Flat UI, no aurora, no bloom, 1× 3D, 30 fps',
      tag: 'Action',
      keywords: 'eco battery performance lag smooth fast potato',
      run: () => setPreset('eco'),
    },
    {
      id: 'act-full',
      title: 'Switch to Full Graphics Mode',
      sub: 'Liquid glass, aurora glow, 3D bloom, 60 fps',
      tag: 'Action',
      keywords: 'full graphics liquid glass bloom high quality',
      run: () => setPreset('full'),
    },
    {
      id: 'act-glass',
      title: 'Toggle Flat UI / Liquid Glass',
      sub: 'Switch translucent blur surfaces on or off',
      tag: 'Action',
      keywords: 'flat ui liquid glass blur',
      run: () => setPerf({ glass: !getPerf().glass }),
    },
    {
      id: 'act-a11y',
      title: 'Open Accessibility Settings',
      sub: 'High contrast, text size, dyslexia font, reading guide & more',
      tag: 'Action',
      keywords: 'accessibility a11y high contrast dyslexia font spacing text size colour blind colorblind reading guide screen reader',
      run: () => setTimeout(() => window.dispatchEvent(new CustomEvent('arsenal-a11y')), 0),
    },
    {
      id: 'act-hc',
      title: 'Toggle High Contrast Theme (WCAG AAA)',
      sub: 'Switch between High Contrast and Catppuccin',
      tag: 'Action',
      keywords: 'high contrast aaa theme palette accessibility low vision',
      run: () => setTheme({ palette: getTheme().palette === 'hc' ? 'catppuccin' : 'hc' }),
    },
    {
      id: 'act-cb',
      title: 'Toggle Colour-Blind Mode',
      sub: 'Blue & orange right/wrong + Okabe–Ito chart series',
      tag: 'Action',
      keywords: 'colour blind colorblind deuteranopia protanopia okabe ito accessibility',
      run: () => setA11y({ colorBlind: !getA11y().colorBlind }),
    },
    {
      id: 'act-guide',
      title: 'Toggle Reading Guide Ruler',
      sub: 'Horizontal reading band that follows pointer and keyboard focus',
      tag: 'Action',
      keywords: 'reading guide ruler dyslexia focus line accessibility',
      run: () => setA11y({ readingGuide: !getA11y().readingGuide }),
    },
    {
      id: 'act-shortcuts',
      title: 'Keyboard Shortcuts Help (?)',
      sub: 'View navigation and lab keyboard controls',
      tag: 'Action',
      keywords: 'keyboard shortcuts help keys navigation accessibility',
      run: () => window.dispatchEvent(new CustomEvent('arsenal-shortcuts')),
    },
    {
      id: 'act-a11y-page',
      title: 'Accessibility Statement',
      sub: 'What is supported, known gaps, and how to report an issue',
      tag: 'Hub',
      keywords: 'accessibility statement wcag screen reader keyboard report',
      href: '/accessibility/',
    },
    {
      id: 'act-mode',
      title: 'Toggle Light / Dark Mode',
      sub: 'Flip between light and dark theme',
      tag: 'Action',
      keywords: 'light dark theme appearance',
      run: () => setTheme({ mode: getTheme().effective === 'dark' ? 'light' : 'dark' }),
    },
    ...TOOLS.map((t) => ({
      id: `tool-${t.slug}`,
      title: t.title,
      sub: `${t.units.join(' · ')} — ${t.topics.slice(0, 3).join(', ')}`,
      tag: t.subject === 'chemistry' ? 'Chem' : t.subject === 'maths' ? 'Maths' : 'Phys',
      keywords: `${t.title} ${t.subject} ${t.units.join(' ')} ${t.topics.join(' ')}`,
      href: t.href,
    })),
    ...SUBTABS.map((s, i) => ({ id: `sub-${i}`, ...s })),
    ...PAGES.map((p, i) => ({ id: `pg-${i}`, ...p })),
  ];

  const results = $derived.by(() => {
    const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return ITEMS.slice(0, 14);
    return ITEMS.filter((it) => {
      const hay = `${it.title} ${it.sub} ${it.tag} ${it.keywords}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    }).slice(0, 16);
  });

  $effect(() => { void results; sel = 0; });

  async function show() {
    if (document.documentElement.hasAttribute('data-layout-prompt')) return;
    open = true;
    q = '';
    sel = 0;
    await tick();
    inputEl?.focus();
  }

  function close() { open = false; }

  function pickItem(item: CmdItem) {
    close();
    if (item.run) item.run();
    else if (item.href) window.location.href = mapHrefToLayout(item.href, getLayout());
  }

  function onInputKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(results.length - 1, sel + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); }
    else if (e.key === 'Enter' && results[sel]) { e.preventDefault(); pickItem(results[sel]); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  }

  onMount(() => {
    const onOpen = () => show();
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        open ? close() : show();
      }
    };
    window.addEventListener('arsenal-cmd', onOpen);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('arsenal-cmd', onOpen);
      document.removeEventListener('keydown', onKey);
    };
  });
</script>

<button
  class="perf-btn tool-icon cmd-trigger"
  type="button"
  aria-label="Quick search (Ctrl+K)"
  title="Quick jump (Ctrl+K / ⌘K)"
  onclick={show}
>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="11" cy="11" r="8" />
    <path d="m21 21-4.3-4.3" />
  </svg>
</button>

{#if open}
  <div class="modal-bg" role="presentation" onclick={close}>
    <div class="modal-box glass cmd-modal" role="dialog" aria-modal="true" aria-label="Quick search" tabindex="-1" use:focusTrap={close} onclick={(e) => e.stopPropagation()} onkeydown={(e) => e.key === 'Escape' && close()}>
      <div class="cmd-in">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
        </svg>
        <input
          bind:this={inputEl}
          type="search"
          bind:value={q}
          onkeydown={onInputKey}
          placeholder="Jump to a lab, topic, paper, or action…"
          aria-label="Search labs, topics, papers and actions"
        />
        <kbd>Esc</kbd>
      </div>

      <div class="cmd-list" role="listbox">
        {#each results as item, i (item.id)}
          <button
            type="button"
            class="cmd-row"
            class:sel={i === sel}
            role="option"
            aria-selected={i === sel}
            onmouseenter={() => (sel = i)}
            onclick={() => pickItem(item)}
          >
            <span class="cmd-txt">
              <b>{item.title}</b>
              <small>{item.sub}</small>
            </span>
            <span class="cmd-tag tag-{item.tag.toLowerCase()}">{item.tag}</span>
          </button>
        {:else}
          <p class="db-empty">No matches for “{q}”.</p>
        {/each}
      </div>

      <div class="cmd-foot">
        <span><kbd>↑</kbd><kbd>↓</kbd> navigate · <kbd>↵</kbd> open</span>
        <span><kbd>Alt+B</kbd> data booklet</span>
      </div>
    </div>
  </div>
{/if}
