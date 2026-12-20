"""Split a question paper into questions, parts and sub-parts, with where each sits on the page.

Usage:  pipeline/.venv/bin/python pipeline/segment.py WPH14_2026_06          (prints the outline)

Work in progress, built one step at a time on WPH14 June 2026:
  1. read every line of text with its position, and drop page furniture       <- done
  2. find questions, parts, sub-parts, marks and totals; check the marks add up <- done
  3. work out each node's region on each page (text + diagrams, minus answer space)  <- done
  4. render crops and an overlay preview to check by eye                         <- done
  5. pair each leaf with its mark-scheme rows (markscheme.py)                     <- done
  6. write the registry file (src/lib/papers/types.ts)                            <- done (--write)

Usage:  segment.py WPH14_2026_06 --preview   overlay of every region, one PNG per page
        segment.py WPH14_2026_06 --render    crops (WebP) + paper.json in pipeline/cache/segments/<id>/
        segment.py WPH14_2026_06 --write     also registry/<subject>/papers/<id>.json (implies --render)

Layout of a current-spec IAL Physics paper (PDF points, A4 = 595 x 842; see README for how it was measured):
    question number   x ~ 36-50    '13\\t In the Proton…'   ('*15' for an extended-writing question)
    part label        x ~ 55-66    '(a)\\t …'
    part, extended    x ~ 42       '*(b)\\t …' (marked on structure, like a '*' question)
    part + sub-part                '(a)\\t (i)\\t …' both start on one line
    sub-part label    x ~ 70-85    '(i)\\t …', '(ii)\\t …'; sometimes tab-indented from the part column,
                                   '\\t (iii)\\t …' at x ~ 61, so the level comes from the label, not x'
    mark              x > 480      '(2)', at the end of a leaf's prompt; its answer space comes after
    total                          '(Total for Question 13 = 7 marks)'
    answer lines                   lines of dots across the page
    furniture                      rotated 'DO NOT WRITE IN THIS AREA', barcode and page number at y > 795
"""

import hashlib
import io
import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from types import SimpleNamespace

import pymupdf
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import markscheme  # noqa: E402
from crops import erase_frame_line  # noqa: E402
import reviews  # noqa: E402
import risks  # noqa: E402
import symbols  # noqa: E402

pymupdf.TOOLS.mupdf_display_errors(False)

CACHE = Path(__file__).resolve().parent / "cache" / "pdf"


def file_digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def qp_path(paper_id):
    """The question paper to read: a scan's OCR copy when ocr.py has made one (WBI14 June 2026), else the PDF.
    The copy carries the checksum of the scan it was made from; once the PDF is replaced (a mirror swap) an old copy
    is ignored, with a warning, until ocr.py is run again."""
    qp, ocr = CACHE / f"{paper_id}_qp.pdf", CACHE / f"{paper_id}_qp_ocr.pdf"
    if not ocr.exists():
        return qp
    if pymupdf.open(ocr).metadata.get("keywords") == f"ocr-of:{file_digest(qp)}":
        return ocr
    print(f"!! {ocr.name} was made from another copy of the paper: ignored (run pipeline/ocr.py again)",
          file=sys.stderr)
    return qp


def read_words(paper_id):
    """The paper's lines again, with its maths symbols read right (symbols.py), for text_of(). Never for the layout:
    mended fonts can break a line in another place, which would move a crop's edge by a point and lapse its review."""
    return read_lines(symbols.add_maps(pymupdf.open(qp_path(paper_id))), read=symbols.span_text)


is_scan = risks.is_scan

FOOTER_Y = 795      # barcode, page number, 'Turn over' all sit below this
HEADER_Y = 40       # nothing but furniture above this

# '13\t In…', '13 In…', '1:\t A cube…', or the number alone on its line; see outline()
# '15 2.95 g of ethanoic acid is…': a question may open with a quantity (WCH14 Jan 2021)
Q_START = re.compile(r"^(\*?)(\d{1,2}):?(?:\t|\s+(?=[A-Z(*]|\d[\d.,]*\s*[a-zA-Z%])|$)")
# '*(b)' is an extended-writing part; (i) see LETTER_I. A sub-part can follow with no gap: '17 (c)(iii)' (WCH14 Oct 2026 A)
# (a tab after it, unlike a cross-reference wrapped onto a new line: '(b)(ii) would differ if…', WCH12 Oct 2023 18)
PART = re.compile(r"^(\*?)\(([a-hjk])\)(?=\s|$|\((?:i|ii|iii|iv|v|vi|vii|viii|ix|x)\)\t)")
LETTER_I = re.compile(r"^(\*?)\((i)\)(?=\s|$)")         # part (i), only straight after a part (h) with no sub-parts
SUBPART = re.compile(r"^(\*?)\((i|ii|iii|iv|v|vi|vii|viii|ix|x)\)(?=\s|$)")
MARK = re.compile(r"^\((\d{1,2})\)$")
TOTAL = re.compile(r"^\(?Total (?:for )?Question \*?(\d{1,2})\s*=\s*(\d{1,2})\s+marks?\)")   # '*15' in some A papers; WCH12 Oct 2019 spaces '7  =  1'; WCH11 Jan 2026 A drops the '('; WBI15 Jun 2025 prints "9  marks"
SECTION_TOTAL = re.compile(r"^TOTAL FOR SECTION [A-D] = (\d{1,2}) MARKS?$", re.I)
SECTION_A_END = re.compile(r"^TOTAL FOR SECTION A\b", re.I)
DOTS = re.compile(r"^[.\s…]{20,}$")
ANSWER_LINE = re.compile(r"\.{10,}")          # dotted answer space, incl. 'speed = ..........'
FORMULA = re.compile(r"[A-Z][a-z]?\d|\)\d")    # CH3, (CH3)2 (not 'LDR': capitals alone are an abbreviation)
NOT_CONTENT = re.compile(r"^(BLANK PAGE|SECTION [A-D]|Answer ALL (the )?questions|TOTAL FOR (SECTION|PAPER))", re.I)
RUBRIC = re.compile(r"^(SECTION [A-D]|Answer ALL (the )?questions)", re.I)

# The printable column, inside the page frame. Everything outside is margins, crop marks and barcode.
COL_X0, COL_X1 = 36, 559
COL_Y0, COL_Y1 = 37, 793
PAD = 4                                       # breathing room around a crop, in points

# Crops: greyscale WebP at 150 dpi, quality 70. Tested on the 20(b) graph: grid and scale stay readable on a
# high-density screen, about 25 KB for a third of a page. The papers have no colour.
DPI, QUALITY = 150, 70
CALC = re.compile(r"\b(Calculate|Determine|Show that|Estimate|Find)\b")


@dataclass
class Line:
    page: int           # 0-based
    x0: float
    y0: float
    x1: float
    y1: float
    text: str


@dataclass
class Node:
    """A question, part or sub-part. `label` is the full label: '13', '13(b)', '13(b)(i)'."""
    label: str
    level: int                      # 0 question, 1 part, 2 sub-part
    start: Line
    marks: int = 0                  # from its '(n)' (leaves only)
    mark_lines: list = field(default_factory=list)
    children: list = field(default_factory=list)
    extended: bool = False          # '*' question, marked on structure
    total: int | None = None        # questions only: from '(Total for Question …)'
    end: Line | None = None         # questions only: the total line
    lead: list = field(default_factory=list)   # questions only: bands of a lead-in shared with other questions
    lead_in: list = field(default_factory=list)  # leaves only: a lead-in printed after an earlier part (trailing_leads)


STD_FRAME = pymupdf.Rect(35.0, 36.0, 560.3, 793.7)   # the page frame of a standard A4 paper (WPH14 June 2026)


