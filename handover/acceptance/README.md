# Issue #8 — approved acceptance updates, 2026-12-15

User approved all four updates after discussion. Patch Mode: ChatGPT authored, Codex executes. All four patches in this folder are the complete handover; do not apply prior copies separately.

## Branch matrix (exact original HEADs, clean worktrees)

| Variant | Fork branch | Original HEAD | Patches in order |
| --- | --- | --- | --- |
| A | issue-8/contributions-only | 337a19903c0730959a464e8198af6661233f40d2 | 01-guide |
| B | issue-8/ui-refinements | 4091ac9cc380d804bd15f1b05be740c9be285e41 | 01-guide, 02-icon |
| B2 | issue-8/mpa-motion-experiment | d7260a2f691efd4ad39073fc041209a1e69a4c36 | 01-guide, 02-icon, 04-phone-motion |
| C | issue-8/spa-experiment | d4c14edfd0c0b65bbedaadbd817465c4341cc3d5 | 01-guide, 02-icon, 03-spa-content-only |

All four HEADs verified before packaging. Origin must be arsendiac/edexcel-ial-arsenal. Keep existing separate worktrees. No merge, rebase, reset, overwriting or cross-contamination. If state differs, inspect and stop affected branch rather than blindly apply. Do not modify issue-8/native-correction.

01: retain five visible contribution cards, fold the explanatory sections using native details/summary; preserve guide content and short public-submission notice. 02: circled question mark replaces pencil on shared paper header, retains href, data attributes, title, accessible label, desktop text, touch target. 04: B2 only, disables cross-document view transitions at <=760px and in flat phone surface, removes phone flat-shell entry fades. No promise of a persistent DOM under full reloads. Desktop and other branches unchanged.

03: C-only isolated static lab. Removes Astro ClientRouter and snapshot animations from SpaLabShell, uses a narrowly allowlisted same-origin content-only navigation module for the five existing lab routes. Existing main element remains, its children swap only after valid static response is ready. Header, nav, settings, Kernel, body/root and theme never swap during successful lab navigation. Main creates a lower stacking context; existing Kernel and navigation z-index retained. On phone the existing full-screen chat may intentionally cover launcher/navbar when opened; this is not navigation flicker. Real website, simulation and paper links remain full navigations. No new search UI, no routing of interactive islands, no script execution from fetched pages, no new dependencies or CSP exceptions. Direct loads and no-JS fallback remain static. Browser history, scroll restoration, cancellation and stale response guard included. On fetch/markup failure, fall back to full document navigation. No routing animations in lab navigation until manual acceptance. Theme switch animations are separate.

## Execute

Read AGENTS.md and this file. Retrieve pinned patch files via git show into ignored handover directory. For each variant, verify remote and local HEAD/status, git apply --check before each appropriate patch, apply, git diff --check. A: run correction and suggestion draft regression suites (70 assertions). C: run node scripts/test-spa-lab-navigation.mjs (26 route checks plus synthetic JSDOM checks of real router identity, delayed response, rapid clicks, cancellation, active tab, history and scroll). Full pnpm run build on each variant, preserve all checks. Do not bypass security or accessibility. If any new compiler, test or browser error, stop that variant and report logs; continue independent branches. No code rewrites or subagents. If required tests/build pass, commit/push only respective fork branch once; verify Cloudflare preview if accessible. Reuse existing dependencies. No Worker changes, live authentication or submissions, upstream PR, production deployment, registry edits.

## Browser checks (if reliable, otherwise list as pending)
All: five guide cards visible, four closed sections, keyboard/touch toggles, expanded content, 320/390/1440 and themes. B/B2/C: icon opens the same contextual correction dialog; no real issue creation.
B2: compare phone navigation with B, fast subject switching and browser history; no whole-shell fade; real Safari visual acceptance remains user task.
C: all five routes, hold references to header/nav/main/Kernel launcher/settings and assert identity across repeated clicks and back/forward; slow/throttled fetch retains old page, rapid clicks only latest wins, correct title and active tab, restored scroll. Check at each rendered frame that closed-chat Kernel and bottom nav remain visible, same bounding boxes within stable viewport, and elementFromPoint at launcher centre resolves to Kernel or its descendant; content never covers them. Check settings and open chat input survive route changes (no AI service calls). Theme state, reduced motion, mobile safe area, keyboard focus, direct reload, normal full-navigation exit and no CSP errors. Leave actual iOS testing for user. No claim of zero flicker without visual evidence. On failure do not replace the router independently.

## Authoring evidence and limits
Prior guide/icon and phone-motion patches matched exact original source anchors, no added trailing whitespace. C: 11 exact source replacements, 26 pure route cases executed, layout invariants checked; JSDOM integration tests authored but not executed here. Actual git apply, compiler, browser and real device checks pending. The lab remains a static five-route experiment, not upstream architecture change. Keep B2 and C isolated. Production backend or routing exception remains owner-only. Return commits, deployment status, actual test results and limitations.
