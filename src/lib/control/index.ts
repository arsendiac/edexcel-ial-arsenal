/* The control centre behind Ctrl+K: one box that finds anything on the site, changes any setting, runs commands with
   details, answers small sums, and hands the rest to Kernel. CommandPalette.svelte draws it; everything it can do is
   here, in the order a student's words are tried:
     answers (calc.ts) → commands (commands.ts) → search over places, papers, topics, settings, this page's actions,
     the data booklet and Kernel's chats → the question bank → Kernel.
   All of it runs in the browser and is loaded when the page has settled, so pages carry none of it.
   To add something it can do, add an entry: a place (places.ts), a setting (settings.ts), an action for the open page
   (page.ts) or a command that takes details (commands.ts). */
import { PAPER_SUBJECTS } from '../../data/paperSubjects';
import { CONSTANTS, PHYS_EQNS, CHEM_DATA, ELEMENTS } from '../../data/databooklet';
import { TOOLS } from '../../data/tools';
import { indexItems, rank, type CmdAction, type CmdItem, type SearchIndex } from '../searchIndex';
import { getLayout, mapHrefToLayout } from '../layoutChoice';
import { HELP, clearChats, dockKernel, kernel, newChat, openKernel, selectChat } from '../kernel/store.svelte';
import { store } from '../util';
import { calculate, convert, molarMass, type Answer } from './calc';
import { commands, kernelRow, paperMore, runQuiz } from './commands';
import { pageActions } from './page';
import { PLACES, VIEWS } from './places';
import { settings } from './settings';

/* ---------- going somewhere ---------- */

const real = (href: string) => mapHrefToLayout(href, getLayout());
/** Follows a link as a real click, so the redesign's in-place navigation (softnav.ts) handles it like any other. */
export function go(href: string, newTab = false) {
  const a = document.createElement('a');
  a.href = real(href);
  if (newTab) { a.target = '_blank'; a.rel = 'noopener'; }
  document.body.append(a);
  a.click();
  a.remove();
}
const copy = async (text: string) => { await navigator.clipboard.writeText(text); return 'Copied'; };

/* ---------- favourites and what was used last ---------- */

/* An entry is kept as its id, and as its own link or words for when it isn't in the lists (a question of a paper, a mock
   typed out), which are made as a student types. */
interface Kept { id: string; title: string; sub: string; tag: string; href?: string; say?: string }
const PINS = 'cmd-pins', RECENT = 'cmd-recent', MAX_RECENT = 5, MAX_PINS = 12;
const read = (k: string) => { const x = store.get<Kept[]>(k, []); return Array.isArray(x) ? x.filter((v) => v && typeof v.id === 'string' && typeof v.title === 'string') : []; };
const toKept = (it: CmdItem, say: string): Kept => ({ id: it.id, title: it.title, sub: it.sub, tag: it.tag, ...(it.href ? { href: it.href } : {}), ...(say && !it.href ? { say } : {}) });
export const isPinned = (it: CmdItem) => read(PINS).some((p) => p.id === it.id);
export function togglePin(it: CmdItem, say: string): string {
  const now = read(PINS), had = now.some((p) => p.id === it.id);
  store.set(PINS, had ? now.filter((p) => p.id !== it.id) : [...now, toKept(it, say)].slice(-MAX_PINS));
  return had ? 'Taken off your favourites' : 'Added to your favourites';
}
/** Remembers what was opened. Not settings, answers or questions for Kernel: those aren't places to go back to. */
export function used(it: CmdItem, say: string) {
  if (it.changes || it.big || it.fill || it.danger || /^(?:ask-kernel|here-|kx-|bank-search|random|goto-|timer-(?:pause|stop))/.test(it.id)) return;
  store.set(RECENT, [toKept(it, say), ...read(RECENT).filter((r) => r.id !== it.id)].slice(0, MAX_RECENT));
}
export const clearRecent = () => store.set(RECENT, []);

/* ---------- entries made from the site's other parts ---------- */

