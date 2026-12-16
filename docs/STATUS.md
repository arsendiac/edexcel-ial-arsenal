# Status

Where the project stands, so a maintainer (or their agent) can pick up work without asking. **Keep it current:**
when you finish or park something, update the line here in the same PR. Dates are when the state was last true.
Open work lives in [GitHub issues](https://github.com/TheCodeHeist/edexcel-ial-arsenal/issues) and on the
[project board](https://github.com/users/TheCodeHeist/projects/1); this page is the summary.

_Last updated: 2026-12-16._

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
| Solve mode (pen pad, typed answers, Kernel marking) on papers and mocks | Done. Owner closed #1 on 2026-12-10. New bugs or ideas go in new issues. | #1 |
| Maths typesetting for typed answers | **In progress** (2026-12-13). Live: part 1 (format, typeset preview and self-marking view, aligned working, units, `\ce{}`, shape buttons, LaTeX to Kernel, #44) and part 2 (MathLive equation panel, lazy-loaded, tap an equation to edit it, #46). The owner found MathLive's own phone keyboard off-brand and fiddly, so ours replaces it (`src/lib/papers/mathKeyboard.ts`, `src/styles/mathfield.css`) in its PR. Next: try it on real phones (iOS Safari too) and a screen reader, then close #42. | #42 |
| Kernel (AI helper, student's own Puter account, Gemini key, or OpenRouter/Groq/Mistral/Cerebras/custom key) incl. voice typing | Live (beta). "Other key" tested against a local fake server only; not yet with real keys. | #2 closed |
| Hand-off to the student's own Claude/ChatGPT/Gemini when Kernel can't answer, and `/llms.txt` for AI assistants | Built; copies the chat (as one picture with the question and mark scheme when there is one) | |
| "Copy for Claude, ChatGPT or Gemini" button beside every "Ask Kernel" (papers, topics, MCQ "why", Mechanics, Stats and Graph Labs, the phone lab menu): one picture with the prompt, question and mark scheme; a PDF (Share / Save) for long questions; text for labs | Built. Tested in a local browser with the clipboard stubbed; pasting into the real apps and Share on a phone still to check | |
| MCQ explanations (`mcq-why/`) | Pilot live on two papers (WPH11 and WCH11 June 2023). Scale-up to ~2,900 MCQs **on hold** until the owner says go (it runs on their AI quota). Plan in [maintaining.md](maintaining.md#mcq-explanations). | #4 |
| Community contributions (issue forms → bot → PR) | Existing account-based workflow remains live. Fork account-free sandbox: all five live iPhone submissions, browser receipt persistence and cross-session duplicate rejection passed (2026-12-16). Moderation integration in development; full regression, real isolated Actions acceptance, same-receipt server recovery and upstream review still outstanding. Gateway disabled. **Keep #8 open.** | #8 |
| Difficulty ratings | Not started. Would be a new contribution kind (see CONTRIBUTING "Changing a form"). | #5 |
| Topic resources ("Learn it" box) | Built: "Learn it" box on topic pages, a Resources page per subject (`/papers/<s>/resources/`), Kernel's `find_resources`, "Learn it" links after lost marks, weekly dead-link check. **No resources yet**: seeding needs real suggestions from students and testers. Videos play on the page; Drive files and frameable PDFs preview. Whole-unit guides take a unit code. Recall questions ("Check yourself") via the `recall` form. Helpful/broken votes not built. | #6 |
| Accessibility (high-contrast themes, settings panel, keyboard & screen-reader support, automated checks) | Built: WCAG AAA High Contrast Light & Dark palettes, WCAG AA contrast fixes across all existing palettes, `prefers-contrast: more` & `forced-colors` support, Okabe–Ito colour-blind mode, Accessibility settings panel (text size 90–150%, Atkinson Hyperlegible dyslexia font, relaxed spacing, reading guide, read-as-text, reduce motion/transparency; persisted in `arsenal-a11y` and included in backups), focus traps, `?` keyboard shortcuts help, 3D keyboard orbit/zoom/reset, past-paper alt text & read-as-text view, HR diagram data table, Kernel `aria-live` log, `/accessibility/` statement, and `scripts/a11y-check.mjs` (`axe-core` + contrast check) in `pnpm run build`. Manual NVDA/VoiceOver/Windows High Contrast pass still to run on a real device. | #65 |

## Ideas list (not started, nobody assigned)

Pick one by opening an issue first.

- **Physics labs:** Stress–Strain Bench (WPH11), Wave Tank (WPH12), Collision Track, Charged Particle Chamber, Capacitor Discharge (WPH14), SHM Oscillator, Decay Simulator (WPH15), Uncertainty Calculator (WPH13/16).
- **Chemistry labs:** Electrochem (WCH15), Spectra (WCH12/14), Group Chemistry Bench (WCH12), 3D mechanism player (check overlap with Carbon Alchemy).
- **Maths labs:** Calculus (P1–P4), Further Pure (FP1–FP3), 3D Vectors, Trig Circle. Principle: teach the Edexcel *method*, not plain graphing.
- **Revision notes:** a new content type, likely its own section.