class Frame:
    """Maps one page's positions onto the standard A4 layout, and back.

    Most papers put their page frame (a rectangle around the printable area) at STD_FRAME. Some PDFs keep the
    printer's bleed (652 x 899 pt pages, everything ~28 pt further in); the first new-spec papers (January 2019)
    use a smaller frame (479 x 692 at 58, 70). Mapping each page's own frame onto the standard one lets every
    position threshold in this module stay written for one layout; crops are cut with the exact inverse."""

    def __init__(self, rect):
        self.r = rect
        self.sx = STD_FRAME.width / rect.width
        self.sy = STD_FRAME.height / rect.height

    def to_std(self, x0, y0, x1, y1):
        return (STD_FRAME.x0 + (x0 - self.r.x0) * self.sx, STD_FRAME.y0 + (y0 - self.r.y0) * self.sy,
                STD_FRAME.x0 + (x1 - self.r.x0) * self.sx, STD_FRAME.y0 + (y1 - self.r.y0) * self.sy)

    def from_std(self, x0, y0, x1, y1):
        return pymupdf.Rect(self.r.x0 + (x0 - STD_FRAME.x0) / self.sx, self.r.y0 + (y0 - STD_FRAME.y0) / self.sy,
                            self.r.x0 + (x1 - STD_FRAME.x0) / self.sx, self.r.y0 + (y1 - STD_FRAME.y0) / self.sy)


def page_frame(page):
    """The page's frame, or (no frame drawn) the standard one centred on the page."""
    frames = [d["rect"] for d in page.get_drawings()
              if 400 < d["rect"].width < 560 and 600 < d["rect"].height < 800]
    if frames:
        return Frame(max(frames, key=lambda r: r.width * r.height))
    dx, dy = (page.rect.width - 595.3) / 2, (page.rect.height - 841.9) / 2
    return Frame(STD_FRAME + (dx, dy, dx, dy))


def frames(doc):
    return [page_frame(page) for page in doc]


def unshift(text):
    """Undo the +29 shift of fonts with no character map (some 2019 papers): '$\x03VSKHUH' -> 'A sphere'.
    Such spans always contain chr(3) (their space), which never occurs in real text."""
    if "\x03" not in text:
        return text
    # An ordinary space or tab in such a span is a real one, not a shifted '=' (their space is chr(3)).
    return "".join(chr(ord(c) + 29) if ord(c) < 94 and c not in " \t" else c for c in text)


def question_pages(doc):
    """How many pages belong to the question paper itself.

    Some papers (the 2025–26 'A' papers) come as one PDF holding the question paper and then a separate
    Answer Book, with its own cover, repeating every label and total beside the answer spaces. Only the
    question paper is read: it stops at a cover page (a 'Paper reference' box) that comes after a question's
    total. (A cover *before* any question is the real cover behind a stapled-on clarification notice.)"""
    seen_total = False
    for pno in range(doc.page_count):
        text = doc[pno].get_text()
        if seen_total and re.search(r"Paper\s+reference", text, re.I):
            return pno
        seen_total = seen_total or bool(re.search(r"Total (for )?Question", text))
    return doc.page_count


def read_lines(doc, first=0, read=lambda span: span["text"]):
    """Every horizontal text line on every page, minus page furniture, in reading order. From page `first` on,
    `first` > 0 reads the Answer Book bound after the question paper (see answer_book). `read` gives a span's text."""
    lines = []
    fr = frames(doc)
    last = question_pages(doc) if not first else doc.page_count
    for pno, page in enumerate(doc):
        if pno < first:
            continue
        if pno >= last:
            break
        for block in page.get_text("dict")["blocks"]:
            for l in block.get("lines", []):
                if l["dir"] != (1.0, 0.0):          # the rotated 'DO NOT WRITE IN THIS AREA' margins
                    continue
                # A no-break space can hide anywhere ('Question\xa01' in a 2024 Chemistry total): read it as a space.
                text = "".join(unshift(read(s)) for s in l["spans"]).replace("\xa0", " ").strip()
                x0, y0, x1, y1 = l["bbox"]
                x0, y0, x1, y1 = fr[pno].to_std(x0, y0, x1, y1)
                if not text or y0 > FOOTER_Y or y1 < HEADER_Y:
                    continue
                lines.append(Line(pno, x0, y0, x1, y1, text))
    lines.sort(key=lambda l: (l.page, l.y0, l.x0))
    # Lines starting within 2pt of each other are one row, read left to right: in a table question a part's
    # '(1)' can sit a point above its '(ii)' (WCH16 Oct 2022), and must not be read before the label.
    rows, out = [], []
    for l in lines:
        if rows and rows[-1][0].page == l.page and l.y0 - rows[-1][0].y0 < 2:
            rows[-1].append(l)
        else:
            rows.append([l])
    for row in rows:
        out.extend(sorted(row, key=lambda l: l.x0))
    return out


def cross_reference(rest):
    """A wrapped line that starts with a label but goes on in lower case is the end of a sentence pointing at
    another part ('… using your answer to' / '(c) (ii) and the relevant half-equations'), not a new label."""
    m = PART.match(rest) or SUBPART.match(rest)
    if not m:
        return False
    after = rest[m.end():].lstrip()
    if m2 := SUBPART.match(after):
        after = after[m2.end():].lstrip()
    return bool(re.match(r"(and|or|to|in|with|from|above|below|as|of|is|are)\b|[,.;)]", after))


def outline(lines):
    """Build the question tree from the labelled lines.

    A line can open with a chain of labels, each optional and each possibly starred (extended writing):
    '15\t (a)\t (i)\t …', '(a)\t (i)\t …', '*(ii)\t …', or just '(a)' alone. They're read left to right."""
    questions, q, part = [], None, None
    for line in lines:
        t = line.text
        rest, at_question = t.lstrip(), False
        # A question starts only with the next number in sequence, so a stray number at the left edge
        # (a table value, a page number) can't start one.
        if (m := Q_START.match(t)) and line.x0 < 52 and int(m[2]) == len(questions) + 1:
            q = Node(m[2], 0, line, extended=bool(m[1]))
            questions.append(q)
            part = None
            rest, at_question = t[m.end():].lstrip(), True
        elif m and q is not None and line.x0 < 52 and m[2] == q.label and PART.match(t[m.end():].lstrip()):
            # Some papers (2026 'A' papers) print the full label on every line: '13\t (a)\t (ii)\t …'.
            # The repeated question number is skipped; the labels after it are read as usual.
            rest = t[m.end():].lstrip()
        if q is None:
            continue                                  # cover page, instructions
        if (line.x0 < 100 or at_question) and not cross_reference(rest):
            # roman sub-part of the current part ('(i)' straight after part (h) is the letter i: a new part)
            if not at_question and part is not None and (m := SUBPART.match(rest)) \
                    and not (m[2] == "i" and part.label.endswith("(h)") and not part.children):
                part.children.append(Node(f"{part.label}({m[2]})", 2, line, extended=bool(m[1])))
                continue
            if m := PART.match(rest) or (part is not None and part.label.endswith("(h)") and not part.children
                                         and LETTER_I.match(rest)):   # WCH13 Jun 2024 2(h), 2(i), 2(j)
                label = f"{q.label}({m[2]})"
                if part is None or part.label != label:   # a repeated '(a)' before '(ii)' is the same part
                    part = Node(label, 1, line, extended=bool(m[1]))
                    q.children.append(part)
                rest = rest[m.end():].lstrip()
                if m := SUBPART.match(rest):          # '(a)\t (i)\t Determine…'
                    part.children.append(Node(f"{part.label}({m[2]})", 2, line, extended=bool(m[1])))
                continue
            if at_question:
                continue
        if (m := MARK.match(t)) and line.x0 > 480:
            leaf = (part.children[-1] if part and part.children else part) or q
            leaf.marks += int(m[1])
            leaf.mark_lines.append(line)
        elif m := TOTAL.match(t):
            if m[1] != q.label:
                raise ValueError(f"total for question {m[1]} found inside question {q.label}")
            q.total, q.end = int(m[2]), line
        elif (m := SECTION_TOTAL.match(t)) and q.total is None and sum(l.marks for l in leaves(q)) == int(m[1]):
            # WCH14 Jan 2021 Q20 has no total line of its own; Section C is that one question
            q.total, q.end = int(m[1]), line
    return questions


@dataclass
class Item:
    """Something printed on a page that belongs in a crop: a text line, a drawing or an image."""
    page: int
    y0: float
    y1: float
    kind: str           # 'text' | 'drawing' | 'image'
    x0: float = 0.0
    x1: float = 0.0