const BOOKLET = (): CmdAction[] => [{ title: 'Open the data booklet', run: () => { dispatchEvent(new CustomEvent('arsenal-booklet')); } }];
const fact = (id: string, big: string, sub: string, keywords: string, copied = big): CmdItem =>
  ({ id: `fact-${id}`, title: big, big, sub, tag: 'Booklet', keywords, boost: 0.2, keep: true, run: () => copy(copied), more: BOOKLET });
/* Searched by the thing's name; what's shown large is its value. */
const FACTS: CmdItem[] = [
  ...CONSTANTS.map((c) => fact(`c-${c.name}`, `${c.sym} = ${c.val} ${c.unit}`, c.name, `${c.name} ${c.sym} constant value data booklet`, `${c.val} ${c.unit}`)),
  ...PHYS_EQNS.flatMap((g) => g.items.map((x) => fact(`p-${g.unit}-${x.label}`, x.eq, `${x.label} · ${g.unit} ${g.title}`, `${x.label} equation formula formulae physics ${g.unit}`))),
  ...CHEM_DATA.map((x) => fact(`d-${x.group}-${x.key}`, x.val, `${x.key} · ${x.group}${x.note ? ` · ${x.note}` : ''}`, `${x.key} ${x.group} ${x.note ?? ''} chemistry data`)),
  ...ELEMENTS.map((e) => fact(`e-${e.sym}`, `${e.name}, ${e.sym}: Ar ${e.ar}`, `Proton number ${e.z} · periodic table`, `${e.name} ${e.sym} element atomic mass number periodic table ar`, e.ar)),
];

const ACTIONS: CmdItem[] = [
  { id: 'act-booklet', title: 'Open Formula & Data Booklet', sub: 'Constants, equations, IR peaks and the periodic table (Alt+B)', tag: 'Action', keywords: 'formula data booklet constants periodic table equations', boost: 1,
    run: () => { dispatchEvent(new CustomEvent('arsenal-booklet')); } },
  { id: 'act-maths-booklet', title: 'Open Maths Formulae & Statistical Tables', sub: 'P1–P4, FP1–FP3, M1–M3, S1–S3, and the normal, binomial, Poisson and χ² tables', tag: 'Action',
    keywords: 'maths formula book formulae statistical tables normal binomial poisson chi squared critical values pure further mechanics statistics', run: () => { dispatchEvent(new CustomEvent('arsenal-booklet', { detail: 'maths' })); } },
  { id: 'act-progress', title: 'Open Revision Progress & Backup', sub: `Your scores in all ${TOOLS.length} labs, and a copy to save or load`, tag: 'Action', keywords: 'progress scores stats mastery export import backup save load',
    run: () => { dispatchEvent(new CustomEvent('arsenal-progress')); } },
  { id: 'act-shortcuts', title: 'Keyboard shortcuts', sub: 'Every key that does something (?)', tag: 'Action', keywords: 'keyboard shortcuts help keys navigation accessibility', run: () => { dispatchEvent(new CustomEvent('arsenal-shortcuts')); } },
  { id: 'act-forget', title: 'Clear recent', sub: 'Forget what you opened from here. Favourites stay', tag: 'Action', keywords: 'recent history forget clear', changes: true, keep: true, run: () => { clearRecent(); return 'Cleared'; } },
];

