// @ts-check
import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';

// Config runs in Node, but the site type-check does not include Node ambient types.
const runtime = /** @type {typeof globalThis & { process?: { env?: { PUBLIC_CONTRIBUTION_SANDBOX?: string; CF_PAGES?: string; CF_PAGES_BRANCH?: string } } }} */ (globalThis);
const env = runtime.process?.env;
// Hosted opt-in is restricted to the dedicated sandbox branch. Local opt-in stays explicit.
const sandboxEnabled = env?.CF_PAGES === '1'
  ? env.CF_PAGES_BRANCH === 'issue-8/contributions-only' && env.PUBLIC_CONTRIBUTION_SANDBOX !== 'false'
  : env?.PUBLIC_CONTRIBUTION_SANDBOX === 'true';

// Static site: every page is pre-rendered at build time into dist/.
// Standalone simulations in public/ are copied as-is.
export default defineConfig({
  site: 'https://ial-arsenal.thecodeheist.is-a.dev',
  integrations: [svelte()],
  // Use one decision for client code and CSP, including on the hosted test branch.
  vite: { define: { 'import.meta.env.PUBLIC_CONTRIBUTION_SANDBOX': JSON.stringify(sandboxEnabled ? 'true' : 'false') } },
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  /* Content Security Policy, written into each page as a <meta> tag. Its job is to stop a script that slipped into
     a page (say through an AI reply) from running: only our own files, the inline scripts Astro hashes at build
     time, and the few hosts the tools load code from may run. Everything else (images, frames, fetches) stays open
     to https, because community resources embed arbitrary sites and the AI providers call their own APIs.
     The headers a <meta> tag can't carry (frame-ancestors and friends) are in vercel.json. */
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        "base-uri 'self'",
        "object-src 'none'",
        "form-action 'self'",
        'img-src * data: blob:',
        'media-src * data: blob:',
        'font-src * data:',
        'connect-src * data: blob:',
        'frame-src https:',
        "worker-src 'self' blob:",
        "manifest-src 'self'",
      ],
      scriptDirective: {
        resources: [
          "'self'",
          // wasm: on-device voice typing runs Whisper in WebAssembly
          "'wasm-unsafe-eval'",
          'https://js.puter.com', // Kernel's default AI provider (ai.ts)
          'https://www.geogebra.org', 'https://cdn.geogebra.org', // the Graph lab (geogebra.ts)
          'https://cdn.jsdelivr.net', // transformers.js for on-device voice typing (voice.ts)
          // Only the explicitly enabled sandbox build loads Turnstile.
          ...(sandboxEnabled ? ['https://challenges.cloudflare.com'] : []),
          // the two inline handlers: the font stylesheet's load swap (layouts) and the paper page's "Browse papers"
          { resource: "'unsafe-hashes'", kind: 'attribute' },
        ],
        hashes: [
          { hash: 'sha256-MhtPZXr7+LpJUY5qtMutB+qWfQtMaPccfe7QXtCcEYc=', kind: 'attribute' },
          { hash: 'sha256-tPXpnxBwAV944l+Z4/Z/WuFSRr8tWfy+ntO7Fv+fDRw=', kind: 'attribute' },
        ],
      },
      // Styles can't run code, and KaTeX, GeoGebra and Puter all write inline styles, so they stay open.
      styleDirective: { resources: ["'self'", "'unsafe-inline'", 'https:'] },
    },
  },
  // Past papers moved from /<subject>/papers/ to their own section, /papers/<subject>/; keep old links working.
  redirects: {
    '/[subject]/papers': '/papers/[subject]',
    '/[subject]/papers/[paper]': '/papers/[subject]/[paper]',
    '/[subject]/topics': '/papers/[subject]/topics',
    '/[subject]/topics/[topic]': '/papers/[subject]/topics/[topic]',
  },
});
