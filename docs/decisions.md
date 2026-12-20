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
- **Between the redesign's hub views, a small router of our own swaps the page in place** (`src/lib/softnav.ts`).
  Some browsers draw an empty frame while they swap documents, whatever the site does (Chromium-based Vivaldi on
  Linux did it on every site, MDN included), so the hub views (home, subjects, past-paper and topic lists, bank,
  mock, insights, resources, about) fetch the next page and swap its `<body>` inside a same-document view transition.
  It's not Astro's `<ClientRouter />`, which Astro doesn't support with its CSP: ours only swaps to a page whose CSP
  is identical, and falls back to a normal load otherwise (or on any error). Paper and topic pages (`hardNav` on
  `Shell`) still load normally, because their scripts expect a fresh document. Page scripts on soft pages register
  with `onPage(import.meta.url, init)` and clean up on its `AbortSignal`; see `docs/maintaining.md`.
- **The redesign has Kernel in the top bar, not as a floating button**, on every screen. The bubble covered counts, buttons
  and question text wherever it sat.
- **A phone turned sideways keeps the phone layout.** There's too little height for the tablet or desktop one, most of
  all in the labs. Desktop Mode still gets the desktop layout (`surface.ts`, repeated in `boot-site.js`).
- **The live version is in `/version.json` only, never in the pages** (`src/lib/update.ts`). Stamped into every page, it would make
  them all new on every deploy, and Vercel keeps a copy of each. A tab notes the version when it opens and offers a refresh when a
  newer one is live. It never refreshes by itself, and stays quiet during a mock.
- **The Solve switch is remembered for papers and for mocks apart** (`solve-on`, `solve-mock-on`): answering a mock on
  the page must not put answer boxes on every paper opened afterwards.
- **The docked booklet stays open from page to page** in the same tab, at the same section and place. Each page has its
  own copy of the panel, so the last one leaves a note in sessionStorage for the next.
- **The question list (paper, topic, mock and bank pages) behaves like the booklet** (owner, 2026-12-16). It's a side
  window or a dropdown, whichever was used last; hiding the side window only tucks it away, so the question bar brings
  it back as a side window. Its width is dragged from the gutter and kept. One controller does all four pages
  (`explorerDock.ts`), with the same rule before first paint in `explorerBoot.ts`.
- **The labs have one version, with two looks.** `boot-sim.js` sets `data-lab-ui="flat"` for students on the new
  design and `flat-lab.css` swaps glass for flat cards; layout and behaviour are the same in both. It isn't
  `data-ui="flat"`, which also turns on docking and other things made for the redesigned pages' bar. Carbon Alchemy's
  Beta phone drawer is an opt-in interaction pilot on that same shared route, not a separate version of the lab.
  Kinetics also opts in for its nine interactive modes: Controls and Learn use d-Block’s shared persistent drawer on
  New Beta phones. The stage stays mounted and undimmed; the Collision experiment selector stays independent on the
  right of the dock. Practice, Classic and larger-screen layouts keep their existing content and controls.
