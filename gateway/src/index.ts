/* The suggestion gateway: lets a student send a suggestion from the site without a GitHub account. It checks the
   suggestion, checks a person is sending it, and posts it to a private queue that the maintainers read. It can't change
   the site, and it can't reach the public repo while handling a student's request. Why it exists and what it may keep:
   docs/decisions.md, "Issue #8 — the suggestion gateway".

     GET  /status   {"open": true|false}, so the form knows whether to offer "Send" or GitHub
     POST /submit   {kind, receipt, token, fields, questions?} → {"ok": true} or {"ok": false, code, message, again}

   `receipt` is a random UUID the form makes once per suggestion and reuses when it tries again. `again` says whether
   trying again could help. Whatever goes wrong, the form can still offer GitHub. */
import { isOpen, ledger, type Env } from './env.ts';
import { postOnce } from './github.ts';
import { publishLabelled } from './publish.ts';
import { Invalid, readSuggestion, receiptLine, writePost, type Suggestion } from './suggestion.ts';
export { Ledger } from './ledger.ts';

// Ten full recall questions in a script that takes three bytes a letter still fit.
const MAX_BYTES = 64 * 1024;
const ACTION = 'suggest';

const REPLIES = {
  closed: [503, false, "Sending from the site is switched off right now. You can still post it on GitHub."],
  busy: [409, true, "This one is already being sent. Wait a minute, then press Send again to check."],
  different: [409, false, "Your answers changed after you first pressed Send. Reload the page and send it again."],
  robot: [403, true, "We couldn't check that you're a person. Try again."],
  'person-limit': [429, false, "That's the most we can take from one connection today. Try again tomorrow, or post it on GitHub."],
  'total-limit': [429, false, "We've had as many suggestions as we can take today. Try again tomorrow, or post it on GitHub."],
  failed: [503, true, "It didn't send. Try again, or post it on GitHub."],
  unsure: [503, true, "We couldn't tell if it arrived. Press Send again to check: it won't be sent twice."],
} as const;
type Problem = keyof typeof REPLIES;

async function readBody(request: Request): Promise<unknown> {
  const tooBig = new Invalid('That is too long to send. Shorten it a little.');
  if (Number(request.headers.get('content-length')) > MAX_BYTES) throw tooBig;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) throw tooBig;
    chunks.push(chunk);
  }
  try { return JSON.parse(await new Blob(chunks).text()); } catch { throw new Invalid("The form didn't send properly. Reload the page and try again."); }
}

/** Asks Cloudflare whether the form's "are you a person" check was passed, on our site, for this form. A token works once. */
async function isPerson(env: Env, token: string, hostname: string): Promise<boolean> {
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', signal: AbortSignal.timeout(8000), headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token }),
  });
  const result = await response.json<{ success?: boolean; hostname?: string; action?: string; 'error-codes'?: string[] }>();
  // Our own mistake in the settings, not the student's: make it show up in the logs.
  if (result['error-codes']?.some((code) => code.endsWith('-input-secret'))) throw new Error('Turnstile refused TURNSTILE_SECRET');
  return result.success === true && result.hostname === hostname && result.action === ACTION;
}

async function hash(env: Env, ...parts: string[]): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(env.HASH_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(JSON.stringify(parts))))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** One connection. An IPv6 home gets billions of addresses, all sharing the first four groups, so only those count. */
function connection(ip: string): string {
  if (!ip.includes(':') || ip.includes('.')) return ip.split(':').at(-1)!;
  const [head, tail] = ip.toLowerCase().split('::');
  const start = head ? head.split(':') : [], end = tail ? tail.split(':') : [];
  const groups = tail === undefined ? start : [...start, ...Array(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end];
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':');
}

async function submit(env: Env, suggestion: Suggestion, ip: string, hostname: string): Promise<'sent' | Problem> {
  const post = writePost(suggestion);   // before anything is spent on it
  try {
    if (!await isPerson(env, suggestion.token, hostname)) return 'robot';
  } catch (error) {
    console.error('person check failed', error instanceof Error ? error.message : error);
    return 'failed';
  }

  const { receipt } = suggestion, book = ledger(env);
  const today = new Date().toISOString().slice(0, 10);
  // The digest leaves out the receipt line, so the same words sent twice are recognised.
  const digest = await hash(env, 'suggestion', post.title, post.body.replace(receiptLine(receipt), ''));
  const claim = await book.claim(receipt, digest, await hash(env, 'person', today, connection(ip)), Number(env.PERSON_DAY_LIMIT), Number(env.TOTAL_DAY_LIMIT));
  if (claim !== 'write' && claim !== 'look') return claim;

  const { outcome } = await postOnce(env, env.QUEUE_REPO, post, receiptLine(receipt), claim === 'look');
  await book.finish(receipt, outcome);
  return outcome;
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url), origin = request.headers.get('origin') ?? '';
    const allowed = env.ORIGINS.split(/\s+/).includes(origin);
    const headers: Record<string, string> = { 'cache-control': 'no-store', vary: 'Origin', 'x-content-type-options': 'nosniff' };
    if (allowed) headers['access-control-allow-origin'] = origin;
    const reply = (data: object, status = 200) => Response.json(data, { status, headers });
    const problem = (code: Problem) => {
      const [status, again, message] = REPLIES[code];
      return reply({ ok: false, code, message, again }, status);
    };

    if (url.pathname === '/status' && request.method === 'GET') return reply({ open: isOpen(env) });
    if (url.pathname !== '/submit') return reply({ ok: false, code: 'not-found' }, 404);
    if (!allowed) return reply({ ok: false, code: 'origin' }, 403);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...headers, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' } });
    }
    if (request.method !== 'POST') return reply({ ok: false, code: 'method' }, 405);
    if (!isOpen(env)) return problem('closed');
    const ip = request.headers.get('cf-connecting-ip');   // set by Cloudflare itself, so it can't be faked
    if (!ip) return problem('failed');

    try {
      const result = await submit(env, readSuggestion(await readBody(request)), ip, new URL(origin).hostname);
      return result === 'sent' ? reply({ ok: true }) : problem(result);
    } catch (error) {
      if (error instanceof Invalid) return reply({ ok: false, code: 'invalid', message: error.message, again: false }, 400);
      // Never the suggestion itself: only what broke.
      console.error('submit failed', error instanceof Error ? error.message : error);
      return problem('unsure');
    }
  },

  async scheduled(_event, env) {
    await ledger(env).sweep();   // even while closed: the promise to forget doesn't depend on the switch
    if (isOpen(env)) await publishLabelled(env);
  },
} satisfies ExportedHandler<Env>;
