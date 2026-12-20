/* Kernel, the site's AI helper. One ask() for the whole site. The site never pays for AI and never holds a key; the student brings the allowance:
   - 'puter' (default): Puter.js, the "user pays" model. The student signs in to their own free Puter account once,
     and their requests use that account's allowance. The script loads only when someone actually uses AI.
   - 'gemini': the student's own Google AI Studio key. It stays in this browser (localStorage) and is only ever sent
     to Google, straight from the browser.
   - 'other': the student's own key for another service with a free plan (OpenRouter, Groq, Mistral, Cerebras), or
     any address that speaks the common OpenAI chat format (a model running on their own computer, say). Same rule:
     the key stays in this browser and goes only to that service. Each preset was checked to accept calls straight
     from a browser page (CORS), which is what lets this work with no server of ours.
   Nothing here talks to a server of ours, so the AI keeps working whether or not anyone is maintaining the site. */

import { store } from './util';

export type Provider = 'puter' | 'gemini' | 'other';
export interface AISettings {
  provider: Provider;
  geminiKey: string;
  geminiModel: string; // chosen by the student; '' = pick automatically
  geminiAuto: string;  // the automatic pick for the saved key, remembered so we don't list models on every ask
  otherService: string;                 // a KEY_SERVICES id
  otherKeys: Record<string, string>;    // one key per service, so switching between them doesn't lose one
  otherModels: Record<string, string>;  // the student's choice per service; missing or '' = automatic
  otherAuto: Record<string, string>;    // the automatic pick per service, as for Gemini
  otherUrl: string;                     // the address for the 'custom' service
}

export type AIErrorKind = 'signin' | 'key' | 'limit' | 'blocked' | 'model' | 'network' | 'aborted' | 'other';
export class AIError extends Error {
  kind: AIErrorKind;
  constructor(kind: AIErrorKind, message: string) { super(message); this.name = 'AIError'; this.kind = kind; }
}

/** A tool Kernel can use (OpenAI-style function: a JSON Schema for its arguments). */
export interface ToolDef { name: string; description: string; parameters: object }
export interface ToolCall { id: string; name: string; input: Record<string, unknown> }
/** What a tool hands back: text for the model, and optionally images it should now look at. */
/** What a tool hands back: text for the AI, images to look at, and tools it makes available from the next round on. */
export interface ToolResult { text: string; images?: string[]; addTools?: ToolDef[] }

export interface AskOptions {
  prompt: string;
  system?: string;
  image?: Blob | null;              // a photo of a question or of working; see prepareImage()
  audio?: Blob | null;              // a recording (Gemini only; see transcribe())
  imageUrls?: string[];             // public images, e.g. past-paper crops (ignored by Puter when `image` is set)
  images?: Blob[];                  // more images after `image`, e.g. a student's handwritten answers (Puter gets
                                    // everything stacked into one picture, since it takes one file or a list of URLs)
  signal?: AbortSignal;
  onText?: (soFar: string) => void; // called as the answer streams in, with everything received so far
  tools?: ToolDef[];                // offered to the model
  quick?: boolean;                  // Gemini: think briefly (thinking level 'low'): for jobs that need speed, like marking
  schema?: object;                  // Gemini: reply with JSON matching this JSON Schema
  runTool?: (call: ToolCall) => Promise<ToolResult>;
}

/* ---------- settings ---------- */

const KEY = 'ai';
const DEFAULTS: AISettings = {
  provider: 'puter', geminiKey: '', geminiModel: '', geminiAuto: '',
  otherService: 'openrouter', otherKeys: {}, otherModels: {}, otherAuto: {}, otherUrl: '',
};
let state: AISettings | null = null;
const subs = new Set<(s: AISettings) => void>();

export function getAI(): AISettings {
  if (!state) {
    const s = store.get<Partial<AISettings>>(KEY, {});
    state = { ...DEFAULTS, ...(s && typeof s === 'object' ? s : {}) };
    if (state.provider !== 'gemini' && state.provider !== 'other') state.provider = 'puter';
    for (const k of ['otherKeys', 'otherModels', 'otherAuto'] as const) if (!state[k] || typeof state[k] !== 'object') state[k] = {};
    if (!KEY_SERVICES.some((v) => v.id === state!.otherService)) state.otherService = 'openrouter';
    if (/latest/.test(state.geminiAuto)) state.geminiAuto = ''; // older builds auto-picked the alias; pick again
  }
  return state;
}
export function setAI(patch: Partial<AISettings>) {
  state = { ...getAI(), ...patch };
  store.set(KEY, state);
  for (const f of subs) f(state);
}
export function onAI(f: (s: AISettings) => void) { subs.add(f); return () => { subs.delete(f); }; }

/** Whether a key-based provider is set up: true or false for Gemini and other keys, null for Puter (whose sign-in
    has to be checked with Puter itself; see refreshAccount in the Kernel store). */
export function keyReady(s: AISettings = getAI()): boolean | null {
  if (s.provider === 'gemini') return !!s.geminiKey;
  if (s.provider === 'other') { const v = keyService(s); return v.id === 'custom' ? !!s.otherUrl : !!s.otherKeys[v.id]; }
  return null;
}

/* ---------- ask ---------- */

export async function ask(o: AskOptions): Promise<string> {
  const s = getAI();
  try {
    return s.provider === 'gemini' ? await askGemini(s, o) : s.provider === 'other' ? await askOther(s, o) : await askPuter(o);
  } catch (e) {
    throw toAIError(e, o.signal);
  }
}

/* ---------- voice ---------- */

const TRANSCRIBE = `Transcribe this recording exactly as spoken. It is a student talking to a study helper about Edexcel IAL \
Physics, Chemistry, Biology or Maths, so spell subject words, units, formulae and paper codes (like WPH14 or WBI12) correctly. \
Write only the words spoken, with normal punctuation: no quotes, labels, notes or answer to what they said. If nothing \
is said, reply with nothing.`;

/** Turns a recording (WAV is safest; see voice.ts) into text with the student's own AI: Puter's speech-to-text, or
    Gemini listening to it. For browsers without live dictation. */
export async function transcribe(audio: Blob, signal?: AbortSignal): Promise<string> {
  const s = getAI();
  try {
    if (s.provider === 'gemini') return (await askGemini(s, { prompt: TRANSCRIBE, audio, signal })).trim();
    if (s.provider === 'other') return await transcribeOther(s, audio, signal);
    const p = await loadPuter();
    if (!p.auth.isSignedIn()) throw new AIError('signin', 'Sign in to Puter first (Kernel settings) to use voice typing in this browser.');
    const file = new File([audio], 'speech.wav', { type: audio.type || 'audio/wav' });
    const r = await p.ai.speech2txt(file);
    if (signal?.aborted) throw new AIError('aborted', 'Stopped.');
    return (typeof r === 'string' ? r : (r as { text?: string })?.text ?? '').trim();
  } catch (e) {
    throw toAIError(e, signal);
  }
}

/* ---------- Puter ---------- */

interface PuterUser { username?: string }
interface Puter {
  ai: { chat(...args: unknown[]): Promise<unknown>; speech2txt(...args: unknown[]): Promise<unknown> };
  auth: {
    isSignedIn(): boolean;
    signIn(opts?: object): Promise<unknown>;
    signOut(): Promise<void>;
    getUser(): Promise<PuterUser>;
    getMonthlyUsage(): Promise<unknown>;
  };
}
declare global { interface Window { puter?: Puter } }

