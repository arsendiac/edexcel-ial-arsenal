// Enable the historical, isolated sandbox only by explicit opt-in. Never enable on main or integration previews.
/** @param {Record<string, string | undefined> | undefined} env */
export function sandboxBuildEnabled(env) {
  if (env?.PUBLIC_CONTRIBUTION_SANDBOX !== 'true') return false;
  if (env.CF_PAGES === '1') return env.CF_PAGES_BRANCH === 'issue-8/contributions-only';
  if (env.VERCEL === '1' || env.CI === 'true') return false;
  return true; // local, explicit opt-in for isolated testing; the runtime origin is still required
}