def answer_space(text):
    """A dotted answer line ('..........', 'speed = ..........'), not a fill-in blank inside printed content
    (the '...........' slots of a nuclear equation, next to 'H', '+', '43Tc')."""
    if not ANSWER_LINE.search(text):
        return False
    rest = re.sub(r"[.…]+", " ", text).strip()
    longest = max(len(run) for run in re.findall(r"[.…]+", text))
    # a printed formula with a gap to fill ('CH3CH2COOH + HCOOH ⇌ ......', '(CH3)2CHCH2OH ......'): content
    if rest and "=" not in rest and FORMULA.search(rest):
        return False
    # a worded prompt before the line ('Temperature ......', 'Name of indicator ......') is printed content the
    # student needs, even at the bottom of a part (WCH16 Jun 2026 4(b)); 'speed = ......' stays answer space
    if rest and "=" not in rest and re.search(r"[A-Za-z]{3,}", rest):
        return False
    return not rest or "=" in rest or longest > 20


def denominator(line, above):
    """An answer line whose words are the bottom of a fraction printed just above it ('radius of Earth' over
    'radius of Moon = ......', WPH15 Oct 2026 11): its words are printed content, so the crop doesn't cut the
    fraction in half."""
    words = re.sub(r"[.…]+", " ", line.text).split("=")[0].strip()
    return bool(above and words and re.search(r"[A-Za-z]{3,}", words) and above.page == line.page
                and 0 <= line.y0 - above.y0 < 16 and above.x0 < line.x0 + 40 and above.x1 > line.x0
                and not ANSWER_LINE.search(above.text))


def fill_in_end(line):
    """A short blank that ends a printed sentence ('.................... .'): the last line of a fill-in
    description, content the student needs (WBI11 Jan 2022 1(b)(i)). An answer line can end the same way
    ('.......... .', WCH16 Oct 2026 2(b)(v)) but runs the width of the page."""
    return bool(re.search(r"[.…]{10,}[ \t\u2009\u00a0]+[.,;]\s*$", line.text)) and line.x1 - line.x0 < 300


def content_items(doc, lines):
    """What's actually printed in the column, page by page: text (minus answer lines and section
    headers), vector drawings (minus the page frame and question-separating hairlines) and images
    (minus the margin strips)."""
    items = []
    prev = None
    for l in lines:
        if (answer_space(l.text) and not denominator(l, prev) and not fill_in_end(l) or NOT_CONTENT.match(l.text)
                or TOTAL.match(l.text)):
            prev = l
            continue
        items.append(Item(l.page, l.y0, l.y1, "text", l.x0, l.x1))
        prev = l
    fr = frames(doc)
    for pno, page in enumerate(doc):
        # A drawing counts only where it shows: a hatched key square's lines are clipped to the square, but their
        # own boxes reach 60 pt past it, into the next part's label (WBI13 Oct 2026 3(c)(i)). get_drawings'
        # extended form gives each clip (a 'scissor' at a nesting level) before the paths it applies to.
        clips = {}
        for d in page.get_drawings(extended=True):
            if d["type"] in ("clip", "group"):
                clips = {k: v for k, v in clips.items() if k < d["level"]}
                if d["type"] == "clip":
                    clips[d["level"]] = pymupdf.Rect(d["scissor"])
                continue
            x0, y0, x1, y1 = d["rect"]
            for k, c in clips.items():                    # by hand: a rule or grid line has no height, so a
                if k < d["level"]:                        # Rect intersection would call it empty
                    x0, y0, x1, y1 = max(x0, c.x0), max(y0, c.y0), min(x1, c.x1), min(y1, c.y1)
            if x0 > x1 or y0 > y1:
                continue                                  # wholly clipped away
            r = pymupdf.Rect(fr[pno].to_std(x0, y0, x1, y1))
            if r.x1 < COL_X0 or r.x0 > COL_X1 or r.y1 < COL_Y0 or r.y0 > COL_Y1:
                continue                                  # margins, crop marks
            if r.width > 500 and r.height > 700:
                continue                                  # the page frame
            if r.width > 480 and r.height < 1.5:
                continue                                  # hairline between questions
            items.append(Item(pno, max(r.y0, COL_Y0), min(r.y1, COL_Y1), "drawing", r.x0, r.x1))
        for img in page.get_image_info():
            x0, y0, x1, y1 = img["bbox"]
            x0, y0, x1, y1 = fr[pno].to_std(x0, y0, x1, y1)
            if x1 < COL_X0 + 5 or x0 > COL_X1 - 5:
                continue                                  # 'DO NOT WRITE' margin strips
            if x1 - x0 > 500 and y1 - y0 > 700:
                continue                                  # a page-sized background tile (WCH12 Jun 2026 p17-19)
            items.append(Item(pno, y0, y1, "image", x0, x1))
        # sideways text inside the column: a bar chart's category labels under its axis (WBI11 Jun 2023 6(e)).
        # read_lines() leaves all rotated text out (the 'DO NOT WRITE' margins); a crop must still reach them.
        for b in page.get_text("dict")["blocks"]:
            for l in b.get("lines", []):
                if l["dir"] == (1.0, 0.0) or not "".join(s["text"] for s in l["spans"]).strip():
                    continue
                x0, y0, x1, y1 = fr[pno].to_std(*l["bbox"])
                if x1 < COL_X0 + 5 or x0 > COL_X1 - 5:
                    continue                              # the margins
                items.append(Item(pno, y0, y1, "text", x0, x1))
    return items


def flatten(questions):
    """All nodes in reading order."""
    out = []
    for q in questions:
        out.append(q)
        for part in q.children:
            out.append(part)
            out.extend(part.children)
    return out


def top_of(line, items):
    """Where a node's crop may start: just above its label's line, or above the part of stacked maths on that
    line that rises higher (a fraction's numerator, a surd's bar). Those are narrow fragments or small drawings
    whose box starts above the line but reaches into it; a full line of text above never does. A superscript
    poking up a point or so is left alone (nothing is cut), and so is a diagram above whose bottom merely
    touches the line: a drawing counts only when it reaches past the line's middle, as a surd's sign does."""
    y, middle = line.y0, (line.y0 + line.y1) / 2
    for it in items:
        if it.page != line.page or not (it.y0 < line.y0 - 2 and it.y1 > line.y0 + 1):
            continue
        if (it.kind == "text" and it.x1 - it.x0 < 60) or (it.kind == "drawing" and it.y1 - it.y0 < 60
                                                            and it.y1 > middle):
            y = min(y, it.y0)
    # Stacked pieces chain upward: a ketone's C=O beside '(ii)' is a bond reaching into the line with the 'O'
    # above it (WCH16 Jan 2026 1(a)(ii)); a narrow piece reaching into what's already taken comes along too.
    while y < line.y0 - 1:
        above = [it.y0 for it in items if it.page == line.page and it.y0 < y - 1 and it.y1 > y + 1
                 and ((it.kind == "text" and it.x1 - it.x0 < 60) or (it.kind == "drawing" and it.y1 - it.y0 < 60))]
        if not above:
            break
        y = min(above)
    return y - 1


def ink_top(doc, line):
    """The first row of ink in a line (standard-frame y). A text box starts a few points above its letters."""
    frame = page_frame(doc[line.page])
    clip = frame.from_std(line.x0, line.y0, line.x1, line.y1)
    pix = doc[line.page].get_pixmap(dpi=144, clip=clip, colorspace=pymupdf.csGRAY)
    for row in range(pix.height):
        if min(pix.samples[row * pix.stride: row * pix.stride + pix.width]) < 128:
            return line.y0 + (line.y1 - line.y0) * row / pix.height
    return line.y1


def bottom_of(line, items, doc, top):
    """Where the crop above `line` may end. Normally just above the line's box (`top`, see top_of). But when
    something above hangs into that box (a fraction's denominator at the end of option D reaching into the
    '(Total for Question …)' line), end just above where the line's ink starts instead, so it isn't clipped."""
    if doc is None:
        return top
    hangs = any(it.page == line.page and (it.y0 + it.y1) / 2 < top and it.y1 > top for it in items)
    return max(top, ink_top(doc, line) - 2) if hangs else top


def rubric_items(lines):
    """Section headings and 'Answer ALL the questions…' rubrics, as items: not content, but a crop's padding
    mustn't reach into them (regions)."""
    return [Item(l.page, l.y0, l.y1, "text", l.x0, l.x1) for l in lines if RUBRIC.match(l.text)]


