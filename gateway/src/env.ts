import type { Ledger } from './ledger.ts';

/** What wrangler.jsonc and Cloudflare's dashboard give the Worker. The last three are secrets: they're typed straight
 *  into Cloudflare and never appear in the repo. */
export interface Env {
  GATEWAY_ENABLED?: string;
  ORIGINS: string;
  QUEUE_REPO: string;
  PUBLIC_REPO: string;
  GITHUB_APP_ID: string;
  GITHUB_INSTALLATION_ID: string;
  PERSON_DAY_LIMIT: string;
  TOTAL_DAY_LIMIT: string;
  LEDGER: DurableObjectNamespace<Ledger>;
  GITHUB_PRIVATE_KEY?: string;
  TURNSTILE_SECRET?: string;
  HASH_SECRET?: string;
}

/** The switch and every secret. Anything missing means closed, never half-open. */
export const isOpen = (env: Env) =>
  env.GATEWAY_ENABLED === 'true' && !!env.GITHUB_PRIVATE_KEY && !!env.TURNSTILE_SECRET && (env.HASH_SECRET?.length ?? 0) >= 32;

/** There is one ledger for the whole gateway, so two requests can't both think they're first. */
export const ledger = (env: Env) => env.LEDGER.get(env.LEDGER.idFromName('suggestions'));
