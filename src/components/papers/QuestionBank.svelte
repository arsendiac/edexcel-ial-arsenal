<script lang="ts">
  /* The question bank (pages/papers/[subject]/bank): a form and/or a query (lib/papers/query.ts) over every checked
     question of a subject. Nothing runs until Search is pressed (or Enter in a field, or Ctrl+Enter in the query);
     results come a page at a time, and the crops are fetched only for the page shown, from each unit's mock pool.
     The link holds the query, so a search can be shared or bookmarked. */
  import { onMount, tick } from 'svelte';
  import Seg from '../ui/Seg.svelte';
  import OwnAI from '../kernel/OwnAI.svelte';
  import type { OwnPaper, PackItem } from '../../lib/kernel/ownAi';
  import { thousands } from '../../lib/fmt';
  import ArticlePanel from './ArticlePanel.svelte';
  import ExplorerHead from './ExplorerHead.svelte';
  import { CROPS_BASE } from '../../lib/papers/crops';
  import { carousel } from '../../lib/ui/jumpCarousel';
  import { mountExplorerDock, toggleExplorer } from '../../lib/papers/explorerDock';
  import type { MockCrop, MockPool, MockQuestion } from '../../lib/papers/mock';
  import type { Bank, BankText } from '../../lib/papers/bank';
  import { parse, run, sortHits, toParts, quote, FIELDS, QueryError, type Hit, type Node, type SortKey } from '../../lib/papers/query';
  import type { PartKind } from '../../lib/papers/types';

  interface Point { id: string; short: string; text: string; n: number }
  interface TopicUnit { code: string; title: string; groups: { id: string; title: string; points: Point[] }[] }
  interface Unit { code: string; badge: string; title: string; level?: string; questions: number }

  let { subject, subjectName, units, years, kinds, topicUnits, total, flat = false }: {
    subject: string; subjectName: string; units: Unit[]; years: number[];
    kinds: { kind: PartKind; label: string; n: number }[]; topicUnits: TopicUnit[]; total: number; flat?: boolean;
  } = $props();
  const papersBase = $derived(flat ? `/next/${subject}/papers` : `/papers/${subject}`);
  const topicsBase = $derived(flat ? `/next/${subject}/topics` : `/papers/${subject}/topics`);
  const unitCarousel = (track: HTMLElement) => {
    const c = carousel(track, { list: '.car-list', arrow: '.car-arrow' });
    return () => c.destroy();
  };
  let cur = $state(0);
  let exOpen = $state(false);
  let exTree = $state<HTMLElement>();
  function openArticle(mq: MockQuestion) {
    if (!mq.article?.length) return;
    dispatchEvent(new CustomEvent('arsenal-booklet', {
      detail: { q: mq.number, pages: mq.article.map((c) => ({ src: url(c), w: c.w, h: c.h })) },
    }));
  }

  /* ---- the form ---- */
  let fUnits = $state<string[]>([]);
  let fLevel = $state<'' | 'AS' | 'A2'>('');
  let fFrom = $state('');
  let fTo = $state('');
  let fMonths = $state<string[]>([]);
  let fVariant = $state<'any' | 'main' | 'A'>('any');
  let fKinds = $state<PartKind[]>([]);
  let fMarksMin = $state('');
  let fMarksMax = $state('');
  let fQMin = $state('');
  let fQMax = $state('');
  let fTopics = $state<string[]>([]);
  let fText = $state('');
  let fSynoptic = $state(false);
  let fSkill = $state(false);
  let fHuman = $state(false);
  let advanced = $state('');
  let sortKeys = $state<SortKey[]>([]);
  let mode = $state<'questions' | 'parts'>('questions');
  let perPage = $state<'10' | '20' | '50'>('20');

  let showTopics = $state(false);
  let topicFilter = $state('');
  let showRef = $state(false);
  let showMore = $state(false);
  let showQuery = $state(false);
  const moreCount = $derived(
    (fLevel ? 1 : 0) + (fFrom || fTo ? 1 : 0) + (fMonths.length && fMonths.length < 3 ? 1 : 0) + (fVariant !== 'any' ? 1 : 0)
    + (fMarksMin || fMarksMax ? 1 : 0) + (fQMin || fQMax ? 1 : 0) + (fSynoptic ? 1 : 0) + (fSkill ? 1 : 0) + (fHuman ? 1 : 0)
    + (sortKeys.length ? 1 : 0) + (mode !== 'questions' ? 1 : 0),
  );

  const hasLevels = $derived(new Set(units.map((u) => u.level).filter(Boolean)).size > 1);
  const topicName = $derived(new Map(topicUnits.flatMap((u) => u.groups.flatMap((g) => g.points.map((p) => [p.id, p.short] as const)))));

  const SORTS: [string, string][] = [
    ['date', 'Series (date)'], ['year', 'Year'], ['unit', 'Unit'], ['q', 'Question number'], ['marks', 'Marks (matched)'],
    ['qmarks', 'Question marks'], ['parts', 'Number of parts'], ['kind', 'Question type'], ['topic', 'Spec order'],
    ['random', 'Random'],
  ];
  const MONTHS: [string, string][] = [['jan', 'January'], ['jun', 'June'], ['oct', 'October']];

  const num = (s: string) => /^\d+$/.test(s.trim()) ? s.trim() : '';

  /** The form as a query (without order by). */
  const formQuery = $derived.by(() => {
    const c: string[] = [];
    if (fUnits.length) c.push(fUnits.length === 1 ? `unit = ${fUnits[0]}` : `unit in (${fUnits.join(', ')})`);
    if (fLevel) c.push(`level = ${fLevel}`);
    const a = num(fFrom), b = num(fTo);
    if (a && b) c.push(a === b ? `year = ${a}` : `year between ${a} and ${b}`); else if (a) c.push(`year >= ${a}`); else if (b) c.push(`year <= ${b}`);
    if (fMonths.length && fMonths.length < 3) c.push(fMonths.length === 1 ? `month = ${fMonths[0]}` : `month in (${fMonths.join(', ')})`);
    if (fVariant !== 'any') c.push(`variant = ${fVariant}`);
    if (fKinds.length) c.push(fKinds.length === 1 ? `kind = ${fKinds[0]}` : `kind in (${fKinds.join(', ')})`);
    const m0 = num(fMarksMin), m1 = num(fMarksMax);
    if (m0 && m1) c.push(m0 === m1 ? `marks = ${m0}` : `marks between ${m0} and ${m1}`); else if (m0) c.push(`marks >= ${m0}`); else if (m1) c.push(`marks <= ${m1}`);
    const q0 = num(fQMin), q1 = num(fQMax);
    if (q0) c.push(`qmarks >= ${q0}`);
    if (q1) c.push(`qmarks <= ${q1}`);
    if (fTopics.length) c.push(fTopics.length === 1 ? `topic = ${quote(fTopics[0])}` : `topic in (${fTopics.map(quote).join(', ')})`);
    if (fText.trim()) c.push(`text ~ ${quote(fText.trim())}`);
    if (fSynoptic) c.push('synoptic');
    if (fSkill) c.push('skill');
    if (fHuman) c.push('checked = human');
    return c.join(' and ');
  });
  const orderQuery = $derived(sortKeys.length ? ` order by ${sortKeys.map((k) => `${k.field}${k.desc ? ' desc' : ''}`).join(', ')}` : '');
  const formCount = $derived(formQuery ? formQuery.split(' and ').length - (formQuery.match(/between \d+ and/g)?.length ?? 0) : 0);

  /** A query split into its conditions and its 'order by …' clause. */
  function splitOrder(q: string): [string, string] {
    const m = /\border\s+by\b/i.exec(q);
    return m ? [q.slice(0, m.index).trim(), q.slice(m.index).trim()] : [q.trim(), ''];
  }
  /** The form and the query box as one query, as it would be typed. */
  function combined(): string {
    const [where, order] = splitOrder(advanced);
    const conds = [formQuery, where && formQuery && /\bor\b/i.test(where) ? `(${where})` : where].filter(Boolean).join(' and ');
    return `${conds}${order ? ` ${order}` : orderQuery}`.trim();
  }

  function toggle<T>(list: T[], x: T): T[] { return list.includes(x) ? list.filter((y) => y !== x) : [...list, x]; }

  function clearForm() {
    fUnits = []; fLevel = ''; fFrom = ''; fTo = ''; fMonths = []; fVariant = 'any'; fKinds = []; fMarksMin = ''; fMarksMax = '';
    fQMin = ''; fQMax = ''; fTopics = []; fText = ''; fSynoptic = false; fSkill = false; fHuman = false;
  }

  /** Move the form into the query box, so it can be edited as text. */
  function editAsQuery() {
    advanced = combined();
    clearForm(); sortKeys = [];
    showQuery = true;
    showRef = true;
  }

  /* ---- data ---- */
  let bank: Bank | null = null;
  let text: BankText | undefined;
  const pools = new Map<string, Promise<Map<string, MockQuestion>>>();
  const minutesPerMark = new Map<string, number>();

  async function loadBank() {
    if (!bank) {
      const r = await fetch(`/papers/${subject}/bank/data.json`);
      if (!r.ok) throw new Error(`couldn't load the question bank (${r.status})`);
      bank = await r.json();
    }
    return bank!;
  }
  async function loadText() {
    if (!text) {
      const r = await fetch(`/papers/${subject}/bank/text.json`);
      if (!r.ok) throw new Error(`couldn't load the question text (${r.status})`);
      text = await r.json();
    }
    return text;
  }
  function pool(unit: string) {
    if (!pools.has(unit)) {
      pools.set(unit, fetch(`/papers/${subject}/mock/${unit}.json`).then(async (r) => {
        if (!r.ok) throw new Error(`couldn't load the ${unit} questions (${r.status})`);
        const p: MockPool = await r.json();
        minutesPerMark.set(unit, p.minutesPerMark);
        return new Map(p.questions.map((q) => [`${q.paper}#${q.number}`, q]));
      }));
      pools.get(unit)!.catch(() => pools.delete(unit));
    }
    return pools.get(unit)!;
  }

  /* ---- searching ---- */
  let busy = $state(false);
  let error = $state<{ msg: string; pos?: number; src?: string; fromPage?: boolean } | null>(null);
  let hits = $state.raw<Hit[]>([]);
  let searched = $state(false);
  let ran = $state('');          // the query that produced the results, as shown
  let ranMode = $state<'questions' | 'parts'>('questions');
  let page = $state(1);
  let seed = $state('');
  let stats = $state({ questions: 0, parts: 0, marks: 0, papers: 0, units: [] as [string, number][] });

  function and(a?: Node, b?: Node): Node | undefined { return a && b ? { t: 'and', a, b } : a ?? b; }

  async function search(opts: { keepPage?: boolean; fromLink?: boolean } = {}) {
    if (busy) return;
    busy = true; error = null;
    try {
      let fq, aq;
      try { fq = parse(formQuery); } catch (e) { throw e instanceof QueryError ? new Error(`The form made a query the parser didn't accept: ${e.message}`) : e; }
      try { aq = parse(advanced); } catch (e) {
        if (e instanceof QueryError) { error = { msg: e.message, pos: e.pos, src: advanced }; showQuery = true; showRef = true; return; }
        throw e;
      }
      const b = await loadBank();
      const usesText = fq.usesText || aq.usesText;
      const t = usesText ? await loadText() : undefined;
      const order = aq.order.length ? aq.order : sortKeys;
      if (!order.some((k) => k.field === 'random')) seed = 'bank';
      else if (!(opts.fromLink && seed)) seed = Math.random().toString(36).slice(2, 8);
      let found = run(b, t, { where: and(fq.where, aq.where), order, usesText });
      // stats over questions, before splitting into parts
      const papers = new Set<number>(), byUnit = new Map<string, number>();
      let parts = 0, marks = 0;
      for (const h of found) {
        const q = b.questions[h.qi];
        papers.add(q.p);
        byUnit.set(b.papers[q.p].unit, (byUnit.get(b.papers[q.p].unit) ?? 0) + 1);
        parts += h.parts.length;
        marks += h.parts.reduce((n, i) => n + q.parts[i].m, 0);
      }
      stats = { questions: found.length, parts, marks, papers: papers.size,
                units: units.map((u) => [u.code, byUnit.get(u.code) ?? 0] as [string, number]).filter(([, n]) => n) };
      if (mode === 'parts') found = toParts(found);
      const seq = ++navSeq;
      hits = sortHits(b, found, order, seed);
      ranMode = mode;
      ran = combined();
      searched = true;
      if (!opts.keepPage) page = 1;
      page = Math.min(Math.max(1, page), pages || 1);
      writeLink();
      await showPage(0, seq);
      if (!opts.fromLink) document.getElementById('bank-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      error = { msg: e instanceof Error ? e.message : String(e) };
    } finally {
      busy = false;
    }
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); search(); }
  }

  /* ---- the link ---- */
  function writeLink() {
    const p = new URLSearchParams();
    p.set('q', ran.trim() || '');
    if (mode === 'parts') p.set('mode', 'parts');
    if (perPage !== '20') p.set('per', perPage);
    if (page > 1) p.set('page', String(page));
    if (/\brandom\b/.test(ran)) p.set('seed', seed);
    history.replaceState(history.state, '', `?${p}`);
  }

  onMount(() => {
    const p = new URLSearchParams(location.search);
    if (!p.has('q')) return;
    advanced = p.get('q') ?? '';
    if (advanced.trim()) showQuery = true;
    if (p.get('mode') === 'parts') mode = 'parts';
    const per = p.get('per');
    if (per === '10' || per === '50') perPage = perPageWas = per;
    page = Math.max(1, Number(p.get('page')) || 1);
    seed = (p.get('seed') ?? '').slice(0, 16);
    search({ keepPage: true, fromLink: true });   // a shared link is an explicit search
  });

  /* ---- pages ---- */
  const per = $derived(Number(perPage));
  const pages = $derived(Math.ceil(hits.length / per));
  let shown = $state.raw<{ hit: Hit; mq?: MockQuestion; key: string }[]>([]);
  let pageBusy = $state(false);
  let navSeq = 0;

  async function showPage(selectIdx = 0, seq = ++navSeq) {
    const b = bank!;
    const slice = hits.slice((page - 1) * per, page * per);
    pageBusy = true;
    try {
      const out = await Promise.all(slice.map(async (hit) => {
        const q = b.questions[hit.qi], paper = b.papers[q.p];
        const qs = await pool(paper.unit);
        return { hit, mq: qs.get(`${paper.id}#${q.n}`), key: `${hit.qi}.${hit.parts.join('.')}` };
      }));
      if (seq !== navSeq) return false;
      shown = out;
      cur = Math.min(Math.max(0, selectIdx), Math.max(0, out.length - 1));
      return true;
    } finally {
      if (seq === navSeq) pageBusy = false;
    }
  }

  $effect(() => {
    if (!flat || !searched || !shown.length) return;
    const d = mountExplorerDock((open) => { exOpen = open; });
    return d.destroy;
  });

  let wasExOpen = false;
  $effect(() => {
    if (!flat) return;
    const open = exOpen;
    const restore = wasExOpen && !open && !document.documentElement.hasAttribute('data-explorer')
      && !!document.getElementById('pq-ex')?.contains(document.activeElement);
    wasExOpen = open;
    document.documentElement.toggleAttribute('data-ex-open', open);
    if (restore) document.querySelector<HTMLElement>('.pq-which')?.focus();
  });

  function openHit(idx: number) {
    if (idx < 0 || idx >= shown.length) return;
    cur = idx;
    exOpen = false;
    tick().then(() => {
      const card = document.querySelector<HTMLElement>('.bank-list .qcard.on');
      if (!card) return;
      const bar = document.querySelector('.flat .bar')?.getBoundingClientRect().bottom ?? 0;
      const topBar = document.querySelector<HTMLElement>('.pq-top');
      const covered = (topBar && topBar.offsetParent ? Math.max(bar, topBar.getBoundingClientRect().bottom) : bar) + 12;
      const dy = card.getBoundingClientRect().top - covered;
      if (dy < 0) {
        const c = document.querySelector<HTMLElement>('.flat .canvas');
        if (c && getComputedStyle(c).overflowY === 'auto') c.scrollTop += dy; else scrollTo({ top: scrollY + dy, behavior: 'instant' as ScrollBehavior });
      }
    });
  }

  async function stepHit(dir: 1 | -1) {
    if (dir > 0) {
      if (cur < shown.length - 1) openHit(cur + 1);
      else if (page < pages && !pageBusy) await go(page + 1, 0);
    } else {
      if (cur > 0) openHit(cur - 1);
      else if (page > 1 && !pageBusy) await go(page - 1, per - 1);
    }
  }

  function bankTreeKeys(e: KeyboardEvent) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = [...(exTree?.querySelectorAll<HTMLButtonElement>('button.qt-row') ?? [])].filter((b) => b.offsetParent);
    const i = rows.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    rows[Math.min(rows.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  }

  async function go(n: number, selectIdx = 0) {
    if (n < 1 || n > pages || n === page) return;
    const prev = page;
    const seq = ++navSeq;
    page = n;
    exOpen = false;
    try {
      const applied = await showPage(selectIdx, seq);
      if (!applied || seq !== navSeq) return;
      if (error?.fromPage) error = null;
      writeLink();
      await tick();
      document.getElementById('bank-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      if (seq !== navSeq) return;
      page = prev;
      error = { msg: e instanceof Error ? e.message : String(e), fromPage: true };
    }
  }
  function pageList(cur: number, last: number): (number | '…')[] {
    const set = new Set([1, last, cur - 2, cur - 1, cur, cur + 1, cur + 2].filter((x) => x >= 1 && x <= last));
    const xs = [...set].sort((a, b) => a - b);
    const out: (number | '…')[] = [];
    xs.forEach((x, i) => { if (i && x - xs[i - 1] > 1) out.push('…'); out.push(x); });
    return out;
  }
  let perPageWas = '20';
  function changePer() {
    const first = (page - 1) * Number(perPageWas);
    perPageWas = perPage;
    if (!searched) return;
    const seq = ++navSeq;
    page = Math.floor(first / per) + 1;
    writeLink();
    showPage(0, seq).catch((e) => {
      if (seq === navSeq) error = { msg: e instanceof Error ? e.message : String(e), fromPage: true };
    });
  }

  /* ---- display ---- */
  const url = (c: MockCrop) => `${CROPS_BASE}/${c.src}`;
  const size = (c: MockCrop) => ({ width: Math.round((c.w * 96) / 150), height: Math.round((c.h * 96) / 150) });
  const sameIntro = (a?: MockCrop[], b?: MockCrop[]) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
  const KIND_LABEL: Record<string, string> = { mcq: 'MCQ', calc: 'Calculation', short: 'Short answer', draw: 'Diagram / graph', extended: 'Extended' };
  function info(hit: Hit) {
    const q = bank!.questions[hit.qi], paper = bank!.papers[q.p];
    const marks = hit.parts.reduce((n, i) => n + q.parts[i].m, 0);
    const topics = [...new Set(hit.parts.flatMap((i) => q.parts[i].t))].map((i) => bank!.topics[i]);
    const kinds = [...new Set(hit.parts.map((i) => q.parts[i].k))];
    return { q, paper, marks, topics, kinds, slug: paper.id.toLowerCase() };
  }

  /* ---- PDFs ---- */
  let pdfScope = $state<'page' | 'all'>('all');
  let pdfBusy = $state('');
  const PDF_MAX = 400;

  function asMock(hit: Hit, mq: MockQuestion): MockQuestion {
    if (ranMode === 'questions') return mq;
    const part = mq.parts[hit.parts[0]];
    return { ...mq, label: part.label, marks: part.marks, parts: [part], msNotes: mq.msNotes };
  }

  async function pdf(which: 'paper' | 'ms') {
    if (pdfBusy || !bank) return;
    const list = pdfScope === 'page' ? hits.slice((page - 1) * per, page * per) : hits.slice(0, PDF_MAX);
    if (pdfScope === 'all' && list.length > 60
        && !confirm(`That's ${list.length} ${ranMode === 'parts' ? 'parts' : 'questions'}${hits.length > PDF_MAX ? ` (the first ${PDF_MAX} of ${hits.length})` : ''}: the PDF may take a minute or two and be large. Make it?`)) return;
    const label = which === 'paper' ? 'Making the questions…' : 'Making the mark scheme…';
    pdfBusy = `${label} loading`;
    try {
      const b = bank;
      const items: MockQuestion[] = [];
      for (const hit of list) {
        const q = b.questions[hit.qi], paper = b.papers[q.p];
        const mq = (await pool(paper.unit)).get(`${paper.id}#${q.n}`);
        if (mq) items.push(asMock(hit, mq));
      }
      const m = await import('../../lib/papers/mockPdf');
      const marks = items.reduce((n, q) => n + q.marks, 0);
      const minutes = Math.round(items.reduce((n, q) => n + q.marks * (minutesPerMark.get(q.paper.slice(0, 5)) ?? 1.2), 0) / 5) * 5;
      const nPapers = new Set(items.map((q) => q.paper)).size;
      const meta = {
        subjectName, unit: subjectName, unitTitle: '', unitLabel: '', minutes: Math.max(5, minutes),
        topics: fTopics.map((id) => topicName.get(id) ?? id), url: location.href,
        layout: subject === 'maths' ? 'maths' as const : 'science' as const,
        name: 'Question bank selection', coverTitle: `${subjectName} question bank`,
        coverSub: `${items.length} ${ranMode === 'parts' ? 'question parts' : 'questions'} from ${nPapers} past paper${nPapers === 1 ? '' : 's'} · ${marks} marks`,
        headed: true,
      };
      const progress = (d: number, a: number) => (pdfBusy = `${label} ${d}/${a}`);
      const bytes = which === 'paper' ? await m.questionPaper(items, meta, progress) : await m.markScheme(items, meta, progress);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }));
      a.download = `${subject}-question-bank${pdfScope === 'page' ? `-page${page}` : ''}${which === 'ms' ? '-mark-scheme' : ''}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch (e) {
      error = { msg: `Couldn't make the PDF: ${e instanceof Error ? e.message : e}` };
    } finally {
      pdfBusy = '';
    }
  }

  /* ---- the same questions, for the student's own AI (OwnAI.svelte) ---- */
  async function packItems(): Promise<PackItem[]> {
    const b = bank!, out: PackItem[] = [];
    const list = pdfScope === 'page' ? hits.slice((page - 1) * per, page * per) : hits;
    const words = await loadText().catch(() => undefined);   // only helps apps that can't see the pictures
    // far more than a pack can hold; it stops at what fits and says how many that was
    for (const hit of list.slice(0, PDF_MAX)) {
      const q = b.questions[hit.qi], paper = b.papers[q.p];
      const mq = (await pool(paper.unit)).get(`${paper.id}#${q.n}`);
      if (!mq) continue;
      const m = asMock(hit, mq), url = (c: MockCrop) => `${CROPS_BASE}/${c.src}`;
      const keys = m.parts.filter((x) => x.kind === 'mcq' && x.answer).map((x) => `${x.label}: ${x.answer}`).join(', ');
      out.push({
        name: `${m.source} · ${m.label ?? `Q${m.number}`}`, marks: m.marks, note: m.note, noMs: m.noMs, ...(keys ? { answer: keys } : {}),
        qp: [...new Set([...(m.article ?? []), ...m.stem, ...m.parts.flatMap((x) => [...(x.intro ?? []), ...x.qp])].map(url))],
        ms: [...new Set([...m.parts.flatMap((x) => x.ms), ...(m.msNotes ?? [])].map(url))],
        text: (ranMode === 'parts' ? hit.parts.slice(0, 1) : q.parts.map((_, i) => i)).map((i) => `${q.parts[i].l} ${words?.[hit.qi]?.[i] ?? ''}`).join(' ').replace(/\s+/g, ' ').trim(),
      });
    }
    return out;
  }
  const ownSet = (): OwnPaper => ({
    id: `${subject}_question_bank${pdfScope === 'page' ? `_page${page}` : ''}`, title: `${subjectName} question bank`, unitTitle: ran ? `questions matching ${ran}` : 'every question',
    href: location.pathname + location.search, text: '', ms: true, set: { one: ranMode === 'parts' ? 'part' : 'question', items: packItems, of: pdfScope === 'page' ? undefined : hits.length },
    credit: 'Collected and shared for free by PaperLords (https://www.paperlords.org/ial) and Physics & Maths Tutor (https://www.physicsandmathstutor.com/).',
  });

  /* ---- copy link ---- */
  let copied = $state(false);
  async function copyLink() {
    try { await navigator.clipboard.writeText(location.href); copied = true; setTimeout(() => (copied = false), 1600); } catch { /* the address bar has it */ }
  }

  const EXAMPLES = [
    'kind = calc and marks >= 4 order by marks desc',
    'year >= 2022 and month = jan and not variant = A',
    'topic ~ "capacit" or text ~ "capacitor"',
    'synoptic and level = A2 order by random',
    'qkind = draw and qmarks between 8 and 12',
    'unit = W*4 and kind = extended order by year desc',
  ];
  const filteredTopicUnits = $derived.by(() => {
    const f = topicFilter.trim().toLowerCase();
    if (!f) return topicUnits;
    return topicUnits.map((u) => ({ ...u, groups: u.groups.map((g) => ({ ...g, points: g.points.filter((p) =>
      p.short.toLowerCase().includes(f) || p.text.toLowerCase().includes(f) || p.id.toLowerCase() === f) })).filter((g) => g.points.length) }))
      .filter((u) => u.groups.length);
  });