def regions(questions, items, doc=None, rubrics=()):
    """Set node.bands = [(page, y0, y1), …]: the part of each page that shows this node's own content.

    A node runs from its label to wherever the next label starts (or its question's total line). For a node
    with children that's just its stem / intro; for a leaf it's its prompt, any diagram, and its answer space.
    Only real content counts, so dotted answer lines and blank space fall away at the edges."""
    order = flatten(questions)
    owner = {}
    for q in questions:
        for n in [q, *q.children, *[s for p in q.children for s in p.children]]:
            owner[id(n)] = q
    for i, node in enumerate(order):
        q = owner[id(node)]
        start = (node.start.page, top_of(node.start, items))
        nxt = order[i + 1] if i + 1 < len(order) else None
        if nxt is not None and owner[id(nxt)] is q:
            end = (nxt.start.page, bottom_of(nxt.start, items, doc, top_of(nxt.start, items)))
        else:
            end = (q.end.page, bottom_of(q.end, items, doc, q.end.y0 - 1)) if q.end else (start[0], COL_Y1)
        node.bands = []
        for page in range(start[0], end[0] + 1):
            top = start[1] if page == start[0] else COL_Y0
            bottom = end[1] if page == end[0] else COL_Y1
            inside = [it for it in items if it.page == page and top <= (it.y0 + it.y1) / 2 <= bottom]
            if inside:
                y0 = max(top, min(it.y0 for it in inside) - PAD)
                y1 = min(bottom, max(it.y1 for it in inside) + PAD)
                # the padding mustn't reach into a text line printed just above (WCH14 Jan 2025 Q20: the
                # 'Answer ALL the questions.' rubric ends 4 pt below where question 20's line starts)
                y0 = max([y0] + [r.y1 for r in rubrics if r.page == page
                                 and (r.y0 + r.y1) / 2 < top and y0 < r.y1 < min(i.y1 for i in inside)])
                node.bands.append((page, y0, y1))


GRID_WORD = re.compile(r"\bgrid\b", re.I)


def grid_band(band, items):
    """A band that is nothing but a plotting grid: a tall drawing and no text at all."""
    page, y0, y1 = band
    inside = [it for it in items if it.page == page and y0 <= (it.y0 + it.y1) / 2 <= y1]
    drawn = [it for it in inside if it.kind == "drawing"]
    return (bool(drawn) and not any(it.kind == "text" for it in inside)
            and max(it.y1 for it in drawn) - min(it.y0 for it in drawn) > 300)


def reattach_grids(questions, items, lines):
    """Give a plotting grid to the part that asks for it.

    A part says "plot a graph … on the grid opposite" and the grid is printed on the next page, often after the
    next part's label (which sits at the bottom of the first page). regions() hands everything up to the next
    label to the part before it, so the grid lands under the next part. Move any grid-only band to the latest
    earlier part of the same question that mentions a grid and has none of its own."""
    for q in questions:
        parts = leaves(q)
        for i, part in enumerate(parts):
            if GRID_WORD.search(text_of(part, lines)):
                continue                                        # it asks for a grid itself: any grid is its own
            for band in [b for b in part.bands if grid_band(b, items)]:
                asker = next((p for p in reversed(parts[:i]) if GRID_WORD.search(text_of(p, lines))
                              and not any(grid_band(b, items) for b in p.bands)), None)
                if asker is not None:
                    part.bands.remove(band)
                    asker.bands.append(band)


SHARED_LEAD = re.compile(r"^Questions (\d{1,2}) (?:and|to) (\d{1,2}) (?:both )?(?:refer|relate)", re.I)


def shared_leads(questions, lines, items):
    """Set q.lead for questions that share a printed lead-in.

    'Questions 9 and 10 refer to the following information.' with a graph and options is printed after
    question 8's total line and before question 9's label, so it belongs to no question and regions() drops it.
    Its band runs from that line to just above question 9 and is shown as the opening of 9 and of 10."""
    by_number = {int(q.label): q for q in questions if q.label.isdigit()}
    for line in lines:
        m = SHARED_LEAD.match(line.text)
        if not m or int(m[1]) not in by_number:
            continue
        first, last = int(m[1]), int(m[2])
        target = by_number[first]
        bands = []
        for page in range(line.page, target.start.page + 1):
            top = line.y0 - 1 if page == line.page else COL_Y0
            bottom = top_of(target.start, items) if page == target.start.page else COL_Y1
            inside = [it for it in items if it.page == page and top <= (it.y0 + it.y1) / 2 <= bottom]
            if inside:
                bands.append((page, max(top, min(it.y0 for it in inside) - PAD),
                              min(bottom, max(it.y1 for it in inside) + PAD)))
        for n in range(first, last + 1):
            if n in by_number:
                by_number[n].lead = bands


LEAD_HEADING = re.compile(r"^((Method|Experiment|Procedure|Stage|Part) \d+\b|Data (using|for|from|on)\b|Results:?$"
                          r"|The [\w ]{3,40} can be calculated using\b|The table shows the critical values\b)")
# WCH11 Jun 2024 19(b) 'Data using 0.5 g …', WCH13 Oct 2019 4(b) 'Results', each with a table; WBI15 Jan 2023 6(c)
# 'The cardiac index can be calculated using the formula:' and a table, for 6(c)(ii) and (iii); WBI16 Oct 2026 3(c)
# 'The table shows the critical values of t', for 3(c)(iii)


def trailing_leads(questions, lines, items, answer_book=False):
    """Move a lead-in printed after a part's answer space to the parts that follow it.

    WCH16 Jan 2021 Q2 prints 'Method 2 – Titration' and its steps below 2(c)'s answer lines, with no label of its
    own: (a)–(c) are about Method 1, (d)–(g) about Method 2. regions() hands everything up to the next label to
    2(c). A heading like 'Method 2' after a leaf's last answer line starts such a lead-in: it is cut off the leaf
    and shown as the intro of every later part of the question (shown once, like a part's intro). Anything else
    after the answer lines (a table's last row, a unit wrapped onto the next line) stays where it is."""
    key = lambda l: (l.page, l.y0)
    for q in questions:
        order = [n for n in flatten([q]) if n is not q]
        for i, leaf in enumerate(order[:-1]):
            if leaf.children:
                continue
            span = [l for l in lines if key(leaf.start) <= key(l) < key(order[i + 1].start)]
            # a calculation's 'Answer ......' line ends its answer space too (WBI15 Jan 2023 6(c)(i))
            dots = [j for j, l in enumerate(span) if ANSWER_LINE.search(l.text)
                    and (answer_space(l.text) or re.match(r"Answer\s*[.…]", l.text))]
            # an 'A' paper's parts have no answer space (it is in the Answer Book): the marks line '(3)' ends the
            # part instead (WBI16 Oct 2026 A 3(c)(ii), then the table of t for (iii)). Only there: elsewhere a
            # marks line can come before a part's own table (the options of WBI15 Oct 2026 2(a)(i))
            ends = dots or ([j for j, l in enumerate(span) if MARK.match(l.text.strip())] if answer_book else [])
            head = next((l for l in span[ends[-1] + 1:] if LEAD_HEADING.match(l.text)), None) if ends else None
            if head is None:
                continue
            kept, lead = [], []
            for page, y0, y1 in leaf.bands:
                if page < head.page:
                    kept.append((page, y0, y1))
                    continue
                for dest, top, bottom in ((kept, y0, head.y0 - 1), (lead, head.y0 - 1, y1)):
                    if page > head.page and dest is kept:
                        continue
                    inside = [it for it in items if it.page == page and top <= (it.y0 + it.y1) / 2 <= bottom]
                    if inside:
                        dest.append((page, max(top, min(it.y0 for it in inside) - PAD),
                                     min(bottom, max(it.y1 for it in inside) + PAD)))
            leaf.bands = kept
            # a sub-part's lead-in serves the rest of its part ((b)(ii)… of WCH11 Jun 2024 19, not (c)); a flat
            # part's serves every later part (WCH16 Jan 2021 2(d)–(g))
            parent = next((c for c in q.children if leaf in c.children), None)
            for later in order[i + 1:]:
                if not later.children and (parent is None or later in parent.children):
                    later.lead_in = lead


