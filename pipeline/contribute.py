"""Community contributions: turn a suggestion posted on GitHub into registry data.

Anyone with a GitHub account can suggest a fix, a resource or an MCQ explanation from the site: each "Suggest"
button opens the site's form (src/components/contribute/ContributionDialog.astro), which writes the post. The
workflow in .github/workflows/contribution.yml then runs this script:

    python pipeline/contribute.py check --kind correction --body body.md
        Reads the form, checks it against the registry and prints JSON: {"ok", "manual", "comment"}. `comment`
        is a Markdown reply for the issue: what would change, or what the contributor needs to fix.

    python pipeline/contribute.py apply --kind correction --body body.md --issue 12 --author someone
        Once a maintainer labels the issue `approved`: writes the change into the registry and prints JSON:
        {"title", "body"} for the pull request. Nothing goes live until that PR is merged.

    python pipeline/contribute.py credit --kind correction --body body.md --issue 12 --author someone
        For a fix a maintainer made by hand: adds the person to registry/contributors.json, if they asked for credit.

Kinds (one per form): correction, resource, mcq-explanation, recall. Feedback issues are never applied.

Where each change lands, so the pipeline never overwrites it:
    MCQ answer / topic tags  registry/<subject>/reviews/<id>.json `parts` (the same layer review.py writes), then
                             re-applied to registry/<subject>/papers/<id>.json. A key fix also drops that part's
                             MCQ explanation, since it explained the old key.
    resource                 registry/<subject>/resources.json
    recall questions         registry/<subject>/recall.json, keyed by the resource they're about
    MCQ explanation          registry/<subject>/mcq-why/<id>.json
    credit                   registry/contributors.json (only when the contributor asked to be credited)
Pictures, mark-scheme mismatches and "something else" need a person with the pipeline: they are never applied.

The issue body is untrusted text. It is only parsed here (never passed to a shell), every value is checked
against the registry, links must be http(s), and text is length-limited and flattened to one line.

Standard library only, so the workflow needs no install step.
"""

import argparse
import json
import re
import sys
import os
import http.client
from datetime import date
from pathlib import Path
from urllib.parse import urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))
import reviews  # noqa: E402
from resource_safety import UnsafeResourceURL, validate_url, probe  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
REG = ROOT / "registry"
SITE = "https://ial-arsenal.thecodeheist.is-a.dev"
SUBJECTS = {"physics": "Physics", "chemistry": "Chemistry", "biology": "Biology", "maths": "Maths"}
LETTERS = ("A", "B", "C", "D")

# The form's field labels (the "### Heading" lines in a post) → our field ids. Kept in step with
# src/lib/correctionDraft.ts and suggestionDraft.ts; scripts/test-contribution-post.mjs checks they're known here.
FIELDS = {
    "Paper": "paper",
    "Question or part": "part",
    "What's wrong?": "what",
    "Correct MCQ answer": "answer",
    "Correct topics": "topics",
    "Tell us more": "details",
    "Page": "page",
    "Subject": "subject",
    "Spec points": "points",
    "Link": "url",
    "Title": "title",
    "Type": "type",
    "Made by": "creator",
    "Start at": "time",
    "Why it's good": "why",
    "The key idea": "idea",
    "Why the answer is right": "right",
    "Why A is wrong": "wrong_A",
    "Why B is wrong": "wrong_B",
    "Why C is wrong": "wrong_C",
    "Why D is wrong": "wrong_D",
    "Resource": "resource",
    "Questions": "questions",
    "Credit": "credit",
    "Name to show": "name",
    "Checks": "checks",
}

WHAT = {
    "The MCQ answer is wrong": "key",
    "The topic tags are wrong": "topics",
    "A picture is cut off, missing or wrong": "crop",
    "The mark scheme doesn't match the question": "ms",
    "Something else": "other",
}
TYPES = {
    "Video": "video",
    "Lecture or playlist": "lecture",
    "Notes or revision sheet": "notes",
    "Worked examples": "examples",
    "Interactive or simulation": "interactive",
    "Something else": "other",
}
PAPER_RE = re.compile(r"W[A-Z]{2}\d{2}_\d{4}_\d{2}(_[A-Z])?")


