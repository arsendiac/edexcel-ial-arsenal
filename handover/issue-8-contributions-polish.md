# Issue #8 — contribution-only layout and accessibility follow-up

Base: b9943e3f8f7c77a5f2b1e35c961595c2b6dd0b58, branch issue-8/contributions-only. Existing worktree /workspace/issue-8-contributions-only. Patch changes only four files.

- Use the full available width for /contribute/ in standard mode; centre the restricted panel in relaxed reading mode, retaining the existing 68ch accessibility cap. Avoid narrow grid overflow via min(100%, 230px). No global CSS changes.
- Port the previously validated navigation accessible-name changes from commit 2a7d92e. Do not port its visual header/navbar changes.
- Extend the existing axe gate to /contribute/ and the two flat-shell sample pages, with no rules disabled or existing pages removed.

Authoring checks: verified 6 unique source anchors on exact base, checked added lines for trailing whitespace. No actual git apply, compiler, browser or axe run in authoring environment.

Execution: verify clean expected branch/HEAD, fetch handover, git apply --check then apply, git diff --check, run node scripts/test-correction-draft.mjs, node scripts/test-suggestion-draft.mjs and pnpm build. Expect 9 sampled pages in axe if sample paper exists. Run pnpm check independently only if build does not already complete it. Do not bypass axe. Browser check /contribute at 320, 390, 800, 1440 widths, normal/relaxed reading, light/dark, no horizontal overflow, panel aligns with header in normal mode; test all three draft types, context, invalid input, draft copy, Escape and focus restoration; verify both layouts and no preview Continue link. Preserve existing links as fallback, no real GitHub submissions. Record any unavailable browser tests as unverified.

If all required build/tests pass and no new browser failure is observed, commit and push only issue-8/contributions-only. Stop and report unexpected failures rather than alter unrelated code. No upstream PR, no changes to UI preview branch, no Worker/secrets changes. Archive handover locally if applicable.
