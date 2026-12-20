/* Unit → paper → question, for the two choices that are about a question. A button on a question already knows all
   three, so then only the parts of that question are offered, with "Change" for someone who pressed the wrong one. */
import { subjectOfPaper } from './contribute.ts';
import { loadSubject, type SuggestPaper, type SuggestPart } from './suggestionData.ts';

interface PartOption { label: string; whole: boolean; answer?: string }
export interface PaperPicker {
  /** Starts again with what the button knew. `locked` hides the unit and paper. */
  set(paper?: string, part?: string, locked?: boolean): Promise<void>;
  /** Greys out parts that don't fit the other answers. If that leaves only one, it's picked. */
  allow(test: (part: PartOption) => boolean): void;
  /** The chosen part, once there is one. */
  part(): PartOption | undefined;
  /** Whether any part on offer is an MCQ; undefined until there are parts to look at. */
  hasMcq(): boolean | undefined;
}

export function createPaperPicker(root: HTMLElement, { mcqOnly = false, onChange }: { mcqOnly?: boolean; onChange: () => void }): PaperPicker {
  const find = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const unit = find<HTMLSelectElement>('[data-unit]'), paper = find<HTMLSelectElement>('[name="paper"]'), part = find<HTMLSelectElement>('[name="part"]');
  const known = find('[data-known]'), knownText = find('[data-known-text]'), problem = find('[data-list-problem]');
  const row = find('.picker-row');
  const boxes = [unit, paper].map((s) => s.closest('label')!), partBox = part.closest('label')!;
  let papers: SuggestPaper[] = [], options: PartOption[] = [], locked = false, turn = 0;

  const fill = (select: HTMLSelectElement, first: string, items: [value: string, text: string][]) =>
    select.replaceChildren(new Option(first, ''), ...items.map(([value, text]) => new Option(text, value)));
  const suits = (p: SuggestPart) => !mcqOnly || !!p[1];

  function showLock(on: boolean) {
    locked = on;
    known.hidden = !on;
    for (const box of boxes) box.hidden = on;
  }
  function fillPapers() {
    const list = papers.filter((p) => p.unit === unit.value && (!mcqOnly || (!p.noMs && p.questions.some(([, parts]) => parts.some(suits)))));
    fill(paper, unit.value ? 'Choose a paper' : 'Choose a unit first', list.map((p) => [p.id, p.name]));
  }
  function fillParts(want = '') {
    const chosen = papers.find((p) => p.id === paper.value);
    const number = parseInt(want, 10);
    const questions = (chosen?.questions ?? []).filter(([n]) => !locked || n === number);
    options = questions.flatMap(([n, parts]) => [
      ...(parts.length > 1 && !mcqOnly ? [{ label: String(n), whole: true }] : []),
      ...parts.filter(suits).map(([label, answer]) => ({ label, whole: false, answer })),
    ]);
    fill(part, chosen ? 'Choose a question' : 'Choose a paper first', options.map((o) => [o.label, o.whole ? `All of question ${o.label}` : o.label]));
    if (options.some((o) => o.label === want)) part.value = want;
    partBox.hidden = locked && options.length < 2;
    row.hidden = partBox.hidden;
    if (chosen && locked) knownText.textContent = `${chosen.unit} ${chosen.name} · Question ${number}`;
  }
  async function fetchPapers() {
    const now = ++turn;
    problem.hidden = true;
    papers = [];
    const code = unit.value;
    fillPapers(); fillParts();
    if (!code) return true;
    paper.options[0].text = 'Loading…';
    try {
      const data = await loadSubject(subjectOfPaper(code));
      if (now !== turn) return false;          // another unit was picked while this one was on its way
      papers = data.papers;
      fillPapers();
      return true;
    } catch {
      if (now === turn) { problem.hidden = false; paper.options[0].text = "Couldn't load the papers"; }
      return false;
    }
  }

  unit.addEventListener('change', async () => { await fetchPapers(); onChange(); });
  paper.addEventListener('change', () => fillParts());
  find('[data-list-retry]').addEventListener('click', async () => { await fetchPapers(); onChange(); });
  find('[data-change]').addEventListener('click', () => {
    const was = part.value;
    showLock(false);
    fillParts(was);
    onChange();
    unit.focus();
  });

  return {
    async set(id = '', label = '', lock = false) {
      unit.value = id.slice(0, 5).toUpperCase();
      if (unit.selectedIndex < 0) unit.value = '';
      showLock(lock && !!unit.value);
      knownText.textContent = 'Loading…';
      const done = await fetchPapers();
      if (!done) { if (!problem.hidden) showLock(false); onChange(); return; }
      paper.value = id.toUpperCase();
      if (paper.selectedIndex < 0) paper.value = '';
      fillParts(label);
      if (locked && !options.length) { showLock(false); fillParts(label); }   // not a question this choice can be about
      onChange();
    },
    allow(test) {
      for (const [i, o] of options.entries()) part.options[i + 1].disabled = !test(o);
      if (part.selectedOptions[0]?.disabled) part.value = '';
      const left = options.filter(test);
      if (locked && !part.value && left.length === 1) part.value = left[0].label;
    },
    part: () => options.find((o) => o.label === part.value),
    hasMcq: () => (options.length ? options.some((o) => o.answer !== undefined) : undefined),
  };
}