class Invalid(Exception):
    """A problem the contributor can fix by editing the issue."""


# ---------- reading the form ----------

def parse(body):
    """Issue-form body → {field id: value}. Empty answers ("_No response_") come out as ""."""
    out, key, buf = {}, None, []

    def flush():
        if key is not None:
            text = "\n".join(buf).strip()
            out[key] = "" if text == "_No response_" else text

    for line in body.replace("\r\n", "\n").split("\n"):
        m = re.match(r"^###\s+(.+?)\s*$", line)
        if m and m.group(1) in FIELDS:
            flush()
            key, buf = FIELDS[m.group(1)], []
            if key in out:
                raise Invalid("Repeated form field: " + m.group(1) + ". Keep one answer per field.")
        elif key is not None:
            buf.append(line)
    flush()
    return out


def one_line(text, limit, what, required=False, minimum=0):
    text = " ".join((text or "").split())
    if required and not text:
        raise Invalid(f"**{what}** is empty.")
    if text and len(text) < minimum:
        raise Invalid(f"**{what}** is very short: say a little more (at least {minimum} characters).")
    if len(text) > limit:
        raise Invalid(f"**{what}** is too long ({len(text)} characters; keep it under {limit}).")
    return text


def norm_label(text):
    """'12 b i', '12b(i)', '12 (b)(i)', 'Q12bi' → '12(b)(i)'; '3' → '3'. Returns '' if it doesn't look like a label."""
    t = re.sub(r"^(question|q)\s*", "", (text or "").strip().lower())
    m = re.fullmatch(r"(\d+)([\sa-z()]*)", t)
    if not m:
        return ""
    rest = m.group(2)
    if "(" in rest or ")" in rest:
        bits = re.findall(r"[a-z]+", rest)
    else:
        bits = rest.split()
        if len(bits) == 1 and len(bits[0]) > 1:
            bits = [bits[0][0], bits[0][1:]]                 # '12bi' → b, i
    return m.group(1) + "".join(f"({b})" for b in bits)


def credit_of(form, author):
    """{"name", "github"?} or None, from the form's Credit choice."""
    choice = form.get("credit", "")
    if choice.startswith("Don't"):
        return None
    if choice == "The name below":
        name = re.sub(r"[<>\[\]()*_`#|\\]", "", form.get("name", ""))
        name = one_line(name, 40, "Name to show", required=True)
        return {"name": name}
    return {"name": author, "github": author} if author else None


def validated_author(author, author_type, configured_app):
    """Only the configured App bot is accepted; never give it contributor credit."""
    if author_type == "Bot" or author.endswith("[bot]"):
        if (author_type == "Bot" and configured_app and author == configured_app
                and re.fullmatch(r"[A-Za-z0-9-]{1,39}\[bot\]", author)):
            return ""
        raise Invalid("Unrecognised contribution bot.")
    if author_type not in ("", "User") or not re.fullmatch(r"[A-Za-z0-9-]{0,39}", author):
        raise Invalid("Invalid contribution author.")
    return author


def validated_contribution_author(body, author, author_type, configured_app):
    """Keep account-free credit explicit; an issue marker is never proof of identity."""
    resolved = validated_author(author, author_type, configured_app)
    if author_type == "Bot":
        form = parse(body)
        if form.get("credit") not in ("Don't credit me", "The name below"):
            raise Invalid("Account-free contributions must choose anonymous or named credit.")
        if form["credit"] == "Don't credit me" and form.get("name"):
            raise Invalid("Remove the credit name for an anonymous contribution.")
        credit_of(form, resolved)
    return resolved


# ---------- the registry ----------

def find_paper(text):
    pid = (text or "").strip().upper().replace(" ", "_")
    m = PAPER_RE.search(pid)
    if not m:
        raise Invalid("**Paper** should be a paper code like `WPH11_2019_01` (it's in the page address).")
    pid = m.group(0)
    for s in SUBJECTS:
        f = REG / s / "papers" / f"{pid}.json"
        if f.exists():
            return json.loads(f.read_text()), f
    raise Invalid(f"There's no paper `{pid}` on the site.")


