# Issue 8 — U5 acceptance checkpoint
2026-12-17. Integration candidate 698d41264afb8ff71ac689f5ed6e004bfc620c56; no application changes during U5. Validation branch handover/issue-8-u5-validation.

## Evidence
- Frontend consolidated regression: https://github.com/arsendiac/edexcel-ial-arsenal/actions/runs/49970022514 — build, accessibility, moderation, gateway client, Classic/Beta at 390/1280, all five dialogs, contextual history, repeated navigation, synthetic PDF/Drive iframe sandbox and lifecycle. Synthetic frames are not actual external PDF rendering. Deterministic delayed-init and general scroll restoration not established.
- Worker offline regression: https://github.com/arsendiac/edexcel-ial-arsenal/actions/runs/49972666089 — recovered source at 2ac65b44c8c38d1ae7d22e3f7cd5dda7ed92d899; all suites passed including SQLite ledger, security, anti-abuse, preflight and mocked receipt recovery.
- Live receipt recovery: user submitted private synthetic feedback, then changed only its local receipt state to uncertain, reopened identical draft, completed fresh Turnstile and sent again. Both confirmations showed same issue and receipt; GitHub verified one matching issue, App author and feedback label. HTTP 200 not directly captured. No duplicate found. Prior five live contribution types already passed.
- Private moderation: recovered prior App-created recall fixture, automated check, human approval and generated private PR. Successful check/apply runs 49796837605 and 49797555659 in private sandbox; no new approval or PR needed. Private fixture PR must not be merged into public registry.
- Worker rollback verified deployment 4e5412e1-b108-4979-84e8-285977a4c0a2, disabled version ea76a0ae-649b-4589-9ef6-1eca2456d375 at 100%, workers.dev and previews disabled. Never blindly redeploy latest enabled settings.
- User console showed Vercel analytics 404/MIME errors and ViewTransition invalid-state error on historical preview; submission succeeded. Record for follow-up, not confirmed integration regression.

## Next
U5 acceptance evidence sufficient to proceed to U6, with limitations above. U6 real-device integration preview acceptance on Ubuntu/iPhone, including contribution-related navigation and approved resource previews. U7 final upstream comparison and draft PR with AI disclosure; explicit approval before submission/merge. Keep issue 8 open until real contribution goes end to end. No public intake, production changes, real registry edits or backend installation authorized. Preserve both main branches and existing contribution branch.