const PUTER_SRC = 'https://js.puter.com/v2/';
/* A fast multimodal model: good at A-level maths and photos, and light on the student's free allowance.
   If Puter ever retires it, askPuter() falls back to Puter's own default model. */
const PUTER_MODEL = 'gemini-3-flash-preview';

let puterLoading: Promise<Puter> | null = null;
export function loadPuter(): Promise<Puter> {
  if (typeof window === 'undefined') return Promise.reject(new AIError('other', 'AI runs in the browser only.'));
  if (window.puter) return Promise.resolve(window.puter);
  return (puterLoading ??= new Promise<Puter>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = PUTER_SRC;
    s.async = true;
    s.onload = () => (window.puter ? resolve(window.puter) : fail());
    s.onerror = fail;
    document.head.append(s);
    function fail() {
      puterLoading = null;
      s.remove();
      reject(new AIError('network', "Couldn't load Puter. Check your connection (an ad-blocker can also block it) and try again."));
    }
  }));
}

/** Call from a click handler: browsers block sign-in popups that don't come straight from a click. */
export async function puterSignIn(): Promise<string | null> {
  const p = await loadPuter();
  try {
    await p.auth.signIn();
  } catch (e) {
    const code = (e as { error?: string })?.error;
    if (code === 'popup_blocked') throw new AIError('signin', 'Your browser blocked the sign-in window. Allow pop-ups for this site, or click the button again.');
    if (code === 'auth_window_closed') throw new AIError('signin', 'The sign-in window was closed before you finished.');
    throw toAIError(e);
  }
  return puterUser();
}
export async function puterUser(): Promise<string | null> {
  const p = await loadPuter();
  if (!p.auth.isSignedIn()) return null;
  try { return (await p.auth.getUser())?.username ?? ''; } catch { return ''; }
}
export async function puterSignOut() { const p = await loadPuter(); await p.auth.signOut(); }

/** The signed-in student's Puter allowance, in microcents ($0.01 = 1,000,000). It is monthly and doesn't roll over. */
export interface PuterUsage { allowance: number; remaining: number }
export async function puterUsage(): Promise<PuterUsage | null> {
  const p = await loadPuter();
  if (!p.auth.isSignedIn()) return null;
  try {
    const u = (await p.auth.getMonthlyUsage()) as { allowanceInfo?: { monthUsageAllowance?: number; remaining?: number } };
    const a = u?.allowanceInfo;
    if (typeof a?.monthUsageAllowance !== 'number' || typeof a.remaining !== 'number') return null;
    return { allowance: a.monthUsageAllowance, remaining: Math.max(0, a.remaining) };
  } catch {
    return null;
  }
}

async function askPuter(o: AskOptions): Promise<string> {
  const p = await loadPuter();
  if (!p.auth.isSignedIn()) throw new AIError('signin', 'Sign in to Puter first. It is free, and your questions use your own Puter allowance.');
  // Puter's prompt-with-media forms take no separate system prompt, so there it leads the prompt instead.
  const folded = (text: string) => (o.system ? `${o.system}\n\n---\n\n${text}` : text);
  const one = o.images?.length ? await stackImages([...(o.imageUrls ?? []), ...(o.image ? [o.image] : []), ...o.images]) : o.image;
  const file = one ? (one instanceof File ? one : new File([one], 'image.jpg', { type: one.type || 'image/jpeg' })) : null;
  const asPuter = (t: ToolDef) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } });
  let tools = o.tools?.length ? o.tools.map(asPuter) : undefined;
  let model: string | undefined = PUTER_MODEL;

  /** One request; falls back to Puter's default model once if ours has been retired. */
  const call = async (make: (opts: object) => Promise<unknown>) => {
    const opts = () => ({ stream: true, signal: o.signal, ...(model ? { model } : {}), ...(tools ? { tools } : {}) });
    try { return await make(opts()); } catch (e) {
      if (o.signal?.aborted || !model || !/model/i.test(errText(e))) throw e;
      model = undefined;
      return await make(opts());
    }
  };

  let shown = ''; // text already shown from earlier rounds, so each round's stream continues it
  const show = (t: string) => o.onText?.(shown + t);

  // Round 1: with the question's images if there are any, otherwise as a proper conversation with a system message.
  const base: object[] = [...(o.system ? [{ role: 'system', content: o.system }] : []), { role: 'user', content: o.prompt }];
  let resp = await call((opts) =>
    file ? p.ai.chat(folded(o.prompt), file, false, opts)
    : o.imageUrls?.length ? p.ai.chat(folded(o.prompt), o.imageUrls, false, opts)
    : p.ai.chat(base, opts));

  // Rounds of tool use: run what the model asked for, hand back the results, let it continue. If it runs out of
  // rounds, or stops without a word, ask once more without tools so the student always gets an answer.
  let history = base;
  const notes: string[] = [];
  /* Puter's message list has no documented place for pictures, only its chat(text, pictures) form. So once there are
     pictures, every round is that form with the tool results spelled out, or the later rounds would lose them. */
  const first = file ? [await dataUrl(file)] : (o.imageUrls ?? []);
  let pics = first, pictureRounds = 0;
  const again = (text: string, withTools: boolean) => call((opts) => {
    const op = withTools ? opts : { ...opts, tools: undefined };
    return pics.length ? p.ai.chat(folded(text), pics, false, op) : p.ai.chat([...(o.system ? [{ role: 'system', content: o.system }] : []), { role: 'user', content: text }], op);
  });
  for (let round = 0; ; round++) {
    const { text, calls } = await collectPuter(resp, show);
    if (round === 0 && !calls.length && o.runTool && tools && CLAIMS.test(text)) {
      // it claimed an action without taking it: once, tell it so and let it actually call the tool
      if (pics.length) { show(''); resp = await again(`${o.prompt}\n\n---\n\nYou answered: ${text}\n\n${NUDGE}`, true); continue; }
      history = [...history, { role: 'assistant', content: text }, { role: 'user', content: NUDGE }];
      const h = history;
      show('');
      resp = await call((opts) => p.ai.chat(h, opts));
      continue;
    }
    if (!o.runTool || (!calls.length && (text.trim() || !notes.length))) return shown + text;
    if (!calls.length || round >= MAX_ROUNDS) {
      if (text) shown += text + '\n\n';
      resp = await again(wrapUp(o.prompt, notes, calls.length > 0), false);
      return shown + (await collectPuter(resp, show)).text;
    }
    const results = [];
    for (const c of calls) {
      let r: ToolResult;
      try { r = await o.runTool(c); } catch (e) { r = { text: `Error: ${(e as Error).message}` }; }
      results.push({ c, r });
      notes.push(toolNote(c.name, r.text));
      if (r.addTools?.length && tools) tools = [...tools, ...r.addTools.filter((d) => !tools!.some((x) => x.function.name === d.name)).map(asPuter)];
    }
    if (text) shown += text + '\n\n';
    const images = results.flatMap(({ r }) => r.images ?? []);
    if (images.length) pictureRounds++;
    pics = [...pics, ...images.filter((u) => !pics.includes(u))];
    if (pics.length) {
      const more = pictureRounds < MAX_PICTURE_ROUNDS;
      resp = await again(withPictures(o.prompt, notes, first.length, more), more);
      if (!more) return shown + (await collectPuter(resp, show)).text;
      continue;
    }
    history = [
      ...history,
      { role: 'assistant', content: text || '', tool_calls: calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.input) } })) },
      ...results.map(({ c, r }) => ({ role: 'tool', tool_call_id: c.id, content: r.text })),
    ];
    const h = history;
    resp = await call((opts) => p.ai.chat(h, opts));
  }
}