def find_part(paper, text, whole_question_ok=False):
    label = norm_label(text)
    if not label:
        raise Invalid("**Question or part** should look like `3` or `12(b)(i)`.")
    for q in paper["questions"]:
        for p in q["parts"]:
            if p["label"] == label:
                return q, p
    if whole_question_ok:
        for q in paper["questions"]:
            if str(q["number"]) == label:
                return q, None
    labels = ", ".join(f"`{p['label']}`" for q in paper["questions"] for p in q["parts"])
    raise Invalid(f"`{label}` isn't a part of {paper['id']}. Its parts are: {labels}.")


def topic_index(subject):
    data = json.loads((REG / subject / "topics.json").read_text())
    return {p["id"]: {**p, "group": f"{u['code']} {g['id']}"} for u in data["units"] for g in u["groups"]
            for p in g["points"]}


def expand_ranges(ids, order):
    """'1.1-1.12' becomes every spec point from 1.1 to 1.12 in spec order, since students write a whole topic that
    way. Either end that isn't a spec point, or a range that runs backwards, is left as it was, so it's reported."""
    pos = {p: i for i, p in enumerate(order)}
    out = []
    for i in ids:
        a, _, b = i.replace("\u2013", "-").partition("-")
        if b and a.strip() in pos and b.strip() in pos and pos[a.strip()] <= pos[b.strip()]:
            out += order[pos[a.strip()]:pos[b.strip()] + 1]
        else:
            out.append(i)
    return out


def topic_end(index, order):
    """The last spec point of the subject's first topic, for an example in that subject's own numbering."""
    return [p for p in order if index[p]["group"] == index[order[0]]["group"]][-1]


def parse_points(subject, text, what, units=False):
    """Spec point ids from a form field. With `units` (a resource), a unit code (WPH14) is allowed too, for
    something that covers a whole unit such as a revision guide, and any number of points from one topic, for
    notes on a whole topic. Otherwise at most 6, to keep a part's topics or a resource's reach focused."""
    index = topic_index(subject)
    order = list(index)
    if units:
        data = json.loads((REG / subject / "topics.json").read_text())
        index |= {u["code"]: {"short": f"the whole of {u['code']} {u['title']}"} for u in data["units"]}
    text = re.sub(r"\s*[-\u2013]\s*", "-", text or "")
    ids = [x.strip().rstrip(".") for x in re.split(r"[,;\s]+", text) if x.strip().rstrip(".")]
    if units:
        ids = [i.upper() if re.fullmatch(r"w[a-z]{2}\d{2}", i, re.I) else i for i in ids]
    ids = list(dict.fromkeys(expand_ranges(ids, order)))
    if not ids:
        raise Invalid(f"**{what}** is empty: give the spec point numbers, separated by commas.")
    bad = [i for i in ids if i not in index]
    if bad:
        raise Invalid(f"**{what}**: {', '.join(f'`{b}`' for b in bad)} isn't a {SUBJECTS[subject]} spec point. "
                      f"The numbers are on the Topics page: {SITE}/papers/{subject}/topics/"
                      + (f" For a whole unit, give its code, like `{data['units'][0]['code']}`." if units else ""))
    one_topic = units and len({index[i].get("group", i) for i in ids}) == 1
    if len(ids) > 6 and not one_topic:
        raise Invalid(f"**{what}**: at most 6 spec points"
                      + (f", or any number from one topic (like `{order[0]}-{topic_end(index, order)}`). For a whole unit, give "
                         f"its code, like `{data['units'][0]['code']}`." if units else "."))
    return ids, index


def page_link(paper, q=None):
    return f"{SITE}/papers/{paper['subject']}/{paper['id'].lower()}/" + (f"#q{q['number']}" if q else "")


