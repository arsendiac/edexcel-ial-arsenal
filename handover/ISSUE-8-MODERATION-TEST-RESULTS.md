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


## Independent validation follow-up
- Codex: 7 approval guard, 9 contribution pipeline and 8 resource safety tests passed; both candidate whitespace checks and workflow YAML parse passed. Full site build remains incomplete; actionlint unavailable.
- Independently reconstructed the original workflow and verified its Git blob hash (8bb74533218d5b0e85a2bda615e69eb57453e665); all four run blocks passed Bash syntax checks.
- Local isolated bare-Git test reproduced a race: after the absent-ref check, another writer created a branch pointing to an ancestor, and a normal push advanced it. The creation-only lease with explicit empty expected ref rejected an existing branch and accepted an absent branch. The workflow now uses this exact lease; it cannot force-update an existing ref. This does not authorize history rewrites or a force-push of existing work.
- The final PR review is still required. Live GitHub Actions execution, public intake and same-receipt server recovery remain unvalidated. No sandbox, registry, deployment or live branch changes in this follow-up.
