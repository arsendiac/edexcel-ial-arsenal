# Compact contribution guide + question-mark correction icon

The guide patch applies to all four branches (identical original file blob 0e3d97a). The icon patch applies only to B, B2 and C (identical original component blob aa504e4), not A. The stable contribution feature logic stays untouched. The existing native-correction preview is read-only.

Expected HEADs:
- A issue-8/contributions-only 337a19903c0730959a464e8198af6661233f40d2: apply 01-guide.patch only.
- B issue-8/ui-refinements 4091ac9cc380d804bd15f1b05be740c9be285e41: apply both 01-guide.patch and 02-icon.patch.
- B2 issue-8/mpa-motion-experiment d7260a2f691efd4ad39073fc041209a1e69a4c36: apply both.
- C issue-8/spa-experiment d4c14edfd0c0b65bbedaadbd817465c4341cc3d5: apply both.

Four default-collapsed native details sections (How it works, A few ground rules, Credit and contributors, For coders). All five submission cards stay visible, all informational content retained, short GitHub account/public/privacy notice remains visible. No JS dependency or new global styling. Question-mark in circle replaces the pencil SVG, keeps all action data, original accessible name, tooltip, desktop label and 44px phone target. Only the shared paper component in B/B2/C changes, so the icon also changes on the legacy paper view there. No form changes.

Authoring: exact branch blob parity verified, 3 unique source anchors, round-trip reconstruction, disclosure count and link/action preservation checks passed; no compiler, axe or browser run yet.

Execution: use existing separate worktrees. Verify expected clean HEAD, fetch handover files using git show, git apply --check then apply appropriate patches, git diff --check, full pnpm build with existing accessibility gate. Run both draft suites on A; repeat if logic changes (none expected). If required checks pass, commit/push each authorized fork branch once, preserving isolation. No production or upstream changes. Verify Cloudflare preview if available. Stop affected branch on unexpected error; don't improvise changes. Browser checks where available: /contribute/ five cards visible, four closed disclosures, mouse/touch/keyboard opening and closing, expanded content, normal and relaxed width, 320/390/1440 and both themes. B/B2/C paper question-mark icon opens same correction form with correct context, no real submissions. Leave unavailable device acceptance for user. No Worker or auth changes.