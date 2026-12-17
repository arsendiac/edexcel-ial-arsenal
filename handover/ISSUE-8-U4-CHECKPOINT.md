# U4 — gateway client integration checkpoint (2026-12-17)

Baseline U3: `dfe5a85390ede372a889797b53d42d06a84adc08`; original contribution branch:
`e352d56b8842c953e17a8133de9a29cd0a2a51f8`. Work only on `issue-8/upstream-integration`.
U0–U3 are accepted code milestones, with real issue-to-PR and resource viewer acceptance still pending.

## U4 scope
- Port the tested sandbox client, UI and tests from the old contribution branch. No new transport, no public
  App installation, no changes to the private Worker repository, secrets, receipts, issue fixtures or registry.
- Strict explicit build flag plus exact historical sandbox origin. The integration preview remains draft-only,
  even if the build flag is accidentally set. No change to the ordinary script CSP or public GitHub path.
- Integrate with upstream onPage abort cleanup, invalidate stale Turnstile callbacks and keep a receipt if a
  request has started. No auto resend. Preserve separate verify/send steps and original layout/palettes.
- Local checks: existing 57 sandbox client and diagnostic assertions, 38 Turnstile loader checks, 16 build/origin
  gates. Full CI must still validate the exact candidate with the normal build and two lifecycle fixture modes
  (default preview and mocked private sandbox). The enabled mode uses no live endpoints.
- Worker read-only check: active version `ea76a0ae-649b-4589-9ef6-1eca2456d375` at 100%; both active version
  flags false, public and preview subdomains disabled. Latest script settings report true, NOT the active
  rollback version. Do not redeploy latest settings. Preserve compatibility date 2026-12-14 and fetch_redirect_error
  when reproducing the previously accepted runtime; no Worker changes in U4.

## Resume at U5
Read AGENTS.md, docs/STATUS.md, docs/decisions.md, this checkpoint and U3 test results. Verify branch HEAD
and successful CI / matching Cloudflare preview. Use isolated fixtures, never real registry edits/issues:
- Full regression of upstream Classic and Beta, context links, dialog navigation and responsive sizing,
  including fast click during a soft-nav transition (observed during U2).
- Real-browser synthetic approved PDF and Drive resource previews; no arbitrary unreviewed content.
- Worker same-receipt server recovery, rejection, duplicate/rate limits and isolated App-created issue-to-PR
  flow; safe mocks first. Real private delivery requires separate approval and exact origin/hostname/Worker
  configuration. Do not use existing five private fixtures as real registry changes.
- U6: Ubuntu and iPhone acceptance after U5, then U7: review final diff and draft upstream PR with AI disclosure.
- Keep both main branches and old contribution branch unchanged. Do not enable public intake, change hosting,
  install App, create real issues, merge or release without explicit authorization. Owner approval required
  before introducing backend service upstream. Existing upstream issue #8 remains open.