/** Kernel's own buttons, and the chats it keeps. */
function kernelItems(): CmdItem[] {
  const open = (view: 'chat' | 'history' | 'settings' | 'quiz') => () => { setTimeout(() => openKernel(view), 0); };
  const k = (id: string, title: string, sub: string, keywords: string, run: () => unknown, more: Partial<CmdItem> = {}): CmdItem =>
    ({ id: `kx-${id}`, title, sub, tag: 'Kernel', keywords: `kernel ai helper chat ${keywords}`, boost: 0.6, run, ...more });
  const canDock = document.documentElement.dataset.ui === 'flat' && document.documentElement.dataset.surface === 'desktop';
  return [
    k('new', 'New chat', 'A fresh chat with Kernel', 'start ask', () => { newChat(); open('chat')(); }),
    k('open', 'Open Kernel', 'Back to the chat you had (Alt+K)', 'ask', open('chat')),
    k('find', 'Find an old chat', `${kernel.chats.filter((c) => c.messages.length).length} kept in this browser`, 'history past previous search', open('history')),
    k('quiz', 'Set up a quiz', 'Real multiple-choice questions, by unit and topic', 'quiz me mcq test', open('quiz')),
    k('set', 'Kernel settings', `Sign in, your key, about you. Help level: ${HELP.find((h) => h.id === kernel.help)!.label.toLowerCase()}`, 'settings about me key gemini puter sign in account', open('settings')),
    ...(canDock ? [k('dock', kernel.dock ? 'Pop Kernel out' : 'Keep Kernel beside the page', kernel.dock ? 'A floating window you can move and resize' : 'In the window on the right', 'dock side sidebar float floating window pop out', () => { setTimeout(() => dockKernel(!kernel.dock), 0); }, { changes: true })] : []),
    k('clear', 'Delete all Kernel chats', 'This can’t be undone', 'clear remove history', () => { clearChats(); return 'Your chats are deleted'; }, { danger: 'Press again to delete every chat', changes: true, keep: true }),
    ...kernel.chats.filter((c) => c.messages.length).map((c) => k(`chat-${c.id}`, c.title, `Kernel chat, ${new Date(c.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`, '', () => { selectChat(c.id); open('chat')(); }, { tag: 'Chat', boost: 0 })),
  ];
}

const HELP_ROWS: [title: string, sub: string, fill: string][] = [
  ['mock p1 45 min', 'A mock paper: say the unit, the time or marks, and a topic if you like', 'mock '],
  ['quiz me on moments', 'Real multiple-choice questions, marked for you', 'quiz me on '],
  ['wph11 jan 2019 q3', 'Straight to one question. Add “ms” for the mark scheme PDF', 'wph11 jan 2019 q3'],
  ['timer 25', 'A countdown that follows you around the site', 'timer '],
  ['sin 30 × 4²', 'Sums, with powers, roots, trig, logs and the booklet’s constants', 'sin 30 × 4²'],
  ['72 km/h to m/s', 'Unit conversions', '72 km/h to m/s'],
  ['mr CuSO4.5H2O', 'Molar mass, with the working', 'mr CuSO4.5H2O'],
  ['planck', 'Constants, equations and elements from the data booklet', 'planck'],
  ['dark', 'Any setting: “nord”, “bigger text”, “eco”, “reading guide on”', 'dark'],
  ['ask why is the sky blue', 'Anything else goes to Kernel', 'ask '],
];
const helpRows = (): CmdItem[] => HELP_ROWS.map(([title, sub, fill]) => ({ id: `help-${title}`, title, sub, fill, tag: 'Try it', keywords: '' }));

/* ---------- putting it together ---------- */

let raw: SearchIndex | null = null;
let indexed: CmdItem[] = [];
let wait: Promise<void> | null = null;
/** Papers, topics and resources: fetched the first time it opens. Throws when it can't, and can be tried again. */
export function loadIndex(): Promise<void> {
  return (wait ??= fetch('/search.json').then(async (r) => {
    if (!r.ok) throw new Error(String(r.status));
    raw = await r.json() as SearchIndex;
    indexed = indexItems(raw);
  }).catch((e) => { wait = null; throw e; }));
}

export interface Session { here?: string; live: CmdItem[] }
/** Looks at the page and the settings as they are now. Called each time it opens. */
export function begin(): Session {
  const here = PAPER_SUBJECTS.find((s) => location.pathname.split('/').includes(s.id))?.id;
  return { here, live: [...pageActions(), ...ACTIONS, ...settings(), ...kernelItems(), ...PLACES] };
}

