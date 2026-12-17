// Enable the historical, isolated sandbox only by explicit opt-in. Never enable on main or integration previews.
/** @param {Record<string, string | undefined> | undefined} env */
export function sandboxBuildEnabled(env) {
  if (env?.PUBLIC_CONTRIBUTION_SANDBOX !== 'true') return false;
  // CI may validate an isolated build, but normal CI remains fail-closed.
  if (!env.PUBLIC_SANDBOX_ORIGIN || !env.PUBLIC_SANDBOX_ENDPOINT || !env.PUBLIC_SANDBOX_TURNSTILE_SITE_KEY) return false;
  if (env.CF_PAGES === '1') return env.CF_PAGES_BRANCH === 'issue-8/contributions-only';
  if (env.VERCEL === '1' || env.CI === 'true') return false;
  return true; // local, explicit opt-in for isolated testing; the runtime origin is still required
}