def split_mcq_rows(questions, lines):
    """A part worth n marks that prints n sub-labels inside its diagram, each with its own options A-D, is n
    one-mark MCQs (WBI11 Jan 2019 1(b): a tree of carbohydrates with (i)-(iv) hanging off it, one '(4)'). The
    labels sit mid-page, so outline() didn't take them for sub-parts. The part keeps its region, shown once
    above the four as their shared lead-in; each sub-part's own crop is its prompt line."""
    for q in questions:
        for leaf in leaves(q):
            if leaf is q or leaf.level >= 2:
                continue
            inside = sorted((l for l in lines for pg, y0, y1 in leaf.bands
                             if l.page == pg and y0 <= (l.y0 + l.y1) / 2 <= y1), key=lambda l: (l.page, l.y0))
            subs = [i for i, l in enumerate(inside) if SUBPART.match(l.text.strip()) and l is not leaf.start]
            if len(subs) < 2 or leaf.marks != len(subs):
                continue
            blocks = [inside[a + 1:b] for a, b in zip(subs, subs[1:] + [len(inside)])]
            if not all(sorted(m.group(1) for l in blk if (m := re.match(r"([A-D])\s", l.text.strip()))) == list("ABCD")
                       for blk in blocks):
                continue
            leaf.children = []
            for i in subs:
                l = inside[i]
                child = Node(f"{leaf.label}({SUBPART.match(l.text.strip()).group(2)})", leaf.level + 1, l, marks=1)
                child.bands = [(l.page, l.y0 - 2, l.y1 + 2)]
                leaf.children.append(child)
            leaf.marks = 0


def leaves(node):
    if not node.children:
        return [node]
    return [leaf for child in node.children for leaf in leaves(child)]


def check(questions):
    """Problems found: marks that don't add up to the printed total, missing totals, gaps in numbering."""
    problems = []
    for i, q in enumerate(questions, 1):
        if q.label != str(i):
            problems.append(f"question {q.label} found where {i} was expected")
        if q.total is None:
            problems.append(f"question {q.label}: no '(Total for Question …)' line")
            continue
        labels = [leaf.label for leaf in leaves(q)]
        if dup := sorted({l for l in labels if labels.count(l) > 1}):
            problems.append(f"question {q.label}: label {', '.join(dup)} appears twice")
        got = sum(leaf.marks for leaf in leaves(q))
        # a mark printed twice for one part (WCH12 Oct 2025 A 16(b): a second '(1)' beside the options table):
        # drop the repeat when that, and only that, makes the parts add up to the paper's total
        if q.total is not None and got > q.total:
            for leaf in leaves(q):
                if len(leaf.mark_lines) == 2 and leaf.mark_lines[0].text == leaf.mark_lines[1].text \
                        and got - int(MARK.match(leaf.mark_lines[1].text)[1]) == q.total:
                    leaf.marks -= int(MARK.match(leaf.mark_lines.pop().text)[1])
                    got = q.total
                    break
        # A question with no parts may print no '(n)' of its own (every MCQ; some 6-mark questions):
        # then its total is its mark.
        if got == 0 and not q.children:
            q.marks = q.total
            continue
        # Chemistry's Section A can split one MCQ question into (a), (b)… with no '(n)' anywhere: one mark each.
        if got == 0 and q.total == len(leaves(q)):
            for leaf in leaves(q):
                leaf.marks, leaf.mcq = 1, True
            continue
        if got != q.total:
            problems.append(f"question {q.label}: parts add to {got}, paper says {q.total}")
    return problems


def print_outline(questions):
    for q in questions:
        star = "*" if q.extended else ""
        print(f"{star}{q.label:>3}  total {q.total}  (p{q.start.page + 1}–{q.end.page + 1 if q.end else '?'})")
        for leaf in leaves(q):
            if leaf is q:
                continue
            print(f"      {leaf.label:<12} {leaf.marks} mark{'s' if leaf.marks != 1 else ''}"
                  f"   p{leaf.start.page + 1} y{leaf.start.y0:.0f}")


def preview(doc, questions, out_dir):
    """Draw every node's bands on its pages (question stems blue, part intros green, leaves orange) and save
    one PNG per page that has any, for checking by eye."""
    colours = {0: (0.1, 0.35, 0.9), 1: (0.1, 0.6, 0.25), 2: (0.95, 0.5, 0.0)}
    out_dir.mkdir(parents=True, exist_ok=True)
    marked = {}
    for node in flatten(questions):
        level = 2 if not node.children else node.level   # every leaf orange, whatever its depth
        for page, y0, y1 in node.bands:
            marked.setdefault(page, []).append((node.label, level, y0, y1))
    paths = []
    for page, boxes in sorted(marked.items()):
        pg = doc[page]
        frame = page_frame(pg)
        shape = pg.new_shape()
        for label, level, y0, y1 in boxes:
            r = frame.from_std(COL_X0, y0, COL_X1, y1)
            shape.draw_rect(r)
            shape.finish(color=colours[level], fill=colours[level], fill_opacity=0.08, width=1.2)
            shape.insert_text((r.x1 - 70, r.y0 + 10), label, fontsize=9, color=colours[level])
        shape.commit()
        path = out_dir / f"p{page + 1:02}.png"
        pg.get_pixmap(dpi=60).save(path)
        paths.append(path)
    return paths


def slug(label, suffix=""):
    """'13(b)(i)' -> 'q13_b_i'; the file name of a node's crop."""
    return "q" + "_".join(re.findall(r"[0-9]+|[a-z]+", label)) + suffix


def render(doc, node, paper_dir, subject, paper_id, suffix=""):
    """Cut node.bands out of the pages as WebP files and return their Crop records (see types.ts)."""
    crops = []
    for i, (page, y0, y1) in enumerate(node.bands):
        name = slug(node.label, suffix) + (f"_{i + 1}" if len(node.bands) > 1 else "") + ".webp"
        clip = page_frame(doc[page]).from_std(COL_X0, y0, COL_X1, y1)
        pix = doc[page].get_pixmap(dpi=DPI, clip=clip, colorspace=pymupdf.csGRAY)
        img = Image.frombytes("L", (pix.width, pix.height), pix.samples)
        erase_frame_line(img)
        buf = io.BytesIO()
        img.save(buf, "WEBP", quality=QUALITY, method=6)
        (paper_dir / name).write_bytes(buf.getvalue())
        crops.append({"src": f"{subject}/{paper_id}/{name}", "w": pix.width, "h": pix.height,
                      "region": {"page": page + 1, "x0": round(clip.x0, 1), "y0": round(clip.y0, 1),
                                 "x1": round(clip.x1, 1), "y1": round(clip.y1, 1)}})
    return crops


def render_ms(ms_doc, label, rows, paper_dir, subject, paper_id):
    """Cut a part's mark-scheme rows (one band per page, full table width) as WebP crops."""
    crops = []
    bands = markscheme.bands(rows)
    for i, (page, x0, y0, x1, y1) in enumerate(bands):
        name = slug(label, "_ms") + (f"_{i + 1}" if len(bands) > 1 else "") + ".webp"
        clip = pymupdf.Rect(x0 - 1, y0 - 1, x1 + 1, y1 + 1)
        pix = ms_doc[page].get_pixmap(dpi=DPI, clip=clip, colorspace=pymupdf.csGRAY)
        img = Image.frombytes("L", (pix.width, pix.height), pix.samples)
        buf = io.BytesIO()
        img.save(buf, "WEBP", quality=QUALITY, method=6)
        (paper_dir / name).write_bytes(buf.getvalue())
        crops.append({"src": f"{subject}/{paper_id}/{name}", "w": pix.width, "h": pix.height,
                      "region": {"page": page + 1, "x0": round(clip.x0, 1), "y0": round(clip.y0, 1),
                                 "x1": round(clip.x1, 1), "y1": round(clip.y1, 1)}})
    return crops


# WBI15's Question 8 is about a scientific article (or document) students get weeks before the exam. The copy
# bound into the PDF is its own little booklet: a cover, then pages headed 'Scientific article for use with
# Question 8', blank pages, sometimes a 'Sources' page; in A papers the Answer Book follows it. A question can't
# be answered without it, so it is rendered whole, page by page, and kept with the question (Question.article).
ARTICLE_HEAD = re.compile(r"scientific\s+(?:article|document)s?\s+for\s+use\s+with\s+question\s+(\d{1,2})", re.I)
ARTICLE_QUESTION = re.compile(r"\b(\d{1,2}):?\s+The\s+scientific\s+(?:article|document)s?\s+you\s+have\s+studied", re.I)
NEW_BOOKLET = re.compile(r"Please check the examination details|Candidate surname", re.I)
# what a page prints besides its content: page numbers, paper codes, barcodes, 'Turn over', icon-font glyphs
FURNITURE = re.compile(r"[\uf000-\uf8ff]|\*P\w+\*|\bP\d{5}\w*|\bTurn over\b|\bPMT\b|\b\d{1,2}\b")