const everything = (s: Session) => [...s.live, ...indexed, ...FACTS];
const find = (s: Session, id: string) => everything(s).find((x) => x.id === id);
function unkeep(s: Session, k: Kept, group: string): CmdItem | null {
  const it = find(s, k.id) ?? (k.say ? respond(k.say, s).find((x) => x.id === k.id) : undefined) ?? (k.href ? { ...k, keywords: '' } : null);
  return it ? { ...it, group } : null;
}

/** Before anything is typed: favourites, this page, what was used last, and where a student is likely to be going. */
export function home(s: Session): CmdItem[] {
  const ids = s.here
    ? [...VIEWS.map(([p]) => `view-${s.here}-${p || 'papers'}`), 'act-booklet', 'act-progress', ...PAPER_SUBJECTS.filter((x) => x.id !== s.here).map((x) => `hub-${x.id}`)]
    : [...PAPER_SUBJECTS.flatMap((x) => [`hub-${x.id}`, `view-${x.id}-papers`]), 'act-booklet', 'act-progress'];
  const out: CmdItem[] = [];
  const add = (it: CmdItem | null | undefined) => { if (it && !out.some((x) => x.id === it.id)) out.push(it); };
  for (const k of read(PINS)) add(unkeep(s, k, 'Favourites'));
  for (const it of s.live.filter((x) => x.group === 'On this page').slice(0, 5)) add(it);
  for (const k of read(RECENT)) add(unkeep(s, k, 'Recent'));
  for (const id of ids) { const it = find(s, id); add(it && { ...it, group: 'Go to' }); }
  add({ id: 'help', title: 'See what you can type', sub: 'Mocks, quizzes, timers, sums, settings and more', tag: 'Help', keywords: '', fill: 'help', group: 'More' });
  for (const id of ['set-mode-dark', 'set-all']) { const it = find(s, id); add(it && { ...it, group: 'More' }); }
  return out;
}
/** What Enter should do before anything is typed: the first entry that doesn't change something. */
export const firstSafe = (list: CmdItem[]) => Math.max(0, list.findIndex((x) => !x.changes && !x.fill));

const answer = (a: Answer, i: number): CmdItem => ({ id: `answer-${i}`, title: a.text, big: a.text, sub: a.how, tag: 'Answer', keywords: '', keep: true, run: () => copy(a.text.replace(/−/g, '-')),
  more: () => (a.raw ? [{ title: 'Copy only the number', sub: a.raw, run: () => copy(a.raw!), keep: true }] : []) });