def pdf_preview(url):
    """Check a maintainer-approved PDF link for frame compatibility, not malware safety.

    The site offers "Preview here" only for PDFs whose server allows other sites to frame them: many (Pearson's
    among them) send X-Frame-Options or a CSP frame-ancestors rule, or force a download, and then a frame shows only
    an error. After approval, the public-address-only probe may set `preview: true`."""
    for method, headers in (("HEAD", {}), ("GET", {"Range": "bytes=0-0"})):
        try:
            status, h = probe(url, method, {"User-Agent": "Mozilla/5.0 (ial-arsenal bot)", **headers})
        except UnsafeResourceURL as e:
            raise Invalid(str(e)) from None
        except (OSError, http.client.HTTPException):
            return None
        if 200 <= status < 300:
            break
        if method == "GET" or status not in (403, 405, 501):
            return None
    else:
        return None
    if "pdf" not in (h.get("content-type") or "").lower():
        return False
    if h.get("x-frame-options") or (h.get("content-disposition") or "").lower().startswith("attachment"):
        return False
    m = re.search(r"frame-ancestors([^;]*)", h.get("content-security-policy") or "", re.I)
    if m and "*" not in m.group(1).split() and urlparse(SITE).netloc not in m.group(1):
        return False
    return True


PREVIEW = pdf_preview       # replaced in the tests, which never touch the network


def write_json(f, data, **kw):
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(json.dumps(data, indent=1, ensure_ascii=False, **kw) + "\n")


# ---------- each kind: plan (check) and apply ----------
# A plan is {"summary": markdown lines, "manual": bool, "do": function writing the change} or raises Invalid.

def plan_correction(form, issue, author):
    paper, f = find_paper(form.get("paper"))
    what = WHAT.get(form.get("what", ""))
    if not what:
        raise Invalid("Pick what's wrong under **What's wrong?**.")
    details = one_line(form.get("details"), 1500, "Tell us more", required=True, minimum=10)
    q, part = find_part(paper, form.get("part"), whole_question_ok=what in ("crop", "ms", "other"))
    where = f"[{paper['id']} · {part['label'] if part else 'Q' + str(q['number'])}]({page_link(paper, q)})"
    credit = credit_of(form, author)

    if what in ("crop", "ms", "other"):
        return {"summary": [f"**{where}**: {details}",
                            "This needs a maintainer to fix by hand (pictures and mark schemes come from the pipeline), "
                            "so approving it won't open a pull request on its own."],
                "manual": True, "credit": credit, "do": None}

    rv = reviews.load(paper["subject"], paper["id"])
    if what == "key":
        letter = form.get("answer", "")
        if letter not in LETTERS:
            raise Invalid("Pick the right letter under **Correct MCQ answer**.")
        if part["kind"] != "mcq":
            raise Invalid(f"{part['label']} isn't a multiple-choice question on the site. If it should be, choose "
                          "**Something else** and say so.")
        if part.get("answer") == letter:
            raise Invalid(f"The site already gives {letter} as the answer to {part['label']}.")
        why_f = REG / paper["subject"] / "mcq-why" / f"{paper['id']}.json"
        has_why = why_f.exists() and part["label"] in json.loads(why_f.read_text()).get("parts", {})
        summary = [f"**{where}**: the answer changes from **{part.get('answer') or 'none'}** to **{letter}**.",
                   f"Reason given: {details}"]
        if has_why:
            summary.append("Its MCQ explanation was written for the old answer, so it will be taken down.")

        def do():
            fix = rv["parts"].setdefault(part["label"], {})
            fix["answer"], fix["issue"] = letter, issue
            if fix["answer"] == part.get("answerRead"):     # back to what the mark scheme read: no override needed
                fix.pop("answer")
            if set(fix) <= {"issue"}:
                rv["parts"].pop(part["label"])
            if has_why:
                data = json.loads(why_f.read_text())
                data["parts"].pop(part["label"], None)
                if data["parts"]:
                    write_json(why_f, data)
                else:
                    why_f.unlink()
            return finish_paper(paper, f, rv)
        return {"summary": summary, "manual": False, "credit": credit, "do": do,
                "title": f"Fix the MCQ answer to {paper['id']} {part['label']}"}

    # topics
    ids, index = parse_points(paper["subject"], form.get("topics"), "Correct topics")
    if ids == part["topics"]:
        raise Invalid(f"{part['label']} already has exactly those topics.")
    name = lambda t: f"`{t}` {index[t]['short']}" if t in index else f"`{t}`"   # noqa: E731
    summary = [f"**{where}**: topics change from {', '.join(map(name, part['topics'])) or 'none'} "
               f"to {', '.join(map(name, ids))}.", f"Reason given: {details}"]

    def do():
        fix = rv["parts"].setdefault(part["label"], {})
        fix["topics"], fix["issue"] = ids, issue
        return finish_paper(paper, f, rv)
    return {"summary": summary, "manual": False, "credit": credit, "do": do,
            "title": f"Fix the topics of {paper['id']} {part['label']}"}