def page_text(page):
    return " ".join(unshift(page.get_text()).split())


def article(doc, paper_dir, subject, paper_id):
    """(question number, its article's page crops) for a paper with a pre-released article, else None.
    The crops list is empty when the question needs an article this copy of the paper doesn't include."""
    texts = [page_text(page) for page in doc]
    asks = next((int(m[1]) for t in texts for m in [ARTICLE_QUESTION.search(t)] if m), None)
    start = next((i for i, t in enumerate(texts) if ARTICLE_HEAD.search(t)), None)
    if start is None:
        return (asks, []) if asks else None
    number = int(ARTICLE_HEAD.search(texts[start])[1])
    if "Pearson Edexcel International" in texts[start]:
        start += 1                  # the booklet's cover (some years print the heading only there): skip it
    crops = []
    for i in range(start, len(doc)):
        if i > start and NEW_BOOKLET.search(texts[i]):
            break
        if " ".join(FURNITURE.sub(" ", texts[i]).split()).upper() in ("", "BLANK PAGE"):
            continue
        clip = page_frame(doc[i]).from_std(COL_X0 - 8, 24, COL_X1 + 8, 818)
        pix = doc[i].get_pixmap(dpi=DPI, clip=clip, colorspace=pymupdf.csGRAY)
        img = Image.frombytes("L", (pix.width, pix.height), pix.samples)
        box = Image.eval(img, lambda v: 255 - v).point(lambda v: 255 if v > 40 else 0).getbbox()
        if box:                                    # trim the page's empty margins, keep a little air
            pad = 12
            img = img.crop((max(box[0] - pad, 0), max(box[1] - pad, 0),
                            min(box[2] + pad, img.width), min(box[3] + pad, img.height)))
        name = f"article_{len(crops) + 1}.webp"
        buf = io.BytesIO()
        img.save(buf, "WEBP", quality=QUALITY, method=6)
        (paper_dir / name).write_bytes(buf.getvalue())
        crops.append({"src": f"{subject}/{paper_id}/{name}", "w": img.width, "h": img.height,
                      "region": {"page": i + 1, "x0": round(clip.x0, 1), "y0": round(clip.y0, 1),
                                 "x1": round(clip.x1, 1), "y1": round(clip.y1, 1)}})
    return number, crops


# WCH16 Oct 2025 A prints it in lower case; WBI11 Oct 2025 A 8(b)(i) calls it 'the answer booklet'
AB_REF = re.compile(r"[^.]*\bAnswer Book(let)?\b[^.]*", re.I)


def refers_to_answer_book(text):
    """Does the part send the student to something printed in the Answer Book ('Complete the table in the Answer
    Book', 'on the grid in the Answer Book')? The rubric ('Answer ALL questions in the Answer Book') doesn't."""
    return any(not re.match(r"(SECTION [A-D]\s+)?(Answer|Write)\b", m.group(0).strip(), re.I)
               for m in AB_REF.finditer(text)) or bool(COMPLETE_REF.search(text))


# 'Complete the dot-and-cross diagram …' with no mention of the Answer Book, which prints the diagram to complete
# (WCH12 Oct 2025 A 21(a)(i)), or the hazard symbol's outline (WCH13 Oct 2026 A 2(b)(i)), and the like; only used when the part's Answer Book space really prints something (printed_in)
COMPLETE_REF = re.compile(r"\bComplete (the|both)\b[^.]{0,40}?\b(diagram|table|cycle|equation|graph|structure|formula"
                          r"|spectrum|spectra|sketch|symbol)s?\b"
                          # a grid only the Answer Book prints (WCH13 Oct 2025 A 2(a) 'Plot a graph … on the grid',
                          # WCH14 Oct 2025 A 18(a)(ii) 'Plot a graph of ln k against 1 ÷ T'), and the tests set out
                          # in its table (WCH13 Oct 2025 A 4(b) 'when the tests described were carried out')
                          r"|\bPlot a graph\b|\bon the grid\b|\bthe tests described\b")


def answer_book(doc):
    """{leaf label: node} for the Answer Book bound after the question paper, with each node's bands set, and
    its content items. The 2025–26 'A' papers print some tables, grids and diagrams to complete only there.
    The Answer Book repeats every label and total, so it is outlined like a question paper."""
    first = question_pages(doc)
    if first >= doc.page_count:
        return {}, []
    lines = read_lines(doc, first)
    try:
        qs = outline(lines)
    except ValueError:
        return {}, []
    # In the Answer Book a fill-in description's blanks ('.......... .') are only the student's lines, with
    # nothing printed around them (WBI11 Jan 2026 A 1): not content, unlike the question paper's last blank.
    blanks = {(l.page, round(l.y0)) for l in lines if re.fullmatch(r"[.…\s\u2009\u00a0,;]+", l.text)}
    items = [it for it in content_items(doc, lines) if it.page >= first
             and not (it.kind == "text" and (it.page, round(it.y0)) in blanks)]
    regions(qs, items, doc, rubric_items(lines))
    book = {leaf.label: leaf for q in qs for leaf in leaves(q)}
    order = [leaf for q in qs for leaf in leaves(q)]
    # A photo the question paper already prints, reprinted in the Answer Book for the student to measure (WBI11
    # Oct 2026 A 7: the octopus, for 7(a)(i)), with the labels' leader lines drawn on it, is nothing to complete:
    # it mustn't go to the question's first part that mentions the Answer Book (7(b), a table).
    fr = frames(doc)
    # It must carry no words the question paper's copy lacks: WBI11 Oct 2025 A 8(b)(i)'s aorta gains the X and Y
    # to measure between only in the Answer Book.
    def words_on(page, rect):
        r = pymupdf.Rect(rect) + (-2, -2, 2, 2)
        return {w[4] for w in doc[page].get_text("words") if pymupdf.Rect(w[:4]).intersects(r)}
    in_qp = {}
    for p in range(first):
        for x in doc[p].get_image_info(hashes=True):
            if x.get("digest"):
                in_qp.setdefault(x["digest"], set()).update(words_on(p, x["bbox"]))
    reprint = [(p, fr[p].to_std(*x["bbox"])) for p in range(first, doc.page_count)
               for x in doc[p].get_image_info(hashes=True)
               if x.get("digest") in in_qp and words_on(p, x["bbox"]) <= in_qp[x["digest"]]]
    # (a leader line can run past the photo's edge to its label: anything touching the photo goes with it)
    on_reprint = lambda it: any(p == it.page and it.x0 <= r[2] + 2 and r[0] - 2 <= it.x1 and it.y0 <= r[3] + 2
                                and r[1] - 2 <= it.y1 for p, r in reprint)
    drawn = lambda bands, reprints=False: any(it.kind != "text" and it.page == page and y0 <= (it.y0 + it.y1) / 2 <= y1
                                              and (reprints or not on_reprint(it))
                                              for page, y0, y1 in bands for it in items)
    # a table, graph or diagram printed above a question's or part's first label (WPH13 Oct 2025 A 4(b): the
    # results table to complete; WPH15 Oct 2025 A 18: the axes for (a)(i)), outermost first
    # (above_pictures keeps the reprints too, for a part that sends the student to the Answer Book's picture)
    def above(node, outer, outer_all):
        for child in node.children:
            here = outer + ([(node.label, node.bands)] if drawn(node.bands) else [])
            here_all = outer_all + ([(node.label, node.bands)] if drawn(node.bands, True) else [])
            if child.children:
                above(child, here, here_all)
            else:
                child.above, child.above_pictures = here, here_all
    # a page holding only a drawing (a grid) after a question's total, before the next question
    # (WPH16 Jun 2026 A 3(c)(ii): 'Plot a graph ... on the grid in the Answer Book')
    starts = sorted(((q.start.page, q) for q in qs), key=lambda s: s[0])
    for q in qs:
        for leaf in leaves(q):
            leaf.above, leaf.orphan = getattr(leaf, "above", []), None
            leaf.above_pictures = getattr(leaf, "above_pictures", [])
        if q.children:
            above(q, [], [])
    covered = {page for leaf in order for page, _, _ in leaf.bands}     # a part's own continuation page
    for page in sorted({it.page for it in items} - covered):
        if any(l.page == page for l in lines) or not any(it.page == page and it.kind != "text" for it in items):
            continue
        owner = [q for p, q in starts if p < page]
        if owner:
            ys = [(it.y0, it.y1) for it in items if it.page == page]
            for leaf in leaves(owner[-1]):
                leaf.orphan = (owner[-1].label, [(page, min(y for y, _ in ys) - 2, max(y for _, y in ys) + 2)])
    for leaf, nxt in zip(order, order[1:] + [None]):
        # a start printed on the answer line for the student to carry on ('Cr  [Ar] ..........'). The answer
        # lines are trimmed from the band, so look down to where the next part starts.
        page, y0, _ = leaf.bands[-1] if leaf.bands else (None, 0, 0)
        end = nxt.bands[0][1] if nxt is not None and nxt.bands and nxt.bands[0][0] == page else 1e9
        leaf.worded = any(not bare_line(l.text) for l in lines for pg, a, b in leaf.bands
                          if l.page == pg and a <= (l.y0 + l.y1) / 2 <= b)
        # (judge the words before the dots: the whole line is a long answer line, so bare_line() would call it
        # empty, and WCH15 Jan 2026 A 19(a)(i) lost its 'Cr [Ar]'; an empty 'Answer ......' stays bare, and so
        # does 'X = ......', the answer line for a value, which once pulled WPH14 Jun 2026 A 13(b)(ii)'s blank
        # working lines into its crop)
        leaf.prefilled = [(l.page, l.y1) for l in lines if l.page == page and y0 <= l.y0 < end
                          and re.search(r"[A-Za-z\[]", l.text.split("..")[0]) and ANSWER_LINE.search(l.text)
                          and not PART.match(l.text.lstrip()) and not SUBPART.match(l.text.lstrip())
                          and not NOT_CONTENT.match(l.text) and "=" not in l.text.split("..")[0] and not bare_line(l.text.split("..")[0])]
    return book, items


