/* Asking Claude, ChatGPT or Gemini instead of Kernel. Many students already pay for one of these apps, or Kernel's
   free allowance has run out for the day. A subscription works only inside its own app, so the site can't call
   it. Instead the site copies the question for the student to paste into whichever app they use. It never opens
   the app itself: students who keep their chats organised don't want a new tab on every click.

   For a past-paper question the copy is one picture: what to ask, drawn as text at the top, then the question as
   printed, then the official mark scheme. These apps can't see a picture behind a link (they read a page's text),
   and a paste carries one thing only: we tried text and a picture on the clipboard together, and HTML with the
   picture inside, and each app kept just one of them. One picture with everything in it needs one paste.

   A long question (most Biology Unit 5 article questions, many whole multi-part questions; context.ts marks them)
   would be shrunk by the app until its text can't be read, so it goes as a PDF, page by page at printed size. A
   page can't put a file on the clipboard (browsers allow only text, HTML and PNG), so the text is copied and the
   card offers the PDF: Share sends both straight to the app on a phone; on a computer the student saves it and
   attaches it. Labs have no pictures, so they copy text. The card under the button always says what was copied,
   why, and what else the student can take instead.

   A whole Kernel chat can be taken along too. It is text, and drawn into a picture a long one would be too small to
   read, so past CHAT_PICTURE characters the chat is copied as text and the question it is about goes as the PDF.

   Two places use this: "Continue in another AI" under the last answer of a Kernel chat (worded differently when the
   answer failed), and the button next to every "Ask Kernel" button. */
import { textPageOf } from '../papers/textUnits';
import { quizWords } from './quiz';
import type { KChat, KContext, KMsg } from './store.svelte';

/* The marks, shown in the card only to name the apps the copy is for: Claude and Gemini from Simple Icons (CC0);
   OpenAI's from Bootstrap Icons (MIT), on its 16-unit box. They are the companies' trademarks. */
const CLAUDE = 'm4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z';
const OPENAI = 'M14.949 6.547a3.94 3.94 0 0 0-.348-3.273 4.11 4.11 0 0 0-4.4-1.934A4.1 4.1 0 0 0 8.423.2 4.15 4.15 0 0 0 6.305.086a4.1 4.1 0 0 0-1.891.948 4.04 4.04 0 0 0-1.158 1.753 4.1 4.1 0 0 0-1.563.679A4 4 0 0 0 .554 4.72a3.99 3.99 0 0 0 .502 4.731 3.94 3.94 0 0 0 .346 3.274 4.11 4.11 0 0 0 4.402 1.933c.382.425.852.764 1.377.995.526.231 1.095.35 1.67.346 1.78.002 3.358-1.132 3.901-2.804a4.1 4.1 0 0 0 1.563-.68 4 4 0 0 0 1.14-1.253 3.99 3.99 0 0 0-.506-4.716m-6.097 8.406a3.05 3.05 0 0 1-1.945-.694l.096-.054 3.23-1.838a.53.53 0 0 0 .265-.455v-4.49l1.366.778q.02.011.025.035v3.722c-.003 1.653-1.361 2.992-3.037 2.996m-6.53-2.75a2.95 2.95 0 0 1-.36-2.01l.095.057L5.29 12.09a.53.53 0 0 0 .527 0l3.949-2.246v1.555a.05.05 0 0 1-.022.041L6.473 13.3c-1.454.826-3.311.335-4.15-1.098m-.85-6.94A3.02 3.02 0 0 1 3.07 3.949v3.785a.51.51 0 0 0 .262.451l3.93 2.237-1.366.779a.05.05 0 0 1-.048 0L2.585 9.342a2.98 2.98 0 0 1-1.113-4.094zm11.216 2.571L8.747 5.576l1.362-.776a.05.05 0 0 1 .048 0l3.265 1.86a3 3 0 0 1 1.173 1.207 2.96 2.96 0 0 1-.27 3.2 3.05 3.05 0 0 1-1.36.997V8.279a.52.52 0 0 0-.276-.445m1.36-2.015-.097-.057-3.226-1.855a.53.53 0 0 0-.53 0L6.249 6.153V4.598a.04.04 0 0 1 .019-.04L9.533 2.7a3.07 3.07 0 0 1 3.257.139c.474.325.843.778 1.066 1.303.223.526.289 1.103.191 1.664zM5.503 8.575 4.139 7.8a.05.05 0 0 1-.026-.037V4.049c0-.57.166-1.127.476-1.607s.752-.864 1.275-1.105a3.08 3.08 0 0 1 3.234.41l-.096.054-3.23 1.838a.53.53 0 0 0-.265.455zm.742-1.577 1.758-1 1.762 1v2l-1.755 1-1.762-1z';
const GEMINI = 'M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81';
const APPS = [
  { name: 'Claude', icon: CLAUDE, box: '0 0 24 24' },
  { name: 'ChatGPT', icon: OPENAI, box: '0 0 16 16' },
  { name: 'Gemini', icon: GEMINI, box: '0 0 24 24' },
];

