# Issue 8 — U6 acceptance checkpoint
Date: 2026-12-17. Status: COMPLETE (automated and owner-reported device acceptance).
Repository: arsendiac/edexcel-ial-arsenal. Integration branch: issue-8/upstream-integration.
Validated HEAD: ec0bf48e30ff359eb8f360092f404e5569d1a5fd (branch comparison identical at checkpoint).
Prior candidate: 698d41264afb8ff71ac689f5ed6e004bfc620c56.
Upstream baseline previously verified: bdd924dbd586c37dd52906f5fe0e0f20c7d43623; recheck in U7.

## Refinements
Shared backdrop dismissal uses primary pointer start and click outside the dialog bounds, preserving animated close. Portrait mobile dialogs use 90dvh consistent height. Shared resource iframe styling uses A4-oriented aspect ratio and viewport limits; actual external document dimensions are not inspected. Existing motion/performance settings, sandbox restrictions and draft-only defaults preserved. Owner clarified that missing mobile animations were due to Balanced mode, not a requested animation rewrite.

## Evidence
- Initial run #12 https://github.com/arsendiac/edexcel-ial-arsenal/actions/runs/49981196831 failed new backdrop assertion because mocked rectangles lacked DOMRect edges. Application code unchanged in fixture correction ec0bf48.
- Rerun #13 https://github.com/arsendiac/edexcel-ial-arsenal/actions/runs/49981804075 completed successfully, all substantive steps passed: build, zero Svelte errors/warnings, moderation/gateway regression, 44 motion checks, 8 sizing assertions, Classic/Beta browser tests at 390 and 1280 widths, synthetic PDF/Drive preview and navigation stress.
- Cloudflare deployment verified successful for exact HEAD: https://63eddf0a.ial-arsenal-dev.pages.dev ; branch alias https://issue-8-upstream-integration.ial-arsenal-dev.pages.dev .
- Owner explicitly confirmed all four final manual checks passed: iPhone consistent correction sizing, backdrop tap dismissal, document preview proportions; Ubuntu sizing/dismissal/previews. These are owner-reported, not independently observed device tests.
- Earlier U5 security, receipt recovery, private App-to-PR acceptance and rollback evidence remains in ISSUE-8-U5-CHECKPOINT.md. No need to repeat unless relevant changes occur.

## Boundaries and next step
No production merge, upstream PR, public intake activation, registry edits or Worker changes performed during U6. Worker last verified disabled during U5. Synthetic browser frames are not real external PDF rendering tests. Existing analytics/transition console observations remain separate nonblocking issues.
U7: recheck upstream HEAD and AGENTS.md, review full diff and scope, prepare draft PR description with AI disclosure, testing evidence, architecture and disabled-by-default safeguards. Obtain explicit approval before opening upstream PR. Keep issue #8 open until first real end-to-end suggestion. No production merge or activation without separate approval.
Checkpoint stored on validation branch to preserve exact tested application revision and avoid unnecessary Pages build.