async function collectPuter(resp: unknown, onText?: (s: string) => void): Promise<{ text: string; calls: ToolCall[] }> {
  const calls: ToolCall[] = [];
  if (resp && typeof (resp as AsyncIterable<unknown>)[Symbol.asyncIterator] === 'function') {
    let out = '';
    for await (const raw of resp as AsyncIterable<{ type?: string; text?: string; message?: string; id?: string; name?: string; input?: unknown }>) {
      if (raw?.type === 'error') throw new AIError('other', raw.message || 'The AI sent back an error.');
      if (raw?.type === 'tool_use' && raw.name) { calls.push({ id: raw.id || `call_${calls.length}`, name: raw.name, input: parseArgs(raw.input) }); continue; }
      if (typeof raw?.text === 'string' && (!raw.type || raw.type === 'text')) { out += raw.text; onText?.(out); }
    }
    return { text: out, calls };
  }
  // not streamed (older SDK or a model without streaming): { message: { content, tool_calls } }
  const msg = (resp as { message?: { content?: unknown; tool_calls?: { id?: string; function?: { name?: string; arguments?: unknown } }[] } })?.message;
  const c = msg?.content;
  const out = typeof c === 'string' ? c
    : Array.isArray(c) ? c.map((b) => (b as { text?: string })?.text ?? '').join('')
    : msg ? '' : String(resp ?? '');
  for (const t of msg?.tool_calls ?? []) if (t.function?.name) calls.push({ id: t.id || `call_${calls.length}`, name: t.function.name, input: parseArgs(t.function.arguments) });
  if (out) onText?.(out);
  return { text: out, calls };
}

/** An answer that says it did something on the site ("I have generated your mock") although no tool ran. */
const CLAIMS = /\b(?:I(?:'ve| have)?|I've just|I just)\s+(?:now\s+)?(?:generated|built|created|opened|loaded|made|set up|added|switched|started|taken you)\b/i;
const NUDGE = 'You said you did that, but you did not call any tool, so nothing happened on the site. Call the right tool now to actually do it (or, if no tool can, say so plainly).';

/** How many times one message may go back to the tools before Kernel must answer with what it has. */
const MAX_ROUNDS = 8;
/** How many of those may load pictures: they are the costly part of a request, and go along with every later round. */
const MAX_PICTURE_ROUNDS = 3;
/** What the tools did this message, for a closing answer asked without tools. */
const toolNote = (name: string, text: string) => `[${name}] ${text.length > 6000 ? text.slice(0, 6000) + ' …' : text}`;
/* Pictures can't ride in a tool result, so when a tool loads some (it opened a question) the request is made afresh:
   the student's message, what the tools said, and every picture so far. Kernel can still use its tools after that. */
const withPictures = (prompt: string, notes: string[], before: number, more: boolean) =>
  `${prompt}\n\n---\n\nYou used your tools:\n${notes.slice(-12).join('\n')}\n\nThe attached images are ${before ? `first the ${before} that came with the message, then ` : ''}the ones the tools loaded, in the order above. ` +
  (more ? 'If you still need another tool for this message, call it (never repeat a call); otherwise answer the student now.' : 'Now answer the student\'s message.');
const wrapUp = (prompt: string, notes: string[], outOfSteps: boolean) =>
  `${prompt}\n\n---\n\nYou used your tools:\n${notes.slice(-12).join('\n')}\n\n` +
  (outOfSteps ? 'You have used all your tool steps for this message. ' : '') +
  'Now reply to the student in words: say what you did and what it shows, and if something is not finished or did not work, say so plainly and what they can ask you to try next.';

function parseArgs(x: unknown): Record<string, unknown> {
  if (x && typeof x === 'object') return x as Record<string, unknown>;
  if (typeof x === 'string') { try { const v = JSON.parse(x); return v && typeof v === 'object' ? v : {}; } catch { return {}; } }
  return {};
}

/* ---------- Gemini (the student's own key) ---------- */

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
export const GEMINI_KEY_URL = 'https://aistudio.google.com/apikey';
export interface GeminiModel { id: string; label: string }

/** Lists the text+vision models this key can use. Doubles as the "does this key work?" check. */
export async function listGeminiModels(key: string, signal?: AbortSignal): Promise<GeminiModel[]> {
  try {
    const res = await fetch(`${GEMINI}/models?pageSize=1000`, { headers: { 'x-goog-api-key': key }, signal });
    if (!res.ok) throw await geminiError(res);
    const j = (await res.json()) as { models?: { name: string; displayName?: string; supportedGenerationMethods?: string[] }[] };
    return (j.models ?? [])
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent') && /^models\/gemini-/.test(m.name)
        && !/(image|tts|audio|live|embed|robotics|computer-use|native)/i.test(m.name))
      .map((m) => ({ id: m.name.slice('models/'.length), label: m.displayName || m.name.slice('models/'.length) }));
  } catch (e) {
    throw toAIError(e, signal);
  }
}

/** Best first: the newest stable Flash (quick, reads photos well), then previews, then Lite, then the rest.
    The "-latest" aliases rank low: they can point at a busy preview model that answers 503. */
export function rankGeminiModels(models: GeminiModel[]): string[] {
  const rank = (id: string) => {
    const v = parseFloat(/gemini-(\d+(?:\.\d+)?)/.exec(id)?.[1] ?? '0');
    return (/flash/.test(id) ? 1000 : 0) - (/lite/.test(id) ? 500 : 0) - (/(preview|exp)/.test(id) ? 100 : 0)
      - (/latest/.test(id) ? 50 : 0) - (/-\d{3}$/.test(id) ? 1 : 0) + v * 10;
  };
  const sorted = models.map((m) => m.id).sort((a, b) => rank(b) - rank(a));
  /* Fallback order alternates Flash and Flash-Lite. When Google's free Flash models are overloaded they tend to be
     overloaded together (503 "high demand"), and Lite runs on separate capacity, so trying it second gets an answer
     far more often than walking down every Flash version. Models older than 3 come last: new keys can't use them. */
  const old = (id: string) => parseFloat(/gemini-(\d+(?:\.\d+)?)/.exec(id)?.[1] ?? '0') < 3;
  const flash = sorted.filter((id) => /flash/.test(id) && !/lite/.test(id) && !old(id));
  const lite = sorted.filter((id) => /flash/.test(id) && /lite/.test(id) && !old(id));
  const out: string[] = [];
  for (let i = 0; i < Math.max(flash.length, lite.length); i++) { if (flash[i]) out.push(flash[i]); if (lite[i]) out.push(lite[i]); }
  return [...out, ...sorted.filter((id) => !out.includes(id))];
}
export const pickGeminiModel = (models: GeminiModel[]) => rankGeminiModels(models)[0] ?? '';