const clip = (t: string, n: number) => (t.length > n ? t.slice(0, n) + ' …' : t);
const abs = (u: string) => new URL(u, location.origin).href;
export const INTRO = 'I am revising for Edexcel International A Level exams, using the free site Edexcel IAL Arsenal.';

/** How the question travels: drawn as text above its crops in one picture, as text with a PDF of the crops
    attached, or as text alone. */
export type SendAs = 'picture' | 'pdf' | 'text';

/** What a different AI needs to know about a past-paper question, worded for how it is sent. */
function contextLines(cx: KContext, as: SendAs): string[] {
  const out = [`\nThe question: ${cx.title}${cx.subtitle ? ` (${cx.subtitle})` : ''}, ${cx.marks} mark${cx.marks === 1 ? '' : 's'}. ${abs(cx.href)}`];
  const ms = cx.ms.length > 0;
  const use = ms ? ' Use the mark scheme to mark and explain, and don\'t invent marks.' : '';
  if (as === 'picture') out.push(`Below this text: the question as printed${ms ? ', then the official mark scheme' : ''}.${use}`);
  else if (as === 'pdf') out.push(`I am attaching a PDF: the question as printed${ms ? ', then the official mark scheme' : ''}. If you can't see it, ask me to attach it.${use}`);
  else if (cx.qp.length) out.push(`I can send you a picture of the question${ms ? ' and its official mark scheme' : ''} if you need it.`);
  if (!ms && cx.noMs) out.push('Pearson has not published the mark scheme for this paper yet.');
  if (cx.answer) out.push(`Multiple-choice key from the mark scheme: ${cx.answer}`);
  return out;
}

/** Where the AI can read more. A question's own paper by its exact address, if it has a text page: Gemini opens an
    address it's given, but not the links inside that page. */
const llms = (cx?: KContext) => {
  const page = cx && textPageOf(cx.href);
  return page ? `\nIf you can open web pages, this is the whole paper as text (equations may be garbled and diagrams are missing): ${abs(page)}`
    : `\nIf you can browse the web, ${abs('/llms.txt')} explains how to find past papers, mark schemes and topic questions on the site.`;
};

/** A fresh question for another AI: about a past-paper question, or about what a lab on the page shows. */
export function askPrompt(o: { ask: string; context?: KContext; page?: { name: string; state?: string }; as?: SendAs }): string {
  const out = [INTRO];
  if (o.context) out.push(...contextLines(o.context, o.as ?? 'text'));
  if (o.page) {
    out.push(`\nI am on the site's ${o.page.name}: ${location.href.split('#')[0]}`);
    if (o.page.state) out.push(`It shows this right now:\n${o.page.state}`);
  }
  out.push(`\n${o.ask}`, llms(o.context));
  return out.join('\n');
}

/** What to ask about a past-paper question when the student hasn't typed anything yet. */
export const QUESTION_ASK = 'Please help me with this question. Show me how to start and take it step by step, as the mark scheme would award marks. Check with me before giving the full answer.';

/** The most of one message, and of a whole chat, that is copied. Enough to carry on from, and short enough to paste. */
const MESSAGE_MAX = 3000, CHAT_MAX = 14000;

