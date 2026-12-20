/* Everything the gateway does on GitHub, as the owner's GitHub App. Tokens are asked for with only the repos and the
   permission a job needs, so the code that faces the internet can never touch the public repo. */
import type { Env } from './env.ts';
import type { Outcome } from './ledger.ts';

const API = 'https://api.github.com';
const TIMEOUT = 10_000;

/** GitHub said no, so nothing was written. Any other failure might have happened after the write. */
export class Refused extends Error {}

export interface Issue { number: number; title: string; body: string | null; labels: { name: string }[] }

const base64url = (data: Uint8Array | string) =>
  btoa(typeof data === 'string' ? data : String.fromCharCode(...data)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** GitHub's key files are PKCS#1, and Web Crypto only reads PKCS#8, which is the same key inside a short wrapper. */
function toPkcs8(pem: string): Uint8Array {
  const key = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s+/g, '')), (c) => c.charCodeAt(0));
  if (!pem.includes('BEGIN RSA PRIVATE KEY')) return key;
  const wrap = (tag: number, body: number[]) => [tag, 0x82, body.length >> 8, body.length & 255, ...body];
  const rsa = [0x02, 0x01, 0x00, 0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  return Uint8Array.from(wrap(0x30, [...rsa, ...wrap(0x04, [...key])]));
}

async function appToken(env: Env) {
  const now = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey('pkcs8', toPkcs8(env.GITHUB_PRIVATE_KEY!), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const text = `${base64url('{"alg":"RS256","typ":"JWT"}')}.${base64url(JSON.stringify({ iat: now - 60, exp: now + 480, iss: env.GITHUB_APP_ID }))}`;
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(text));
  return `${text}.${base64url(new Uint8Array(signature))}`;
}

async function call<T>(token: string, method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(API + path, {
    method,
    redirect: 'manual',   // a moved repo should fail here, not be followed
    signal: AbortSignal.timeout(TIMEOUT),
    headers: {
      accept: 'application/vnd.github+json', authorization: `Bearer ${token}`,
      'user-agent': 'arsenal-gateway', 'x-github-api-version': '2022-11-28',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.ok) return response.json<T>();
  await response.body?.cancel();
  if (response.status === 401) tokens.clear();   // the App was paused or its key changed: ask again next time
  const message = `GitHub ${response.status} for ${method} ${path.split('?')[0]}`;
  throw response.status < 500 ? new Refused(message) : new Error(message);
}

// An installation token lasts an hour. Kept in memory while this copy of the Worker lives, never stored.
const tokens = new Map<string, { token: string; until: number }>();

/** GitHub as the App, allowed to do no more than write issues in the repos named. */
export async function github(env: Env, repos: string[]) {
  const id = repos.join(' ');
  let saved = tokens.get(id);
  if (!saved || saved.until < Date.now()) {
    const made = await call<{ token: string; expires_at: string }>(await appToken(env), 'POST',
      `/app/installations/${env.GITHUB_INSTALLATION_ID}/access_tokens`,
      { repositories: repos.map((r) => r.split('/')[1]), permissions: { issues: 'write' } });
    saved = { token: made.token, until: Date.parse(made.expires_at) - 5 * 60_000 };
    tokens.set(id, saved);
  }
  const { token } = saved;
  return {
    create: (repo: string, issue: { title: string; body: string; labels?: string[] }) => call<Issue>(token, 'POST', `/repos/${repo}/issues`, issue),
    labelled: (repo: string, label: string) => call<Issue[]>(token, 'GET', `/repos/${repo}/issues?state=open&labels=${label}&sort=created&direction=asc&per_page=5`),
    update: (repo: string, number: number, change: object) => call<Issue>(token, 'PATCH', `/repos/${repo}/issues/${number}`, change),
    comment: (repo: string, number: number, body: string) => call(token, 'POST', `/repos/${repo}/issues/${number}/comments`, { body }),
    /** Looks for a post by the receipt line inside it. Only used after a try that may or may not have got through. */
    find: async (repo: string, receiptLine: string) =>
      (await call<Issue[]>(token, 'GET', `/repos/${repo}/issues?state=all&per_page=30`)).find((i) => i.body?.includes(receiptLine)),
  };
}

/** Posts once, whatever happened before. `look` means an earlier try may have got through, so check for it first. The
 *  outcome is "failed" only when it's certain nothing was written; that's what makes trying again safe. */
export async function postOnce(env: Env, repo: string, post: { title: string; body: string; labels?: string[] }, receiptLine: string, look: boolean):
  Promise<{ outcome: Outcome; number?: number }> {
  let certain = !look;
  try {
    const client = await github(env, [repo]);
    if (look) {
      const found = await client.find(repo, receiptLine);
      if (found) return { outcome: 'sent', number: found.number };
      certain = true;
    }
    try {
      return { outcome: 'sent', number: (await client.create(repo, post)).number };
    } catch (error) {
      certain = error instanceof Refused;
      throw error;
    }
  } catch (error) {
    console.error('post failed', repo, error instanceof Error ? error.message : error);
    return { outcome: certain ? 'failed' : 'unsure' };
  }
}
