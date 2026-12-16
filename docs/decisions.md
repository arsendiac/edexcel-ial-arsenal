# Decisions

Choices that look odd until you know why. Before "fixing" one of these, open an issue: they were made on purpose,
usually after the alternative was tried. Add a short entry when you make a new decision of this kind.

## The site

- **No backend, no site-owned keys, ever.** The project has no funding and its maintainers may step away for months;
  anything that bills monthly or holds a key would die or leak. Kernel runs on the student's own Puter account,
  Gemini key, or key for another service with a free plan (OpenRouter, Groq, Mistral, Cerebras, or any
  OpenAI-format address). A service is only added as a preset if its API accepts calls straight from a browser
  (CORS); GitHub Models doesn't, so it isn't one. Shared key pools and multiple free accounts were rejected (free
  quotas are tiny, and farming accounts breaks terms of service).
- **Static Astro + Svelte 5 runes, deployed by Vercel on every push to `main`.** Every push is a full deploy of
  ~170 MB on the free tier, so batch small changes into one push rather than pushing ten times an hour.
- **Page changes in the redesign are cross-document view transitions, not a single-page app.** The site stays plain
  static pages (no client router), and the flat shell (`Shell.astro`, `flat.css`) animates between them: the bar
  stays put, the content swaps, and the new page's first frame waits until its content has arrived
  (`rel="expect" blocking="render"`). `<main>` gets its transition name only while a transition runs
  (`src/scripts/boot-transitions.js`), because a permanent name makes it a stacking context and traps its modals
  under the bar. Pages arriving through a transition skip their load animations (`vt-in`). Links are prerendered on
  hover by speculation rules (`src/lib/speculation.ts`), so the shell uses `PageAnalytics.astro` instead of
  `<Analytics />`: the stock component would count every hovered link as a visit.
- **Past papers are their own section** (`/papers/<subject>/…`), not per subject. Old `/<subject>/papers` URLs
  redirect via `astro.config.mjs`.
- **One tool per topic area, gated by switches**, rather than many tiny tools. Circuit Builder holds every circuit
  topic behind a "+ Unit 4" switch; new circuit features go there. Its solver and board are meant for reuse.
- **Labs follow the student's course, not "the full science".** Beyond-spec content carries a dashed "beyond"
  chip. Where the spec simplifies (for example star life cycles by mass), we follow Edexcel's version.
- **A Content Security Policy guards every page** (`security.csp` in `astro.config.mjs`, plus headers in
  `vercel.json`). Scripts run only from the site, from inline scripts Astro hashes at build time, and from an
  allowlist (Puter, GeoGebra, jsdelivr). A new external script, or a new inline `onclick=`-style handler, is
  blocked until it's added there; prefer `addEventListener` to inline handlers. Vercel's `<Analytics />` and
  `<SpeedInsights />` sit at the end of `<body>`: in `<head>` their custom elements push the CSP `<meta>` into
  `<body>`, where browsers ignore it. Astro does **not** hash `is:inline` scripts: an inline script must go
  through `set:html` with its hash added by `Astro.csp.insertScriptHash` (see the before-first-paint script in
  `src/layouts/Base.astro` and `src/lib/cspInline.ts`). The Graph Lab is the one exception to the strict rule:
  GeoGebra writes inline scripts that change on every load, so `src/pages/maths/graph-lab.astro` allows inline
  `<script>` elements on that page only (`script-src-elem 'unsafe-inline'`). Test any CSP change in a real
  browser with the console open, on a page with GeoGebra too.
