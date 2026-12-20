/* Where the form sends a suggestion when the student has no GitHub account (gateway/README.md). Both values are public.
   Empty means there's no gateway, and the form only offers GitHub. The PUBLIC_ variables are for trying a local one.
   Plain JavaScript because astro.config.mjs reads it too, for the content security policy. */
const env = import.meta.env ?? process.env;

export const GATEWAY = {
  url: env.PUBLIC_GATEWAY_URL || 'https://arsenal-gateway.thecodeheist.workers.dev',
  siteKey: env.PUBLIC_GATEWAY_SITE_KEY || '0x4AAAAAAG0o4KHQX6gcXRV0',   // Turnstile's "are you a person" check
};
