# Issue #8 — Phase 1.2.3b: private-sandbox submission

This is an additive handover, separate from the approved contribution frontend and the existing protected dry-run Worker. The historical README describes prior phases; its statement that the original `worker.mjs` never creates issues remains true. The **new** `sandbox-worker.mjs` is a separate entry point for the private sandbox only. Do not replace the existing dry-run Worker, merge into either website branch, or deploy upstream from this package.

## Contract

`POST /submit/{correction|resource|mcq-explanation|recall|feedback}` accepts the existing structured validation payload. It requires the exact contributions-only preview origin, `Content-Type: application/json`, a fresh `X-Turnstile-Token` whose action matches the contribution kind, and a lowercase random UUID v4 `X-Submission-ID`. Reuse the ID for retries of identical content. Never automatically generate a new ID after an uncertain result. `OPTIONS` advertises only these headers and methods. The original `/validate/*` endpoints remain on their separate dry-run entry point.

- `201`, `{ok:true,submitted:true,mode:"sandbox",state:"received",receipt,issue}`: one issue was created in the private sandbox, not approved or published.
- `200` with the same result: matching receipt already received. New challenge required on every retry.
- `409`, `pending` or `uncertain`: stop automatic retries. Keep the receipt. An issue may already exist. The same receipt may be checked with fresh challenge; an uncertain reservation never automatically writes again.
- `409`, `duplicate`, `conflict`, `replay`: no new issue. Do not offer a new ID as a workaround for identical content.
- `503`, `retryable`: the writer failed before its issue POST. Retry the same ID and content with a fresh challenge. Other `503` errors are generic; preserve the receipt and do not assume nothing happened.
- `429`: shared edge IP rate limit or global sandbox quota. Keep the draft. Do not silently drop user input.

Correction credit is still conveyed by optional `name` (empty for anonymous), and the other contribution forms accept the existing explicit anonymous/named credit. No account-free flow may claim a verified GitHub identity. Feedback receives only the `feedback` label and does not enter the registry contribution bot. The sandbox is private: the numeric issue number and receipt are confirmations, not links students can open or public moderation status. A later UI integration must represent these facts accurately.

## Why the durable ledger is needed

Turnstile redemption alone is not an atomic cross-request deduplication mechanism. A single SQLite-backed Durable Object serializes reservations for the sandbox. HMAC fingerprints of the canonical draft and challenge proof, a random receipt, issue number, UTC attempt day and state are persisted. Raw drafts, IPs, Turnstile tokens and private keys are not stored in the ledger. The App token is requested only after validation and durable reservation, with issues write and metadata read, then best-effort revoked. Before POST, repository scope, privacy, issues enabled, and label presence are checked. Requests can never select another repository or approval label.

The sandbox has a global quota of 30 write attempts per UTC day and 500 total attempts (including safe pre-POST failures), in addition to the existing edge limiter. Reservations are retained; there is no automatic expiry or replay of ambiguous POSTs. Exact duplicate detection is based on canonical draft content, not semantic similarity. Reworded submissions can still require moderation. A crash after reservation may require manual reconciliation; this is intentional, since GitHub issue creation is not a transactional operation with the ledger. The ledger rejects accidental HMAC-key changes after initialization. Do not reset the namespace, rotate its dedupe key, or restore an old snapshot without disabling submissions and reconciling receipts/issue markers. A kill switch stops new work; an already in-flight external request may finish.

## Run tests (Node 22.16+)

From the repository root:

```sh
node handover/submission-gateway/run-sandbox-checks.mjs
```

The default runner checks all `.mjs` syntax and runs the existing six gateway suites plus the new native Node test suite. It uses synthetic credentials, a mocked GitHub/Turnstile API, real WebCrypto, native Fetch streams/UTF-8 decoding and native SQLite transactions. `--new-only` is for a minimal source checkout, not final acceptance. No network, install, deployment, or real issue creation is done by the default runner.

### Optional live smoke (only after offline tests pass)

