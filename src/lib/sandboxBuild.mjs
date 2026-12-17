// Shared fail-closed configuration for build and runtime.
export const productionOrigin = origin => ['https://ial-arsenal.thecodeheist.is-a.dev','https://edexcel-ial-arsenal.vercel.app'].includes(origin);
const validHttps = value => { try { const u=new URL(value); return u.protocol==='https:'&&u.username===''&&u.password===''&&!u.search&&!u.hash; } catch { return false; } };
/** @param {Record<string, string | undefined>} env */
export function sandboxConfiguration(env={}) {
  const origin=env.PUBLIC_SANDBOX_ORIGIN||'';
  const endpoint=env.PUBLIC_SANDBOX_ENDPOINT||'';
  const siteKey=env.PUBLIC_SANDBOX_TURNSTILE_SITE_KEY||'';
  let parsedOrigin,parsedEndpoint;
  if(!validHttps(origin)||!validHttps(endpoint)||!/^[A-Za-z0-9_-]{8,128}$/.test(siteKey))return null;
  try {parsedOrigin=new URL(origin);parsedEndpoint=new URL(endpoint);}catch{return null;}
  if(origin!==parsedOrigin.origin||endpoint!==parsedEndpoint.origin||origin===endpoint||productionOrigin(origin)||productionOrigin(endpoint))return null;
  return {origin,endpoint,siteKey};
}

/** @param {Record<string, string | undefined> | undefined} env */
export function sandboxBuildEnabled(env) {
  if (env?.PUBLIC_CONTRIBUTION_SANDBOX !== 'true' || !sandboxConfiguration(env)) return false;
  // Hosted builds stay disabled pending explicit maintainer approval.
  if (env.VERCEL === '1' || env.CI === 'true' || env.CF_PAGES === '1') return false;
  return true;
}
