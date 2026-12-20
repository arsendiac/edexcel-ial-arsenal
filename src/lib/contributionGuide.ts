/* Shared guide data for both layouts; kept out of client-side draft logic. */
import { contributors } from './papers/registry';

export const CONTRIBUTION_DESCRIPTION = "Help improve Edexcel IAL Arsenal: fix a mistake, explain an MCQ or share a good video or notes. No coding needed.";

export function contributionGuideData() {
  const rows = contributors();
  /* one line per person: their name, profile and how many suggestions went live */
  const people = [...rows.reduce((m, c) => {
    const k = c.github ? `gh:${c.github.toLowerCase()}` : `n:${c.name}`;
    const p = m.get(k) ?? { name: c.name, github: c.github, n: 0 };
    p.n++; m.set(k, p); return m;
  }, new Map<string, { name: string; github?: string; n: number }>()).values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  return { people, stats: [{ label: 'Credited suggestions', value: rows.length }, { label: 'Contributors', value: people.length }] };
}