def finish_paper(paper, f, rv):
    reviews.save(paper["subject"], paper["id"], rv)
    reviews.apply(paper, rv)
    write_json(f, paper)


def plan_resource(form, issue, author):
    subject = (form.get("subject") or "").strip().lower()
    if subject not in SUBJECTS:
        raise Invalid("**Subject** should be Physics, Chemistry, Biology or Maths.")
    ids, index = parse_points(subject, form.get("points"), "Spec points", units=True)
    url = (form.get("url") or "").strip()
    try:
        u, _, _ = validate_url(url)
    except UnsafeResourceURL as e:
        raise Invalid(str(e)) from None
    title = one_line(form.get("title"), 120, "Title", required=True)
    rtype = TYPES.get(form.get("type", ""))
    if not rtype:
        raise Invalid("Pick a **Type**.")
    creator = one_line(form.get("creator"), 80, "Made by", required=True)
    time = (form.get("time") or "").strip()
    if time and not re.fullmatch(r"(\d{1,2}:)?\d{1,2}:\d{2}", time):
        raise Invalid("**Start at** should be a time in the video like `2:15` or `1:02:15`, or left empty.")
    why = one_line(form.get("why"), 600, "Why it's good", required=True, minimum=10)
    checks = form.get("checks", "")
    if "[x]" not in checks.lower():
        raise Invalid("Tick the box under **Checks** to confirm you're linking to the original, not re-uploading it.")
    f = REG / subject / "resources.json"
    data = json.loads(f.read_text()) if f.exists() else {"resources": []}
    if any(r["url"].rstrip("/") == url.rstrip("/") for r in data["resources"]):
        raise Invalid("That link is already on the site.")
    credit = credit_of(form, author)
    is_pdf = u.path.lower().endswith(".pdf")
    entry = {"id": f"r{issue}", "title": title, "url": url, "type": rtype, "creator": creator, "points": ids,
             **({"time": time} if time else {}), "why": why,
             "issue": issue, "added": date.today().isoformat(), **({"by": credit} if credit else {})}
    summary = [f"**{title}** ({rtype}) by {creator}{f', from {time}' if time else ''}: <{url}>",
               "On: " + ", ".join(f"`{t}` {index[t]['short']}" for t in ids),
               f"Why it's good: {why}"]
    if is_pdf:
        summary.append("PDF preview eligibility will be checked only after maintainer approval.")

    def do():
        if is_pdf and PREVIEW(url) is True:
            entry["preview"] = True
        data["resources"].append(entry)
        write_json(f, data)
    return {"summary": summary, "manual": False, "credit": credit, "do": do,
            "title": f"Add a {SUBJECTS[subject]} resource: {title}"}