async function askGemini(s: AISettings, o: AskOptions): Promise<string> {
  if (!s.geminiKey) throw new AIError('key', 'Add your Gemini key in the Kernel settings first.');
  // Interactions API (Google's replacement for generateContent, which new keys can no longer use).
  const firstInput = await withImages(o.prompt, o.imageUrls ?? [], [...(o.image ? [o.image] : []), ...(o.images ?? [])], o.signal, o.audio ?? null);
  const asGemini = (t: ToolDef) => ({ type: 'function', name: t.name, description: t.description, parameters: t.parameters });
  let tools = o.tools?.length && o.runTool ? o.tools.map(asGemini) : undefined;
  /* With tools, Google keeps the conversation for the tool rounds (store: true, then previous_interaction_id), so the
     model's own reasoning state carries over without us rebuilding it; Google keeps it for a day on the free tier.
     Without tools nothing is stored. */
  /* Optional request settings (less thinking, a JSON reply). If Google ever refuses them for a model (400), the
     request goes again without them rather than failing. */
  let extras = !!(o.quick || o.schema);
  const extra = () => extras ? {
    ...(o.quick ? { generation_config: { thinking_level: 'low' } } : {}),
    ...(o.schema ? { response_format: { type: 'text', mime_type: 'application/json', schema: o.schema } } : {}),
  } : {};
  const post = (model: string, body: object) => fetch(`${GEMINI}/interactions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': s.geminiKey },
    body: JSON.stringify({ model, stream: true, ...(o.system ? { system_instruction: o.system } : {}), ...(tools ? { tools } : {}), ...extra(), ...body }),
    signal: o.signal,
  });

  /* Try the chosen (or remembered automatic) model first. If it is retired (404), busy (5xx) or out of free quota
     (429; free quotas are per model, so Flash-Lite often still has room when Flash is used up), move down the list. */
  const first = s.geminiModel || s.geminiAuto;
  let tried: string[] = [];
  let res: Response | null = null;
  let ranked: string[] | null = null;
  let retired = false;
  let model = '';
  const fails: { model: string; status: number; err: AIError }[] = [];
  for (let attempt = 0; attempt < 6; attempt++) {
    // after two busy answers in a row, give Google a moment before the next try
    if (fails.length >= 2 && fails.slice(-2).every((f) => f.status >= 500)) await wait(1500, o.signal);
    let m = attempt === 0 ? first : '';
    if (!m) {
      ranked ??= rankGeminiModels(await listGeminiModels(s.geminiKey, o.signal));
      m = ranked.find((id) => !tried.includes(id)) ?? '';
      if (!m) break;
    }
    tried = [...tried, m];
    res = await post(m, { input: firstInput, store: !!tools });
    if (res.status === 400 && extras) { extras = false; tried = tried.slice(0, -1); attempt--; continue; }
    if (res.ok && res.body) {
      // Remember a new automatic pick only when there was none or the old one was retired, not when it was just
      // busy or used up for today (it will be back).
      if (!s.geminiModel && (!first || retired)) setAI({ geminiAuto: m });
      model = m;
      break;
    }
    const err = await geminiError(res);
    fails.push({ model: m, status: res.status, err });
    if (!(res.status === 404 || res.status === 429 || res.status >= 500)) break;
    if (res.status === 404 && attempt === 0) retired = true;
  }
  if (!model || !res) {
    if (!fails.length) throw new AIError('model', "This key can't use any Gemini text models. Try making a new key in Google AI Studio.");
    const last = fails[fails.length - 1].err;
    if (fails.length === 1) throw last;
    // say what every model answered, so a failure can actually be diagnosed
    const why = (f: (typeof fails)[number]) => f.status >= 500 ? 'busy (Google says high demand)' : f.status === 429 ? 'free allowance used up for now' : f.err.message;
    const allBusy = fails.every((f) => f.status >= 500 || f.status === 429 || f.status === 404);
    throw new AIError(last.kind, `${allBusy ? "Google's free Gemini models are all busy right now. Try again in a minute, or switch to Puter in settings." : 'None of the Gemini models Kernel tried worked.'}\n${fails.map((f) => `• ${f.model}: ${why(f)}`).join('\n')}${allBusy ? `\n${GEMINI_BUSY_TIP}` : ''}`);
  }

  let shown = ''; // text from earlier rounds, so each round's stream continues it
  const show = (t: string) => o.onText?.(shown + t);
  let r = await readInteraction(res, show);
  const notes: string[] = [];
  let loaded: string[] = [], pictureRounds = 0;   // pictures the tools loaded
  const sent = [...(o.image ? [o.image] : []), ...(o.images ?? [])];
  for (let round = 0; ; round++) {
    if (round === 0 && !r.calls.length && o.runTool && tools && r.id && CLAIMS.test(r.text)) {
      // it claimed an action without taking it: once, tell it so and let it actually call the tool
      show('');
      const again = await post(model, { previous_interaction_id: r.id, store: true, input: NUDGE });
      if (!again.ok || !again.body) throw await geminiError(again);
      r = await readInteraction(again, show);
      continue;
    }
    if (!o.runTool || (!r.calls.length && (r.text.trim() || !notes.length))) return shown + r.text;
    const outOfSteps = r.calls.length > 0 && round >= MAX_ROUNDS;
    const results: { c: ToolCall; out: ToolResult }[] = [];
    if (!outOfSteps) for (const c of r.calls) {
      let out: ToolResult;
      try { out = await o.runTool(c); } catch (e) { out = { text: `Error: ${(e as Error).message}` }; }
      results.push({ c, out });
      notes.push(toolNote(c.name, out.text));
      if (out.addTools?.length && tools) tools = [...tools, ...out.addTools.filter((d) => !tools!.some((x) => x.name === d.name)).map(asGemini)];
    }
    if (r.text) shown += r.text + '\n\n';
    const images = results.flatMap(({ out }) => out.images ?? []);
    let next: Response;
    if (images.length || !r.id || !results.length) {
      // A tool put new images in front of Kernel (it opened a question): ask afresh with them attached and the tool
      // results spelled out, tools still on. There's no stored conversation to continue, or Kernel ran out of steps
      // or stopped without a word: the same without tools, and finish there.
      if (images.length) pictureRounds++;
      loaded = [...loaded, ...images.filter((u) => !loaded.includes(u) && !o.imageUrls?.includes(u))];
      const more = images.length > 0 && pictureRounds < MAX_PICTURE_ROUNDS;
      const before = (o.imageUrls?.length ?? 0) + sent.length;
      const text = images.length ? withPictures(o.prompt, notes, before, more) : wrapUp(o.prompt, notes, outOfSteps);
      // the pictures in the order the text gives: those that came with the message, then the tools'
      const blobs = [...(await fetchImages(o.imageUrls ?? [], o.signal)), ...sent, ...(await fetchImages(loaded, o.signal))];
      next = await post(model, { input: await withImages(text, [], blobs, o.signal), store: more, ...(more ? {} : { tools: undefined }) });
      if (!next.ok || !next.body) throw await geminiError(next);
      r = await readInteraction(next, show);
      if (!more) return shown + r.text;
      continue;
    }
    next = await post(model, {
      previous_interaction_id: r.id,
      store: true,
      input: results.map(({ c, out }) => ({ type: 'function_result', name: c.name, call_id: c.id, result: [{ type: 'text', text: out.text }] })),
    });
    if (!next.ok || !next.body) throw await geminiError(next);
    r = await readInteraction(next, show);
  }
}

/** Interactions input: plain text, or image blocks followed by the text. */
async function withImages(text: string, urls: string[], extra: Blob[], signal?: AbortSignal, audio: Blob | null = null) {
  const blobs = [...(await fetchImages(urls, signal)), ...extra];
  if (!blobs.length && !audio) return text;
  return [
    ...(await Promise.all(blobs.map(async (b) => ({ type: 'image', data: await toBase64(b), mime_type: b.type || 'image/jpeg' })))),
    ...(audio ? [{ type: 'audio', data: await toBase64(audio), mime_type: audio.type || 'audio/wav' }] : []),
    { type: 'text', text },
  ];
}

/** Downloads public images (past-paper crops) to send them inline; one that fails is left out. */
async function fetchImages(urls: string[], signal?: AbortSignal): Promise<Blob[]> {
  // all at once: a marked question can carry half a dozen crops
  const got = await Promise.all(urls.map(async (u) => {
    try { const r = await fetch(u, { signal }); return r.ok ? await r.blob() : null; } catch (e) { if (signal?.aborted) throw e; return null; }
  }));
  return got.filter((b): b is Blob => !!b);
}

type Part = { type?: string; text?: string };
type Step = { type?: string; content?: Part[]; id?: string; call_id?: string; name?: string; arguments?: unknown; _args?: string };
type InteractionEvent = {
  event_type?: string;
  index?: number;
  step?: Step;
  delta?: Part & { partial_arguments?: unknown; arguments?: unknown };
  error?: { message?: string; code?: string };
  steps?: Step[];
  interaction?: { id?: string; steps?: Step[] };
  interaction_id?: string;
  id?: string;
  status?: string;
};

/** Reads an interaction: streamed (server-sent events; text arrives as step.delta text deltas, function calls as
    function_call steps whose arguments may come in pieces) or a plain JSON reply. Thought steps are skipped. */
async function readInteraction(res: Response, onText?: (s: string) => void): Promise<{ text: string; calls: ToolCall[]; id: string }> {
  let out = '', id = '';
  const steps: Step[] = [];
  let final: Step[] | null = null;
  const textOf = (list: Step[]) => list.filter((st) => st.type === 'model_output')
    .flatMap((st) => st.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('');
  const handle = (j: InteractionEvent) => {
    if (j.event_type === 'error' || (j.error && !j.event_type)) {
      const m = j.error?.message || 'Gemini sent back an error.';
      if (BUSY.test(m)) throw new AIError('network', `${m}\n${GEMINI_BUSY_TIP}`);
      throw new AIError(/quota|rate|exhaust/i.test(m) ? 'limit' : 'other', m);
    }
    id ||= j.interaction?.id || j.interaction_id || (j.event_type ? '' : j.id || '') || '';
    if (j.interaction?.steps?.length) final = j.interaction.steps;
    const i = j.index ?? -1;
    if (j.event_type === 'step.start' && j.step && i >= 0) { steps[i] = { ...j.step }; return; }
    if (j.event_type === 'step.delta' && j.delta) {
      const d = j.delta;
      if (d.type === 'text' && d.text && steps[i]?.type !== 'thought') { out += d.text; onText?.(out); return; }
      if (/argument/.test(d.type ?? '') && i >= 0) {
        steps[i] ??= { type: 'function_call' };
        const piece = d.partial_arguments ?? d.arguments;
        if (typeof piece === 'string') steps[i]._args = (steps[i]._args ?? '') + piece;
        else if (piece && typeof piece === 'object') steps[i].arguments = piece;
      }
      return;
    }
    if (!j.event_type && j.steps) { final = j.steps; const t = textOf(j.steps); if (t && !out) { out = t; onText?.(out); } }
  };

  // localStorage 'kernel-debug' = '1' logs every raw event to the console, to see what Google really sends
  let debug = false;
  try { debug = localStorage.getItem('kernel-debug') === '1'; } catch { /* storage blocked */ }
  if (!/event-stream/.test(res.headers.get('content-type') ?? '')) {
    const j = (await res.json()) as InteractionEvent;
    if (debug) console.debug('[kernel gemini]', JSON.stringify(j));
    handle(j);
  } else {
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let buf = '';
    const line = (l: string) => {
      if (!l.startsWith('data:')) return;
      const d = l.slice(5).trim();
      if (!d || d === '[DONE]') return;
      let j: InteractionEvent;
      try { j = JSON.parse(d); } catch { return; }
      if (debug) console.debug('[kernel gemini]', d);
      handle(j);
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let k;
      while ((k = buf.indexOf('\n')) >= 0) { line(buf.slice(0, k).trim()); buf = buf.slice(k + 1); }
    }
    line(buf.trim());
  }
  const list: Step[] = final ?? steps.filter(Boolean);
  if (!out) { const t = textOf(list); if (t) { out = t; onText?.(out); } }
  const calls = list.filter((st) => st?.type === 'function_call' && st.name).map((st, n) => ({
    id: st.id || st.call_id || `call_${n}`,
    name: st.name!,
    // step.start carries an empty `arguments: {}` and the real ones stream in as text deltas, so those win
    input: st._args ? parseArgs(st._args) : parseArgs(st.arguments),
  }));
  if (debug) console.debug('[kernel gemini] read', { id, text: out, calls });
  return { text: out, calls, id };
}

/** Google's default Flash models answer "high demand" a lot on the free tier; Flash-Lite runs on separate capacity. */
export const GEMINI_BUSY_TIP = 'Tip: if this keeps happening, open the Kernel settings and set Model to "Gemini Flash-Lite Latest".';
const BUSY = /high demand|overloaded|unavailable|try again later/i;

async function geminiError(res: Response): Promise<AIError> {
  let msg = '';
  try {
    let j = (await res.json()) as unknown;
    if (Array.isArray(j)) j = j[0]; // the Interactions API wraps errors in an array
    msg = (j as { error?: { message?: string } })?.error?.message ?? '';
  } catch { /* not JSON */ }
  if (res.status === 429) return new AIError('limit', "This key has used its free Gemini allowance for now. It refills over time (the daily part resets at midnight Pacific time), or switch to Puter in the Kernel settings.");
  if (res.status === 401 || res.status === 403 || /api key/i.test(msg)) return new AIError('key', "Google didn't accept that key. Check you copied all of it, or make a new one in Google AI Studio.");
  if (res.status === 404) return new AIError('model', msg || 'That Gemini model is no longer available.');
  if (res.status >= 500) return new AIError('network', `Gemini is busy or having trouble right now (${res.status}${msg ? `: ${msg}` : ''}). Try again in a minute.\n${GEMINI_BUSY_TIP}`);
  return new AIError('other', msg || `Gemini returned an error (${res.status}).`);
}

function wait(ms: number, signal?: AbortSignal) {
  return new Promise<void>((res, rej) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); rej(new AIError('aborted', 'Stopped.')); }, { once: true });
  });
}

/* ---------- other services with a free plan (the student's own key) ---------- */

/** A service that speaks the common OpenAI chat format. `prefer` ranks its models for the automatic pick, best
    first; models matching none of them come after, in the service's own order. */
export interface KeyService {
  id: string;
  name: string;
  base: string;          // '' for 'custom': the student types the address
  keyUrl: string;        // where to make a key
  free: string;          // the free plan in one line, for the settings
  prefer: RegExp[];
  fallback?: string;     // a model to try when there is no pick yet and the model list can't be read
  speech?: string;       // a speech-to-text model at /audio/transcriptions, for voice typing
}

/* Free limits change often; the settings lines say "about" and point at the service's own page for the rest. */
export const KEY_SERVICES: KeyService[] = [
  {
    id: 'openrouter', name: 'OpenRouter', base: 'https://openrouter.ai/api/v1', keyUrl: 'https://openrouter.ai/settings/keys',
    free: 'About 50 free requests a day (1,000 a day if you ever add $10 of credit). One answer can use a few when Kernel uses its tools. Reads photos.',
    // openrouter/free picks a free model that can do what the request needs (tools, images) for us
    prefer: [/^openrouter\/free$/, /gemma-4-31b/, /nemotron-3.5-super-vl/, /gemma-4/], fallback: 'openrouter/free',
  },
  {
    id: 'groq', name: 'Groq', base: 'https://api.groq.com/openai/v1', keyUrl: 'https://console.groq.com/keys',
    free: 'Very fast. Free daily limits for each model. Most of its models can’t read photos.',
    prefer: [/gpt-oss-120b/, /llama-4-maverick/, /kimi-k2/, /llama-4-scout/, /qwen3?-.*32b/, /llama-3\.3-70b/, /gpt-oss-20b/],
    speech: 'whisper-large-v3-turbo',
  },
  {
    id: 'mistral', name: 'Mistral', base: 'https://api.mistral.ai/v1', keyUrl: 'https://console.mistral.ai/api-keys',
    free: 'Free “Experiment” plan (it asks for a phone number when you sign up). Reads photos.',
    prefer: [/^mistral-medium-latest$/, /^mistral-large-latest$/, /^mistral-small-latest$/, /^mistral-medium/, /^mistral-small/],
  },
  {
    id: 'cerebras', name: 'Cerebras', base: 'https://api.cerebras.ai/v1', keyUrl: 'https://cloud.cerebras.ai',
    free: 'Very fast. Free daily limits. Can’t read photos.',
    prefer: [/gpt-oss-120b/, /qwen-3-235b/, /llama-4/, /llama-3\.3-70b/],
  },
  {
    id: 'custom', name: 'Another address', base: '', keyUrl: '',
    free: 'Any service or app on your own computer (like Ollama or LM Studio) that speaks the OpenAI chat format.',
    prefer: [],
  },
];
export const keyService = (s: AISettings = getAI()) => KEY_SERVICES.find((v) => v.id === s.otherService) ?? KEY_SERVICES[0];

/* Not chat models: speech, safety filters, embeddings, OCR, images. */
const NOT_CHAT = /(whisper|tts|speech|transcri|guard|safeguard|moderation|embed|ocr|image|imagen|playai|orpheus|rerank|voxtral|codestral|devstral|compound)/i;

function otherBase(s: AISettings, v = keyService(s)) {
  const b = v.id === 'custom' ? s.otherUrl.trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '') : v.base;
  if (!b) throw new AIError('key', 'Add the address of your AI service in the Kernel settings first.');
  return b;
}
function otherHeaders(v: KeyService, key: string, json = true): Record<string, string> {
  return {
    ...(json ? { 'content-type': 'application/json' } : {}),
    ...(key ? { authorization: `Bearer ${key}` } : {}),
    // OpenRouter shows which app made a request on the student's own activity page
    ...(v.id === 'openrouter' ? { 'X-Title': 'Edexcel IAL Arsenal', 'HTTP-Referer': location.origin } : {}),
  };
}

/** Lists the chat models a key can use, best first. Doubles as the "does this key work?" check. */
export async function listOtherModels(s: AISettings, key: string, signal?: AbortSignal): Promise<GeminiModel[]> {
  const v = keyService(s);
  try {
    const base = otherBase(s, v);
    if (v.id === 'openrouter') {
      // OpenRouter's model list is public, so check the key on its own endpoint first
      const k = await fetch(`${base}/key`, { headers: otherHeaders(v, key, false), signal });
      if (!k.ok) throw await otherError(k, v);
    }
    const res = await fetch(`${base}/models`, { headers: otherHeaders(v, key, false), signal });
    if (!res.ok) throw await otherError(res, v);
    type M = { id: string; name?: string; pricing?: { prompt?: string; completion?: string }; supported_parameters?: string[] };
    const j = (await res.json()) as { data?: M[] } | M[];
    let list = (Array.isArray(j) ? j : j.data ?? []).filter((m) => m && typeof m.id === 'string' && !NOT_CHAT.test(m.id));
    if (v.id === 'openrouter') {
      // only the free ones that can use tools: Kernel's site and lab tools are most of what it does
      list = list.filter((m) => (m.id.endsWith(':free') || m.id === 'openrouter/free') && (m.supported_parameters ?? []).includes('tools'));
    }
    const rank = (id: string) => { const i = v.prefer.findIndex((r) => r.test(id)); return i < 0 ? v.prefer.length : i; };
    return list
      .map((m, i) => ({ m, i }))
      .sort((a, b) => rank(a.m.id) - rank(b.m.id) || a.i - b.i)
      .map(({ m }) => ({ id: m.id, label: m.name || m.id }));
  } catch (e) {
    throw toAIError(e, signal);
  }
}

/** Told to a model that can't read images when a tool has opened a question for it. */
const CANT_SEE = 'The model you are running on can\'t read images, so you have only the words above, not the question as printed or its mark scheme. Help as far as the words allow, tell the student that plainly, and suggest choosing a model that reads photos in the Kernel settings.';

type ChatMsg = { role: string; content?: unknown; tool_calls?: object[]; tool_call_id?: string };

async function askOther(s: AISettings, o: AskOptions): Promise<string> {
  const v = keyService(s);
  const key = s.otherKeys[v.id] ?? '';
  if (v.id !== 'custom' && !key) throw new AIError('key', `Add your ${v.name} key in the Kernel settings first.`);
  const base = otherBase(s, v);
  const asTool = (t: ToolDef) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } });
  let tools = o.tools?.length && o.runTool ? o.tools.map(asTool) : undefined;

  const blobs = [...(await fetchImages(o.imageUrls ?? [], o.signal)), ...(o.image ? [o.image] : []), ...(o.images ?? [])];
  const content = async (text: string, pics: (Blob | string)[]) => {
    if (!pics.length) return text;
    const urls = await Promise.all(pics.map(async (b) => typeof b === 'string' ? b : `data:${b.type || 'image/jpeg'};base64,${await toBase64(b)}`));
    return [{ type: 'text', text }, ...urls.map((url) => ({ type: 'image_url', image_url: { url } }))];
  };
  const sys: ChatMsg[] = o.system ? [{ role: 'system', content: o.system }] : [];
  let first: ChatMsg[] = [...sys, { role: 'user', content: await content(o.prompt, blobs) }];

  const post = (model: string, messages: ChatMsg[], withTools = true) => fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: otherHeaders(v, key),
    body: JSON.stringify({ model, messages, stream: true, ...(withTools && tools ? { tools } : {}), ...(o.schema ? { response_format: { type: 'json_object' } } : {}) }),
    signal: o.signal,
  });

  /* The first request picks the model: the student's choice, else the remembered automatic pick. If that model is
     gone (404), busy (5xx) or out of free requests (429; limits are often per model), try the next on the list. A
     model that can't take photos, tools or a JSON reply (400) gets the request again without them. */
  const chosen = s.otherModels[v.id] || s.otherAuto[v.id] || '';
  let ranked: string[] | null = null;
  const tried: string[] = [];
  const fails: { model: string; status: number; err: AIError }[] = [];
  let model = '';
  let res: Response | null = null;
  let jsonAsked = !!o.schema;
  let picsSent = blobs.length > 0;
  for (let attempt = 0; attempt < 5; attempt++) {
    let m = attempt === 0 ? chosen : '';
    if (!m) {
      if (!ranked) {
        try { ranked = (await listOtherModels(s, key, o.signal)).map((x) => x.id); }
        catch (e) { if ((e as AIError).kind === 'key' || o.signal?.aborted) throw e; ranked = []; }
        if (!ranked.length && v.fallback) ranked = [v.fallback];
      }
      m = ranked.find((id) => !tried.includes(id)) ?? '';
      if (!m) break;
    }
    tried.push(m);
    res = await post(m, first);
    if (res.ok && res.body) { model = m; if (!s.otherModels[v.id] && m !== chosen) setAI({ otherAuto: { ...s.otherAuto, [v.id]: m } }); break; }
    const err = await otherError(res, v);
    if (res.status === 400) {
      const msg = err.message;
      let again = false;
      if (picsSent && /image|vision|multimodal|content.*(type|array)|image_url/i.test(msg)) {
        // this model can't see pictures: say so in the prompt, so the answer tells the student
        first = [...sys, { role: 'user', content: `${o.prompt}\n\n(The student attached ${blobs.length === 1 ? 'an image' : `${blobs.length} images`}, but the model you are running on can't read images, so you can't see ${blobs.length === 1 ? 'it' : 'them'}. Say so briefly, and suggest choosing a model or service that reads photos in the Kernel settings, or typing the question out.)` }];
        picsSent = false; again = true;
      } else if (tools && /tool|function/i.test(msg)) { tools = undefined; again = true; }
      else if (jsonAsked && /response_format|json/i.test(msg)) { jsonAsked = false; o = { ...o, schema: undefined }; again = true; }
      if (again) { tried.pop(); attempt--; continue; }
    }
    fails.push({ model: m, status: res.status, err });
    if (!(res.status === 404 || res.status === 429 || res.status >= 500)) break;
  }
  if (!model || !res) {
    if (!fails.length) throw new AIError('model', `Kernel couldn't find a chat model for your ${v.name} key. Pick one in the Kernel settings.`);
    if (fails.length === 1) throw fails[0].err;
    throw new AIError(fails[fails.length - 1].err.kind, `None of the ${v.name} models Kernel tried worked.\n${fails.map((f) => `• ${f.model}: ${f.err.message}`).join('\n')}`);
  }

  let shown = ''; // text from earlier rounds, so each round's stream continues it
  const show = (t: string) => o.onText?.(shown + t);
  const next = async (messages: ChatMsg[], withTools = true) => {
    const r = await post(model, messages, withTools);
    if (!r.ok || !r.body) throw await otherError(r, v);
    return readChat(r, show);
  };

  let history = first;
  let r = await readChat(res, show);
  const notes: string[] = [];
  let loaded: string[] = [], pictureRounds = 0;   // pictures the tools loaded
  let canSee = picsSent || !blobs.length;         // false once this model has refused a picture
  for (let round = 0; ; round++) {
    if (round === 0 && !r.calls.length && o.runTool && tools && CLAIMS.test(r.text)) {
      // it claimed an action without taking it: once, tell it so and let it actually call the tool
      history = [...history, { role: 'assistant', content: r.text }, { role: 'user', content: NUDGE }];
      show('');
      r = await next(history);
      continue;
    }
    if (!o.runTool || (!r.calls.length && (r.text.trim() || !notes.length))) return shown + r.text;
    if (!r.calls.length || round >= MAX_ROUNDS) {
      if (r.text) shown += r.text + '\n\n';
      const pics = canSee ? [...blobs, ...(await fetchImages(loaded, o.signal))] : [];
      return shown + (await next([...sys, { role: 'user', content: await content(wrapUp(o.prompt, notes, r.calls.length > 0), pics) }], false)).text;
    }
    const results: { c: ToolCall; out: ToolResult }[] = [];
    for (const c of r.calls) {
      let out: ToolResult;
      try { out = await o.runTool(c); } catch (e) { out = { text: `Error: ${(e as Error).message}` }; }
      results.push({ c, out });
      notes.push(toolNote(c.name, out.text));
      if (out.addTools?.length && tools) tools = [...tools, ...out.addTools.filter((d) => !tools!.some((x) => x.function.name === d.name)).map(asTool)];
    }
    if (r.text) shown += r.text + '\n\n';
    const images = results.flatMap(({ out }) => out.images ?? []);
    if (images.length && canSee) {
      // A tool put new images in front of Kernel (it opened a question): ask afresh with them attached and the tool
      // results spelled out, and carry on from there with the tools still on.
      pictureRounds++;
      loaded = [...loaded, ...images.filter((u) => !loaded.includes(u) && !o.imageUrls?.includes(u))];
      const more = pictureRounds < MAX_PICTURE_ROUNDS;
      const pics = [...blobs, ...(await fetchImages(loaded, o.signal))];
      history = [...sys, { role: 'user', content: await content(withPictures(o.prompt, notes, blobs.length, more), pics) }];
      const res2 = await post(model, history, more);
      if (res2.ok && res2.body) {
        r = await readChat(res2, show);
        if (!more) return shown + r.text;
        continue;
      }
      const err = await otherError(res2, v);
      if (res2.status !== 400 || blobs.length) throw err;
      // this model can't see pictures: the tools gave the question's words too, so it answers from those and says so
      canSee = false;
      history = [...sys, { role: 'user', content: `${o.prompt}\n\n---\n\nYou used your tools:\n${notes.slice(-12).join('\n')}\n\n${CANT_SEE}` }];
      r = await next(history);
      continue;
    }
    history = [
      ...history,
      { role: 'assistant', content: r.text || null, tool_calls: r.calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.input) } })) },
      ...results.map(({ c, out }) => ({ role: 'tool', tool_call_id: c.id, content: out.text })),
    ];
    r = await next(history);
  }
}

