/* The places on the site the control centre can go to: every lab and lab section, every page of every subject. Papers,
   topics and resources come from /search.json instead (searchIndex.ts). */
import { TOOLS } from '../../data/tools';
import { PAPER_SUBJECTS } from '../../data/paperSubjects';
import type { CmdItem } from '../searchIndex';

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

/* Every view of every subject. The addresses are the Classic ones; mapHrefToLayout turns them into the redesign's. */
export const VIEWS: [path: string, title: string, sub: string, keywords: string][] = [
  ['', 'Past Papers', 'Every paper, question by question, with mark schemes', 'past papers solve answer questions mark schemes qp ms pdf print series'],
  ['topics/', 'Practice by Topic', 'Past-paper questions sorted by spec point', 'topics topical practice spec points questions'],
  ['mock/', 'Mock Paper', 'Real questions, your units, a timer', 'mock exam test generator timer practice solve random print pdf'],
  ['bank/', 'Question Bank', 'Search, filter and print questions', 'question bank search filter questions print pdf worksheet topical'],
  ['insights/', 'Insights', 'What comes up, and what hasn’t lately', 'insights heuristics analysis repeats recurring frequency trends heatmap predictions'],
  ['resources/', 'Resources', 'Videos and notes picked by students', 'resources videos notes lectures guides learn revision'],
];
const PAGES: CmdItem[] = [
  ...PAPER_SUBJECTS.flatMap((s) => {
    const n = TOOLS.filter((t) => t.subject === s.id).length;
    const codes = `${s.name} ${s.short} ${s.units.map((u) => `${u.code} ${u.badge}`).join(' ')}`;
    return [
      // Biology has no Classic subject page, so its address is already the redesign's
      { id: `hub-${s.id}`, title: s.name, sub: n ? `All ${n} ${s.name} tools, past papers and more` : 'Past papers, topics, mocks and more', tag: 'Hub', subject: s.id, boost: 3,
        keywords: `${codes} hub subject units tools labs home`, href: s.tools ? `/${s.id}/` : `/next/${s.id}/` },
      ...VIEWS.map(([path, title, sub, kw]) => ({ id: `view-${s.id}-${path || 'papers'}`, title: `${s.name} ${title}`, sub, tag: 'Page', subject: s.id, boost: 2,
        keywords: `${kw} ${codes}`, href: `/papers/${s.id}/${path}` })),
    ];
  }),
  { id: 'pg-home', title: 'Home', sub: 'Subjects and every tool', tag: 'Page', keywords: 'home start index all tools labs', href: '/' },
  { id: 'pg-about', title: 'About', sub: 'What this site is and who makes it', tag: 'Page', keywords: 'about credits sources who made team licence contact', href: '/about/' },
  { id: 'pg-contribute', title: 'Contribute', sub: 'Suggest a fix, a video or notes. No coding needed', tag: 'Page', keywords: 'contribute help suggest fix mistake error report bug feedback github', href: '/contribute/' },
];

export const PLACES: CmdItem[] = [
  ...TOOLS.map((t) => ({
    id: `tool-${t.slug}`,
    title: t.title,
    sub: `${t.units.join(' · ')} — ${t.topics.slice(0, 3).join(', ')}`,
    tag: t.subject === 'chemistry' ? 'Chem' : t.subject === 'maths' ? 'Maths' : 'Phys',
    keywords: `lab tool simulation ${t.subject} ${t.units.join(' ')} ${t.topics.join(' ')}`,
    subject: t.subject,
    boost: 1.5,
    href: t.href,
  })),
  // named by address: a favourite must still be the same section after this list changes
  ...SUBTABS.map((s) => ({ id: `sub-${s.href}`, ...s })),
  ...PAGES,
  { id: 'act-a11y-page', title: 'Accessibility Statement', sub: 'What is supported, known gaps, and how to report an issue', tag: 'Page',
    keywords: 'accessibility statement wcag screen reader keyboard report', href: '/accessibility/' },
];
