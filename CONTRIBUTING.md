# Contributing to Edexcel IAL Arsenal

Thanks for wanting to help! There are two ways in:

- **No code:** suggest a fix, an MCQ explanation or a resource from the site. The plain-words guide is on the site
  at [/contribute/](https://ial-arsenal.thecodeheist.is-a.dev/contribute/). You need a free GitHub account, nothing else.
- **Code:** fork, branch and open a pull request. See [Working on the code](#working-on-the-code) below.
- **Code with an AI agent:** welcome! Point your agent (Claude Code, Codex, Gemini CLI, Copilot, Cursor…) at
  [AGENTS.md](AGENTS.md). Most of them read it on their own. Say in your PR that an agent helped.

The rest of this file covers how the no-code suggestions work behind the scenes, how maintainers review them, and
how to work on the code.

---

## How suggestions become registry data

The site is a static Astro build with no server or database of its own. Suggestions run entirely on GitHub:

```
site "Suggest" button
  → GitHub issue form, prefilled from the URL  (.github/ISSUE_TEMPLATE/*.yml)
  → bot checks it and replies                  (.github/workflows/contribution.yml → pipeline/contribute.py check)
  → maintainer adds the `approved` label
  → bot writes the change on a branch, opens a PR  (contribute.py apply)
  → maintainer reviews the diff and merges → Vercel deploys it
```

### The forms

| Form | Labels it adds | What it's for |
|---|---|---|
| `correction.yml` | `contribution`, `correction` | Wrong MCQ key, wrong topic tags, a bad crop, a mark-scheme mismatch, anything else on a question |
| `mcq-explanation.yml` | `contribution`, `mcq-explanation` | Why an MCQ's key is right and why each other option is wrong (#4) |
| `resource.yml` | `contribution`, `resource` | A video, lecture, notes or worked examples for spec points (#6) |
| `feedback.yml` | `feedback` | Bugs and ideas. Never applied automatically: a normal issue |

The site's buttons build their URLs in `src/lib/contribute.ts`. The fork's native contribution dialogs use these same forms: the draft is prepared in the browser, then the contributor verifies the selections on GitHub and submits it. On noncanonical preview origins, the enhanced dialogs offer draft review and copying only; original no-JavaScript and modifier-click links remain GitHub links. GitHub fills a form's `input` and `textarea`
fields from query parameters named after their `id`s, so the paper, part, topic and page arrive filled in.
Dropdowns can't be prefilled that way, which is why paper, part and subject are text inputs.

### Where an approved change lands

Every change goes into a layer the pipeline already treats as human-owned, so re-running the pipeline never undoes it:

| Suggestion | Written to | Notes |
|---|---|---|
| MCQ answer | `registry/<subject>/reviews/<id>.json` → `parts[label].answer`, then re-applied to `papers/<id>.json` | The same layer `review.py` writes. Removes that part's MCQ explanation, since it explained the old key |
| Topic tags | `reviews/<id>.json` → `parts[label].topics`, re-applied | The part's `tagStatus` becomes `reviewed`, which beats the AI reader and the tag audit |
| MCQ explanation | `registry/<subject>/mcq-why/<id>.json` → `parts[label]` | Only for MCQs on papers with a published mark scheme. Carries `by` (credit) and `issue` |
| Resource | `registry/<subject>/resources.json` | `points` are spec point ids, or unit codes (`WPH14`) for something that covers a whole unit, like a revision guide. A form may give up to 6 points, or any number from one topic (notes on a whole topic); a range like `1.1-1.12` is expanded. Shown in the "Learn it" box on each of its spec points' topic pages, on the subject's Resources page (`/papers/<subject>/resources/`), and to Kernel. A weekly workflow (`resource-links.yml` → `pipeline/check_links.py`) keeps a `dead-links` issue open for any link that has stopped working |
| Recall questions | `registry/<subject>/recall.json` → `resources[<resource id>]` | Up to 10 per suggestion, 30 per resource: flashcards (`Q:`/`A:`) or multiple choice (`*` right, `-` wrong, optional `Why:`). Shown as "Check yourself" under the resource |
| Credit | `registry/contributors.json` | Only when the contributor chose to be credited. Listed on `/contribute/` |

Crops, mark-scheme mismatches and "something else" need a person with the pipeline. The bot labels those
`manual-fix` and never opens a PR for them.

Each `reviews` correction records the `issue` number it came from, so `git log` and the reviews file both
point back to the discussion.

### Labels

| Label | Set by | Meaning |
|---|---|---|
| `contribution` + kind | the form | Which form it came from; the workflow keys off these |
| `needs-changes` | bot | The check failed; the bot's comment says what to fix. Editing the issue re-runs the check |
| `needs-review` | bot | The check passed; waiting for a maintainer |
| `manual-fix` | bot | Can't be applied automatically |
| `approved` | **maintainer** | Triggers the PR. Only works for people with write access |
| `pr-open` | bot | A PR exists; later edits to the issue no longer re-run the check |

### Reviewing as a maintainer

1. Read the issue and the bot's comment, which says exactly what would change.
2. If it's right, add the **`approved`** label. The bot opens `contribution/issue-<n>` as a PR that closes the issue.
3. **Review the PR's diff before merging.** Edits require renewed approval. The approval job checks the
   current issue against the approval event before planning and again before pushing. It never force-pushes or
   replaces an existing contribution branch. If a branch already exists (including after an interrupted run),
   inspect it and recover the PR manually instead of retrying blindly. The PR remains the final gate.
4. Merge. Vercel deploys and the issue closes.

To reject, comment and close the issue. To block someone who abuses the forms, use GitHub's
[block user](https://docs.github.com/en/communities/maintaining-your-safety-on-github/blocking-a-user-from-your-personal-account)
or the repo's interaction limits.

For a `manual-fix` issue, make the change yourself (for a crop: `label-fixes.json` or the segmenter, then
`recut.py`; for a student-facing note: the Notes box in `review.py`), and close the issue with a link to the commit.

### Safety

- The issue body is untrusted. The workflow never puts it in a shell command: it goes through an environment
  variable into a file, and only `contribute.py` reads it.
- `contribute.py` checks every value against the registry: the paper exists, the part exists and is an MCQ where
  it must be, topic ids are real spec points. Links must be `http(s)`, text is length-limited and flattened to one
  line, and names lose Markdown and HTML characters. Svelte and Astro escape everything when it's shown.
- Only `registry/` is committed by the bot, and `apply` refuses anyone without write access.
- Workflow runs and PRs from `GITHUB_TOKEN` don't trigger other workflows. Vercel's GitHub app still builds a
  preview for each PR.

### One-time repo setup

- Labels: `contribution`, `correction`, `resource`, `mcq-explanation`, `feedback`, `needs-review`,
  `needs-changes`, `manual-fix`, `approved`, `pr-open`. GitHub ignores a form's labels that don't exist yet.
- Settings → Actions → General → Workflow permissions: allow **"GitHub Actions to create and approve pull requests"**.

### Changing a form

The `label:` of each field is what `contribute.py` reads back (GitHub writes `### <label>` into the issue body),
so a form's labels and `FIELDS` in `pipeline/contribute.py` must match, and so must the option text of the
"What's wrong?" and "Type" dropdowns (`WHAT`, `TYPES`). The test checks this:

```sh
python3 pipeline/test_contribute.py
```

It also runs each kind of suggestion end to end against a temporary copy of the registry.

To add a new kind of contribution (for example difficulty ratings, #5): add a form with a new kind label, a
`plan_<kind>` function in `contribute.py` that validates the form and returns what it would write, register it in
`PLANS`, add the label to the two `next(...)` lookups in the workflow, and add a button that links to it with
`suggestUrl()`.

---

## Working on the code

You'll need Node.js and pnpm.

```sh
pnpm install
pnpm dev        # http://localhost:4321
pnpm build      # run before opening a PR: svelte-check warnings fail the Vercel build
```

The [README](README.md) has the map of the codebase, how to add a simulation and how theming works. The
past-paper pipeline has its own [README](pipeline/README.md).

A few house rules:

- Use the shared components in `src/components/ui/` and the design tokens (`var(--accent)` and friends), not new
  one-off styles or hard-coded colours.
- Edexcel spellings and notation (sulfur, aluminium, colourless).
- Never commit past-paper PDFs or question images. They come from PhysicsAndMathsTutor and PaperLords, who are
  credited on every paper.
- Keep everything client-side. The site never holds anyone's keys or runs a server of its own.

### Accessibility checks

`pnpm run build` runs `scripts/a11y-check.mjs` automatically after the Astro build. It checks:

1. **Palette contrast:** every palette in `src/styles/palettes.css` passes WCAG 2.1 AA (4.5:1) on both `--bg` and `--surf`, and the High Contrast palette passes WCAG AAA (7:1).
2. **Automated axe-core audit:** key built pages (home, subject hub, a lab, past papers hub/mock builder, a past paper, and `/accessibility/`) pass with zero serious or critical violations.

When adding a new page, palette or lab, also check by hand:
- **Keyboard only:** every control is reachable with `Tab`, focus rings are visible, modals trap focus cleanly and close on `Esc`, and 3D views support arrow keys, `+`/`−` and `R`.
- **Zoom & reflow:** 200% browser zoom and 150% text size do not clip controls or force horizontal scrolling.
- **Colour & screen readers:** never rely on colour alone (pair with text, icons or patterns), provide `alt` text or a data table for charts and crops, and announce dynamic lab results in an `aria-live` status region.

### Using an AI agent

Agents are welcome here (the project itself is built with them). [AGENTS.md](AGENTS.md) holds the rules they need:
the build check, which registry files are generated and which are human-owned, the design tokens, and what must
never be invented (MCQ keys, mark schemes, spec points). `CLAUDE.md` and `GEMINI.md` point to it for the tools
that look for those names.

You're still the author of the PR: run the build yourself, check what the agent changed, and say in the PR
description which tool you used and what you checked.

## Maintainers

[TheCodeHeist](https://github.com/TheCodeHeist) (owner) and [arsendiac](https://github.com/arsendiac). Either can
review and merge PRs and approve community suggestions. How we split the work, what's owner-only, and the routines
are in [docs/maintaining.md](docs/maintaining.md); where things stand is in [docs/STATUS.md](docs/STATUS.md).

### Contribution security and future gateway

- The website remains static. A future account-free gateway must be independently configured and disabled by default; the GitHub forms remain usable.
- The issue checker never contacts an unreviewed resource URL. For an approved PDF the pipeline may check frame compatibility, using HTTP requests that pin a public DNS address and validate every redirect. The weekly link checker uses the same guard. Neither checks for malware; maintainers must review the resource and its destination before merging.
- External HTTPS PDF previews use a script-disabled sandbox in both layouts, with the original link always available. The fixed Google Drive viewer retains its required script and origin permissions; YouTube remains a fixed-provider player. Browser PDF rendering in a sandbox varies; opening the original link is the fallback.
- The check job has read-only repository access plus issue permissions. Only the human-maintainer approval job can write content and open a PR. Enable required reviews and protect the default branch in repository settings.
- If a contribution App is eventually installed, set the repository Actions variable CONTRIBUTION_APP_LOGIN to its exact bot login (including [bot]). The event must identify it as a bot. Its contributions must use a display name or no credit; the bot is never credited as the student. Do not grant the App contents, Actions, or pull-request write permissions. This does not activate the gateway.
- Offline tests: python3 pipeline/test_resource_safety.py and python3 pipeline/test_contribute.py. Test actual PDF and Drive previews on desktop and mobile before release.


### Account-free contribution moderation (Issue #8, development only)

The private sandbox has accepted all five contribution types on iPhone, including browser receipt persistence and cross-session duplicate rejection. The existing GitHub Issues review workflow remains the intended production workflow, not a new dashboard. Production submission into the original public issue tracker is a separate release decision. Before that release, the form must explicitly explain that issue text, resource links and chosen display names can become public, while receipt and moderation status must be represented accurately. Never include private contact details. GitHub account-based forms remain available until an authorized change.

Only the configured contribution App, identified by the actual GitHub event author login and Bot type, may use account-free credit. The bot is not the contributor. The permitted options are anonymous or a supplied display name, never an unverified GitHub username. A receipt marker is for reconciliation, not authentication. Maintainers edit an account-free draft if necessary, then review it again. Feedback remains an ordinary issue. Registry changes require the existing authorized human approval, a PR and final review; a manual correction stays manual. Never grant the submission App contents, workflow, administration or pull-request write access. The five private fixtures are not editorially approved and must never be promoted into production content.

Run `python3 pipeline/test_contribution_guard.py` and `python3 pipeline/test_contribute.py` before using the updated moderation workflow. Real App-triggered Actions and PR creation still require isolated acceptance; branch-only code is not proof that Actions have run.