/** Reads a chat completion: streamed (server-sent events with `choices[0].delta`; tool calls arrive in pieces keyed
    by index) or a plain JSON reply. Reasoning text some models stream separately is not shown. */
async function readChat(res: Response, onText?: (s: string) => void): Promise<{ text: string; calls: ToolCall[] }> {
  let out = '';
  const parts: { id?: string; name?: string; args: string }[] = [];
  type TC = { index?: number; id?: string; function?: { name?: string; arguments?: unknown } };
  type Choice = { delta?: { content?: unknown; tool_calls?: TC[] }; message?: { content?: unknown; tool_calls?: TC[] } };
  const handle = (j: { choices?: Choice[]; error?: { message?: string } | string }) => {
    if (j.error) {
      const m = typeof j.error === 'string' ? j.error : j.error.message || 'The AI sent back an error.';
      throw new AIError(/quota|rate|limit|exhaust/i.test(m) ? 'limit' : 'other', m);
    }
    const ch = j.choices?.[0];
    const d = ch?.delta ?? ch?.message;
    if (!d) return;
    if (typeof d.content === 'string' && d.content) { out += d.content; onText?.(out); }
    (d.tool_calls ?? []).forEach((t, n) => {
      const i = t.index ?? n;
      const p = (parts[i] ??= { args: '' });
      if (t.id) p.id = t.id;
      if (t.function?.name) p.name = t.function.name;
      const a = t.function?.arguments;
      if (typeof a === 'string') p.args += a; else if (a && typeof a === 'object') p.args = JSON.stringify(a);
    });
  };
  if (!/event-stream/.test(res.headers.get('content-type') ?? '')) handle(await res.json());
  else {
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let buf = '';
    const line = (l: string) => {
      if (!l.startsWith('data:')) return; // comments like ": OPENROUTER PROCESSING" keep the line open
      const d = l.slice(5).trim();
      if (!d || d === '[DONE]') return;
      let j;
      try { j = JSON.parse(d); } catch { return; }
      handle(j);
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let k;
      while ((k = buf.indexOf('\n')) >= 0) { line(buf.slice(0, k).trim()); buf = buf.slice(k + 1); }
    }
    line(buf.trim());
  }
  // some models write their reasoning inline between think tags; the student only needs the answer
  const clean = out.replace(/<think>[\s\S]*?<\/think>\s*/g, '');
  if (clean !== out) { out = clean; onText?.(out); }
  const calls = parts.filter((p) => p?.name).map((p, n) => ({ id: p.id || `call_${n}`, name: p.name!, input: parseArgs(p.args) }));
  return { text: out, calls };
}