def plan_explanation(form, issue, author):
    paper, f = find_paper(form.get("paper"))
    if not paper["source"].get("ms"):
        raise Invalid(f"{paper['id']} has no published mark scheme yet, so its answers can't be explained yet.")
    q, part = find_part(paper, form.get("part"))
    if part["kind"] != "mcq" or not part.get("answer"):
        raise Invalid(f"{part['label']} isn't a multiple-choice question with an answer on the site.")
    key = part["answer"]
    idea = one_line(form.get("idea"), 300, "The key idea")
    right = one_line(form.get("right"), 700, "Why the answer is right", required=True, minimum=20)
    wrong = {}
    for L in LETTERS:
        if L == key:
            continue
        text = one_line(form.get(f"wrong_{L}"), 500, f"Why {L} is wrong")
        if text:
            wrong[L] = text
    if not wrong:
        raise Invalid("Say why at least one of the wrong options is wrong: that's what helps a student who picked it.")
    checks = form.get("checks", "")
    if "[x]" not in checks.lower():
        raise Invalid("Tick the box under **Checks** to confirm you wrote this yourself.")
    credit = credit_of(form, author)
    why_f = REG / paper["subject"] / "mcq-why" / f"{paper['id']}.json"
    data = json.loads(why_f.read_text()) if why_f.exists() else {"paper": paper["id"], "status": "community", "parts": {}}
    replacing = part["label"] in data["parts"]
    entry = {**({"idea": idea} if idea else {}), "right": right, "wrong": wrong, "issue": issue,
             **({"by": credit} if credit else {})}
    where = f"[{paper['id']} · {part['label']}]({page_link(paper, q)})"
    summary = [f"**{where}** (answer **{key}**){': replaces the explanation there now' if replacing else ''}"]
    if idea:
        summary.append(f"- Key idea: {idea}")
    summary.append(f"- Why {key}: {right}")
    summary += [f"- Why not {L}: {t}" for L, t in wrong.items()]
    missing = [L for L in LETTERS if L != key and L not in wrong]
    if missing:
        summary.append(f"(No reason yet for {', '.join(missing)}: a student who picks one sees only why {key} is right.)")

    def do():
        data["parts"][part["label"]] = entry
        data["parts"] = dict(sorted(data["parts"].items(), key=lambda kv: [int(x) if x.isdigit() else x
                                                                         for x in re.findall(r"\d+|[a-z]+", kv[0])]))
        write_json(why_f, data)
    return {"summary": summary, "manual": False, "credit": credit, "do": do,
            "title": f"MCQ explanation for {paper['id']} {part['label']}"}


def find_resource(text):
    """A resource on the site from its code ('r12') or its link → (subject, entry)."""
    text = (text or "").strip()
    rid = text.lower() if re.fullmatch(r"r\d+", text, re.I) else None
    for subject in SUBJECTS:
        f = REG / subject / "resources.json"
        if not f.exists():
            continue
        for r in json.loads(f.read_text())["resources"]:
            if r["id"] == rid or (not rid and text and r["url"].rstrip("/") == text.rstrip("/")):
                return subject, r
    raise Invalid("**Resource** should be the code of a resource on the site, like `r12` (the button on the site fills "
                  "it in), or its link. Only resources already on the site can have questions.")