GRID = re.compile(r"\bgrid\b", re.I)
PICTURE_REF = re.compile(r"\b(image|photograph|micrograph|diagram|map|drawing)s? in the Answer Book(let)?\b", re.I)


def book_part(leaf_label, text, book, items, claimed):
    """What a part needs from the Answer Book, as a node to render (or None): its own space there when
    something is printed in it, after anything printed above its question's or part's first label (given to
    the first part that refers to the Answer Book) and a grid page after its question's total (to the first
    part that mentions a grid). `claimed` is the paper's set of what has been given out already."""
    ab = book.get(leaf_label)
    if ab is None or not refers_to_answer_book(text):
        return None
    bands = []
    # 'Using the image in the answer booklet' (WBI11 Oct 2025 A 8(b)(i)): its picture, even when the question
    # paper prints the same one (a reprint is otherwise left out)
    for key, b in (ab.above_pictures if PICTURE_REF.search(text) else ab.above):
        if key not in claimed:
            claimed.add(key)
            bands += b
    if printed_in(ab, items):
        # down to a printed start on the answer line below the band ('Cr [Ar] ......'), so the student sees it
        low = max((y1 for page, y1 in getattr(ab, "prefilled", []) if ab.bands and page == ab.bands[-1][0]),
                  default=None)
        bands += ab.bands[:-1] + [(ab.bands[-1][0], ab.bands[-1][1], max(ab.bands[-1][2], low + 2))] if low else ab.bands
    if ab.orphan and GRID.search(text) and ("grid", ab.orphan[0]) not in claimed:
        claimed.add(("grid", ab.orphan[0]))
        bands += ab.orphan[1]
    return SimpleNamespace(label=leaf_label, bands=bands) if bands else None


def bare_line(text):
    """An Answer Book line that prints nothing for the student: the label ('8 (b) (i)'), the marks ('(2)'), an
    empty 'Answer ..........', an answer line or a fill-in blank."""
    t = text.strip()
    return (not t or re.fullmatch(r"\*?\d{0,2}(\s*\((?:[a-hjk]|i|ii|iii|iv|v|vi|vii|viii|ix|x)\))*", t) is not None
            or MARK.match(t) is not None or re.fullmatch(r"Answer\s*[.…\s\u2009]*", t) is not None
            or re.fullmatch(r"(\*?\d{0,2}\s*(\([a-z]+\)\s*)*)?Use the grid on the (facing|opposite|next) page\.?", t)
            is not None
            or re.fullmatch(r"[.…\s\u2009\u00a0,;]+", t) is not None or answer_space(t))


def printed_in(node, items):
    """Is something more than the label and answer lines printed in the node's Answer Book space? A drawing,
    a picture, or a line of words (answer_book counts them): not merely a tall space, which once let an empty
    '(i) (2) Answer ....' box through (WBI11 Oct 2025 A 8(b)(i), whose aorta is the question paper's)."""
    inside = [it for page, y0, y1 in node.bands for it in items
              if it.page == page and y0 <= (it.y0 + it.y1) / 2 <= y1]
    return (any(it.kind != "text" for it in inside) or getattr(node, "worded", False)
            or getattr(node, "prefilled", False))


def text_of(node, lines):
    """The node's printed words, for search and tagging (never shown: maths comes out mangled)."""
    out = []
    for page, y0, y1 in node.bands:
        out += [l.text for l in lines if l.page == page and y0 <= (l.y0 + l.y1) / 2 <= y1
                and not ANSWER_LINE.search(l.text)]
    return symbols.clean(" ".join(out))


# A Biology MCQ's options, as text_of() reads them: "(1) A carbon and oxygen B carbon and sulfur C … D …".
BIO_OPTIONS = re.compile(r"\(1\)\s+A\s.+\sB\s.+\sC\s.+\sD\s")


def guess_kind(q, leaf, text):
    """A first guess at the part's kind; the review step can correct it."""
    if leaf.extended or (q.extended and leaf is q):
        return "extended"
    if (leaf is q and q.total == 1 and not q.children) or getattr(leaf, "mcq", False):
        return "mcq"
    return "calc" if CALC.search(text) else "short"


def subject_of(paper_id):
    """'WCH11_2024_01' -> 'chemistry'; 'WBI…' -> 'biology'; 'WPH14_…' (and anything else) -> 'physics'."""
    return {"CH": "chemistry", "BI": "biology"}.get(paper_id[1:3], "physics")


