/* Sends a suggestion without a GitHub account, through the gateway. Only loaded when a form is opened and a gateway is
   set, so nobody else downloads it. What it sends and gets back: gateway/README.md, "What the form sends". */
import { GATEWAY } from './gatewayConfig.mjs';
import type { ContributionKind } from './contribute.ts';
import type { RecallQuestion } from './suggestionDraft.ts';

interface Turnstile {
  render(box: HTMLElement, options: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
}
declare global { interface Window { turnstile?: Turnstile } }

const NO_CHECK = "We couldn't check that you're a person. An ad blocker can cause this. Try again, or post it on GitHub.";

/** Is it worth offering "Send"? Any trouble, or a site the gateway doesn't know, is a no. */
export async function gatewayOpen(): Promise<boolean> {
  try {
    const response = await fetch(GATEWAY.url + '/status', { signal: AbortSignal.timeout(6000), credentials: 'omit' });
    return (await response.json()).open === true;
  } catch { return false; }
}

let script: Promise<Turnstile> | undefined;
function loadTurnstile(): Promise<Turnstile> {
  return script ??= new Promise<Turnstile>((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    tag.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new Error(NO_CHECK));
    tag.onerror = () => { tag.remove(); reject(new Error(NO_CHECK)); };
    document.head.append(tag);
  }).catch((error) => { script = undefined; throw error; });
}

/** The person check. It usually passes without showing anything, and only then is there a box to tick. Each token works
 *  once, so token() gives the current one away and starts on the next. `onAsk` hears when there's a box to tick. */
export function personCheck(box: HTMLElement, onAsk: () => void) {
  let id: string | undefined, gone = false, used = false, asks = false;
  let settle: { resolve(token: string): void; reject(error: Error): void };
  let next: Promise<string>;
  const renew = () => {
    next = new Promise((resolve, reject) => { settle = { resolve, reject }; });
    next.catch(() => {});   // reported when someone asks for the token
  };
  renew();
  const start = () => loadTurnstile().then((turnstile) => {
    if (gone) return;
    id = turnstile.render(box, {
      sitekey: GATEWAY.siteKey, action: 'suggest', appearance: 'interaction-only', size: 'flexible', 'response-field': false,
      theme: getComputedStyle(box).colorScheme.includes('dark') ? 'dark' : 'light',
      'before-interactive-callback': () => { asks = true; onAsk(); },
      'after-interactive-callback': () => { asks = false; },
      callback: (token: string) => settle.resolve(token),
      'expired-callback': () => { renew(); if (id !== undefined) turnstile.reset(id); },
      'error-callback': () => { settle.reject(new Error(NO_CHECK)); return true; },
      'unsupported-callback': () => settle.reject(new Error(NO_CHECK)),
    });
  }).catch(() => settle.reject(new Error(NO_CHECK)));
  void start();
  return {
    get asks() { return asks; },
    token(): Promise<string> {
      if (used) {
        renew();
        if (id !== undefined && window.turnstile) window.turnstile.reset(id); else void start();
      }
      used = true;
      return next;
    },
    remove() {
      gone = true;
      settle.reject(new Error(NO_CHECK));
      if (id !== undefined) window.turnstile?.remove(id);
      box.replaceChildren();
    },
  };
}

export interface Outgoing { kind: ContributionKind; receipt: string; fields: Record<string, string>; questions: RecallQuestion[] }
export type Sent = { ok: true } | { ok: false; message: string; again: boolean };

export async function sendSuggestion(suggestion: Outgoing, token: string): Promise<Sent> {
  try {
    const response = await fetch(GATEWAY.url + '/submit', {
      method: 'POST', credentials: 'omit', signal: AbortSignal.timeout(45_000),
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...suggestion, token }),
    });
    const reply = await response.json();
    if (reply.ok === true) return { ok: true };
    if (typeof reply.message === 'string') return { ok: false, message: reply.message, again: reply.again === true };
  } catch { /* the connection dropped, so it may or may not have arrived */ }
  return { ok: false, again: true, message: "We couldn't tell if it arrived. Check your connection, then press Send again: it won't be sent twice." };
}
