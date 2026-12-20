"""Tests for contribute.py: the site's form matches its options, and each kind of suggestion is checked and
applied correctly. Runs on a temporary copy of the registry files it needs, never the real ones.

    python3 pipeline/test_contribute.py
"""

import json
import re
import shutil
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import contribute  # noqa: E402
import reviews  # noqa: E402

REAL = Path(__file__).resolve().parent.parent
DIALOG = REAL / "src" / "components" / "contribute" / "ContributionDialog.astro"
PAPER = "WPH11_2023_06"         # has MCQ explanations (the pilot) and a mark scheme


def body(fields):
    """What the site's form writes into a post: '### Label' then the answer."""
    return "\n\n".join(f"### {k}\n\n{v if v else '_No response_'}" for k, v in fields.items()) + "\n"


def sandbox():
    tmp = Path(tempfile.mkdtemp())
    for rel in ["registry/physics/topics.json", f"registry/physics/papers/{PAPER}.json",
                f"registry/physics/reviews/{PAPER}.json", f"registry/physics/ai/{PAPER}.json",
                f"registry/physics/tags/{PAPER}.json", f"registry/physics/mcq-why/{PAPER}.json"]:
        src = REAL / rel
        if src.exists():
            (tmp / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(src, tmp / rel)
    contribute.REG = tmp / "registry"
    contribute.PREVIEW = lambda url: "framed" in url       # no network in tests
    reviews.ROOT = tmp
    return tmp


def paper(tmp):
    return json.loads((tmp / f"registry/physics/papers/{PAPER}.json").read_text())


def part(p, label):
    return next(x for q in p["questions"] for x in q["parts"] if x["label"] == label)


def test_form_options_known():
    """The site's dropdowns offer exactly the answers contribute.py understands. The field labels are checked by
    scripts/test-contribution-post.mjs, which sends the site's real posts through `check`."""
    page = DIALOG.read_text()
    for name, known in (("what", contribute.WHAT), ("type", contribute.TYPES)):
        select = re.search(rf'<select name="{name}".*?</select>', page, re.S).group(0)
        assert re.findall(r"<option>(.+?)</option>", select) == list(known), f"{name}: options differ from contribute.py"


def test_labels():
    n = contribute.norm_label
    assert n("12 b i") == n("12b(i)") == n("12 (b)(i)") == n("Q12bi") == "12(b)(i)"
    assert n("3") == "3" and n("question 7a") == "7(a)" and n("abc") == ""


def test_key_fix():
    tmp = sandbox()
    before = part(paper(tmp), "1")
    new = next(L for L in "ABCD" if L != before["answer"])
    b = body({"Paper": PAPER.lower(), "Question or part": "Q1", "What's wrong?": "The MCQ answer is wrong",
              "Correct MCQ answer": new, "Tell us more": "The mark scheme says otherwise.", "Credit": "My GitHub username"})
    c = contribute.check("correction", b, 5, "someone")
    assert c["ok"] and not c["manual"], c
    assert "taken down" in c["comment"]           # the pilot explains Q1: it goes with the old key
    out = contribute.apply("correction", b, 5, "someone")
    assert "Closes #5" in out["body"]
    after = part(paper(tmp), "1")
    assert after["answer"] == new and after["answerRead"] == before["answer"]
    rv = json.loads((tmp / f"registry/physics/reviews/{PAPER}.json").read_text())
    assert rv["parts"]["1"] == {"answer": new, "issue": 5}
    why = json.loads((tmp / f"registry/physics/mcq-why/{PAPER}.json").read_text())
    assert "1" not in why["parts"]
    people = json.loads((tmp / "registry/contributors.json").read_text())["contributions"]
    assert people == [{"issue": 5, "kind": "correction", "at": people[0]["at"], "name": "someone", "github": "someone"}]
    # the same letter again is refused
    assert not contribute.check("correction", b, 6, "someone")["ok"]


def test_topic_fix():
    tmp = sandbox()
    b = body({"Paper": PAPER, "Question or part": "20 b iii", "What's wrong?": "The topic tags are wrong",
              "Correct MCQ answer": "Not an MCQ answer fix", "Correct topics": "28, 29",
              "Tell us more": "It also uses the second spec point.", "Credit": "Don't credit me"})
    assert contribute.check("correction", b)["ok"]
    contribute.apply("correction", b, 7, "x")
    p = part(paper(tmp), "20(b)(iii)")
    assert p["topics"] == ["28", "29"] and p["tagStatus"] == "reviewed"
    assert not (tmp / "registry/contributors.json").exists()
    bad = b.replace("28, 29", "28, 9999")
    c = contribute.check("correction", bad)
    assert not c["ok"] and "9999" in c["comment"]


def test_manual_and_bad_input():
    sandbox()
    b = body({"Paper": PAPER, "Question or part": "20", "What's wrong?": "A picture is cut off, missing or wrong",
              "Correct MCQ answer": "Not an MCQ answer fix", "Tell us more": "The graph's axis labels are cut off.",
              "Credit": "My GitHub username"})
    c = contribute.check("correction", b, 1, "a")
    assert c["ok"] and c["manual"]
    try:
        contribute.apply("correction", b, 1, "a")
        raise AssertionError("a manual fix must not apply")
    except contribute.Invalid:
        pass
    # the maintainer makes the fix, then adds the credit the bot promised
    assert "once a maintainer has made the fix" in c["comment"]
    contribute.credit_by_hand("correction", b, 1, "a")
    people = json.loads((contribute.REG / "contributors.json").read_text())["contributions"]
    assert [x["name"] for x in people if x["issue"] == 1] == ["a"], people
    try:
        contribute.credit_by_hand("correction", b.replace("My GitHub username", "Don't credit me"), 2, "a")
        raise AssertionError("someone who asked not to be credited was")
    except contribute.Invalid:
        pass
    assert not contribute.check("correction", b.replace(PAPER, "WPH99_2001_01"))["ok"]
    assert not contribute.check("correction", b.replace("### Question or part\n\n20", "### Question or part\n\n99(z)"))["ok"]


def test_resource():
    tmp = sandbox()
    fields = {"Subject": "physics", "Spec points": "28", "Link": "https://www.youtube.com/watch?v=abc123",
              "Title": "Stationary waves", "Type": "Video", "Made by": "Some Channel", "Start at": "2:15",
              "Why it's good": "Shows the nodes forming step by step.",
              "Checks": "- [X] This links to the original", "Credit": "The name below", "Name to show": "Ria <b>"}
    b = body(fields)
    c = contribute.check("resource", b, 9, "ria")
    assert c["ok"], c
    contribute.apply("resource", b, 9, "ria")
    data = json.loads((tmp / "registry/physics/resources.json").read_text())
    r = data["resources"][0]
    assert r["points"] == ["28"] and r["time"] == "2:15" and r["by"] == {"name": "Ria b"} and r["id"] == "r9"
    assert not contribute.check("resource", b, 10, "ria")["ok"]              # already on the site
    # Checking an unapproved PDF must never call the network probe.
    pdf = {**fields, "Link": "https://example.org/framed/notes.pdf", "Type": "Notes or revision sheet", "Start at": ""}
    previous = contribute.PREVIEW
    def forbidden_probe(url):
        raise AssertionError("unapproved URL was fetched")
    contribute.PREVIEW = forbidden_probe
    assert contribute.check("resource", body(pdf), 12, "ria")["ok"]
    contribute.PREVIEW = previous
    contribute.apply("resource", body(pdf), 12, "ria")
    no = {**pdf, "Link": "https://example.org/blocked/notes.pdf"}
    assert contribute.check("resource", body(no), 13, "ria")["ok"]
    contribute.apply("resource", body(no), 13, "ria")
    # a whole-unit resource, such as a revision guide, takes unit codes; a part's topics never do
    guide = {**pdf, "Link": "https://example.org/guide.pdf", "Spec points": "wph14, WPH15"}
    c = contribute.check("resource", body(guide), 14, "ria")
    assert c["ok"] and "the whole of WPH14" in c["comment"], c
    contribute.apply("resource", body(guide), 14, "ria")
    rs = {r["id"]: r for r in json.loads((tmp / "registry/physics/resources.json").read_text())["resources"]}
    assert rs["r14"]["points"] == ["WPH14", "WPH15"]
    assert rs["r12"]["preview"] is True and "preview" not in rs["r13"] and "preview" not in rs["r9"]
    # notes on a whole topic may list all its points, or give them as a range; more than 6 across topics may not
    topic = sorted(json.loads((tmp / "registry/physics/topics.json").read_text())["units"][0]["groups"],
                   key=lambda g: -len(g["points"]))[0]["points"]
    first, last = topic[0]["id"], topic[-1]["id"]
    assert len(topic) > 6
    for pts in [", ".join(p["id"] for p in topic), f"{first}-{last}", f"{first} \u2013 {last}"]:
        c = contribute.check("resource", body({**pdf, "Link": "https://example.org/topic.pdf", "Spec points": pts}))
        assert c["ok"] and c["comment"].count("`") >= 2 * len(topic), (pts, c)
    others = [p["id"] for p in topic[:6]] + ["WPH14"]
    assert "at most 6" in contribute.check("resource", body({**pdf, "Spec points": ", ".join(others)}))["comment"]
    assert not contribute.check("resource", body({**pdf, "Spec points": f"{last}-{first}"}))["ok"]   # backwards
    for k, v in [("Link", "javascript:alert(1)"), ("Start at", "soon"), ("Checks", "- [ ] no"), ("Subject", "geography")]:
        assert not contribute.check("resource", body({**fields, k: v, "Link": fields["Link"] + "x" if k != "Link" else v}))["ok"], k


def test_explanation():
    tmp = sandbox()
    key = part(paper(tmp), "2")["answer"]
    others = [L for L in "ABCD" if L != key]
    fields = {"Paper": PAPER, "Question or part": "2", "The key idea": "",
              "Why the answer is right": "Only the component of the force along the motion does work.",
              **{f"Why {L} is wrong": "" for L in "ABCD"}, "Checks": "- [X] I wrote this myself",
              "Credit": "My GitHub username"}
    assert not contribute.check("mcq-explanation", body(fields))["ok"]       # no wrong option explained
    fields[f"Why {others[0]} is wrong"] = "This uses the whole force, not its component."
    c = contribute.check("mcq-explanation", body(fields), 11, "kai")
    assert c["ok"] and "replaces" in c["comment"], c
    contribute.apply("mcq-explanation", body(fields), 11, "kai")
    why = json.loads((tmp / f"registry/physics/mcq-why/{PAPER}.json").read_text())
    e = why["parts"]["2"]
    assert e["wrong"] == {others[0]: fields[f"Why {others[0]} is wrong"]} and e["by"]["github"] == "kai"
    assert list(why["parts"]) == sorted(why["parts"], key=lambda s: [int(x) if x.isdigit() else x for x in re.findall(r"\d+|[a-z]+", s)])
    # not an MCQ
    assert not contribute.check("mcq-explanation", body({**fields, "Question or part": "20(a)"}))["ok"]


def test_recall():
    tmp = sandbox()
    res = {"Subject": "Physics", "Spec points": "1", "Link": "https://www.youtube.com/watch?v=abc123", "Title": "SUVAT",
           "Type": "Video", "Made by": "Some Channel", "Start at": "", "Why it's good": "Clear worked examples.",
           "Checks": "- [X] This links to the original", "Credit": "My GitHub username"}
    contribute.apply("resource", body(res), 20, "ria")
    qs = """Q: Which equation has no time in it?
- v = u + at
* v² = u² + 2as
- s = ut + ½at²
Why: It links v, u, a and s only.

Q: What does the area under a velocity-time graph give?
A: The displacement."""
    fields = {"Resource": "r20", "Questions": qs, "Checks": "- [X] I wrote these myself", "Credit": "The name below",
              "Name to show": "Kai"}
    c = contribute.check("recall", body(fields), 21, "kai")
    assert c["ok"] and "**v² = u² + 2as** (right)" in c["comment"], c
    contribute.apply("recall", body(fields), 21, "kai")
    items = json.loads((tmp / "registry/physics/recall.json").read_text())["resources"]["r20"]
    assert [x["kind"] for x in items] == ["mcq", "card"] and items[0]["answer"] == 1 and items[0]["why"]
    assert items[1]["a"] == "The displacement." and items[1]["id"] == "q21-2" and items[1]["by"] == {"name": "Kai"}
    # found by its link too; asking the same question again is refused
    assert not contribute.check("recall", body({**fields, "Resource": res["Link"]}), 22)["ok"]
    bad = [("Resource", "r999"), ("Questions", "Which is it?\n* a\n- b"), ("Questions", "Q: Which one is right?\n* a\n* b"),
           ("Questions", "Q: Which one is right?\n* only"), ("Questions", "Q: What is the unit of force?"),
           ("Questions", "Q: What is it here?\nA: x\n* a\n- b"), ("Questions", "\n".join(f"Q: Question number {i}?\nA: yes" for i in range(11))),
           ("Checks", "- [ ] no")]
    for k, v in bad:
        assert not contribute.check("recall", body({**fields, k: v}), 23)["ok"], (k, v)
    ok = contribute.check("recall", body({**fields, "Questions": "Q: What is the unit\nof acceleration?\nA: m s⁻²"}), 24)
    assert ok["ok"] and "What is the unit of acceleration?" in ok["comment"], ok


def test_account_free_author():
    app = "arsenal-contributions-test[bot]"
    marker = "<!-- arsenal-submission: 71c54968-430a-41a2-9922-e45a48bdca7d -->\n\n"
    anonymous = marker + body({"Credit": "Don't credit me", "Name to show": ""})
    named = marker + body({"Credit": "The name below", "Name to show": "Kai"})
    for draft, expected in [(anonymous, None), (named, {"name": "Kai"})]:
        author = contribute.validated_contribution_author(draft, app, "Bot", app)
        assert author == ""
        assert contribute.credit_of(contribute.parse(draft), author) == expected
    assert contribute.validated_contribution_author(anonymous, "student", "User", app) == "student"
    assert contribute.credit_of({"credit": "My GitHub username"}, "student") == {
        "name": "student", "github": "student"}
    bad = [
        (anonymous, "other[bot]", "Bot", app),
        (anonymous, app, "User", app),
        (anonymous, app, "Bot", ""),
        (body({"Credit": "My GitHub username"}), app, "Bot", app),
        (body({"Credit": "Don't credit me", "Name to show": "Kai"}), app, "Bot", app),
        (body({"Credit": "The name below", "Name to show": ""}), app, "Bot", app),
        (body({"Credit": ""}), app, "Bot", app),
    ]
    for args in bad:
        try:
            contribute.validated_contribution_author(*args)
        except contribute.Invalid:
            pass
        else:
            raise AssertionError("Accepted an invalid account-free identity or credit.")


if __name__ == "__main__":
    tests = [(k, v) for k, v in dict(globals()).items() if k.startswith("test_")]
    for name, fn in tests:
        fn()
        print("ok", name)
    print(f"{len(tests)} passed")