/** Voice typing on another key: the service's own speech-to-text where it has one (Groq runs Whisper). */
async function transcribeOther(s: AISettings, audio: Blob, signal?: AbortSignal): Promise<string> {
  const v = keyService(s);
  if (!v.speech) throw new AIError('model', `${v.name} can't turn recordings into text here. In the Kernel settings, set Voice typing to “On this device”.`);
  const form = new FormData();
  form.append('file', new File([audio], 'speech.wav', { type: audio.type || 'audio/wav' }));
  form.append('model', v.speech);
  form.append('prompt', 'Edexcel IAL Physics, Chemistry, Biology or Maths. Paper codes like WPH14, WCH12, WBI15, WMA11.');
  const res = await fetch(`${otherBase(s, v)}/audio/transcriptions`, { method: 'POST', headers: otherHeaders(v, s.otherKeys[v.id] ?? '', false), body: form, signal });
  if (!res.ok) throw await otherError(res, v);
  return String(((await res.json()) as { text?: string }).text ?? '').trim();
}

async function otherError(res: Response, v: KeyService): Promise<AIError> {
  let msg = '';
  try {
    const j = (await res.json()) as { error?: { message?: string } | string; message?: string; detail?: unknown };
    msg = typeof j.error === 'string' ? j.error : j.error?.message || j.message || (typeof j.detail === 'string' ? j.detail : '');
  } catch { /* not JSON */ }
  if (res.status === 401 || res.status === 403) return new AIError('key', `${v.name} didn't accept that key. Check you copied all of it, or make a new one.${msg ? ` (${msg})` : ''}`);
  if (res.status === 402) return new AIError('limit', `${v.name} says this account needs credit for that model${msg ? ` (${msg})` : ''}. Pick a free model in the Kernel settings.`);
  if (res.status === 429) return new AIError('limit', `This ${v.name} key has used its free requests for now${msg ? ` (${msg})` : ''}. Try again later, pick another model, or switch to Puter in the Kernel settings.`);
  if (res.status === 404) return new AIError('model', msg || `That ${v.name} model is no longer available.`);
  if (res.status >= 500) return new AIError('network', `${v.name} is busy or having trouble right now (${res.status}${msg ? `: ${msg}` : ''}). Try again in a minute.`);
  return new AIError('other', msg || `${v.name} returned an error (${res.status}).`);
}