</script>

<form class="panel bank-form" class:rise={!flat} class:bk-flat={flat} onsubmit={(e) => { e.preventDefault(); search(); }}>
  {#if flat}
    <div class="bk-top">
      <label class="search md bk-search">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <span class="sr-only">Words in the question</span>
        <input type="search" placeholder="Search, e.g. terminal velocity" autocomplete="off" bind:value={fText} />
      </label>
      <button type="submit" class="btn primary big" disabled={busy}>{busy ? 'Searching…' : 'Search'}</button>
    </div>

    <div class="bk-quick">
      <fieldset>
        <legend>Units <small>{fUnits.length ? `${fUnits.length} chosen` : 'all'}</small></legend>
        <div class="car-track unit-track bk-unit-track" {@attach unitCarousel}>
          <button type="button" class="car-arrow" data-dir="-1" aria-label="Earlier units" tabindex="-1">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
          </button>
          <div class="unit-rail car-list" role="group" aria-label="Filter by units">
            {#each units as u (u.code)}
              {@const named = u.badge.length > 1}
              <button type="button" class="u-pill" class:named aria-pressed={fUnits.includes(u.code)} title={`${u.code}: ${u.title}`}
                onclick={() => (fUnits = toggle(fUnits, u.code))}>
                {#if named}{u.badge}<span class="sr-only"> ({u.code})</span>{:else}<span class="u-b">{u.badge}</span>{u.code}{/if}
                <span class="u-n">{u.questions}<span class="sr-only"> questions</span></span>
              </button>
            {/each}
          </div>
          <button type="button" class="car-arrow" data-dir="1" aria-label="Later units" tabindex="-1">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
          </button>
        </div>
      </fieldset>

      <fieldset>
        <legend>Question types <small>{fKinds.length ? `${fKinds.length} chosen` : 'any'}</small></legend>
        <div class="chips">
          {#each kinds as k (k.kind)}
            <button type="button" class="fchip" aria-pressed={fKinds.includes(k.kind)} onclick={() => (fKinds = toggle(fKinds, k.kind))}>{k.label} <small>{k.n}</small></button>
          {/each}
        </div>
      </fieldset>
    </div>

    <div class="bk-toggles">
      <button type="button" class="btn" aria-expanded={showTopics} onclick={() => (showTopics = !showTopics)}>
        {showTopics ? 'Hide spec points' : 'Spec points'}
        {#if fTopics.length}<span class="mk-badge">{fTopics.length}</span>{/if}
      </button>
      <button type="button" class="btn" aria-expanded={showMore} onclick={() => (showMore = !showMore)}>
        {showMore ? 'Hide more filters' : 'More filters'}
        {#if moreCount > 0}<span class="mk-badge">{moreCount}</span>{/if}
      </button>
      <button type="button" class="btn" aria-expanded={showQuery} onclick={() => (showQuery = !showQuery)}>
        {showQuery ? 'Hide query' : 'Query'}
        {#if advanced.trim()}<span class="mk-badge">1</span>{/if}
      </button>
      {#if formCount || advanced.trim() || sortKeys.length}
        <button type="button" class="btn" onclick={() => { clearForm(); advanced = ''; sortKeys = []; error = null; }}>Reset</button>
      {/if}
      {#if !ran}<span class="hint bk-total">{thousands(total)} questions</span>{/if}
    </div>

    {#if fTopics.length && !showTopics}
      <p class="picked bk-picked">
        {fTopics.slice(0, 4).map((id) => topicName.get(id) ?? id).join(' · ')}{fTopics.length > 4 ? ` +${fTopics.length - 4}` : ''}
        <button type="button" class="linkish" onclick={() => (fTopics = [])}>Clear</button>
      </p>
    {/if}

    {#if showTopics}
      <div class="bk-drawer">
        <div class="inline">
          <input class="textin" type="search" placeholder="Narrow the list: momentum, 4.12 …" bind:value={topicFilter} aria-label="Narrow the spec points"
            onkeydown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
          {#if fTopics.length}<button type="button" class="btn" onclick={() => (fTopics = [])}>Clear ({fTopics.length})</button>{/if}
        </div>
        <div class="topic-pick">
          {#each filteredTopicUnits as u (u.code)}
            <details open={!!topicFilter.trim() || filteredTopicUnits.length === 1}>
              <summary><b>{u.code}</b> {u.title}</summary>
              {#each u.groups as g (g.id)}
                <div class="tgroup">
                  <h4>{g.id} {g.title}</h4>
                  <div class="chips">
                    {#each g.points as p (p.id)}
                      <button type="button" class="fchip" aria-pressed={fTopics.includes(p.id)} title={`${p.id}: ${p.text}`}
                        onclick={() => (fTopics = toggle(fTopics, p.id))}>{p.short} <small>{p.n}</small></button>
                    {/each}
                  </div>
                </div>
              {/each}
            </details>
          {:else}
            <p class="hint">No spec point matches that.</p>
          {/each}
        </div>
      </div>
    {/if}

    {#if showMore}
      <div class="bk-drawer">
        <div class="row cols">
          <fieldset>
            <legend>Series</legend>
            <div class="inline">
              <label>From <select bind:value={fFrom}><option value="">any</option>{#each years as y}<option value={String(y)}>{y}</option>{/each}</select></label>
              <label>to <select bind:value={fTo}><option value="">any</option>{#each years as y}<option value={String(y)}>{y}</option>{/each}</select></label>
            </div>
            <div class="chips">
              {#each MONTHS as [m, name] (m)}
                <button type="button" class="fchip" aria-pressed={fMonths.includes(m)} onclick={() => (fMonths = toggle(fMonths, m))}>{name}</button>
              {/each}
            </div>
            <div class="inline">
              <span class="lbl">Paper</span>
              <Seg label="Paper" bind:value={fVariant} options={[['any', 'Any'], ['main', 'Main'], ['A', 'A papers']]} />
            </div>
            {#if hasLevels}
              <div class="inline">
                <span class="lbl">Level</span>
                <Seg label="Level" bind:value={fLevel} options={[['', 'Any'], ['AS', 'AS'], ['A2', 'A2']]} />
              </div>
            {/if}
          </fieldset>

          <fieldset>
            <legend>Marks &amp; flags</legend>
            <div class="inline">
              <span class="lbl">Part marks</span>
              <input class="numin" inputmode="numeric" placeholder="min" bind:value={fMarksMin} aria-label="Fewest marks for a part" />
              <span>to</span>
              <input class="numin" inputmode="numeric" placeholder="max" bind:value={fMarksMax} aria-label="Most marks for a part" />
            </div>
            <div class="inline">
              <span class="lbl">Question</span>
              <input class="numin" inputmode="numeric" placeholder="min" bind:value={fQMin} aria-label="Fewest marks for the whole question" />
              <span>to</span>
              <input class="numin" inputmode="numeric" placeholder="max" bind:value={fQMax} aria-label="Most marks for the whole question" />
            </div>
            <label class="check"><input type="checkbox" bind:checked={fSynoptic} /> Synoptic: tests another unit's spec</label>
            <label class="check"><input type="checkbox" bind:checked={fSkill} /> Practical skills</label>
            <label class="check"><input type="checkbox" bind:checked={fHuman} /> Checked by a person</label>
          </fieldset>

          <fieldset>
            <legend>Sort &amp; show</legend>
            {#each sortKeys as k, i (i)}
              <div class="inline sortrow">
                <span class="lbl">{i ? 'then' : 'by'}</span>
                <select bind:value={k.field} aria-label="Sort by">{#each SORTS as [v, l]}<option value={v}>{l}</option>{/each}</select>
                {#if k.field !== 'random'}
                  <button type="button" class="btn" onclick={() => (k.desc = !k.desc)} aria-label="Direction">{k.desc ? 'High → low' : 'Low → high'}</button>
                {/if}
                <button type="button" class="btn" aria-label="Remove this sort" onclick={() => (sortKeys = sortKeys.filter((_, j) => j !== i))}>×</button>
              </div>
            {/each}
            {#if sortKeys.length < 3}
              <button type="button" class="btn" onclick={() => (sortKeys = [...sortKeys, { field: sortKeys.length ? 'marks' : 'date', desc: !sortKeys.length }])}>Add a sort</button>
            {/if}
            <Seg label="Show" bind:value={mode} options={[['questions', 'Whole questions'], ['parts', 'Matching parts']]} />
            <div class="inline"><span class="lbl">Per page</span><Seg label="Per page" bind:value={perPage} onchange={changePer} options={[['10', '10'], ['20', '20'], ['50', '50']]} /></div>
          </fieldset>
        </div>
      </div>
    {/if}

    {#if showQuery}
      <fieldset class="bk-drawer">
        <legend>Query <small>combined with any filters above · Ctrl+Enter searches</small></legend>
        <textarea class="query" class:bad={error?.src !== undefined} rows="2" spellcheck="false" bind:value={advanced} onkeydown={onKey}
          placeholder={'e.g. kind = calc and marks >= 4 and year >= 2021 order by marks desc'} aria-label="Query"></textarea>
        {#if error?.src !== undefined}
          <div class="qerr" role="alert">
            <pre aria-hidden="true">{error.src}{'\n'}{' '.repeat(Math.min(error.pos ?? 0, error.src.length))}^</pre>
            <p>{error.msg}</p>
          </div>
        {/if}
        <div class="inline">
          <button type="button" class="linkish" aria-expanded={showRef} onclick={() => (showRef = !showRef)}>{showRef ? 'Hide' : 'Show'} the query language</button>
          {#if formQuery}<button type="button" class="linkish" onclick={editAsQuery}>Turn the filters into a query</button>{/if}
        </div>
        {#if showRef}
          <div class="ref">
            <p>Conditions are joined with <code>and</code>, <code>or</code>, <code>not</code> and brackets (a space means
              <code>and</code>). Compare with <code>=</code> (or <code>:</code>), <code>!=</code>, <code>&lt;</code> <code>&lt;=</code> <code>&gt;</code>
              <code>&gt;=</code>, <code>~</code> (contains, or <code>/regex/</code>), <code>in (a, b)</code>,
              <code>between 2 and 5</code> or <code>2..5</code>. Sort with <code>order by year desc, marks</code>.</p>
            <p class="eg">Try:
              {#each EXAMPLES as ex}<button type="button" class="chip" onclick={() => (advanced = ex)}>{ex}</button>{/each}
            </p>
            <table>
              <thead><tr><th>Field</th><th>What it is</th><th>Example</th></tr></thead>
              <tbody>
                {#each FIELDS.filter((f) => f.name !== 'random') as f (f.name)}
                  <tr>
                    <td><code>{f.name}</code>{#if f.aliases}<small> {f.aliases.join(', ')}</small>{/if}{#if f.sort}<small class="sortable" title="can be sorted by"> ↕</small>{/if}</td>
                    <td>{f.help}{f.kind === 'bool' ? ' (on its own)' : f.kind === 'set' || f.kind === 'topic' ? ' (any of them)' : ''}</td>
                    <td>{#if f.eg}<code>{f.eg}</code>{/if}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {/if}
      </fieldset>
    {/if}

    {#if error && error.src === undefined}<p class="err" role="alert">{error.msg}</p>{/if}
    {#if formQuery}<p class="asq">As a query: <code>{formQuery}{orderQuery}</code></p>{/if}
  {:else}
  <div class="row">
    <fieldset>
      <legend>Units <small>{fUnits.length ? `${fUnits.length} chosen` : 'all'}</small></legend>
      <div class="chips">
        {#each units as u (u.code)}
          <button type="button" class="fchip" aria-pressed={fUnits.includes(u.code)} title={u.title}
            onclick={() => (fUnits = toggle(fUnits, u.code))}>{u.code} <small>{u.questions}</small></button>
        {/each}
      </div>
      {#if hasLevels}
        <div class="inline">
          <span class="lbl">Level</span>
          <Seg label="Level" bind:value={fLevel} options={[['', 'Any'], ['AS', 'AS'], ['A2', 'A2']]} />
        </div>
      {/if}
    </fieldset>
  </div>

  <div class="row cols">
    <fieldset>
      <legend>Series</legend>
      <div class="inline">
        <label>From <select bind:value={fFrom}><option value="">any</option>{#each years as y}<option value={String(y)}>{y}</option>{/each}</select></label>
        <label>to <select bind:value={fTo}><option value="">any</option>{#each years as y}<option value={String(y)}>{y}</option>{/each}</select></label>
      </div>
      <div class="chips">
        {#each MONTHS as [m, name] (m)}
          <button type="button" class="fchip" aria-pressed={fMonths.includes(m)} onclick={() => (fMonths = toggle(fMonths, m))}>{name}</button>
        {/each}
      </div>
      <div class="inline">
        <span class="lbl">Paper</span>
        <Seg label="Paper" bind:value={fVariant} options={[['any', 'Any'], ['main', 'Main'], ['A', 'A papers']]} />
      </div>
    </fieldset>

    <fieldset>
      <legend>Type and marks</legend>
      <div class="chips">
        {#each kinds as k (k.kind)}
          <button type="button" class="fchip" aria-pressed={fKinds.includes(k.kind)} onclick={() => (fKinds = toggle(fKinds, k.kind))}>{k.label} <small>{k.n}</small></button>
        {/each}
      </div>
      <div class="inline">
        <span class="lbl">Part marks</span>
        <input class="numin" inputmode="numeric" placeholder="min" bind:value={fMarksMin} aria-label="Fewest marks for a part" />
        <span>to</span>
        <input class="numin" inputmode="numeric" placeholder="max" bind:value={fMarksMax} aria-label="Most marks for a part" />
      </div>
      <div class="inline">
        <span class="lbl">Question marks</span>
        <input class="numin" inputmode="numeric" placeholder="min" bind:value={fQMin} aria-label="Fewest marks for the whole question" />
        <span>to</span>
        <input class="numin" inputmode="numeric" placeholder="max" bind:value={fQMax} aria-label="Most marks for the whole question" />
      </div>
    </fieldset>

    <fieldset>
      <legend>Words and more</legend>
      <input class="textin" type="search" placeholder="Words in the question, e.g. terminal velocity" bind:value={fText} aria-label="Words in the question" />
      <label class="check"><input type="checkbox" bind:checked={fSynoptic} /> Synoptic: tests another unit's spec</label>
      <label class="check"><input type="checkbox" bind:checked={fSkill} /> Practical skills</label>
      <label class="check"><input type="checkbox" bind:checked={fHuman} /> Checked by a person</label>
    </fieldset>
  </div>

  <fieldset>
    <legend>Spec points <small>{fTopics.length ? `${fTopics.length} chosen: any of them` : 'any'}</small></legend>
    <div class="inline">
      <button type="button" class="btn" aria-expanded={showTopics} onclick={() => (showTopics = !showTopics)}>{showTopics ? 'Hide spec points' : 'Choose spec points'}</button>
      {#if fTopics.length}
        <button type="button" class="btn" onclick={() => (fTopics = [])}>Clear</button>
        <span class="picked">{fTopics.slice(0, 4).map((id) => topicName.get(id) ?? id).join(' · ')}{fTopics.length > 4 ? ` +${fTopics.length - 4}` : ''}</span>
      {/if}
    </div>
    {#if showTopics}
      <input class="textin" type="search" placeholder="Narrow the list: momentum, 4.12 …" bind:value={topicFilter} aria-label="Narrow the spec points"
        onkeydown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
      <div class="topic-pick">
        {#each filteredTopicUnits as u (u.code)}
          <details open={!!topicFilter.trim() || filteredTopicUnits.length === 1}>
            <summary><b>{u.code}</b> {u.title}</summary>
            {#each u.groups as g (g.id)}
              <div class="tgroup">
                <h4>{g.id} {g.title}</h4>
                <div class="chips">
                  {#each g.points as p (p.id)}
                    <button type="button" class="fchip" aria-pressed={fTopics.includes(p.id)} title={`${p.id}: ${p.text}`}
                      onclick={() => (fTopics = toggle(fTopics, p.id))}>{p.short} <small>{p.n}</small></button>
                  {/each}
                </div>
              </div>
            {/each}
          </details>
        {:else}
          <p class="hint">No spec point matches that.</p>
        {/each}
      </div>
    {/if}
  </fieldset>

  <fieldset>
    <legend>Query <small>optional, combined with the filters above</small></legend>
    <textarea class="query" class:bad={error?.src !== undefined} rows="2" spellcheck="false" bind:value={advanced} onkeydown={onKey}
      placeholder={'e.g. kind = calc and marks >= 4 and year >= 2021 order by marks desc'} aria-label="Query"></textarea>
    {#if error?.src !== undefined}
      <div class="qerr" role="alert">
        <pre aria-hidden="true">{error.src}{'\n'}{' '.repeat(Math.min(error.pos ?? 0, error.src.length))}^</pre>
        <p>{error.msg}</p>
      </div>
    {/if}
    <div class="inline">
      <button type="button" class="linkish" aria-expanded={showRef} onclick={() => (showRef = !showRef)}>{showRef ? 'Hide' : 'Show'} the query language</button>
      {#if formQuery}<button type="button" class="linkish" onclick={editAsQuery}>Turn the filters into a query</button>{/if}
    </div>
    {#if showRef}
      <div class="ref">
        <p>Conditions are joined with <code>and</code>, <code>or</code>, <code>not</code> and brackets (a space means
          <code>and</code>). Each is tested on every part; a question matches when any part does. Compare with
          <code>=</code> (or <code>:</code>), <code>!=</code>, <code>&lt;</code> <code>&lt;=</code> <code>&gt;</code>
          <code>&gt;=</code>, <code>~</code> (contains, or a <code>/regex/</code>), <code>in (a, b)</code>,
          <code>between 2 and 5</code> or a range <code>2..5</code>. <code>*</code> is a wildcard. Words on their own,
          or in quotes, search the question's text. Sort with <code>order by year desc, marks</code>.</p>
        <p class="eg">Try:
          {#each EXAMPLES as ex}<button type="button" class="chip" onclick={() => (advanced = ex)}>{ex}</button>{/each}
        </p>
        <table>
          <thead><tr><th>Field</th><th>What it is</th><th>Example</th></tr></thead>
          <tbody>
            {#each FIELDS.filter((f) => f.name !== 'random') as f (f.name)}
              <tr>
                <td><code>{f.name}</code>{#if f.aliases}<small> {f.aliases.join(', ')}</small>{/if}{#if f.sort}<small class="sortable" title="can be sorted by"> ↕</small>{/if}</td>
                <td>{f.help}{f.kind === 'bool' ? ' (on its own)' : f.kind === 'set' || f.kind === 'topic' ? ' (any of them)' : ''}</td>
                <td>{#if f.eg}<code>{f.eg}</code>{/if}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </fieldset>

  <div class="row cols tail">
    <fieldset>
      <legend>Sort</legend>
      {#each sortKeys as k, i (i)}
        <div class="inline sortrow">
          <span class="lbl">{i ? 'then' : 'by'}</span>
          <select bind:value={k.field} aria-label="Sort by">{#each SORTS as [v, l]}<option value={v}>{l}</option>{/each}</select>
          {#if k.field !== 'random'}
            <button type="button" class="btn" onclick={() => (k.desc = !k.desc)} aria-label="Direction">{k.desc ? 'High → low' : 'Low → high'}</button>
          {/if}
          <button type="button" class="btn" aria-label="Remove this sort" onclick={() => (sortKeys = sortKeys.filter((_, j) => j !== i))}>×</button>
        </div>
      {/each}
      {#if !sortKeys.length}<p class="hint">Newest series first, then unit and question number.</p>{/if}
      {#if sortKeys.length < 3}
        <button type="button" class="btn" onclick={() => (sortKeys = [...sortKeys, { field: sortKeys.length ? 'marks' : 'date', desc: !sortKeys.length }])}>Add a sort</button>
      {/if}
    </fieldset>
    <fieldset>
      <legend>Show</legend>
      <Seg label="Show" bind:value={mode} options={[['questions', 'Whole questions'], ['parts', 'Matching parts']]} />
      <p class="hint">{mode === 'parts' ? 'Each matching part on its own, with the opening it needs.' : 'Each question whole, its matching parts marked.'}</p>
      <div class="inline"><span class="lbl">Per page</span><Seg label="Per page" bind:value={perPage} onchange={changePer} options={[['10', '10'], ['20', '20'], ['50', '50']]} /></div>
    </fieldset>
  </div>

  <div class="go">
    <button type="submit" class="btn primary big" disabled={busy}>{busy ? 'Searching…' : 'Search'}</button>
    {#if formCount || advanced.trim() || sortKeys.length}
      <button type="button" class="btn" onclick={() => { clearForm(); advanced = ''; sortKeys = []; error = null; }}>Reset</button>
    {/if}
    <span class="hint">{total} questions in the bank. Ctrl+Enter searches from the query box.</span>
    {#if error && error.src === undefined}<p class="err" role="alert">{error.msg}</p>{/if}
  </div>
  {#if formQuery}<p class="asq">As a query: <code>{formQuery}{orderQuery}</code></p>{/if}
  {/if}
</form>

<div id="bank-results" class="bank-results">
  {#if searched}
    <div class="panel bank-bar">
      <div class="summary">
        {#if stats.questions}
          <b>{stats.questions}</b> question{stats.questions === 1 ? '' : 's'}{ranMode === 'parts' || stats.parts !== stats.questions ? `, ${stats.parts} matching part${stats.parts === 1 ? '' : 's'}` : ''} · {stats.marks} marks · {stats.papers} paper{stats.papers === 1 ? '' : 's'}
          <span class="byunit">{#each stats.units as [u, n]}<span class="chip">{u} {n}</span>{/each}</span>
        {:else}
          <b>No questions match.</b> Loosen a filter or two.
        {/if}
      </div>
      {#if ran}<p class="asq">Searched: <code>{ran}</code></p>{/if}
      {#if hits.length}
        <div class="exports">
          <span>PDF of</span>
          <Seg label="PDF of" bind:value={pdfScope} options={[['all', hits.length > PDF_MAX ? `First ${PDF_MAX}` : `All ${hits.length}`], ['page', 'This page']]} />
          <button type="button" class="btn primary" disabled={!!pdfBusy} onclick={() => pdf('paper')}>Questions (PDF)</button>
          <button type="button" class="btn" disabled={!!pdfBusy} onclick={() => pdf('ms')}>Mark scheme (PDF)</button>
          {#key hits}{#key `${pdfScope}${page}`}<OwnAI paper={ownSet()} />{/key}{/key}
          <button type="button" class="btn" onclick={copyLink}>{copied ? 'Link copied' : 'Copy link'}</button>
          {#if pdfBusy}<span class="busy" aria-live="polite">{pdfBusy}</span>{/if}
        </div>
      {/if}
    </div>

    {#if flat && shown.length}
      {@const curItem = shown[cur] ?? shown[0]}
      {@const curInfo = info(curItem.hit)}
      {@const curSrc = curInfo.paper.source.replace(/ · no mark scheme yet$/, '')}
      {@const curLabel = `${curSrc} · Q${ranMode === 'parts' ? curInfo.q.parts[curItem.hit.parts[0]].l : curInfo.q.n}`}
      {@const curMarks = ranMode === 'parts' ? curInfo.marks : curInfo.q.m}
      {@const absIdx = (page - 1) * per + cur + 1}

      <aside class="pq-ex" id="pq-ex" aria-label="Search results">
        <ExplorerHead cap={`Results · ${hits.length}`} title={`Page ${page} of ${pages}`} noun="results" />
        <div class="pq-ex-body">
          <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
          <ul class="qt" bind:this={exTree} onkeydown={bankTreeKeys} aria-label="Search results">
            {#each shown as s, idx (s.key)}
              {@const xi = info(s.hit)}
              {@const noMs = / · no mark scheme yet$/.test(xi.paper.source)}
              {@const lbl = `${xi.paper.source.replace(/ · no mark scheme yet$/, '')} · Q${ranMode === 'parts' ? xi.q.parts[s.hit.parts[0]].l : xi.q.n}`}
              {@const mk = ranMode === 'parts' ? xi.marks : xi.q.m}
              <li>
                <button type="button" class="qt-row qt-tp" class:on={cur === idx} aria-current={cur === idx ? 'true' : undefined} onclick={() => openHit(idx)}>
                  <span class="qt-name">{lbl}</span>
                  <span class="qt-end">
                    {#if noMs}<i class="pp-dot" title="No mark scheme yet"><span class="sr-only"> (no mark scheme yet)</span></i>{/if}
                    <span class="qt-m">{mk}m</span>
                  </span>
                </button>
              </li>
            {/each}
          </ul>
        </div>
        {#if pages > 1}
          <div class="mk-ex-foot">
            <button type="button" class="btn" disabled={page <= 1 || pageBusy} onclick={() => go(page - 1)}>← Prev</button>
            <select class="mk-pg-sel" aria-label="Jump to result page" value={String(page)} disabled={pageBusy}
              onchange={(e) => go(Number(e.currentTarget.value))}>
              {#each Array.from({ length: pages }, (_, i) => i + 1) as p}
                <option value={String(p)}>{p} / {pages}</option>
              {/each}
            </select>
            <button type="button" class="btn" disabled={page >= pages || pageBusy} onclick={() => go(page + 1)}>Next →</button>
          </div>
        {/if}
      </aside>
      <div class="pq-ex-bg" data-ex-close aria-hidden="true"></div>

      <div class="pq-top">
        <button type="button" class="pq-nb" disabled={absIdx <= 1 || pageBusy} aria-label="Previous result" onclick={() => stepHit(-1)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
        </button>
        <button type="button" class="pq-which" aria-expanded={exOpen} aria-controls="pq-ex" onclick={() => (exOpen = toggleExplorer(exOpen))}>
          <b>{curLabel}</b>
          <small>{curMarks} mark{curMarks === 1 ? '' : 's'} · {absIdx} of {hits.length}</small>
          <svg class="pq-caret" class:up={exOpen} viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </button>
        <button type="button" class="pq-nb" disabled={absIdx >= hits.length || pageBusy} aria-label="Next result" onclick={() => stepHit(1)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
        </button>
      </div>
    {:else if pages > 1}
      {@render pager()}
    {/if}

    <div class:pq-one={flat} class:ready={flat}>
    <ol class="questions bank-list" class:loading={pageBusy}>
      {#each shown as s, idx (s.key)}
        {@const x = info(s.hit)}
        <li class="qcard panel" class:on={flat && idx === cur} data-kq={`${x.paper.id}_${ranMode === 'parts' ? x.q.parts[s.hit.parts[0]].l : `q${x.q.n}`}`}>
          <div class="qhead">
            <h3><a href={`${papersBase}/${x.slug}/#q${x.q.n}`}>{x.paper.source} · Q{ranMode === 'parts' ? x.q.parts[s.hit.parts[0]].l : x.q.n}</a></h3>
            <span class="marks">{ranMode === 'parts' ? `${x.marks} mark${x.marks === 1 ? '' : 's'}` : `${x.q.m} mark${x.q.m === 1 ? '' : 's'}`}</span>
            <span class="kinds">{#each x.kinds as k}<span class="chip">{KIND_LABEL[k] ?? k}</span>{/each}</span>
          </div>
          {#if !s.mq}
            <p class="pending">This question's pictures couldn't be found. <a href={`${papersBase}/${x.slug}/#q${x.q.n}`}>Open the paper</a>.</p>
          {:else}
            {@const mq = s.mq}
            {#if mq.note}<p class="paper-note"><span class="bang" aria-hidden="true">!</span><span><b>Note</b> {mq.note}</span></p>{/if}
            {#if mq.article}
              {#if flat}
                <div class="pq-article">
                  <span>Question {mq.number} is based on the pre-released scientific article ({mq.article.length} pages).</span>
                  <button type="button" class="btn" onclick={() => openArticle(mq)}>Open article</button>
                </div>
              {:else}
                <ArticlePanel pages={mq.article} number={mq.number} />
              {/if}
            {/if}
            {#each mq.stem as c}<img class="crop" src={url(c)} {...size(c)} loading="lazy" decoding="async" alt="" />{/each}
            {#if ranMode === 'parts'}
              {@const p = mq.parts[s.hit.parts[0]]}
              {#if p}
                {#each p.intro ?? [] as c}<img class="crop" src={url(c)} {...size(c)} loading="lazy" decoding="async" alt="" />{/each}
                {#each p.qp as c}<img class="crop" src={url(c)} {...size(c)} loading="lazy" decoding="async" alt={`Question ${p.label}`} />{/each}
              {/if}
            {:else}
              {#each mq.parts as p, j}
                <div class="part" class:hit={s.hit.parts.includes(j) && s.hit.parts.length < mq.parts.length}>
                  {#if p.intro?.length && !sameIntro(p.intro, mq.parts[j - 1]?.intro)}
                    {#each p.intro as c}<img class="crop" src={url(c)} {...size(c)} loading="lazy" decoding="async" alt="" />{/each}
                  {/if}
                  {#if s.hit.parts.includes(j) && s.hit.parts.length < mq.parts.length}<span class="hit-tag">matches</span>{/if}
                  {#each p.qp as c}<img class="crop" src={url(c)} {...size(c)} loading="lazy" decoding="async" alt={`Question ${p.label}`} />{/each}
                </div>
              {/each}
            {/if}
            {#if x.topics.length}
              <div class="topics">
                {#each x.topics as t (t.id)}<a class="chip" href={`${topicsBase}/${encodeURIComponent(t.id)}/`} title={t.text}>{t.short}</a>{/each}
              </div>
            {/if}
            {#if !mq.parts.some((p) => p.ms.length || p.answer) && !mq.msNotes?.length}
              <p class="ms-missing">Mark scheme not published yet.</p>
            {:else}
            <details class="ms">
              <summary>Mark scheme</summary>
              {#each (ranMode === 'parts' ? [mq.parts[s.hit.parts[0]]] : mq.parts).filter(Boolean) as p}
                <div class="ms-part">
                  {#if ranMode !== 'parts' && mq.parts.length > 1}<p class="plabel">{p.label}</p>{/if}
                  {#if p.kind === 'mcq' && p.answer}<p class="answer">Answer: <b>{p.answer}</b></p>{/if}
                  {#each p.ms as c}<img class="crop" src={url(c)} {...size(c)} loading="lazy" decoding="async" alt={`Mark scheme for ${p.label}`} />{/each}
                </div>
              {/each}
              {#if mq.msNotes?.length}
                <div class="ms-notes"><p class="ms-cap">Notes for examiners</p>
                  {#each mq.msNotes as c}<img class="crop" src={url(c)} {...size(c)} loading="lazy" decoding="async" alt="Notes for examiners" />{/each}
                </div>
              {/if}
            </details>
            {/if}
          {/if}
        </li>
      {/each}
    </ol>
    </div>

    {#if flat && shown.length}
      {@const absIdx = (page - 1) * per + cur + 1}
      <nav class="pq-pager" aria-label="Results">
        {#if absIdx > 1}
          <button type="button" class="pq-pg prev" disabled={pageBusy} onclick={() => stepHit(-1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
            <span><small>Previous</small>Result {absIdx - 1}</span>
          </button>
        {:else}<span></span>{/if}
        {#if absIdx < hits.length}
          <button type="button" class="pq-pg next" disabled={pageBusy} onclick={() => stepHit(1)}>
            <span><small>Next</small>Result {absIdx + 1}</span>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
          </button>
        {/if}
      </nav>
    {:else if pages > 1}
      {@render pager()}
    {/if}
  {/if}
</div>

{#snippet pager()}
  <nav class="pager" aria-label="Result pages">
    <button type="button" class="btn" disabled={page <= 1 || pageBusy} onclick={() => go(page - 1)}>← Previous</button>
    <span class="nums">
      {#each pageList(page, pages) as n, i (i)}
        {#if n === '…'}<span class="gap">…</span>
        {:else}<button type="button" class="pnum" aria-current={n === page ? 'page' : undefined} disabled={pageBusy} onclick={() => go(n)}>{n}</button>{/if}
      {/each}
    </span>
    <span class="of">{(page - 1) * per + 1}–{Math.min(page * per, hits.length)} of {hits.length}</span>
    <button type="button" class="btn" disabled={page >= pages || pageBusy} onclick={() => go(page + 1)}>Next →</button>
  </nav>
{/snippet}

<style>
  .bank-form { padding: clamp(14px, 3vw, 24px); display: grid; gap: 16px; border-radius: var(--r-lg); margin-bottom: 16px; }
  fieldset { border: 0; margin: 0; padding: 0; min-width: 0; display: grid; gap: 8px; align-content: start; }
  legend { font: 600 12px/1.3 var(--f-mono); letter-spacing: .06em; text-transform: uppercase; color: var(--muted); margin-bottom: 8px; padding: 0; }
  legend small { text-transform: none; letter-spacing: 0; margin-left: 6px; color: var(--accent); }
  .row.cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr)); gap: 16px 22px; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chips .fchip { font-size: 12.5px; font-weight: 600; }
  .chips small { opacity: .6; margin-left: 2px; font-weight: 500; }
  .inline { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: 13.5px; }
  .lbl { font: 600 11.5px/1 var(--f-mono); color: var(--muted); min-width: 4.5em; }
  select, .numin, .textin, .query { border: 1px solid var(--rim); background: var(--raised); color: var(--ink); border-radius: var(--r-sm); font: inherit; padding: 6px 8px; }
  .numin { width: 4.5em; }
  .textin { width: 100%; box-sizing: border-box; }
  .query { width: 100%; box-sizing: border-box; font: 500 13.5px/1.5 var(--f-mono); resize: vertical; min-height: 3.2em; }
  .query.bad { border-color: var(--redox); }
  .check { display: flex; gap: 8px; align-items: center; font-size: 13.5px; }
  .hint { margin: 0; font-size: 12.5px; color: var(--muted); }
  .picked { font-size: 12.5px; color: var(--muted); }
  .topic-pick { display: grid; gap: 8px; max-height: 60vh; overflow: auto; padding-right: 4px; }
  .topic-pick summary { cursor: pointer; font-size: 13.5px; padding: 4px 0; }
  .topic-pick summary b { font-family: var(--f-mono); font-size: 12px; margin-right: 6px; }
  .tgroup { margin: 6px 0 8px 12px; }
  .tgroup h4 { margin: 0 0 6px; font: 600 12px/1.3 var(--f-mono); color: var(--muted); }
  .qerr { border-left: 3px solid var(--redox); padding: 4px 10px; }
  .qerr pre { margin: 0; font: 500 12.5px/1.4 var(--f-mono); white-space: pre; overflow-x: auto; color: var(--muted); }
  .qerr p { margin: 4px 0 0; color: var(--redox); font-size: 13.5px; }
  .linkish { background: none; border: 0; padding: 0; color: var(--accent); font: inherit; font-size: 13px; cursor: pointer; text-decoration: underline; }
  .ref { font-size: 13px; border: 1px dashed var(--line); border-radius: var(--r-md, 12px); padding: 10px 12px; display: grid; gap: 8px; }
  .ref p { margin: 0; max-width: 90ch; }
  .ref code, .asq code { font: 500 12.5px/1.4 var(--f-mono); background: color-mix(in srgb, var(--ink) 7%, transparent); padding: 1px 4px; border-radius: 4px; }
  .ref .eg { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .ref .eg .chip { font: 500 12px/1.3 var(--f-mono); cursor: pointer; border: 1px solid var(--rim); }
  .ref table { width: 100%; border-collapse: collapse; }
  .ref th { text-align: left; font: 600 11px/1.3 var(--f-mono); color: var(--muted); padding: 4px 6px; }
  .ref td { padding: 4px 6px; border-top: 1px solid var(--line); vertical-align: top; }
  .ref td small { color: var(--muted); }
  .ref .sortable { color: var(--accent); }
  .sortrow select { min-width: 12em; }
  .go { display: flex; flex-wrap: wrap; gap: 10px 14px; align-items: center; }
  .err { margin: 0; color: var(--redox); font-size: 14px; flex-basis: 100%; }
  .asq { margin: 0; font-size: 12.5px; color: var(--muted); overflow-wrap: anywhere; }

  .bank-results { scroll-margin-top: 12px; }
  .bank-bar { position: sticky; top: 8px; z-index: 30; padding: 10px 14px; margin-bottom: 12px; border-radius: var(--r-lg); display: grid; gap: 8px;
    background: color-mix(in srgb, var(--solid) 94%, transparent); -webkit-backdrop-filter: blur(18px); backdrop-filter: blur(18px); }
  .summary { font-size: 14px; display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
  .byunit { display: inline-flex; flex-wrap: wrap; gap: 4px; }
  .byunit .chip { font: 600 11px/1.2 var(--f-mono); }
  .exports { display: flex; flex-wrap: wrap; gap: 6px 8px; align-items: center; font-size: 13px; color: var(--muted); }
  .exports .busy { font: 600 12px/1 var(--f-mono); color: var(--accent); }
  .pager { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: center; margin: 12px 0; }
  .pager .nums { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
  .pnum { min-width: 34px; height: 34px; border-radius: 999px; border: 1px solid var(--rim); background: var(--raised); color: var(--ink); font: 600 13px/1 var(--f-mono); cursor: pointer; }
  .pnum:hover { border-color: var(--accent); }
  .pnum[aria-current='page'] { background: var(--ink); color: var(--bg); border-color: var(--ink); }
  .pager .gap { color: var(--muted); padding: 0 2px; }
  .pager .of { font: 600 12px/1 var(--f-mono); color: var(--muted); }
  .bank-list.loading { opacity: .55; transition: opacity .2s; }
  .qhead { flex-wrap: wrap; }
  .kinds { display: inline-flex; gap: 4px; margin-left: auto; }
  .kinds .chip { font-size: 11px; }
  .part { position: relative; }
  .part.hit { box-shadow: inset 3px 0 0 var(--accent); padding-left: 6px; border-radius: 2px; }
  .hit-tag { position: absolute; right: 0; top: 2px; font: 600 10.5px/1 var(--f-mono); color: var(--accent); background: var(--accent-soft); padding: 3px 6px; border-radius: 999px; }
  .plabel { margin: 10px 0 4px; font: 600 12px/1 var(--f-mono); color: var(--muted); }

  :global(:root[data-surface="phone"]) .bank-bar { position: static; }
  :global(:root[data-surface="phone"]) .go .btn.big { width: 100%; justify-content: center; min-height: 48px; }
  :global(:root[data-surface="phone"]) .pager .of { flex-basis: 100%; text-align: center; }
  :global(:root[data-surface="phone"]) .kinds { margin-left: 0; }
  @media print {
    .pq-one .bank-list .qcard { display: block !important; }
  }
</style>