The sandbox repository was verified as private, issues enabled, and its main tree contained only README.md. At inspection it lacked all six gateway labels. Reverify before use. The following commands use existing `gh` authentication; never request/print credentials. `--prepare-labels` creates only missing fixed labels in the private sandbox. It does not modify website code, workflows, registry data or upstream.

```sh
node handover/submission-gateway/sandbox-preflight.mjs --prepare-labels
node handover/submission-gateway/sandbox-preflight.mjs
# Only if the existing GitHub App private key is already securely available in this process:
node handover/submission-gateway/sandbox-live-smoke.mjs --live
```

The last command is an explicit opt-in to one synthetic **feedback** issue; do not run it on any public service. It tests the real App writer through a local persistent SQLite ledger and mocked challenge, then checks an identical retry returns the same issue and independently checks the issue marker. It uses a fixed receipt and preserves the local database under `~/.cache/ial-arsenal/phase-1.2.3b-smoke/`. Run only one smoke process at a time. Do not delete the database, retry with a new ID, or create another issue to get a passing result. It reports a blocker if the App key is unavailable, the repo/labels cannot be verified, or a previous result is ambiguous. A successful local smoke does not validate live Turnstile or Cloudflare. Do not expose the App key, tokens, or the dedupe secret in chat, logs, source or CLI history.

## Cloudflare configuration — not provisioned by this patch

The write-enabled Worker must be isolated from production. Use the existing account's supported deployment workflow; verify the sandbox App installation and current free-plan quotas first. Its entry point is `sandbox-worker.mjs`, with a **new SQLite-backed** Durable Object class `SubmissionLedger`, binding `SUBMISSION_LEDGER` and a new class migration. The object is accessed only via its Worker binding, not as a public endpoint. On Workers Free, use SQLite-backed objects, not legacy KV-backed objects. Do not create a separate database server. This does introduce a small amount of managed persistent storage, which must be documented as a trade-off for safe account-free submissions before upstream handover.

Required configuration:

- `GATEWAY_ENABLED` and `SANDBOX_SUBMISSION_ENABLED`: both unset/false until ready; both exact string `true` required for writes.
- `TURNSTILE_SECRET`: actual secret for the isolated preview hostname and per-kind actions.
- `CORRECTION_LIMITER`: existing rate-limit binding, using the same IP key across kinds.
- `GITHUB_PRIVATE_KEY`: sandbox App private key, stored directly as a secret; existing App ID and installation ID reused, with only issues write/metadata read. No contents, Actions, pull request, administration, or production permissions.
- `DEDUPE_SECRET`: independent cryptographically random secret (at least 32 characters); persist it, never rotate during active use without reconciliation.
- Optional `SANDBOX_BLOCKED_IPS`: comma-separated exact Cloudflare edge IP addresses, not forwarded headers. Keep direct Cloudflare ingress; the edge IP header is trusted only in that deployment context.

Do not use real credentials in local fixtures or test Turnstile secrets in a public environment. Configure a managed challenge on the frontend only in the subsequent integration stage. Verify live Cloudflare runtime, actual Siteverify, CORS/CSP, and the isolated review pipeline before production. No production deployment is authorized by this package.

## Recovery and moderation

The hidden issue-body marker `<!-- arsenal-submission: UUID -->` is for maintainer reconciliation; the existing parser reads only known headings and ignores the marker before the first heading. If a reservation is `pending`/`uncertain`, turn off new submissions if needed, inspect the sandbox for that marker and check whether the issue was received. A confirmed existing issue can be reconciled by an explicitly reviewed maintenance operation; this patch exposes no public admin endpoint and no automatic replay. Keep the ledger intact. Do not automatically apply registry changes or merge any PR. Future moderation tests must port the appropriate safe contribution workflow into the isolated sandbox first, verify App-triggered Actions, reviewer authorization and untrusted resource link handling, then test synthetic content. No workflow is installed by this patch.

## Acceptance limitations

The patch implements sandbox issue creation, duplicate/replay protection and automated test tooling. The native frontend still uses drafts; the Turnstile widget, user-facing submission/status UI, approved popup sizing, moderation end-to-end test, and upstream soft-navigation integration are separate remaining work. Difficulty ratings and community notes are not covered by the existing five templates.