def parse_questions(text):
    """The Questions box → [{"kind": "card", "q", "a"} | {"kind": "mcq", "q", "options", "answer", "why"?}].

    Each question starts with "Q:". A flashcard has "A:"; a multiple-choice question has 2 to 5 lines starting
    "*" (the one right option) or "-" (a wrong one), and may have "Why:"."""
    blocks, cur = [], None
    for raw in (text or "").replace("\r\n", "\n").split("\n"):
        line = raw.strip()
        if not line:
            continue
        m = re.match(r"^(Q|A|Why)\s*[:.]\s*(.*)$", line, re.I)
        if m and m.group(1).lower() == "q":
            cur = {"q": m.group(2), "a": "", "why": "", "opts": []}
            blocks.append(cur)
            continue
        if cur is None:
            raise Invalid("**Questions**: start each question with `Q:`.")
        if m:
            key = "a" if m.group(1).lower() == "a" else "why"
            cur[key] = (cur[key] + " " + m.group(2)).strip()
        elif re.match(r"^[*\-•]\s+", line):
            cur["opts"].append((line[0] == "*", re.sub(r"^[*\-•]\s+", "", line)))
        else:                                   # a question or answer running onto the next line
            key = "why" if cur["why"] else "a" if cur["a"] else "q" if not cur["opts"] else None
            if key is None:
                raise Invalid(f"**Questions**: I couldn't read the line `{line[:60]}`. Options start with `*` or `-`.")
            cur[key] = (cur[key] + " " + line).strip()
    if not blocks:
        raise Invalid("**Questions** is empty. Start each question with `Q:`.")
    if len(blocks) > 10:
        raise Invalid(f"**Questions**: at most 10 at a time ({len(blocks)} here). Send the rest in another suggestion.")
    out = []
    for n, b in enumerate(blocks, 1):
        q = one_line(b["q"], 300, f"Question {n}", required=True, minimum=8)
        why = one_line(b["why"], 400, f"Why (question {n})")
        if b["opts"]:
            if b["a"]:
                raise Invalid(f"**Question {n}** has both `A:` and options. Use one or the other.")
            if not 2 <= len(b["opts"]) <= 5:
                raise Invalid(f"**Question {n}**: give 2 to 5 options.")
            if sum(right for right, _ in b["opts"]) != 1:
                raise Invalid(f"**Question {n}**: mark exactly one option as right with `*`.")
            opts = [one_line(t, 150, f"An option in question {n}", required=True) for _, t in b["opts"]]
            if len(set(o.lower() for o in opts)) < len(opts):
                raise Invalid(f"**Question {n}** has the same option twice.")
            out.append({"kind": "mcq", "q": q, "options": opts,
                        "answer": next(i for i, (right, _) in enumerate(b["opts"]) if right), **({"why": why} if why else {})})
        else:
            a = one_line(b["a"], 400, f"Answer to question {n}", required=True)
            out.append({"kind": "card", "q": q, "a": a, **({"why": why} if why else {})})
    return out


def plan_recall(form, issue, author):
    subject, res = find_resource(form.get("resource"))
    items = parse_questions(form.get("questions"))
    checks = form.get("checks", "")
    if "[x]" not in checks.lower():
        raise Invalid("Tick the box under **Checks** to confirm you wrote these yourself and checked the answers.")
    credit = credit_of(form, author)
    f = REG / subject / "recall.json"
    data = json.loads(f.read_text()) if f.exists() else {
        "$comment": "Recall questions for resources, written by contributors and reviewed before merging (written "
                    "by pipeline/contribute.py). Keyed by resource id; an mcq's answer is the index of the right option.",
        "resources": {}}
    have = data["resources"].get(res["id"], [])
    known = {x["q"].lower() for x in have}
    dupes = [x["q"] for x in items if x["q"].lower() in known]
    if dupes:
        raise Invalid(f"This question is already there: “{dupes[0]}”.")
    if len(have) + len(items) > 30:
        raise Invalid(f"That resource already has {len(have)} questions; 30 is the most one resource can have.")
    for n, x in enumerate(items, 1):
        x.update({"id": f"q{issue}-{n}", "issue": issue, **({"by": credit} if credit else {})})
    summary = [f"For **{res['title']}** (`{res['id']}`, {SUBJECTS[subject]}): <{res['url']}>"]
    for n, x in enumerate(items, 1):
        if x["kind"] == "card":
            line = f"{n}. {x['q']}\n   - Answer: {x['a']}"
        else:
            line = f"{n}. {x['q']}\n" + "\n".join(f"   - {'**' + o + '** (right)' if i == x['answer'] else o}"
                                                  for i, o in enumerate(x["options"]))
        if x.get("why"):
            line += f"\n   - Why: {x['why']}"
        summary.append(line)

    def do():
        data["resources"].setdefault(res["id"], []).extend(items)
        write_json(f, data)
    return {"summary": summary, "manual": False, "credit": credit, "do": do,
            "title": f"Recall questions for {res['id']}: {res['title']}"}


PLANS = {"correction": plan_correction, "resource": plan_resource, "mcq-explanation": plan_explanation,
         "recall": plan_recall}