- **The redesign must never be heavier than Classic** (owner, 2026-12-16), judged on a computer with no graphics card and
  a slow processor. So on its pages and in the labs' flat look: nothing moves on its own in the background, nothing
  blurs what's behind it, `:has()` stays off big containers, and scripts don't measure the page while it loads (use an
  observer's first report instead). A device that looks weak also skips the load-in animations (`data-lite`).
- **The fonts are our own files, with no preload** (`src/styles/fonts.css`, `src/assets/fonts/`). They arrive sooner than
  from Google and work offline, and no page view is sent to Google. Preloading them delayed the first text on slow connections.
- **The 404 and offline pages use the new shell for everyone**: one file can't know the student's design, and its links
  take a Classic student back to Classic pages.
- **In light mode flat pages darken muted and subject-coloured text** (`--muted-0`, `--hue-ink` in `flat.css`), because the
  palettes' own values fail contrast as small text on the tinted canvas. Use `--hue-ink` for text, `--hue` for shapes.
- **During a mock the title and intro are hidden, and only one bar sticks** (the mock's bar beside the docked question
  tree, else the question bar, which then carries the clock): the question needs the screen more.
- **Search is a control centre** (owner, 2026-12-16: one box that can "control everything", as versatile as Raycast but
  simpler). Everything it can do is in `src/lib/control/`; `index.ts` says how to add to it. The rules it keeps:
  - It loads after the page has settled, so no page carries it. Papers, topics and resources are a static index
    (`/search.json`), fetched the first time it opens and ranked by `src/lib/searchIndex.ts`.
  - Opening it and pressing Enter must never change a setting. Before anything is typed, the chosen row is always
    something that only opens; entries that change something are marked `changes`.
  - A command says what it understood before it runs, and names any words it couldn't place. Deleting or resetting takes
    a second press.
  - Quick answers show how the sum was read (2π binds tighter than ÷, as on an exam calculator) and which constants were
    used, from the data booklet. What could mean two things isn't guessed: `e` on its own gives no answer, "mr co2" gives
    both Co₂ and CO₂. °C to K adds 273, and an answer that uses a constant rounded to 3 s.f. is given to 3 s.f.
  - Page actions press the page's own buttons, so the two can't drift apart.
- **A mock's clock doesn't count time away.** It's saved in the browser and carries on from where it stood after a
  reload, Back or a visit to another page (`MockPaper.svelte`, `mock-timer`). Only the last mock's clock is kept.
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
- **Kernel is told what's on screen with every message** (`src/lib/kernel/view.ts`): the page, the paper, the question in
  front of the student and its words. It isn't sent the pictures until it opens the question, because they're the
  costly part of the student's own allowance. The words come from the PDFs' text, where equations and diagrams are
  garbled, so every place that gives Kernel that text says so and tells it to open the question before working it out.
  A page that shows questions must name each card's question in `data-kq` (or have an "Ask Kernel" button).
- **Kernel gets the last photo again with each follow-up**, so "what about line 3?" works. Only the last one, and only while
  its message is among the ten Kernel is told about, because every picture costs some of the student's allowance. Photos are
  kept in IndexedDB on the device (`src/lib/kernel/photos.ts`) and go when their chat does.
- **Kernel helps step by step unless the student picks another way** (owner, 2026-12-16): all the steps in one message, or one at a
  time if they ask. Their choice is kept. What a message plainly asks for still wins.
- **"Quiz me" is run by the site, not the AI** (`src/lib/kernel/quiz.ts`). Questions are the printed ones and keys are the mark
  schemes', so nothing is made up, and it works signed out. For a hint, Kernel is given neither the key nor the mark scheme.
- **"Simpler", "Shorter" and "More detail" are sent as ordinary messages**, so the first answer stays to compare with. Only "Try again"
  replaces an answer, and the old one can be brought back, so a failed or worse second try loses nothing.
- **A message takes four pictures at most**, because each costs some of the student's allowance. On Puter, several go as a list
  of separate pictures; stacked into one like a single photo is, they'd be too tall to read.
- **On the redesign, Kernel is a window beside the page** (owner, 2026-12-16), opened by the glowing "Ask" button in the top bar.
  There is no floating bubble there: it covered the paper and looked like a support chat. It can pop out as a floating
  window, which moves by its header and resizes from every edge (owner, 2026-12-16; also on Classic and in the labs). An earlier sidebar was rejected as "awful"; this one is the booklet's window, not a drawer of its own.
- **Kernel and the booklet share one side window, with tabs** (`src/lib/ui/sideWindow.svelte.ts`). With the question list open
  too, a third side window would leave the paper unreadable. Both use the same width.
- **The Ask button's ring holds still at rest.** It turns once as the page loads, on hover, and while Kernel answers. A light
  that never stops keeps weak devices busy, which is why the redesign's background glow was stopped too.
- **Classic pages and the labs keep the bubble and the floating window.** Kernel never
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
  so a scrolling toolbar, a card or Kernel's panel can't clip it. **A whole Kernel chat** can be taken along the same
  way. Past 1,500 characters it goes as text with a PDF of the question, because a long chat drawn into the picture
  would be too small to read. It is a copy, not a live link, and nothing comes back into Kernel.
- **Outside AIs get small linked text pages, not a connector or one big file.** A connector (MCP) needs a server,
  which we don't run. `/kernel/index.json` is about 690 KB, too much for a chat app to read in one go, and Claude
  opens only addresses it has already seen in the chat, so it can't build a paper's address from a pattern. So
  `/llms.txt` links to a subject, then a unit, then one paper (about 15 KB), each by full address. The pages say
  that the text is machine-read and that written mark scheme answers aren't in it, so the AI asks or opens the PDF
  instead of guessing. Physics, Chemistry and Biology have them (owner, 2026-12-17). **Maths doesn't**: its
  equations come out in pieces, and some questions lose theirs altogether, which invites an AI to make one up.
  Gemini opened a paper's page from its own address but not by following links (owner, 2026-12-17), so prompts always
  carry the paper's address, never a trail to it.
- **WebMCP is the connector we can have** (owner, 2026-12-17). The browser runs the tools in the open page, so it needs no
  server. It offers Kernel's own tools and the open lab's, so there is one set to keep right, with shorter descriptions and
  without the quiz (it runs in Kernel's chat) or clicking (a browser's AI has its own). The API is still a draft: Chrome and
  Edge have it on `document.modelContext`, while the spec moved it to `window.toolManager` with the fields nested. We send both shapes.
  Some lab tools' descriptions are longer than Chrome's suggested 500 characters, because that is where the AI learns how to wire a circuit.
- **A paper's symbols are read from the font, never mended afterwards.** The wrong characters are often ordinary ones
  (`O` for =, `3` for −), and the same code can be ≤ in one paper and ≥ in the next, so search and replace would put
  wrong maths in front of students. `pipeline/symbols.py` names each glyph by its number in the original font, and
  Claude looked at a picture of every one. The layout still comes from the PDF as it is: mended fonts moved some crop edges by
  a point, which would have lapsed their reviews.
- **A whole paper goes to an outside AI as one PDF, made in the browser** (`src/lib/kernel/ownAi.ts`). Each question is
  followed by its own mark scheme, not all the questions and then all the answers, because an app may hand the AI only
  a few pages. Several ChatGPT plans read only a PDF's words (OpenAI's help pages), so each question's text lies
  invisibly behind its picture, and the prompt asks the AI to say if it can't see the pictures. If one picture won't load,
  no PDF is made: the AI would guess at the gap. Topics and searches work the same way and stop at about 90 pages,
  because Claude reads a PDF's pictures only up to 100; the pack and the page both say how many questions fitted. "About me" goes into the tutor instructions only if the student ticks it.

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
  headers only after maintainer approval and stores `preview: true`. Direct PDF previews require HTTPS and suppress the referrer; Chromium's native PDF viewer requires an unsandboxed frame. Google Drive files retain their fixed viewer.