/* ---------- images ---------- */

/** Shrinks a photo to at most `max` px on its long side (JPEG). Phone photos are 4000px+, which wastes the student's
    allowance and upload time without helping the model read it. Returns the original if the browser can't decode it. */
export async function prepareImage(file: Blob, max = 1600): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (k === 1 && file.size < 1.5e6) { bmp.close(); return file; }
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d');
    if (!g) { bmp.close(); return file; }
    g.fillStyle = '#fff'; // transparent PNGs would otherwise turn black in a JPEG
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    return await new Promise<Blob>((r) => c.toBlob((b) => r(b ?? file), 'image/jpeg', 0.85));
  } catch {
    return file;
  }
}

/** A picture as a data: URL, the form Puter turns a File into itself. */
export async function dataUrl(b: Blob): Promise<string> { return `data:${b.type || 'image/jpeg'};base64,${await toBase64(b)}`; }

/** Stacks images (URLs or blobs) one under another into a single JPEG (or PNG, which the clipboard needs), with a
    grey rule between them: Puter takes either one file or a list of URLs, so a photo or handwriting has to travel
    together with the question's crops as one picture. If one of them won't load, falls back to the last blob (the student's own image) alone. */
export async function stackImages(srcs: (string | Blob)[], W = 1100, type: 'image/jpeg' | 'image/png' = 'image/jpeg'): Promise<Blob> {
  const own = srcs.filter((x): x is Blob => typeof x !== 'string');
  const made: string[] = [];
  const load = (src: string) => new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = src;
  });
  try {
    const imgs = await Promise.all(srcs.map((x) => {
      if (typeof x === 'string') return load(x);
      const u = URL.createObjectURL(x); made.push(u); return load(u);
    }));
    const hs = imgs.map((i) => Math.round(i.naturalHeight * (W / i.naturalWidth)));
    const c = document.createElement('canvas');
    c.width = W; c.height = hs.reduce((a, b) => a + b + 24, 0);
    const g = c.getContext('2d');
    if (!g) throw new Error('no canvas');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    let y = 0;
    imgs.forEach((im, k) => { g.drawImage(im, 0, y, W, hs[k]); y += hs[k] + 24; if (k < imgs.length - 1) { g.fillStyle = '#999'; g.fillRect(0, y - 13, W, 2); } });
    return await new Promise<Blob>((r, rej) => c.toBlob((b) => (b ? r(b) : rej(new Error('no blob'))), type, 0.85));
  } catch {
    if (own.length) return own[own.length - 1];
    throw new AIError('network', "Couldn't load the question's images. Check your connection and try again.");
  } finally {
    made.forEach((u) => URL.revokeObjectURL(u));
  }
}

