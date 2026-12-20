# Status

Where the project stands, so a maintainer (or their agent) can pick up work without asking. **Keep it current:**
when you finish or park something, update the line here in the same PR. Dates are when the state was last true.
Open work lives in [GitHub issues](https://github.com/TheCodeHeist/edexcel-ial-arsenal/issues) and on the
[project board](https://github.com/users/TheCodeHeist/projects/1); this page is the summary.

_Last updated: 2026-12-18._

## Past papers

Every paper goes through the same steps: cut → AI read → human review of the risky ones → topic-tag audit →
repeat audit. `pipeline/intake.py status` shows each paper's stage from disk. MCQ explanations are a separate
mission, not an intake step (see the MCQ row below).

| Subject | Units | State |
|---|---|---|
| Physics | WPH11–16 (current spec) | All questions checked (machine or human, 0 pending). Tag audit complete. Answer Book crops for 'A' papers done. |
| Chemistry | WCH11–16 (current spec) | All six units complete: cut, read, reviewed, tag-audited (5,539/5,539 parts). |
| Maths | WMA, WFM, WME, WST, WDM | 267 papers, all questions checked (0 pending). Tag audit complete (6,115/6,115). Answer Book regions hand-listed in `registry/maths/answer-book.json`. |
| Biology | WBI11–16 (current spec) | **Complete** ([#18](https://github.com/TheCodeHeist/edexcel-ial-arsenal/issues/18)), unit by unit (U5, U4, U6, U1, then U2 and U3). All 145 papers cut (MCQ keys from the mark schemes; WBI15's pre-released article shown beside its question) and crops published. Every question checked by the AI reader or the owner, every part's tags audited: WBI15 (178 questions), WBI14 (194), WBI16 (89), WBI11 (219, 986 parts), **WBI12** (2026-12-14: 193 questions, 900 parts) and **WBI13** (2026-12-14: 78 questions, 496 parts). Only checked questions reach the site. **Repeat audit done for all six units** and every group checked by a second AI reader: WBI11 144, WBI12 123, WBI13 62, WBI14 111, WBI15 115, WBI16 59 groups. WBI14_2026_06 exists only as a scan: cut from an OCR copy (`ocr.py`, 2026-12-14), every question checked by the owner, with a note for students. Gaps: WBI14_2019_10 is old-spec; WBI15_2020_10's PDF lacks its article. The reviewed papers the clip fix tightens were re-cut, re-read and re-checked (2026-12-14). Not yet: MCQ explanations, a separate mission. |
| All | | Repeat audit done for all 28 Physics, Chemistry and Maths units (powers "Asked N times" and Insights); Biology's is done too (all six units, 2026-12-14). |

**Waiting on Pearson:** October 2026 Physics and Chemistry papers are live from their question papers only
("No mark scheme yet"). When the mark schemes appear: `intake.py prepare` again → re-read → re-audit tags.
`WST02_2020_10` has no mark scheme anywhere (a recorded limitation, not a job). WCH12/13 June 2024 `_R` papers
are QP-only and not cut.

**Old spec** (WPH01–06, WCH01–06, C12/C34) is not planned (owner, 2026-12-12, #40). Why: [decisions.md](decisions.md#past-papers).

## Features

| Area | State | Issue |
|---|---|---|
| Labs (16, under `src/sims/`) | Live. Chemistry: d-Block, Carbon Alchemy, Kinetics, Atoms & Bonding, Energetics, Acid–Base. Physics: Circuit Builder, Projectile, Star, Particle, Waves, Fields. Maths: Decision, Graph, Stats, Mechanics. | |
| Past-paper browser, topic pages, mock generator, mock PDFs, question bank, Insights | Live | #3 closed |
| Redesign (`/next/`, `Shell.astro` + `flat.css`) | Public as an opt-in beta beside Classic. Labs keep one layout and take a flat look for students on the new design. Audited 2026-12-16; everything fixable from #85 is fixed. Its pages stay `noindex` until it replaces Classic (owner, 2026-12-16); the 404 and offline pages keep it after that. Made lighter for weak devices on 2026-12-16 (no drifting glow or blur). Not yet tested on an iPhone or in Safari. | #85 |
| Solve mode (pen pad, typed answers, Kernel marking) on papers and mocks | Done. Owner closed #1 on 2026-12-10. New bugs or ideas go in new issues. | #1 |
| Maths typesetting for typed answers | **In progress** (2026-12-13). Live: part 1 (format, typeset preview and self-marking view, aligned working, units, `\ce{}`, shape buttons, LaTeX to Kernel, #44) and part 2 (MathLive equation panel, lazy-loaded, tap an equation to edit it, #46). The owner found MathLive's own phone keyboard off-brand and fiddly, so ours replaces it (`src/lib/papers/mathKeyboard.ts`, `src/styles/mathfield.css`) in its PR. Next: try it on real phones (iOS Safari too) and a screen reader, then close #42. | #42 |
| Control centre (Ctrl+K, `src/lib/control/`) | Built 2026-12-16: search, every setting, commands (mock, quiz, timer, a paper's question, random paper), sums, units, molar mass, booklet facts, actions for the open page, Kernel's chats, favourites and recent. Tested in headless Chromium only. Ideas left: actions inside labs (tabs, reset), the maths formula book in search. | |
| Kernel (AI helper, student's own Puter account, Gemini key, or OpenRouter/Groq/Mistral/Cerebras/custom key) incl. voice typing | Live (beta). "Other key" tested against a local fake server only; not yet with real keys. Since 2026-12-16 it's told what's on the student's screen with every message, can read and search every past paper, and keeps its tools after opening a question; checked with a stand-in AI in a local browser, real answers still to try. On the redesign it opens beside the page from the bar's "Ask" button (2026-12-16). Same day: buttons under each answer (copy, try again, simpler, shorter, more detail), editing the last message, up to four pictures (paste and drop too), a history with search, pins, names and days, Alt+K, and "Ask Kernel" in search. Then: how much help to give (step by step unless the student picks another), asking about selected words, "Quiz me" with real multiple-choice questions, several questions in one chat, and "About me". Real AI answers to all of this are still to try. | #2 closed |
| "Continue in another AI" under every Kernel chat, for the student's own Claude/ChatGPT/Gemini | Built. Copies a short chat about a question as one picture, a long one as text plus a PDF of the question, others as text. Tested in a local browser with the clipboard stubbed; pasting into the real apps still to check | |
| "Use in your own AI" on every paper, topic and question bank search: a study pack (one PDF, each question then its mark scheme), a paper's link, and tutor instructions for a Project or Gem | Built 2026-12-17. PDFs checked in headless Chromium; attaching one in the real Claude, ChatGPT and Gemini still to try. A topic or a search is cut at about 90 pages, newest first, and says so. | |
| WebMCP: an AI built into the browser can use the site's tools (find and read papers, open a question, build a mock, drive the open lab) | Built 2026-12-17 (`src/lib/webmcp.ts`, `src/lib/kernel/webmcp.ts`). Checked against the real API in headless Chrome 160 with its flag on; not yet with a real browser AI. Students get it once their browser turns it on by default, or sooner if the owner registers for the [origin trial](maintaining.md#webmcp-origin-trial). | |
| Text pages for outside AIs: `/llms.txt` → `/ai/<subject>.txt` → unit → paper | Every Physics, Chemistry and Biology paper since 2026-12-17 (437). Maths has none: its equations come out of the PDFs in pieces. The owner tried Gemini: it reads a paper's page when given that address, but didn't get there from `/llms.txt`, so the site hands over the paper's own address. Claude and ChatGPT still to try. | |
| "Copy for Claude, ChatGPT or Gemini" button beside every "Ask Kernel" (papers, topics, MCQ "why", Mechanics, Stats and Graph Labs, the phone lab menu): one picture with the prompt, question and mark scheme; a PDF (Share / Save) for long questions; text for labs | Built. Tested in a local browser with the clipboard stubbed; pasting into the real apps and Share on a phone still to check | |
| MCQ explanations (`mcq-why/`) | Pilot live on two papers (WPH11 and WCH11 June 2023). Scale-up to ~2,900 MCQs **on hold** until the owner says go (it runs on their AI quota). Plan in [maintaining.md](maintaining.md#mcq-explanations). | #4 |
| Community contributions (form on the site → GitHub post → bot → PR) | Live since 2026-12-09; the first real suggestion went through end to end on 2026-12-11 (#35 → PR #38). One form on the site for every button, both layouts, since 2026-12-17: students no longer fill in GitHub's own forms, only press Create on a post that's already written. Since 2026-12-18 papers and resources are picked from lists, a half-written suggestion is kept, and the form makes the bot's checks first. Not tried in Safari. Posting without a GitHub account: the Worker (`gateway/`) is on the owner's Cloudflare account, tested with a real suggestion from start to finish (#126), and **live since 2026-12-18**. Only an idea has been sent for real so far. Still to check: the Worker's CPU time, and Safari and Firefox. | #8 closed |
| Difficulty ratings | Not started. Would be a new contribution kind (see CONTRIBUTING "Changing the form"). | #5 |
| Topic resources ("Learn it" box) | Built: "Learn it" box on topic pages, a Resources page per subject (`/papers/<s>/resources/`), Kernel's `find_resources`, "Learn it" links after lost marks, weekly dead-link check. Four resources so far (Physics 1, Chemistry 3, 2026-12-18); Biology and Maths have none, and no recall questions yet. Videos play on the page; Drive files and frameable PDFs preview. Whole-unit guides take a unit code. Recall questions ("Check yourself") via the `recall` form. Helpful/broken votes not built. | #6 |
| Accessibility (high-contrast themes, settings panel, keyboard & screen-reader support, automated checks) | Built: WCAG AAA High Contrast Light & Dark palettes, WCAG AA contrast fixes across all existing palettes, `prefers-contrast: more` & `forced-colors` support, Okabe–Ito colour-blind mode, Accessibility settings panel (text size 90–150%, Atkinson Hyperlegible dyslexia font, relaxed spacing, reading guide, read-as-text, reduce motion/transparency; persisted in `arsenal-a11y` and included in backups), focus traps, `?` keyboard shortcuts help, 3D keyboard orbit/zoom/reset, past-paper alt text & read-as-text view, HR diagram data table, Kernel `aria-live` log, `/accessibility/` statement, and `scripts/a11y-check.mjs` (`axe-core` + contrast check) in `pnpm run build`. Manual NVDA/VoiceOver/Windows High Contrast pass still to run on a real device. | #65 |

## Ideas list (not started, nobody assigned)

Pick one by opening an issue first.

- **Physics labs:** Stress–Strain Bench (WPH11), Wave Tank (WPH12), Collision Track, Charged Particle Chamber, Capacitor Discharge (WPH14), SHM Oscillator, Decay Simulator (WPH15), Uncertainty Calculator (WPH13/16).
- **Chemistry labs:** Electrochem (WCH15), Spectra (WCH12/14), Group Chemistry Bench (WCH12), 3D mechanism player (check overlap with Carbon Alchemy).
- **Maths labs:** Calculus (P1–P4), Further Pure (FP1–FP3), 3D Vectors, Trig Circle. Principle: teach the Edexcel *method*, not plain graphing.
- **Revision notes:** a new content type, likely its own section.