- **Recall questions are written by people, not drafted by AI.** They sit under a resource as a quick self-check,
  labelled "written by students, checked by a maintainer", and come in only through the `recall` form and its PR.
  Nothing a student answers is saved: it's a check, not a score.
- **Insights charts are single-hue** because the site's theme colours fail colour-blind checks as a category set.

## Issue #8 — one route for every suggestion (2026-12-17)

- Every way to contribute opens the same form on the site, with the same five choices in the same words, and the owner
  wants nothing to land on GitHub's own issue forms. Most students have never used GitHub, and one sent a feature request
  through the resource form. Links go to `/contribute/?do=…`, so a new tab opens the same form. Don't link to `issues/new`
  from a page; the build checks this.
- The choices stay at the top of the form wherever it's opened from, so a wrong button costs one press. Switching keeps
  what was typed.
- The last step is an ordinary GitHub post, already written. GitHub can't prefill an issue form's dropdowns, so students
  had to answer those twice. Its first line is a hidden marker that tells the bot the kind; only the first line counts,
  and labels already on the issue win.
- The limit for carrying a post over in the link is set by GitHub's sign-in page, not the issue page: signed out, a link
  of about 5,000 characters gave an error or lost the post. Longer ones are copied and pasted.
- GitHub's own issue forms were removed (owner, 2026-12-17), so "New issue" on GitHub points to the site too. Blank
  issues must stay on in `.github/ISSUE_TEMPLATE/config.yml`: the site's posts are blank issues with the text filled in.
