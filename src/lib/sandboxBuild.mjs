// Enable the historical, isolated sandbox only by explicit opt-in. Never enable on main or integration previews.
/** @param {Record<string, string | undefined> | undefined} env */
export function sandboxBuildEnabled(env) {
  if (env?.PUBLIC_CONTRIBUTION_SANDBOX !== 'true') return false;
  // Isolated build opt-in only; CI and production hosting remain disabled.
  if (!/^https:\/\/[^\s/?#]+$/.test(env.PUBLIC_SANDBOX_ORIGIN||'') || !/^https:\/\/[^\s/?#]+$/.test(env.PUBLIC_SANDBOX_ENDPOINT||'') || !/^[A-Za-z0-9_-]{8,128}$/.test(env.PUBLIC_SANDBOX_TURNSTILE_SITE_KEY||'')) return false;
  if (env.CF_PAGES === '1') return env.CF_PAGES_BRANCH === 'issue-8/contributions-only';
  if (env.VERCEL === '1' || env.CI === 'true') return false;
  return true; // local, explicit opt-in for isolated testing; the runtime origin is still required
}