/* "turn on dark mode", "go to physics", "make the text bigger": the words that say what to do, not what to. */
const LEAD = /^(?:please\s+|can you\s+|could you\s+|i want (?:to\s+)?|(?:go|take me|jump)\s+to\s+|open\s+|show(?:\s+me)?\s+|find(?:\s+me)?\s+|turn\s+|switch\s+(?:to\s+)?|set\s+|change\s+(?:to\s+)?|make\s+|use\s+|enable\s+|disable\s+)+/i;
function plain(q: string): { text: string; want?: boolean } {
  // "notes on waves" isn't asking for a switch
  const off = /^disable\b|^(?:turn|switch) off\b|\soff$/i.test(q), on = /^enable\b|^(?:turn|switch) on\b|\son$/i.test(q);
  const text = q.replace(LEAD, '').replace(/\b(?:on|off|the|my|to|please)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  return { text, ...(off ? { want: false } : on ? { want: true } : {}) };
}

/** What was typed, answered: best first. */
export function respond(typed: string, s: Session): CmdItem[] {
  const q = typed.trim();
  if (!q) return home(s);
  if (/^(?:help|\?|what can (?:i|you) (?:type|do).*|commands?)$/i.test(q)) return [...helpRows(), ...rank(s.live, 'help', s.here, 5)];

  const sum = calculate(q);
  const answers = [...(sum ? [sum] : []), ...convert(q), ...molarMass(q)].map(answer);
  const cmd = commands(q, raw, s.here);
  if (cmd.only && cmd.items.length) return cmd.items;

  // a slug or a name with underscores is the same words
  const all = sum ? [] : everything(s);   // "2 + 3" would match every entry with a 2 and a 3 in it
  const found = rank(all, q.replace(/_/g, ' '), s.here, 20);
  const { text, want } = plain(q);
  if (text && text.toLowerCase() !== q.toLowerCase()) {
    // what they're after, without the words around it: "go to biology" isn't about the Golgi. An on or off is for a switch
    const again = rank(want === undefined ? all : s.live.filter((x) => x.on), text, s.here, 12);
    found.splice(0, found.length, ...again, ...found.filter((x) => !again.some((a) => a.id === x.id)));
  }
  // off: the ones that are on, unless none is
  const turns = want === undefined ? [] : found.filter((x) => x.on && x.on() !== want);
  const switched = want === undefined ? found : (turns.length ? found.filter((x) => !x.on || turns.includes(x)) : found).map((x) => (x.on && x.run ? { ...x, run: () => x.run!(want), sub: `${want ? 'Turn it on' : 'Turn it off'} · ${x.sub}` } : x));

  const here = PAPER_SUBJECTS.find((x) => x.id === s.here);
  const bank: CmdItem[] = here && q.length > 2 && !sum && !cmd.items.some((x) => !x.fill)
    ? [{ id: 'bank-search', title: `Search questions for “${q}”`, sub: `${here.name} Question Bank`, tag: 'Bank', keywords: '', href: `/papers/${here.id}/bank/?q=${encodeURIComponent(q)}` }] : [];
  const ask = q.length > 2 && !cmd.items.some((x) => x.id === 'ask-kernel') ? [kernelRow(q)] : [];
  // a real question is for Kernel before the question bank
  const asking = /\?$|^(?:why|how|what|when|explain|describe|prove|show that|derive|help me|is|are|does|do|can)\b/i.test(q);
  // "mock" on its own: the mock pages, then a row for each unit to fill in
  const fills = cmd.items.filter((x) => x.id.startsWith('fill-')), sure = cmd.items.filter((x) => !fills.includes(x));
  const list = [...answers, ...sure, ...switched.slice(0, 4), ...fills, ...switched.slice(4), ...(asking ? [...ask, ...bank] : [...bank, ...ask])];
  return list.filter((x, i) => list.findIndex((y) => y.id === x.id) === i);
}

/** Everything else an entry can do, under its "more" button. */
export function actionsFor(it: CmdItem, say: string): CmdAction[] {
  const slug = /^p-(w\w+)$/.exec(it.id)?.[1], topic = /^t-([a-z]+)-(.+)$/.exec(it.id);
  const own: CmdAction[] = it.more?.() ?? (slug && it.href ? paperMore(slug, it.href) : []);
  if (topic && raw) {
    const t = raw.topics.find((x) => x[0] === topic[1] && x[2] === topic[2]);
    if (t && (raw.units.find((u) => u[0] === t[1])?.[3] ?? 0) > 0) own.push({ title: 'Quiz me on this', sub: `${t[1]} multiple-choice questions`, run: () => runQuiz(t[0], t[1], 10, [t[2]], t[3]) });
  }
  const link: CmdAction[] = it.href ? [
    ...(own.some((a) => a.newTab) ? [] : [{ title: 'Open in a new tab', href: it.href, newTab: true }]),
    { title: 'Copy its link', run: () => copy(new URL(real(it.href!), location.origin).href), keep: true },
  ] : [];
  // an answer or a half-typed command isn't something to come back to
  const canPin = !it.fill && !/^(?:answer-|ask-kernel|bank-search|here-|goto-|random|help)/.test(it.id) && !it.danger;
  return [...own, ...link, ...(canPin ? [{ title: isPinned(it) ? 'Remove from favourites' : 'Add to favourites', sub: 'Favourites show first when you open this', run: () => togglePin(it, say), keep: true }] : [])];
}
