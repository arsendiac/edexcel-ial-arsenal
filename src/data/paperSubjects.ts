/* The subjects the past-paper section covers. It is one tool across subjects, so it has its own list: Maths papers
   include the pre-2019 units (C12, C34, the old D1), which aren't on the subject page's unit map. */
import { SUBJECTS, type SubjectId } from './subjects';
import type { Subject as PaperSubjectId } from '../lib/papers/types';

export interface PaperUnit {
  code: string;      // Pearson paper code, e.g. WPH14, WMA11
  badge: string;     // what the unit's circle shows: '4', 'P1'
  title: string;
  practical?: boolean;
}

export interface PaperSubject {
  id: PaperSubjectId;
  name: string;
  short: string;     // tab label on phones
  hue: string;
  glyph: string;     // the symbol on its tile (see subjects.ts)
  blurb: string;
  tools: boolean;    // has a subject page of tools at /<id>/
  units: PaperUnit[];
}

const LEGACY: Partial<Record<SubjectId, PaperUnit[]>> = {
  maths: [
    { code: 'WDM01', badge: 'D1', title: 'Decision Mathematics 1 (before 2019)' },
    { code: 'WMA01', badge: 'C12', title: 'Core Mathematics 12 (before 2019)' },
    { code: 'WMA02', badge: 'C34', title: 'Core Mathematics 34 (before 2019)' },
  ],
};

const fromSubject = (id: SubjectId): PaperSubject => {
  const s = SUBJECTS.find((x) => x.id === id)!;
  return { id, name: s.name, short: s.short, hue: s.hue, glyph: s.glyph, blurb: s.blurb, tools: true,
           units: [...s.units.map((u) => ({ code: u.code, badge: u.badge, title: u.title, practical: u.practical })), ...(LEGACY[id] ?? [])] };
};

/* Biology has past papers but no tools page (yet): no labs without someone who took it (docs/decisions.md), so it
   isn't in SUBJECTS, which drives the top bar and the /<subject>/ pages. */
const BIOLOGY: PaperSubject = {
  id: 'biology', name: 'Biology', short: 'Bio', hue: '--acidbase', glyph: 'Bi', tools: false,
  blurb: 'Molecules and health, cells and biodiversity, ecosystems, immunity, respiration, control and gene technology.',
  units: [
    { code: 'WBI11', badge: '1', title: 'Molecules, Diet, Transport and Health' },
    { code: 'WBI12', badge: '2', title: 'Cells, Development, Biodiversity and Conservation' },
    { code: 'WBI13', badge: '3', title: 'Practical Skills in Biology I', practical: true },
    { code: 'WBI14', badge: '4', title: 'Energy, Environment, Microbiology and Immunity' },
    { code: 'WBI15', badge: '5', title: 'Respiration, Internal Environment, Coordination and Gene Technology' },
    { code: 'WBI16', badge: '6', title: 'Practical Skills in Biology II', practical: true },
  ],
};

export const PAPER_SUBJECTS: PaperSubject[] = [fromSubject('physics'), fromSubject('chemistry'), BIOLOGY, fromSubject('maths')];

/* The redesign (/next/) gives every subject its own page, Biology included, in this order: the bar's tabs, the phone
   tab bar and the home page's subject cards all follow it. */
const NEXT_ORDER: PaperSubjectId[] = ['chemistry', 'physics', 'biology', 'maths'];
export const NEXT_SUBJECTS: PaperSubject[] = NEXT_ORDER.map((id) => PAPER_SUBJECTS.find((s) => s.id === id)!);

export const paperSubject = (id: string) => PAPER_SUBJECTS.find((s) => s.id === id);
