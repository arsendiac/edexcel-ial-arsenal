/* Keeps a half-written suggestion when its form is closed, so Esc or a click outside doesn't throw it away. It stays in
   this tab only (sessionStorage) and belongs to the button it was started from, so notes about one question never turn
   up under another. Posting it clears it. */
import type { RecallQuestion } from './suggestionDraft.ts';

export interface SavedSuggestion { kind: string; values: [group: string, name: string, value: string | boolean][]; questions: RecallQuestion[] }
const KEY = 'arsenal-suggestion';
const MOST = 8;

function all(): [string, SavedSuggestion][] {
  try { const v = JSON.parse(sessionStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
function write(list: [string, SavedSuggestion][]) {
  try { sessionStorage.setItem(KEY, JSON.stringify(list.slice(-MOST))); } catch { /* private mode: it just isn't kept */ }
}
export const savedSuggestion = (key: string) => all().find(([k]) => k === key)?.[1];
export const saveSuggestion = (key: string, value: SavedSuggestion) => write([...all().filter(([k]) => k !== key), [key, value]]);
export const forgetSuggestion = (key: string) => write(all().filter(([k]) => k !== key));