def export(doc, questions, lines, paper_id, subject=None):
    """Render every crop and write paper.json: the registry record minus what later steps add
    (mark-scheme crops, MCQ answers, topics)."""
    subject = subject or subject_of(paper_id)
    out = CACHE.parent / "segments" / paper_id
    crops_dir = out / "crops"
    crops_dir.mkdir(parents=True, exist_ok=True)
    for old in crops_dir.glob("*.webp"):
        old.unlink()
    ends = [(l.page, l.y0) for l in lines if SECTION_A_END.match(l.text)]
    in_section_a = lambda q: bool(ends) and (q.start.page, q.start.y0) < ends[0]
    book, book_items = answer_book(doc)
    words = read_words(paper_id)
    claimed = set()                      # Answer Book content already given to a part (book_part)
    # A paper can go out before Pearson's mark scheme does: its parts get no mark-scheme rows and its MCQs no
    # answer key until the mark scheme is out and the paper is cut again (intake.py notices when it is).
    ms_path = CACHE / f"{paper_id}_ms.pdf"
    ms_doc = pymupdf.open(ms_path) if ms_path.exists() else None
    if ms_doc is None:
        print("  note: no mark scheme yet: cutting the question paper alone")
    ms_rows = markscheme.by_label(markscheme.split(ms_doc, paper_id)) if ms_doc else {}
    leaf_labels = [leaf.label for q in questions for leaf in leaves(q)]
    match, missing, leftover, notes = markscheme.pair(leaf_labels, ms_rows) if ms_doc else ({}, [], [], [])
    unmatched = [f"{label}: no mark-scheme rows" for label in missing]
    unmatched += [f"{label}: in the mark scheme but not found in the paper" for label in leftover]
    for n in notes:
        print("  note: " + n)
    qs = []
    lead_ins = {}
    for q in questions:
        stem = render(doc, q, crops_dir, subject, paper_id, "_stem") if q.children else []
        if q.lead:      # a lead-in shared with neighbouring questions comes first
            lead = SimpleNamespace(label=q.label, bands=q.lead)
            stem = render(doc, lead, crops_dir, subject, paper_id, "_lead") + stem
        parts = []
        for part in (q.children or [q]):
            intro = render(doc, part, crops_dir, subject, paper_id, "_intro") if part.children else []
            for leaf in (part.children or [part]):
                if leaf.lead_in:    # a lead-in printed after an earlier part (trailing_leads), cut once
                    key = tuple(leaf.lead_in)
                    if key not in lead_ins:
                        lead_ins[key] = render(doc, SimpleNamespace(label=leaf.label, bands=leaf.lead_in),
                                               crops_dir, subject, paper_id, "_lead")
                    # after the part's own opening, which sets the lead-in up (WCH13 Oct 2019 4(b): the
                    # titration's method, then 'Results' and its table)
                    intro = (render(doc, part, crops_dir, subject, paper_id, "_intro")
                             if part.children else []) + lead_ins[key]
                text = text_of(leaf, words)
                ab = book_part(leaf.label, text, book, book_items, claimed)
                rows = ms_rows.get(match.get(leaf.label), [])
                kind = guess_kind(q, leaf, text)
                # Chemistry's Section A splits an MCQ into (a), (b)… each printed '(1)': Section A is all one-mark
                # MCQs, and the mark scheme's 'The only correct answer is …' confirms it (the options can't be
                # read from the text: in tables and graphs they come out scrambled)
                # (without a mark scheme yet, a one-mark part in Section A is taken to be one: it's all MCQs)
                if kind != "mcq" and leaf.marks == 1 and in_section_a(q) and (markscheme.mcq_key(rows) or not ms_doc):
                    kind = "mcq"
                # Biology puts its one-mark MCQs anywhere in the paper, as parts like 2(a)(ii). A part is one when
                # its mark scheme says so outright (markscheme.bio_mcq_key), or when the question prints options A
                # to D and the mark scheme leads with a letter (or there's no mark scheme yet). Option text alone
                # isn't enough: in tables and diagrams it comes out scrambled, and a plain answer can start 'A …'.
                bio_key, bio_sure = markscheme.bio_mcq_key(rows) if subject == "biology" else (None, False)
                printed = subject == "biology" and BIO_OPTIONS.search(text)
                if (kind != "mcq" and subject == "biology" and leaf.marks == 1
                        and (bio_sure or (printed and (bio_key or not ms_doc)))):
                    kind = "mcq"
                if kind != "mcq":
                    answer = None
                elif subject == "biology":
                    answer = bio_key
                else:
                    answer = markscheme.mcq_key(rows)
                if kind == "mcq" and not answer and ms_doc:
                    unmatched.append(f"{leaf.label}: MCQ without 'The only correct answer is …' in its MS row")
                parts.append({
                    "label": leaf.label,
                    "marks": leaf.marks or (q.total if leaf is q else 0),
                    "kind": kind,
                    **({"answer": answer} if answer else {}),
                    "topics": [],
                    "tagStatus": "none",
                    **({"intro": intro} if intro else {}),
                    "qp": render(doc, leaf, crops_dir, subject, paper_id) + (
                        # what the part needs from the Answer Book, after the question (its label repeated)
                        render(doc, ab, crops_dir, subject, paper_id, "_ab") if ab else []),
                    "ms": render_ms(ms_doc, leaf.label, rows, crops_dir, subject, paper_id) if ms_doc else [],
                    "text": text,
                })
        qs.append({"id": f"{paper_id}_q{q.label}", "number": int(q.label), "marks": q.total,
                   "stem": stem, "parts": parts, "check": "pending"})
    found = article(doc, crops_dir, subject, paper_id) if subject == "biology" else None
    if found:
        number, crops = found
        for q in qs:
            if q["number"] == number:
                q["article"] = crops        # empty: this copy of the paper lacks the article (the site says so)
        print(f"  article for question {number}: " + (f"{len(crops)} pages" if crops else "NOT IN THIS PDF"))
    paper = {"id": paper_id, "subject": subject, "questions": qs}
    (out / "paper.json").write_text(json.dumps(paper, indent=1, ensure_ascii=False) + "\n")
    size = sum(f.stat().st_size for f in crops_dir.glob("*.webp"))
    return out, len(list(crops_dir.glob("*.webp"))), size, unmatched


ROOT = Path(__file__).resolve().parent.parent
DURATION = re.compile(r"Time:\s*(?:(\d)\s*hours?)?\s*(?:(\d{1,2})\s*minutes?)?", re.I)


def duration_min(doc):
    """Exam length from the cover, e.g. '(Time: 1 hour 45 minutes)' -> 105."""
    text = " ".join(doc[0].get_text().split())
    m = DURATION.search(text)
    if not m or not (m[1] or m[2]):
        return None
    return int(m[1] or 0) * 60 + int(m[2] or 0)


def write_registry(paper_id, doc, out_dir):
    """registry/<subject>/papers/<id>.json: paper.json plus what the manifest knows (unit, series, sources
    with their providers' credit). Questions start 'pending', so nothing reaches the site before it has
    been checked (see reviews.status)."""
    sources = json.loads((ROOT / "registry" / "sources.json").read_text())
    entry = next(p for p in sources["papers"] if p["id"] == paper_id)
    providers = sources["providers"]

    def source(kind):
        f = entry[kind]
        prov = providers[f["via"]]
        return {"url": f["url"], "via": {"name": prov["name"], "url": prov["url"], "credit": prov["credit"]}}

    ms_path = CACHE / f"{paper_id}_ms.pdf"
    seg = json.loads((out_dir / "paper.json").read_text())
    paper = {
        "id": paper_id,
        "subject": entry["subject"],
        "unit": entry["unit"],
        "series": entry["series"],
        **({"variant": entry["variant"]} if entry.get("variant") else {}),
        "totalMarks": sum(q["marks"] for q in seg["questions"]),
        "durationMin": duration_min(doc),
        # no "ms" until the mark scheme is out: the site says so, and keeps the paper out of mocks
        "source": {"qp": source("qp"), **({"ms": source("ms")} if entry.get("ms") and ms_path.exists() else {})},
        "questions": seg["questions"],
    }
    risks.assess(paper, doc, pymupdf.open(ms_path) if "ms" in paper["source"] else None)
    lapsed = reviews.apply(paper, reviews.load(entry["subject"], paper_id))
    if lapsed:
        print(f"  {lapsed} question review(s) no longer match the paper (it changed): they need reviewing again")
    path = ROOT / "registry" / entry["subject"] / "papers" / f"{paper_id}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(paper, indent=1, ensure_ascii=False) + "\n")
    return path


def main():
    paper_id = sys.argv[1] if len(sys.argv) > 1 else "WPH14_2026_06"
    doc = pymupdf.open(qp_path(paper_id))
    lines = read_lines(doc)
    questions = outline(lines)
    items = content_items(doc, lines)
    regions(questions, items, doc, rubric_items(lines))
    reattach_grids(questions, items, lines)
    shared_leads(questions, lines, items)
    trailing_leads(questions, lines, items, answer_book=paper_id.endswith("_A"))
    split_mcq_rows(questions, lines)
    print_outline(questions)
    problems = check(questions)
    print(f"\n{len(questions)} questions, {sum(q.total or 0 for q in questions)} marks")
    for p in problems:
        print("  !! " + p)
    if "--preview" in sys.argv:
        out = CACHE.parent / "segments" / paper_id / "preview"
        paths = preview(pymupdf.open(qp_path(paper_id)), questions, out)
        print(f"preview: {len(paths)} pages in {out}")
    if "--render" in sys.argv or "--write" in sys.argv:
        out, n, size, unmatched = export(doc, questions, lines, paper_id)
        print(f"render: {n} crops, {size / 1024:.0f} KB, in {out}")
        for u in unmatched:
            print("  !! " + u)
        if "--write" in sys.argv:
            if problems or unmatched:
                print("not writing the registry file: fix the problems above first")
            else:
                print(f"registry: {write_registry(paper_id, doc, out).relative_to(ROOT)}")


if __name__ == "__main__":
    main()