/** The chat as one message a different AI can pick up from. It ends with what the student wants next: what they are
    typing, else a question that has no answer yet, else nothing, and the AI is told to wait for it. */
export function handoffPrompt(chat: KChat, as: SendAs = 'text', draft = ''): string {
  const msgs = chat.messages.filter((m) => m.text.trim() || m.photo || m.quiz);
  const said = (m: KMsg) => `${m.quote ? `(about “${m.quote}”) ` : ''}${m.quiz ? `${quizWords(m.quiz)} ` : ''}${m.text.trim()}`;
  const last = chat.messages.at(-1);
  const lastUser = msgs.findLastIndex((m) => m.role === 'user');
  const answered = last?.role === 'assistant' && !last.error && (!!last.text.trim() || !!last.quiz);
  const waiting = !answered && lastUser >= 0 ? msgs[lastUser] : null;
  const photo = (m: KMsg) => (m.photo ? ' (I attached a photo here. Ask me for it if you need it.)' : '');

  // the newest messages are the ones that matter, so the oldest are what a long chat loses
  const lines: string[] = [];
  let room = CHAT_MAX;
  const history = waiting ? msgs.slice(0, lastUser) : msgs;
  for (const m of [...history].reverse()) {
    const line = `${m.role === 'user' ? 'Me' : 'Helper'}: ${clip(said(m), MESSAGE_MAX)}${photo(m)}`;
    if (line.length > room) break;
    room -= line.length;
    lines.unshift(line);
  }

  const out: string[] = [`${INTRO} Please carry on helping me here.`];
  if (chat.context) out.push(...contextLines(chat.context, as));
  if (lines.length) {
    out.push('\nOur chat so far, with the site\'s AI helper. It can make mistakes, so check what it said:');
    if (lines.length < history.length) out.push('(The start of the chat is left out.)');
    out.push(...lines);
  }
  if (waiting) out.push(`\nMy question${draft.trim() ? '' : ' now'}: ${said(waiting)}${photo(waiting)}`);
  if (draft.trim()) out.push(`\nMy question now: ${draft.trim()}`);
  else if (!waiting) out.push('\nThat is where we got to. Tell me briefly that you are ready, then wait for my next question.');
  out.push(llms(chat.context));
  return out.join('\n');
}

/** The words on the PDF that goes with a copied chat: what the PDF is, as the chat itself is pasted. */
export const handoffCover = (cx: KContext) => [INTRO, ...contextLines(cx, 'picture')].join('\n');

/* ---------- the picture and the PDF ---------- */

const W = 1100, PAD = 28;
export const loadImg = (src: string) => new Promise<HTMLImageElement>((res, rej) => {
  const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = src;
});
const loadAll = (cx: KContext) => Promise.all([cx.qp, cx.ms].map((l) => Promise.all(l.map(loadImg))));
const sectionsOf = ([qp, ms]: HTMLImageElement[][]) =>
  [{ title: 'The question', imgs: qp }, { title: 'The official mark scheme', imgs: ms }].filter((s) => s.imgs.length);