def add_credit(kind, issue, credit):
    f = REG / "contributors.json"
    data = json.loads(f.read_text()) if f.exists() else {
        "$comment": "Everyone whose suggestion is on the site and asked to be credited, one row per approved "
                    "suggestion (written by pipeline/contribute.py). Shown on /contribute/.",
        "contributions": []}
    data["contributions"] = [c for c in data["contributions"] if c["issue"] != issue]
    data["contributions"].append({"issue": issue, "kind": kind, "at": date.today().isoformat(), **credit})
    write_json(f, data)


# ---------- command line ----------

def check(kind, body, issue=0, author=""):
    try:
        plan = PLANS[kind](parse(body), issue, author)
    except Invalid as e:
        return {"ok": False, "manual": False, "comment":
                "Thanks for this! One thing needs changing before it can be reviewed:\n\n"
                f"- {e}\n\n" + (
                    "A maintainer can edit this account-free contribution; the check then runs again."
                    if not author else "Edit the issue (the **···** menu at the top right of your post, then **Edit**) "
                    "and this check runs again.")}
    who = plan["credit"]
    credit = ("You asked not to be credited." if not who else f"You'll be credited as **{who['name']}**" +
              (" once a maintainer has made the fix." if plan["manual"] else "."))
    lead = ("Thanks! Here's what this would change on the site once a maintainer approves it:"
            if not plan["manual"] else "Thanks! A maintainer will take a look:")
    return {"ok": True, "manual": plan["manual"], "comment":
            f"{lead}\n\n" + "\n\n".join(plan["summary"]) + f"\n\n{credit}"}


def apply(kind, body, issue, author):
    plan = PLANS[kind](parse(body), issue, author)
    if plan["manual"] or plan["do"] is None:
        raise Invalid("This kind of fix needs a maintainer to make it by hand.")
    plan["do"]()
    if plan["credit"]:
        add_credit(kind, issue, plan["credit"])
    who = plan["credit"]
    body = (f"From #{issue}, suggested by {'@' + author if author else 'a contributor'}"
            f"{'' if who else ' (asked not to be credited on the site)'}.\n\n" + "\n\n".join(plan["summary"]) +
            f"\n\nCloses #{issue}")
    return {"title": plan["title"], "body": body}


def credit_by_hand(kind, body, issue, author):
    """Apply can't credit a fix it doesn't make, so a maintainer runs this after making one by hand."""
    plan = PLANS[kind](parse(body), issue, author)
    if not plan["manual"]:
        raise Invalid("Approve this one instead: that makes the change and adds the credit.")
    if not plan["credit"]:
        raise Invalid("They asked not to be credited, so there's nothing to add.")
    add_credit(kind, issue, plan["credit"])
    return {"credited": plan["credit"]["name"]}


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("action", choices=["check", "apply", "credit"])
    ap.add_argument("--kind", required=True, choices=sorted(PLANS))
    ap.add_argument("--body", required=True, help="a file holding the issue body")
    ap.add_argument("--issue", type=int, default=0)
    ap.add_argument("--author", default="")
    a = ap.parse_args()
    try:
        body = Path(a.body).read_text(encoding="utf-8")
        if len(body) > 20000:
            raise Invalid("Contribution is too long.")
        a.author = validated_contribution_author(body, a.author, os.environ.get("AUTHOR_TYPE", ""),
                                                 os.environ.get("CONTRIBUTION_APP_LOGIN", ""))
    except (Invalid, UnicodeError) as e:
        if a.action == "check":
            print(json.dumps({"ok": False, "manual": False,
                              "comment": "A maintainer needs to review this contribution before it can proceed.\n\n" + str(e)}))
            return
        print(json.dumps({"error": str(e)}))
        sys.exit(1)
    if a.action == "check":
        print(json.dumps(check(a.kind, body, a.issue, a.author)))
    else:
        try:
            print(json.dumps((credit_by_hand if a.action == "credit" else apply)(a.kind, body, a.issue, a.author)))
        except Invalid as e:
            print(json.dumps({"error": str(e)}))
            sys.exit(1)


if __name__ == "__main__":
    main()