- **Typed answers are kept as text with LaTeX between dollar signs** (#42, owner, 2026-12-13). That one format
  works for Markdown, KaTeX, Kernel and the saved-copy files. Answers typed before #42 are the same format with
  no dollar signs, so they still work. Outside the dollar signs, `src/lib/papers/typedMath.ts` guesses which words
  are maths ("quick syntax": `v^2`, `sqrt(2)`, `3x10^8`, units after a number, working one step per line lined up
  at `=`). It leaves words alone when unsure, because maths shown as plain text is less harmful than prose shown
  as maths. **Kernel gets the answer as the preview showed it** (LaTeX), with the raw typing underneath, because
  that is what the student saw and kept. The visual equation editor opens as a popover from the Type box and puts
  `$...$` into the text. It is not a third mode beside Type and Write.
- **Accessibility and motion:** every animation must stop under the Eco preset and under Reduced Motion. All eight palettes meet WCAG 2.1 AA (4.5:1) on both `--bg` and `--surf`, and the High Contrast palette (`hc`) meets WCAG AAA (7:1). Accessibility preferences (`arsenal-a11y`) default to OS signals (`prefers-contrast: more`, `prefers-reduced-motion: reduce`, `prefers-reduced-transparency: reduce`) and are restored before first paint in `boot-site.js` / `boot-sim.js`. Colour-blind mode overrides `--good`/`--bad` and `--ch1`–`--ch8` with an Okabe–Ito palette and pairs right/wrong states with ✓/✕ markers. `scripts/a11y-check.mjs` enforces palette contrast and runs `axe-core` on key built pages during `pnpm run build`.
- **The sidebar layout for Kernel was rejected** ("awful"); it's a floating messenger-style window. Kernel never
  answers a lab's quiz or predict questions unless asked directly.
- **Students' own AI subscriptions are reached by copying the question, never by API or a new tab.** Claude,
  ChatGPT and Gemini subscriptions work only inside their apps, and their APIs bill separately. So every "Ask
  Kernel" button has a copy button beside it. The site doesn't open the app: students who keep their chats
  organised didn't want a new tab on every click. For a past-paper question it copies **one picture**: the prompt
  drawn as text at the top, then the question's crops, then the mark scheme's. That is because these apps can't
  see a picture behind a link (they read the page's text, so links to our crops showed them nothing), and a paste
  carries one thing only: text plus a picture on the clipboard together, and HTML with the picture inside, were
  tried in all three apps and each kept just one. **Long questions go as a PDF instead** (`long` in the question's
  `data-kernel`, set by `src/lib/kernel/context.ts` when the crops pass about 2,800 px at the picture's width):
  the apps shrink a big picture to a pixel budget (about 1.15 MP for Claude, 2048 px for ChatGPT), so a Biology
  Unit 5 article question as one picture ended up unreadable. A web page can't put a file on the clipboard
  (Chrome refuses `application/pdf`; only text, HTML and PNG are allowed), so the text is copied and the card
  offers "Share to app" (the share sheet, phones) and "Save PDF". That is about 2,300 of 7,500 whole questions
  and 1,000 of 21,000 single parts. Labs copy text, as they have no pictures. The card always says what was
  copied and why; Kernel's settings explain the button too. Logos (in the card)
  are monochrome in `currentColor`, from Simple Icons (CC0) and Bootstrap Icons (MIT), only to name the apps;
  Remix Icon's set was rejected because its licence forbids using its icons as brand marks. The card is a popover
  so a scrolling toolbar, a card or Kernel's panel can't clip it.

## Past papers

- **Crops live in a separate public repo** (`TheCodeHeist/edexcel-ial-arsenal-data`, served by GitHub Pages), as
  small greyscale WebP. No paid storage. **Push crops before the registry**, or the site shows broken images.
- **Credit is a moral obligation, not small print.** Pearson owns the papers; PaperLords and Physics & Maths Tutor
  shared them. Every paper page names and links its archive. Our mock PDFs carry our logo, never Pearson's.
- **Every PDF we make carries a faint diagonal watermark** (2026-12-14): "Edexcel IAL Arsenal" and the site's
  address across each page of the mock and question-bank papers and mark schemes, drawn over the scans at low
  opacity so the questions stay readable. A printed page passed around still says where it came from and that it was
  free. The Kernel hand-off PDF (sent to another AI, not printed) has none, so nothing gets in the AI's way.
- **Every PDF cover has a QR code to its page on the site** (2026-12-14), in the foot beside the credit: the mock's
  link (its seed and options, so the same questions) or the question-bank selection's link. A printed paper often
  travels without its mark scheme; the code leads back to it. Drawn as vector squares with `uqr` (MIT, no
  dependencies, loaded only when a PDF is made).
- **PaperLords is the primary source but its robots.txt blocks AI agents**, so only the owner runs its scraper and
  downloader. PMT is fine for anyone. PaperLords sometimes links the wrong PDF, so every file is checked against
  its own cover (`verify.py`) before cutting.
- **A scanned paper is cut from an invisible OCR layer, not retyped** (2026-12-14, WBI14 June 2026, which has
  no other copy: PMT doesn't have it). `ocr.py` lays Tesseract's words, the dotted answer lines and figure boxes
  over the untouched scan, so students see Pearson's own page and the normal cutter and checks run on it. Its
  questions are all looked at by a person, as the OCR can misread.
- **Current spec only; no old-spec papers** (owner, 2026-12-12, #40). Old-spec units (WPH01–06, WCH01–06,
  C12/C34 and the rest) don't line up with today's spec points: some topics were dropped or moved and the units
  are split differently. Mixed in, a search for a current spec point would turn up questions students won't be
  examined on. Every question also goes through the full cut, read, review and tag pass, so adding about
  2012–2018 would mean hundreds more papers. Students who want them are pointed to Physics & Maths Tutor.
- **Missing data is a limitation, not a hunt.** If no mark scheme exists, record it (`notes.json`, shown with a
  "!") and move on. A paper with no mark scheme yet goes live on its question paper and stays out of mocks.
- **Generated vs human-owned files.** `registry/<s>/papers/*.json` is rebuilt by the pipeline; anything a person or
  reviewer decides goes in the human layers (`reviews/`, `tags/`, `ai/`, `mcq-why/`, `notes.json`,
  `resources.json`), which `reviews.apply()` merges in. Verdicts are fingerprinted, so a re-cut question comes back
  for review on its own.
- **AI does the bulk, people do the risky part.** `risks.py` sends questions with a reason to doubt to a person;
  the rest go to AI readers, and any concern they raise sends the question to a person. Only `machine` and `human`
  questions reach the site.
- **When readers diagnose a cutting fault, fix the segmenter** rather than handing the question to a person.
  Group concerns by cause, fix, re-cut, diff against the previous cut (`recut.py`, `survey.py`), then re-read.
- **Biology papers go ahead without a maintainer who took Biology** (owner, 2026-12-10, #18). The pipeline's
  checks are the same as for the other subjects, but a Biology student reviewing the topic tags and marking is
  still wanted, and Biology labs stay on hold until one joins.
- **Biology MCQs are 1-mark parts inside structured questions**, not a section of their own. A part is an MCQ
  only when its mark-scheme row says so ("the correct answer is…", a wrong-option line, "Computer") or it prints
  options A to D and the scheme names one letter. The key always comes from the scheme; two letters give no key.
  Whether a part is an MCQ is the pipeline's call, not the AI reader's.
- **WBI15's pre-released article** is shown as a panel beside its question (paper, mock, bank, topic pages, Kernel
  and mock PDF), never cut into the question's crops. A paper whose PDF lacks the article keeps that question out
  of mocks and the bank and says so.
- **Biology goes unit by unit, each fully done before the next** (owner, 2026-12-10): WBI15, WBI14, then the AS
  units. The repeat audit was first to wait until all six were in; the owner started it early (2026-12-13), two
  agents at a time, one unit at a time, as each unit's tag audit finishes.
- **A paper and its 'A' sister give a reprinted part the same tags.** The repeat audit only compares parts that
  share a main tag, so a copy tagged differently never meets its original. Found in WBI14/15/16 and aligned in the
  tag-audit layer (2026-12-13).
- **A diagram that holds several MCQs is several MCQ parts** (owner's flag, WBI11 Jan 2019 1(b), 2026-12-13): a
  part worth n marks printing n sub-labels, each with options A to D, is split into n one-mark MCQs keyed from the
  scheme, the diagram shown once as their lead-in. A part whose own crop lies inside that lead-in isn't shown again
  under it (`ownCrops`, in `src/lib/papers/crops.ts`): on the paper page, topic pages, the question bank, mocks and
  their PDFs the lead-in alone stands for those parts (owner, 2026-12-13).
- **A drawing counts only where its clip path shows it** (2026-12-14): a hatched key square's lines are clipped to the
  square but their own boxes reach well past it, and once pulled a chart's foot into the next part (WBI13 Oct 2026
  3(c)(i)). The cutter trims each drawing to its clip. Papers already reviewed whose crops this only tightens are
  re-cut later in a separate PR (owner), as a re-cut sends their changed questions back for checking.
- **WBI13's "draw a table" parts lead with Units (U3.17), then Using the data (U3.7)**, all in the same order, so the
  repeat audit (which groups parts by their first tag) sees them together.
- **A gap in Pearson's own Answer Book gets a note, not an edit**: WBI12 Jan 2026 A leaves 2(a)'s tissue names and
  8(e)(i)'s row label out; the note gives them from the January 2026 paper. Likewise where only shading marks the
  answer (WBI12 Jan 2022 1(c)) or the mark scheme's totals disagree with the paper (WBI13 Jan 2026 Q3).
- **Kind rule:** a "deduce" or "…whether" part whose mark scheme is mostly calculation is `calc`.
- **Insights say "patterns, not predictions".** Repeats count *series*, not papers, because Pearson's 2025–26 'A'
  papers reuse whole questions from 2020–22.
- **MCQ explanations are for students, not examiners:** very short, plain sentences, a reason for every wrong
  letter, no "accept/allow/ECF". Drafted by AI, checked by a second blind pass, unresolved ones go to a person.
- **MCQ explanations are a separate mission, not an intake step** (owner, 2026-12-14). Intake ends at the repeat
  audit, so the past papers themselves get finished first. When the owner starts MCQ explanations they are done
  fully in one go; only then might they join the intake routine for new series.
- **Resources are links, never copies, and never chosen by an agent.** Every entry links to the original and
  credits its maker; it gets in only through a reviewed suggestion. Kernel may recommend only what
  `find_resources` returns. The weekly link check (`check_links.py`) opens an issue but never deletes an entry,
  because a site that is down today may be back tomorrow. YouTube is checked through oEmbed, since a removed
  video's page still answers 200.
- **YouTube videos play on the page, but only after a click.** Until then only the thumbnail loads, so a page of
  many videos stays fast; the player is YouTube's own (youtube-nocookie.com), so the creator keeps the view. PDFs get
  "Preview here" only when their site allows framing (Pearson's and many others don't): `contribute.py` checks the
  headers once, when the resource is suggested, and stores `preview: true`. Google Drive files always preview.
- **Recall questions are written by people, not drafted by AI.** They sit under a resource as a quick self-check,
  labelled "written by students, checked by a maintainer", and come in only through the `recall` form and its PR.
  Nothing a student answers is saved: it's a check, not a score.
- **Insights charts are single-hue** because the site's theme colours fail colour-blind checks as a category set.


## Issue #8 — contribution moderation (development, 2026-12-16)

- Continue with GitHub Issues, the existing registry checker and maintainer-approved PRs. No separate moderation dashboard or permanent private production review repository is planned. The current private sandbox stays isolated and its fixtures are not publishable content. Public account-free intake requires a clear public-visibility notice, limited App scope, a reviewed upstream integration and explicit production activation approval. This development experiment is not a general exception to the project's no-backend production rule.
- Reject stale approval snapshots, preserve existing contribution branches rather than force-pushing them, and keep final PR review as the publication gate. Anonymous or named credit remains voluntary; the App identity is never credited as a student.