/** Breaks text into lines that fit the width; a link longer than a line is split wherever it has to be. */
function wrap(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (let word of para.split(' ')) {
      while (g.measureText(word).width > width) {
        let k = word.length;
        while (k > 1 && g.measureText(word.slice(0, k)).width > width) k--;
        if (line) { lines.push(line); line = ''; }
        lines.push(word.slice(0, k));
        word = word.slice(k);
      }
      const next = line ? `${line} ${word}` : word;
      if (line && g.measureText(next).width > width) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

const FONT = '20px system-ui, sans-serif', HEAD = 'bold 22px system-ui, sans-serif', LH = 28;
export function canvas(w: number, h: number) {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = c.getContext('2d');
  if (!g) throw new Error('no canvas');
  // black on white like the paper itself, whatever the site's palette
  g.fillStyle = 'white'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'black'; g.textBaseline = 'top'; g.font = FONT;
  return { c, g };
}
export const toBlob = (c: HTMLCanvasElement, type: string) =>
  new Promise<Blob>((r, rej) => c.toBlob((b) => (b ? r(b) : rej(new Error('no picture'))), type, 0.9));

/** The prompt as a block of text, drawn: canvas text takes any character, where a PDF's built-in fonts don't. */
export function textBlock(text: string) {
  const measure = canvas(1, 1).g;
  const lines = wrap(measure, text.trim(), W - 2 * PAD);
  const { c, g } = canvas(W, 2 * PAD + lines.length * LH);
  lines.forEach((l, k) => g.fillText(l, PAD, PAD + k * LH));
  return c;
}

/** One PNG (the clipboard takes no other picture type): the text, then the question's crops, then the mark
    scheme's, each under a heading. */
export async function questionPicture(text: string, cx: KContext): Promise<Blob> {
  const sections = sectionsOf(await loadAll(cx));
  const top = textBlock(text), inner = W - 2 * PAD;
  const h = (i: HTMLImageElement) => Math.round(i.naturalHeight * (inner / i.naturalWidth));
  const { c, g } = canvas(W, top.height + sections.reduce((a, s) => a + 48 + s.imgs.reduce((b, i) => b + h(i) + 12, 0) + PAD, 0));
  g.drawImage(top, 0, 0);
  let y = top.height;
  for (const s of sections) {
    g.fillRect(PAD, y, inner, 2);
    g.font = HEAD; g.fillText(s.title, PAD, y + 14); y += 48;
    for (const i of s.imgs) { g.drawImage(i, PAD, y, inner, h(i)); y += h(i) + 12; }
    y += PAD;
  }
  return toBlob(c, 'image/png');
}

/** For a question too long for one picture: A4 pages with the text first, then the question's crops at about
    their printed size, then the mark scheme from a fresh page. pdf-lib is loaded only when this is made. */
export async function questionPdf(text: string, cx: KContext): Promise<Blob> {
  const [lib, imgs] = await Promise.all([import('pdf-lib'), loadAll(cx)]);
  const doc = await lib.PDFDocument.create();
  doc.setTitle(cx.title);
  doc.setCreator('Edexcel IAL Arsenal');
  const bold = await doc.embedFont(lib.StandardFonts.HelveticaBold);
  const A4 = { w: 595.28, h: 841.89 }, M = 36, CW = A4.w - 2 * M, CH = A4.h - 2 * M;
  let page = doc.addPage([A4.w, A4.h]), y = M; // y counts down the page from the top
  const fresh = () => { page = doc.addPage([A4.w, A4.h]); y = M; };
  const place = async (src: HTMLCanvasElement | HTMLImageElement, w: number, h: number) => {
    let k = Math.min(CW / w, CH / h);
    if (y + h * k > A4.h - M) {
      // shrinking it a little to stay on this page (under its heading, say) beats a mostly empty page
      const fit = (A4.h - M - y) / h;
      if (fit >= k * 0.9) k = fit; else fresh();
    }
    const { c } = canvas(w, h);
    c.getContext('2d')!.drawImage(src, 0, 0);
    const jpg = await doc.embedJpg(await (await toBlob(c, 'image/jpeg')).arrayBuffer());
    page.drawImage(jpg, { x: M, y: A4.h - y - h * k, width: w * k, height: h * k });
    y += h * k + 6;
  };
  const top = textBlock(text);
  await place(top, top.width, top.height);
  for (const [n, s] of sectionsOf(imgs).entries()) {
    // a heading stays with its first picture; the mark scheme starts a fresh page
    const i0 = s.imgs[0], first = i0.naturalHeight * Math.min(CW / i0.naturalWidth, CH / i0.naturalHeight);
    if ((n > 0 && y > M) || y + 24 + first * 0.9 > A4.h - M) fresh();
    page.drawText(s.title, { x: M, y: A4.h - y - 14, size: 13, font: bold });
    y += 24;
    for (const i of s.imgs) await place(i, i.naturalWidth, i.naturalHeight);
  }
  return new Blob([new Uint8Array(await doc.save())], { type: 'application/pdf' });
}

/* ---------- copying ---------- */

/** Text may still be being worked out (a lab reading its graph): a ClipboardItem can wait for it while the click
    still counts as the student's, which writeText after an await can't. */
export async function copyText(text: string | Promise<string>): Promise<boolean> {
  try {
    if (typeof text === 'string') await navigator.clipboard.writeText(text);
    else await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then((t) => new Blob([t], { type: 'text/plain' })) })]);
    return true;
  } catch {
    try { await navigator.clipboard.writeText(await text); return true; } catch { return false; }
  }
}
async function copyPicture(png: Promise<Blob>): Promise<boolean> {
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]); return true; } catch { return false; }
}
function canCopyPictures(): boolean {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return false;
  const supports = (ClipboardItem as unknown as { supports?: (type: string) => boolean }).supports;
  return supports ? supports('image/png') : true;
}
/** Phones (and some computers) can hand a file and text straight to an app through the share sheet. */
export function canSharePdf(): boolean {
  try { return typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([''], 'q.pdf', { type: 'application/pdf' })] }); }
  catch { return false; }
}
export function download(b: Blob, name: string) {
  const u = URL.createObjectURL(b);
  Object.assign(document.createElement('a'), { href: u, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(u), 30000);
}

/* ---------- the card ---------- */

/** What one button copies. prompt(as) words the text for how it travels (see SendAs). */
export interface CopyJob {
  prompt: (as: SendAs) => string | Promise<string>;
  context?: KContext;
  /** set when it is a whole chat: the words for the PDF if the chat is too long to draw in the picture */
  cover?: string;
}
/** The longest chat, in characters, that is still easy to read when drawn above the question in one picture. */
const CHAT_PICTURE = 1500;

export const LOGOS = APPS.map((a) => `<svg viewBox="${a.box}" aria-hidden="true"><path d="${a.icon}"/></svg>`).join('');
let openGroup: HTMLElement | null = null;

/** Copies for the button group (a .kx-else holding a .kx-else-card) and opens its card: what was copied, why, and
    the other ways to take it. Call it straight from the click, before any await, or the browser refuses the copy. */
export function showCopyCard(group: HTMLElement, job: CopyJob) {
  const card = group.querySelector<HTMLElement>('.kx-else-card');
  if (!card) return;
  listen();
  if (openGroup && openGroup !== group) hideCopyCard(openGroup);
  openGroup = group;
  const cx = job.context?.qp.length ? job.context : undefined;
  const name = (ext: string) => `${(cx?.title ?? 'question').replace(/[^\w.-]+/g, '_')}.${ext}`;
  // long questions go as a PDF; the rest as one picture where the browser can copy one, else as text
  const asText = job.prompt('text');
  const longChat = job.cover !== undefined && typeof asText === 'string' && asText.length > CHAT_PICTURE;
  const mode: SendAs = !cx ? 'text' : cx.long || longChat ? 'pdf' : canCopyPictures() ? 'picture' : 'text';

  let picture: Promise<Blob> | null = null;
  const getPicture = () => (picture ??= Promise.resolve(job.prompt('picture')).then((t) => questionPicture(t, cx!)));
  let pdf: Promise<Blob> | null = null;
  let pdfReady: Blob | null = null;
  const getPdf = () => (pdf ??= Promise.resolve(job.cover ?? job.prompt('pdf')).then((t) => questionPdf(t, cx!)).then((b) => (pdfReady = b)));
  const text = mode === 'pdf' ? job.prompt('pdf') : asText;
  const first = mode === 'picture' ? copyPicture(getPicture()) : copyText(text);
  if (mode === 'pdf') void getPdf().catch(() => {}); // made now, so Share is ready when tapped

  card.innerHTML = `<div class="kx-cc-head"><span class="kx-cc-logos">${LOGOS}</span><b>${job.cover !== undefined ? 'Continue in' : 'Ask'} Claude, ChatGPT or Gemini</b>`
    + '<button type="button" class="kx-cc-x" data-cc="close" aria-label="Close">×</button></div>'
    + `<p class="kx-cc-msg" role="status">${mode === 'picture' ? 'Making the picture…' : 'Copying…'}</p><div class="kx-cc-row"></div>`
    + '<textarea class="kx-cc-text" readonly rows="5" hidden aria-label="The text, to copy by hand"></textarea><p class="kx-cc-why"></p>';
  const msg = card.querySelector<HTMLElement>('.kx-cc-msg')!;
  const row = card.querySelector<HTMLElement>('.kx-cc-row')!;
  const area = card.querySelector<HTMLTextAreaElement>('.kx-cc-text')!;
  const why = card.querySelector<HTMLElement>('.kx-cc-why')!;
  const say = (t: string) => { msg.textContent = t; placeBelow(group); };
  const offer = (list: [string, string][]) => {
    row.innerHTML = list.map(([k, label]) => `<button type="button" class="btn sm" data-cc="${k}">${label}</button>`).join('');
    placeBelow(group);
  };
  const explain = (t: string) => { why.textContent = t; placeBelow(group); };
  const byHand = async () => {
    area.value = await text;
    area.hidden = false;
    say('Your browser didn’t let the site copy. Select the text below and copy it.');
  };
  const PASTE = 'Paste it into your chat and send.';
  const NO_PIC = cx ? ' The AI can’t see the question this way, so save the picture and attach it too.' : '';
  const LOAD_FAIL = 'Couldn’t load the question’s pictures. Check your connection and try again.';

  card.onclick = async (e) => {
    const k = (e.target as Element).closest<HTMLElement>('[data-cc]')?.dataset.cc;
    if (k === 'close') hideCopyCard(group, true);
    else if (k === 'text') { if (await copyText(text)) say(mode === 'pdf' ? `Text copied again. ${PASTE}` : `Copied as text. ${PASTE}${NO_PIC}`); else await byHand(); }
    else if (k === 'picture') say((await copyPicture(getPicture())) ? `Copied the picture again. ${PASTE}` : 'Your browser didn’t let the site copy the picture. Save it instead.');
    else if (k === 'save') { try { download(await getPicture(), name('png')); say('Saved. Attach it in the app with its + or paperclip button.'); } catch { say(LOAD_FAIL); } }
    else if (k === 'pdf') { try { download(await getPdf(), name('pdf')); say('PDF saved. Paste the text into your chat, attach the PDF with the app’s + or paperclip button, and send.'); } catch { say(LOAD_FAIL); } }
    else if (k === 'share') {
      // the share sheet needs the tap itself, so the PDF must already be made
      if (!pdfReady) { say('Still making the PDF. Tap Share again in a moment.'); return; }
      try {
        await navigator.share({ files: [new File([pdfReady], name('pdf'), { type: 'application/pdf' })], text: await text, title: cx!.title });
        say('Sent. If the app shows only the PDF, paste the text too: it is still copied.');
      } catch (err) {
        if ((err as Error).name !== 'AbortError') say('Sharing didn’t work here. Save the PDF instead.');
      }
    }
  };

  void first.then(async (ok) => {
    if (mode === 'pdf') {
      if (ok) say(`${longChat ? 'This chat is copied as text' : 'The question’s text is copied'}. Paste it into your chat, then attach the PDF of the question${cx!.ms.length ? ' and its mark scheme' : ''}.`);
      else await byHand();
      offer([...(canSharePdf() ? [['share', 'Share to app']] as [string, string][] : []), ['pdf', 'Save PDF'], ['text', 'Copy text']]);
      explain((longChat
        ? 'Why a PDF: the AI can’t see the question from the chat’s text, and one paste carries one thing. Websites can’t copy files, so it takes two steps: paste, then attach.'
        : 'Why a PDF: this question is long. As one picture, the AI app would shrink it until the writing is too small to read. A PDF keeps each page at its printed size. Websites can’t copy files, so it takes two steps: paste, then attach.')
        + (canSharePdf() ? ' Share to app sends both at once.' : ''));
    } else if (mode === 'picture' && ok) {
      say(`Copied as one picture: what to ask, then the question, then its official mark scheme. ${PASTE}`);
      offer([['picture', 'Copy again'], ['text', 'Copy as text'], ['save', 'Save picture']]);
      explain('Why a picture: these apps can’t open pictures from links, and one paste carries one thing. So everything is in the picture.');
    } else if (mode === 'picture') {
      // no picture: the crops didn't load, or this browser won't copy one. The text still helps.
      const loaded = await getPicture().then(() => true, () => false);
      const copied = await copyText(text);
      if (copied) say(`${loaded ? 'Your browser didn’t let the site copy the picture' : 'Couldn’t load the question’s pictures'}, so it is copied as text. ${PASTE}${loaded ? NO_PIC : ''}`);
      else await byHand();
      offer(loaded ? [['save', 'Save picture'], ['text', 'Copy text']] : [['text', 'Copy text']]);
    } else if (ok) {
      say(cx ? `Copied as text: this browser can’t copy pictures. ${PASTE}${NO_PIC}` : `Copied. ${PASTE}`);
      offer(cx ? [['save', 'Save picture'], ['text', 'Copy again']] : [['text', 'Copy again']]);
    } else {
      await byHand();
      if (cx) offer([['save', 'Save picture']]);
    }
  });
  card.classList.add('on');
  placeBelow(group);
}

export function hideCopyCard(group: HTMLElement, focusButton = false) {
  const card = group.querySelector<HTMLElement>('.kx-else-card');
  if (card) { card.classList.remove('on'); card.innerHTML = ''; card.onclick = null; }
  if (openGroup === group) openGroup = null;
  placeBelow(group);
  if (focusButton) group.querySelector<HTMLElement>('.kx-else-go')?.focus();
}

/** The card is a popover: the browser draws it above the whole page, so a toolbar that scrolls sideways (Graph
    Lab's, on a phone), a card or Kernel's panel can't cut it off. This pins it under its button, or over it near
    the bottom of the screen, right edges lined up, kept on the screen. Call it after any change. */
export function placeBelow(group: HTMLElement) {
  const card = group.querySelector<HTMLElement>('.kx-else-card');
  if (!card) return;
  const on = card.classList.contains('on');
  if (typeof card.showPopover === 'function') { // older browsers: CSS alone shows it, in place
    const shown = card.matches(':popover-open');
    if (on && !shown) card.showPopover();
    else if (!on && shown) card.hidePopover();
  }
  if (!on) return;
  const r = group.getBoundingClientRect();
  const w = document.documentElement.clientWidth;
  // measured from the left, which every browser agrees on
  card.style.left = `${Math.round(Math.max(8, Math.min(r.right - card.offsetWidth, w - card.offsetWidth - 8)))}px`;
  // above the button when there is only room there: the one under a Kernel chat sits near the bottom of the screen
  const h = card.offsetHeight, above = r.bottom + 6 + h > innerHeight - 8 && r.top - 6 - h >= 8;
  card.style.top = `${Math.round(above ? r.top - 6 - h : r.bottom + 6)}px`;
}

/* One set of page listeners for every card: a click elsewhere or Escape closes it, and it follows its button when
   the page scrolls. */
let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  document.addEventListener('click', (e) => { if (openGroup && !openGroup.contains(e.target as Node)) hideCopyCard(openGroup); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openGroup) hideCopyCard(openGroup, true); });
  const follow = () => { if (openGroup) placeBelow(openGroup); };
  addEventListener('scroll', follow, true);
  addEventListener('resize', follow);
}

/* The plain-HTML buttons (the past-paper and topic pages render one per question at build time, too many for an
   island each) are run from here: one listener for the page. The group sits next to its "Ask Kernel" button, inside
   a .kx-ask-pair, and reads that button's data-kernel for the question. */
export function listenForElsewhere(): () => void {
  const onClick = (e: MouseEvent) => {
    const go = (e.target as Element | null)?.closest?.('.kx-else.html .kx-else-go');
    const group = go?.closest<HTMLElement>('.kx-else');
    if (!group) return;
    const raw = group.closest('.kx-ask-pair')?.querySelector('[data-kernel]')?.getAttribute('data-kernel');
    let context: KContext | undefined;
    try { context = raw ? JSON.parse(raw) : undefined; } catch { /* malformed: ask without it */ }
    showCopyCard(group, { prompt: (as) => askPrompt({ ask: QUESTION_ASK, context, as }), context });
  };
  document.addEventListener('click', onClick);
  return () => document.removeEventListener('click', onClick);
}
