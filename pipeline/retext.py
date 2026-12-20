"""After a change to how text is read (symbols.py): read the papers already in the registry again, and update their
text. Nothing is cut again, and only each part's "text" is ever written.

Usage:  pipeline/.venv/bin/python pipeline/retext.py [prefix]            list what would change (nothing written)
        pipeline/.venv/bin/python pipeline/retext.py [prefix] --write    update the registry files

It runs the cutter's own layout steps, so the text is exactly what cutting the paper again would give. A paper whose
parts no longer come out the same (the cutter has changed since) is left alone and named at the end: that is a job
for recut.py. Glyphs that symbols.py doesn't know come out as '�' and are counted, so they can be added there.

A part's text isn't in its question's fingerprint (reviews.fingerprint), so no review lapses.
"""

import importlib.util
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parent))
import segment as S  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent


def maths_cutter():
    """maths/segment.py, under another name: both cutters are called 'segment'."""
    spec = importlib.util.spec_from_file_location("maths_segment", ROOT / "pipeline" / "maths" / "segment.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules["maths_segment"] = module           # its dataclasses look their module up here
    spec.loader.exec_module(module)
    return module


def science_texts(paper_id):
    doc = pymupdf.open(S.qp_path(paper_id))
    lines = S.read_lines(doc)
    qs = S.outline(lines)
    items = S.content_items(doc, lines)
    S.regions(qs, items, doc, S.rubric_items(lines))
    S.reattach_grids(qs, items, lines)
    S.shared_leads(qs, lines, items)
    S.trailing_leads(qs, lines, items, answer_book=paper_id.endswith("_A"))
    S.split_mcq_rows(qs, lines)
    words = S.read_words(paper_id)
    return {leaf.label: S.text_of(leaf, words) for q in qs for leaf in S.leaves(q)}


def maths_texts(paper_id):
    M = maths_cutter()
    doc = M.open_pdf(M.PDF / f"{paper_id}_qp.pdf")
    lines = M.read_lines(doc)
    items = M.content_items(doc, lines)
    qs = M.outline(lines, items)
    M.regions(qs, items, len(doc))
    M.move_diagram_pages(qs, lines)         # as its export() does: a grid's words go to the part that draws on it
    M.clear_edges(doc, qs, lines)
    words = M.read_words(paper_id)
    return {n.label: M.text_in(n.bands, words) for q in qs for n in q.parts}


def reread(path):
    """(the paper, {label: (old text, new text)} where they differ, what went wrong if it can't be updated)."""
    paper = json.loads(path.read_text())
    texts = (maths_texts if paper["subject"] == "maths" else science_texts)(paper["id"])
    parts = {p["label"]: p for q in paper["questions"] for p in q["parts"]}
    if set(parts) != set(texts):
        return paper, {}, f"its parts come out differently: {sorted(set(parts) ^ set(texts))[:6]}"
    changed = {label: (p.get("text", ""), texts[label]) for label, p in parts.items() if p.get("text", "") != texts[label]}
    for label, (_, new) in changed.items():
        parts[label]["text"] = new
    return paper, changed, None


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    write = "--write" in sys.argv
    files = sorted((ROOT / "registry").glob(f"*/papers/{args[0] if args else ''}*.json"))
    papers = total = unknown = 0
    skipped = []
    with ProcessPoolExecutor(max(1, (os.cpu_count() or 2) // 2)) as pool:      # leaves the computer usable
        for path, (paper, changed, problem) in zip(files, pool.map(reread, files)):
            if problem:
                skipped.append(f"{paper['id']}: {problem}")
                continue
            missing = sum(p.get("text", "").count("�") for q in paper["questions"] for p in q["parts"])
            unknown += missing
            if changed:
                papers += 1
                total += len(changed)
                print(f"{paper['id']}: {len(changed)} parts" + (f", {missing} unknown glyphs" if missing else ""))
                if write:
                    path.write_text(json.dumps(paper, indent=1, ensure_ascii=False) + "\n")
    print(f"\n{total} parts {'updated' if write else 'would change'} in {papers} of {len(files)} papers; "
          f"{unknown} unknown glyphs")
    for s in skipped:
        print("left alone: " + s)


if __name__ == "__main__":
    main()
