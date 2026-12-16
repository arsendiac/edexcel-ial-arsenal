# Issue #8 — moderation integration checkpoint (2026-12-16)

## Previously accepted, unchanged
- Frontend b6e678a8: 57 client checks, Astro check zero errors/warnings (Codex report).
- Gateway 58f3be5e: full offline runner, 58 native gateway tests (Codex report).
- Hosted Pages 72c4a798; iPhone 5/5 types; browser receipt persistence; cross-session duplicate prevention. Exactly five private fixture issues verified after rollback.
- Accepted Worker 3a34b6f7 uses compatibility date 2026-12-14 plus fetch_redirect_error. Active rollback ea76a0ae; both switches false and public/preview URLs disabled.

## This moderation change
- Approval snapshot helper tested in isolated Python: seven unittest methods, all passed (includes changed body, issue number, author, kind, revoked approval and wrong event).
- Existing pipeline extended with strict configured-App credit tests. Full Python registry and resource-security regression, full site build, YAML/shell checks, and independent review pending until run against the candidate.
- Workflow rechecks approval before planning and pushing, does not force-push, and stops on an existing branch. Final PR review remains mandatory.
- No registry files, frontend UI, gateway source or live settings changed by this patch. Current private sandbox fixtures remain untouched.

## Still required
- Isolated actual GitHub Actions acceptance of App-created issues and human approval to a PR, including invalid, manual and duplicate cases. Do not apply the five existing fixtures to real registry content.
- Live same-receipt server recovery (not the already-passed local receipt or cross-session test).
- Public visibility notice and explicit production configuration review; no production writes, release or Priority 1.
