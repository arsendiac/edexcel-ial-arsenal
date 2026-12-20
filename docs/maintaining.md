# Maintaining

For the maintainers and the agents they run. [AGENTS.md](../AGENTS.md) has the hard rules,
[CONTRIBUTING.md](../CONTRIBUTING.md) the contribution flow, [pipeline/README.md](../pipeline/README.md) the
past-paper pipeline step by step. This page is how we work together and what the other docs don't say.

## Maintainers

| GitHub | Role |
|---|---|
| [TheCodeHeist](https://github.com/TheCodeHeist) | Owner. Repo settings, Vercel, the data repo, PaperLords scraping, AI quota for bulk jobs |
| [arsendiac](https://github.com/arsendiac) | Co-maintainer. Code, reviews, issues, approving community suggestions |

Both can merge PRs. Neither pushes straight to `main`: the branch rules block it for collaborators, and the owner
uses PRs too for anything bigger than a typo.

## Working together without stepping on each other

1. **Claim before you start.** Every piece of work has an issue. Assign yourself, or open a draft PR early, so two
   people (or two agents) don't build the same thing. No issue yet? Open one: two lines is enough.
2. **One branch per piece of work, one checkout per agent.** Never run two agents in the same folder: they overwrite
   each other's files and commit each other's half-done work. Use a git worktree:
   `git worktree add ../arsenal-<topic> -b <topic> origin/main`.
3. **Leave a trail in the issue, not in your agent's memory.** When a session ends, comment what's done, what's
   left and any decision made. Your agent's private memory dies with your laptop; the issue doesn't.
4. **Update [STATUS.md](STATUS.md) and [decisions.md](decisions.md)** in the same PR when the state changes or you
   decide something a newcomer would trip over.
5. **Review each other's PRs** when either of you touches `registry/`, `pipeline/` or `.github/`. These are
   listed in [CODEOWNERS](../.github/CODEOWNERS). Small UI fixes can be self-merged after a green build.
6. **Say where an agent helped** in every PR (the template asks), and what you checked yourself.

## Owner-only jobs

These need accounts or permissions only the owner has. Ask in an issue instead of working around them.

- Running the PaperLords scraper and downloader (`./get-papers.sh`). Agents must never fetch from PaperLords.
- Pushing crops to the data repo (`publish.py`). A co-maintainer can cut and check papers locally, then hand over.
- Registering for browser origin trials ([WebMCP](#webmcp-origin-trial)).
- Vercel settings, repo settings, secrets, Actions permissions, labels, the project board.
- Starting bulk AI jobs that spend the owner's quota (MCQ explanation scale-up, big reading rounds).
- Closing #1 and #8.
- The suggestion gateway: its Cloudflare account, secrets and deploys ([gateway/README.md](../gateway/README.md)).

## Reviewing a PR

- `pnpm run build` passes (svelte-check **warnings** fail the Vercel deploy). Vercel posts a preview link.
- Light and dark mode, a couple of palettes, a phone width. Eco / Reduced Motion stops animations.
- Anything students revise from is right: MCQ keys from Pearson's mark scheme, spec point ids that exist, Edexcel
  spellings. If you can't check it, don't merge it.
- No hand edits to `registry/<s>/papers/*.json`; corrections go through the human layers.
- No new dependency without a reason in the PR, and `pnpm-lock.yaml` updated in the same change.

## Routines

### A new exam series

[pipeline/README.md → A new series](../pipeline/README.md#a-new-series) has the six steps. After the tag audit,
also run the repeat audit (`repeat_audit.py todo <unit>` → `record`, then `verify-todo` → `verify-record`). That is
the end of intake: MCQ explanations are not part of it (see below). Maths 'A' papers need their Answer Book regions
added to `registry/maths/answer-book.json` by hand.

### After a segmenter change

Run `survey.py` (or `maths/survey.py`) per unit and `recut.py` to see every question that moves, and look at each
one before writing. Broad regex changes have broken 100+ rows before. `segment.py` exits 0 even when it refuses to
write, so look for its `registry:` line.

### Human review verdicts

Commit a person's review verdicts on their own, as theirs, before your fixes. A flag means "please fix this", not
"hide this forever"; once the fix is in and the question is re-read clean, the flag can be cleared.

### MCQ explanations

Pilot files: `registry/physics/mcq-why/WPH11_2023_06.json`, `registry/chemistry/mcq-why/WCH11_2023_06.json`.
This is a mission of its own, not an intake step. When the owner starts it, it is done fully in one go;
only after that might it join the intake routine for new series. Agreed plan for the scale-up (on hold, owner
starts it):

1. A prep script writes per-paper briefs (text, key, options, QP and MS crops; options are often diagrams, so the
   agent must look at the crops) and runs automatic checks: every part covered, a reason for every wrong letter and
   none for the key, short sentences, no examiner words.
2. An AI agent drafts one unit (~10 papers) per batch, newest series first, from the style of the pilot files.
   Files are marked `status: "draft"`.
3. A second agent re-solves blind and flags disagreements; flags are fixed or go to a person. Then `"checked"`.
4. The site shows only `checked` files (needs a filter in `mcqWhy()`). Build and push per unit.
5. Order: WPH11, WCH11, the rest of AS, then A2.

### Security

`SECURITY.md` says how to report a problem privately (GitHub's private vulnerability reporting). Reports, CodeQL
alerts and Dependabot alerts all appear under the repository's **Security** tab; a private report comes first,
before any other work. Dependabot opens security-fix PRs as soon as a fix is out, and grouped routine updates
monthly (`.github/dependabot.yml`). Check those PRs' Vercel preview before merging: a package update can break a
lab without failing the build.

### WebMCP origin trial

Until Chrome and Edge turn WebMCP on for everyone, a visitor's browser offers our tools to its AI only if the visitor
switched the flag on, or the site sends a trial token. A token belongs to one address and runs out, so renew it.

1. Register `https://ial-arsenal.thecodeheist.is-a.dev` for "WebMCP" at
   [Chrome's origin trials](https://developer.chrome.com/origintrials/#/register_trial/4163014905550602241). Edge has its own trial and token.
2. Add the token to the headers in `vercel.json`: `{ "key": "Origin-Trial", "value": "<token>" }`. It is public, not a
   secret. Several tokens go in one value, separated by commas.

To check a page, open it in a browser with the API on and run this in the console:
`(await document.modelContext.getTools()).map((t) => t.name)`.

## Gotchas

- In zsh, `$VAR` isn't word-split: use `${=VAR}`.
- A registry file's `check` can be stale; re-run `reviews.apply` before committing.
- `ai_read.py show` stitches from the data repo checkout, so run `publish.py --no-push` before viewing re-cut crops.
- Vite's dev server refuses a symlinked `node_modules` in a worktree: run `pnpm install` there.
- Testing page transitions: Playwright launches Chrome with `PaintHolding` disabled, so its browsers never run the
  new page's side of a cross-document transition. Launch Chrome yourself and attach over CDP. Any attached DevTools
  blocks prerendering (`PrerenderingDisabledByDevTools`), and a CDP screencast suppresses the transition. Serve
  `dist/` with a plain static server: `astro preview` breaks these transitions too.
  "A transition ran" (`pagereveal`'s `viewTransition`) is not the same as "it looked right": record the window
  (ffmpeg `x11grab`) and step through the frames. To keep prerendering on, drive a Chrome that has no DevTools
  attached with real X input (XTest), on a separate X display so the test doesn't fight your own mouse.
- Scripts on the redesign's hub views run once per tab, not once per page: the soft navigation
  (`src/lib/softnav.ts`) swaps pages without reloading. A `<script>` that works on the page's elements must wrap that
  work in `onPage(import.meta.url, (signal) => { … })`, pass `{ signal }` to listeners on `window` or `document`, and
  disconnect observers when `signal` aborts. Otherwise it only runs on the first page, or its listeners pile up. A
  page whose script can't do that passes `hardNav` to `Shell` and loads normally.
- Never use the class name `.wrap` inside a lab; it's the page wrapper. Scope generic class names under the tab's root.
