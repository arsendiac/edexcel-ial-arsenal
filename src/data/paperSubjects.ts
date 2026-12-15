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
  icon: string;      // 24px line-art SVG paths used on the /next/ tiles and phone tab bar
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

/* Subject icons in the site's 24px round-cap line suite (1.8–2px stroke, currentColor):
   Flask (Chemistry), Rocket (Physics), DNA (Biology), Plus-Minus (Maths). */
export const SUBJECT_ICONS: Record<PaperSubjectId, string> = {
  chemistry: '<path d="M9 3h6M10 3v6l-5.5 9.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3"/><path d="M7.5 15h9"/>',
  physics: '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>',
  biology: '<path d="m10 16 1.5 1.5"/><path d="m14 8-1.5-1.5"/><path d="M15 2c-1.798 1.998-2.518 3.995-2.807 5.993"/><path d="m16.5 10.5 1 1"/><path d="m17 6-2.891-2.891"/><path d="M2 15c6.667-6 13.333 0 20-6"/><path d="m20 9 .891.891"/><path d="M3.109 14.109 4 15"/><path d="m6.5 12.5 1 1"/><path d="m7 18 2.891 2.891"/><path d="M9 22c1.798-1.998 2.518-3.995 2.807-5.993"/>',
  maths: '<path d="M19 5 5 19"/><path d="M5 7h6M8 4v6M13 17h6"/>',
};

const fromSubject = (id: SubjectId): PaperSubject => {
  const s = SUBJECTS.find((x) => x.id === id)!;
  return { id, name: s.name, short: s.short, hue: s.hue, glyph: s.glyph, icon: SUBJECT_ICONS[id], blurb: s.blurb, tools: true,
           units: [...s.units.map((u) => ({ code: u.code, badge: u.badge, title: u.title, practical: u.practical })), ...(LEGACY[id] ?? [])] };
};

/* Biology has past papers but no tools page (yet): no labs without someone who took it (docs/decisions.md), so it
   isn't in SUBJECTS, which drives the top bar and the /<subject>/ pages. */
const BIOLOGY: PaperSubject = {
  id: 'biology', name: 'Biology', short: 'Bio', hue: '--acidbase', glyph: 'Bi', icon: SUBJECT_ICONS.biology, tools: false,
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
