/* Small formatters for things drawn while a page loads. toLocaleString and toLocaleDateString give the same text, but
   the first call on a page sets up the browser's whole language system: about 45 ms on a slow laptop, for one number. */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];   // as en-GB writes them

/** 1234567 → "1,234,567" (whole numbers) */
export const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');

/** "2026-12-09" → "9 Dec" */
export function dayMonth(iso: string) {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}
