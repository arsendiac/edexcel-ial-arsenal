/* The subjects whose papers have plain-text pages for outside AIs (aiText.ts). Kept apart from it because the browser
   needs the list too, and aiText.ts brings the whole paper registry with it.
   Maths is left out on purpose: its equations come out of the PDF in pieces, and some questions lose theirs altogether. */
export const TEXT_SUBJECTS = ['physics', 'chemistry', 'biology'];

/** The text page of the paper a page or question belongs to, or '' if it has none. `href` is any link to the paper
    on the site, such as /papers/physics/wph11_2019_01/#q3. */
export function textPageOf(href: string): string {
  const m = /\/papers\/([a-z]+)\/((w[a-z]{2}\d{2})_\w+)\//.exec(href);
  return m && TEXT_SUBJECTS.includes(m[1]) ? `/ai/${m[1]}/${m[3]}/${m[2]}.txt` : '';
}