- Papers, questions and resources are picked from lists, never typed: students don't know our ids (`WPH11_2019_01`, `r15`).
  The lists are small static files of their own (`src/pages/suggest/`) because Kernel's index is many times the size.
- The form repeats the bot's checks (`suggestionData.ts`) so a mistake shows before it's posted. It must never be stricter
  than `contribute.py`, which stays the authority; `test-suggestion-data.mjs` compares them.
- A half-written suggestion is kept in the tab until it's posted, under the button it came from. A draft about one question
  must not turn up under another.
- The form needs JavaScript, and the Contribute page says so. There is no second route to keep working without it.
- Official production origins can hand over to GitHub; test copies of the site only show the check step.

## Issue #8 — the suggestion gateway (2026-12-17)

Live since 2026-12-18, with a yes from both maintainers.

- The gateway in `gateway/` is the one exception to "client-side only". Most students have no GitHub account, and a page
  can't post to GitHub for them without holding a key. It may only pass suggestions on. Accounts, saved work, AI and
  anything else that would like a server are still a no.
- The site can't depend on it. Closed, broken or over a limit, the form still offers GitHub.
- It runs on the owner's Cloudflare account, next to the GitHub App and the queue repo the owner already has, on the free
  plan with no card, so the worst a flood can do is stop it. It's based on what arsendiac's sandbox Worker proved.
- Posts land in a private queue first, so nobody can put words on the public repo without a maintainer reading them.
  A maintainer's `publish` label copies one across, and then the usual `approved` label and PR still apply.
- It stores no suggestion text, names or IP addresses. The ledger has keyed hashes: one per suggestion for 30 days, to
  stop double posts, and one per connection, different each day and deleted the next, to count to the daily limit.
- Students who send this way can't be credited by GitHub username, because nothing proves it's theirs.
- The Worker runs the form's own checking code instead of a copy. Two copies would drift, and the student would get an
  error the form didn't warn about.
- The form asks the gateway if it's open each time the form is opened, and shows Send only after a yes. Anything else
  leaves the GitHub route as it was. Its code and Cloudflare's script load only when a form is opened.
- It checks the queue every ten minutes instead of using GitHub webhooks: one less public address and secret.
- The daily limit per connection is 20, not 3, because a whole school can share one address.

## Issue #8 — moderation and resource safety (2026-12-17)

- Keep the existing GitHub issue-to-PR flow and human registry layers. Restrict check and apply job permissions
  separately; only a human maintainer can approve, and current issue state, author, kind and body must still
  match the approval before applying and before pushing. Never replace an existing contribution branch.
- Check unapproved resources without network access. Approved PDF frame probes and weekly link checks share
  public-address-only DNS resolution, pinned connections and bounded, revalidated redirects. Frame compatibility
  is not a malware scan. Direct PDF previews are HTTPS-only with no referrer and no sandbox attribute for native PDF viewer compatibility; the fixed Drive
  viewer keeps the capabilities it needs. A failed weekly check must not close a previous report.
- Accept an App author only when the owner has configured its exact login, with explicit anonymous or named
  credit. No gateway, App credentials, repository variables, production settings or registry content are changed
  in U3. Live issue-to-PR verification must use isolated fixtures, not the production registry.

