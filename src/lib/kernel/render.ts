/* Turns a Kernel answer (Markdown with LaTeX maths) into safe HTML. Loaded only when the Kernel panel first opens,
   so KaTeX and its fonts never weigh down a page nobody asks a question on.
   Order matters: maths is cut out first (so Markdown can't mangle `_` and `*` inside it), the Markdown is rendered
   and sanitised (the model's text is untrusted), and only then is the KaTeX output put back.
   The maths goes back into text only, never into an attribute: a placeholder the model writes into a link or a
   tooltip would otherwise drop KaTeX's quotes inside that attribute and break the tag open. Placeholders found in
   attributes get the plain TeX instead. The finished HTML is sanitised once more as a backstop, keeping the MathML
   tags KaTeX uses for screen readers. */
import { marked } from 'marked';
import katex from 'katex';
// \ce{...} for chemical formulae and equations, in Kernel's replies and in students' typed answers
import 'katex/contrib/mhchem';
import DOMPurify from 'dompurify';
import { getLayout, mapHrefToLayout } from '../layoutChoice';
import 'katex/dist/katex.min.css';

const MATH = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$(?=\S)([^$\n`]+?)(?<=\S)\$(?!\d)/g;
const SLOT = /kxmath(\d+)xk/g;
const KATEX_TAGS = { ADD_TAGS: ['semantics', 'annotation'], ADD_ATTR: ['encoding'] };

let hooked = false;
let here = false;

/** `sameTab`: links to this site open in this tab, in the student's design. For the Kernel panel, which stays open from
    page to page. Elsewhere (feedback on a paper being solved) they open in a new tab, so nobody loses their place. */
export function renderKernel(src: string, sameTab = false): string {
  here = sameTab;
  if (!hooked) {
    // links to other sites open in a new tab and can't reach back into the page
    DOMPurify.addHook('afterSanitizeAttributes', (n) => {
      if (n.tagName !== 'A') return;
      const path = here ? ownPath(n.getAttribute('href')) : null;
      if (path) { n.setAttribute('href', mapHrefToLayout(path, getLayout())); n.removeAttribute('target'); }
      else { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener noreferrer'); }
    });
    hooked = true;
  }
  const math: { html: string; tex: string }[] = [];
  const cut = src.replace(MATH, (all, code: string | undefined, dd?: string, sq?: string, rp?: string, d?: string) => {
    if (code) return code;
    const display = dd !== undefined || sq !== undefined;
    const tex = (dd ?? sq ?? rp ?? d ?? '').trim();
    let html: string;
    try {
      html = katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: 'ignore', output: 'htmlAndMathml' });
    } catch {
      return all;
    }
    math.push({ html: display ? `<span class="kx-math">${html}</span>` : html, tex });
    return `kxmath${math.length - 1}xk`;
  });
  const root = DOMPurify.sanitize(marked.parse(cut, { async: false, gfm: true, breaks: true }) as string, { RETURN_DOM: true });
  if (!root) return ''; // newer DOMPurify types say this can be null; nothing safe to show then
  if (math.length) putMathBack(root, math);
  return DOMPurify.sanitize(root.innerHTML, KATEX_TAGS);
}

/** The path of a link to this site, or null for anything else. */
function ownPath(href: string | null): string | null {
  if (!href) return null;
  try {
    const u = new URL(href, location.href);
    return u.origin === location.origin ? u.pathname + u.search + u.hash : null;
  } catch { return null; }
}

/** Swaps each placeholder for its KaTeX HTML where it sits in text, and for its plain TeX where it sits in an attribute. */
function putMathBack(root: Element, math: { html: string; tex: string }[]) {
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, 1 | 4); // elements and text
  const texts: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === 3) { if (n.nodeValue && n.nodeValue.includes('kxmath')) texts.push(n as Text); continue; }
    for (const a of Array.from((n as Element).attributes)) {
      if (a.value.includes('kxmath')) a.value = a.value.replace(SLOT, (s, i: string) => math[+i]?.tex ?? s);
    }
  }
  for (const t of texts) {
    const tpl = doc.createElement('template');
    // the text is escaped before KaTeX's own HTML is put in, so nothing the model wrote becomes markup here
    tpl.innerHTML = escapeText(t.nodeValue ?? '').replace(SLOT, (s, i: string) => math[+i]?.html ?? s);
    t.replaceWith(tpl.content);
  }
}

const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