function toBase64(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(new AIError('other', "Couldn't read that image."));
    r.readAsDataURL(b);
  });
}

/* ---------- errors ---------- */

function errText(e: unknown): string {
  if (typeof e === 'string') return e;
  const o = e as { message?: unknown; msg?: unknown; error?: unknown; code?: unknown } | null;
  if (!o) return '';
  const inner = o.error && typeof o.error === 'object' ? errText(o.error) : typeof o.error === 'string' ? o.error : '';
  return [o.message, o.msg, inner, o.code].filter((x) => typeof x === 'string' && x).join(' · ');
}

function toAIError(e: unknown, signal?: AbortSignal): AIError {
  if (e instanceof AIError) return e;
  if (signal?.aborted || (e as { name?: string })?.name === 'AbortError') return new AIError('aborted', 'Stopped.');
  if (e instanceof TypeError) return new AIError('network', "Couldn't reach the AI. Check your connection and try again.");
  const t = errText(e);
  if (/rate.?limit|quota|insufficient|funds|credit|usage.?limit|exceeded/i.test(t))
    return new AIError('limit', "You've used your free Puter allowance for now. Try again later, or add your own Gemini key in the Kernel settings.");
  if (/sign.?in|auth|token|unauthori[sz]ed/i.test(t)) return new AIError('signin', 'Your Puter sign-in has expired. Sign in again in the Kernel settings.');
  return new AIError('other', t || 'Something went wrong talking to the AI.');
}
