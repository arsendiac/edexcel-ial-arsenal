"""Reads the symbols in a question paper's text correctly: ×, −, π, ≤, ⇌ and the rest.

A PDF stores a character as a number in its font, and a small table in the font says which character that is. In
many papers the maths fonts have no table, or a wrong one, so the text came out as '10í\\x19' for 10−6, '6SHUPDO' for
a word, 'O' for =, '3' for − and '½' for |. The wrong characters are often ordinary ones, so the text can't be mended
afterwards by search and replace: it has to be read right, font by font. Both cutters do it in three steps, for the words
only (read_words): the layout always comes from the PDF as it is.

    add_maps(doc)      once, after opening the PDF: gives the fonts that have no table one (in memory only)
    span_text(span)    for each piece of text: corrects the fonts whose own table is wrong
    clean(text)        on a part's finished text: large brackets, ligatures, invisible characters

Where the tables below come from: every glyph of these fonts in all 706 question papers was drawn and looked at
(by Claude, December 2026). A glyph is named by its number in the original font ('g117' is × in SymbolMT, in every paper), never
by the code a paper happens to give it: code 31 of EuclidMathTwo is ≤ in one paper and ≥ in the next. A glyph nobody
has looked at becomes '�', which tells a reader something is missing; retext.py lists them. Look at it on the page,
then add it here. Don't guess.
"""

import re

# SymbolMT by glyph number. The large brackets and integral signs are drawn in pieces; see clean().
SYMBOL = {
    3: " ", 11: "(", 12: ")", 14: "+", 16: "−", 17: ".", 19: "0", 20: "1", 21: "2", 22: "3", 31: "<", 32: "=",
    33: ">", 39: "Δ", 62: "[", 64: "]", 68: "α", 69: "β", 73: "φ", 79: "λ", 80: "μ", 83: "π", 84: "θ", 86: "σ",
    90: "ω", 99: "′", 102: "∞", 111: "→", 113: "°", 114: "±", 117: "×", 120: "•", 121: "÷", 122: "≠", 123: "≡",
    124: "≈", 125: "…", 136: "∩", 137: "∪", 143: "∈", 162: "〈", 166: "∑", 167: "⎛", 168: "⎜", 169: "⎝", 170: "⎡",
    171: "⎢", 172: "⎣", 173: "⎧", 174: "⎨", 175: "⎩", 176: "⎪", 178: "〉", 179: "∫", 180: "⌠", 181: "⎮", 182: "⌡",
    183: "⎞", 184: "⎟", 185: "⎠", 186: "⎤", 187: "⎥", 188: "⎦",
}
# Times New Roman (regular, bold, italic) by glyph number: 3 to 97 are plain ASCII, 29 places down.
TIMES = {
    **{g: chr(g + 29) for g in range(3, 98)},
    131: "°", 133: "£", 135: "•", 155: "π", 159: "Ω", 168: "Δ", 177: "–", 181: "‘", 182: "’", 237: "−", 238: "×",
    242: "½", 302: "α", 303: "δ", 304: "ε", 305: "σ", 321: "≡", 397: "′", 507: "Δ", 520: "Σ", 525: "Ω", 533: "β",
    536: "η", 537: "θ", 540: "λ", 541: "μ", 545: "ρ", 550: "ω", 652: "π", 959: "ε", 1483: "φ", 1929: "′", 2272: " ",
    3032: " ",
}
GLYPHS = {
    "SymbolMT": SYMBOL,
    "TimesNewRomanPSMT": TIMES, "TimesNewRomanPS-ItalicMT": TIMES, "TimesNewRomanPS-BoldMT": TIMES,
    "TimesNewRomanPS-BoldItalicMT": TIMES,
    "ArialMT": {404: "●"},
    "EuclidExtra": {1: " ", 85: "⇌", 92: "ℝ", 93: "ℤ"},
    "EuclidExtra-Bold": {57: "⦵"},
    "EuclidMathTwo": {1: " ", 27: "ℕ", 45: "≤", 46: "≥", 133: "∈"},
    "EuclidSymbol": {29: "<", 31: ">", 113: "×", 181: "|"},
}
# Glyphs the font names in words.
NAMES = {
    "EuclidMathTwo": {"lessthanorequalangled": "≤", "greaterthanorequalangled": "≥"},
    "EuclidExtra": {"circle": "⦵", "harpoonrightleft": "⇌", "arrowleftbothalf": "↽"},
    "MT-Extra": {"Rbb": "ℝ"},
    "EuclidSymbol": {"arrowvertex": "|"},
}

# Fonts whose own table is wrong: what the PDF says -> what is printed.
_EXTRA = {"d": "⦵", "\uf03f": "≫", "\uf065": "☉", "\uf083": "⇌", "\uf0a1": "ℝ", "\uf0a2": "ℤ", "\uf0a3": "ℂ",
          "\uf0a5": "ℕ"}
_MATHTWO = {"Z": "ℤ", "\x02": "≥", "\uf04e": "ℕ", "\uf052": "ℝ", "\uf05a": "ℤ", "\uf084": "≤", "\uf085": "≥"}
_EUCLID = {"¢": "′", "®": "→", "´": "×", "µ": "∝", "¹": "≠", "º": "≡", "½": "|", "Ç": "∩", "\uf044": "Δ",
           "\uf8e6": "|"}
_PI = {"\x9b": "π"}
_PIECES = dict(zip("\uf8eb\uf8ec\uf8ed\uf8ee\uf8ef\uf8f0\uf8f1\uf8f2\uf8f3\uf8f4\uf8f6\uf8f7\uf8f8\uf8f9\uf8fa\uf8fb"
                   "\uf8fc\uf8fd\uf8fe", "⎛⎜⎝⎡⎢⎣⎧⎨⎩⎪⎞⎟⎠⎤⎥⎦⎫⎬⎭"))
CHARS = {
    "EuclidExtra": _EXTRA, "EuclidExtra-Bold": _EXTRA,
    "EuclidMathTwo": _MATHTWO, "EuclidMathTwo-Bold": _MATHTWO,
    "EuclidSymbol": {**_PIECES, **_EUCLID}, "EuclidSymbol-Bold": {**_PIECES, **_EUCLID},
    "EuclidSymbol-Italic": {"P": "Π"},
    "MT-Extra": {"¥": "ℕ", "\uf026": "¨", "\uf04b": "…", "\uf065": "☉", "\uf0a1": "ℝ", "\uf0a2": "ℤ",
                 "\uf0a5": "ℕ"},
    "MT-Symbol": {"\uf0b9": "≠", "\uf0ce": "∈"},
    "SymbolTiger": {"\uf0ce": "∈"},
    "SymbolMT-SC700": {"σ": "Σ"},
    "Symbol": _PIECES, "SymbolMT": _PIECES, "SymbolItalic": _PIECES,
    "TimesNewRomanPSMT": {**_PI}, "TimesNewRomanPS-ItalicMT": {**_PI},
    "MyriadPro-Regular": {"\uf733": "3"},
    "Wingdings-Regular": {"ü": "✓", "\uf0fc": "✓", "\uf0fb": "✗", "\uf09f": "•"},
    "Wingdings2": {"\uf04f": "✗", "\uf050": "✓", "\uf097": "●", "\uf09a": "○"},
    "Wingdings3": {"\uf072": "△", "\uf09a": "→"},
    "ZapfDingbatsITCbyBT-Regu": {"\uf033": "✓", "\uf034": "✓", "\uf037": "✗"},
}
_TABLES = {font: str.maketrans(table) for font, table in CHARS.items()}

UNKNOWN = "\ue0ff"          # a glyph not in the tables; clean() shows it as '�'


def _family(name):
    return name.split("+")[-1]


def _differences(doc, xref):
    """{code: glyph name} from a font's own encoding."""
    kind, value = doc.xref_get_key(xref, "Encoding")
    text = doc.xref_object(int(value.split()[0]), compressed=True) if kind == "xref" else value
    m = re.search(r"Differences\s*\[(.*?)\]", text, re.S)
    out, code = {}, 0
    for token in re.findall(r"\d+|/[^\s/\[\]]+", m[1]) if m else []:
        if token[0] == "/":
            out[code] = token[1:]
            code += 1
        else:
            code = int(token)
    return out


def _cmap(pairs, width):
    """A PDF 'ToUnicode' table, {code: character}, for codes of `width` hex digits."""
    rows = [f"<{code:0{width}X}> <{ord(ch):04X}>" for code, ch in sorted(pairs.items())]
    blocks = [rows[i:i + 100] for i in range(0, len(rows), 100)]        # 100 rows at most in each, says the format
    return ("/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CMapName /Symbols def\n/CMapType 2 def\n"
            f"1 begincodespacerange\n<{'0' * width}> <{'F' * width}>\nendcodespacerange\n"
            + "".join(f"{len(b)} beginbfchar\n" + "\n".join(b) + "\nendbfchar\n" for b in blocks)
            + "endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n").encode()


def add_maps(doc):
    """Give every font we know that has no character table one. Changes the open document only, never the file, and
    only how text reads: the pages look the same. Returns the document."""
    seen = set()
    for pno in range(doc.page_count):
        for xref, _, kind, name, _, encoding, *_ in doc.get_page_fonts(pno, full=True):
            family = _family(name)
            glyphs, names = GLYPHS.get(family, {}), NAMES.get(family, {})
            if xref in seen or not (glyphs or names) or doc.xref_get_key(xref, "ToUnicode")[0] != "null":
                continue
            seen.add(xref)
            if kind == "Type0":
                if "Identity" not in encoding:
                    continue
                # the code is the glyph's number
                pairs, width = {g: glyphs.get(g, UNKNOWN) for g in range(1, 4000)}, 4
            else:
                odd = {}
                for code, glyph in _differences(doc, xref).items():
                    if glyph in names:
                        odd[code] = names[glyph]
                    elif re.fullmatch(r"g\d+", glyph):
                        odd[code] = glyphs.get(int(glyph[1:]), UNKNOWN)
                if not odd:
                    continue                # only ordinary glyph names, which are read correctly without help
                pairs, width = odd, 2
                # The codes the font leaves alone keep their usual meaning.
                for code in range(32, 256):
                    ch = bytes([code]).decode("cp1252", "ignore")
                    if code not in pairs and ch:
                        pairs[code] = ch
            table = doc.get_new_xref()
            doc.update_object(table, "<<>>")
            doc.update_stream(table, _cmap(pairs, width))
            doc.xref_set_key(xref, "ToUnicode", f"{table} 0 R")
    return doc


def span_text(span):
    """A span's text (PyMuPDF's 'dict' output), with the characters its font's own table gets wrong put right."""
    table = _TABLES.get(_family(span["font"]))
    return span["text"].translate(table) if table else span["text"]


# A large bracket is drawn in pieces, top to bottom. The top piece is read as the bracket and the rest dropped.
_TOPS = str.maketrans("⎛⎞⎡⎤⎧⎫⌠", "()[]{}∫")
_REST = re.compile("[⎝⎠⎣⎦⎨⎬⎩⎭⎮⌡]")
_BARS = re.compile(r"[⎜⎟⎢⎥⎪](?:\s*[⎜⎟⎢⎥⎪])*")
_LIGATURES = str.maketrans({"ﬀ": "ff", "ﬁ": "fi", "ﬂ": "fl", "ﬃ": "ffi", "ﬄ": "ffl"})
_INVISIBLE = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u200b\u200c\ufeff]")
_UNREAD = re.compile("[\ue000-\uf8ff]")
_LEADERS = re.compile(r"(?:�\s*){10,}")         # an answer line whose dots have no character (WBI13 June 2024 2(b))


def clean(text):
    """The finishing touches on a part's text. A bracket's straight middle pieces printed with no top to them are a
    modulus sign or a tall bar, so they stay, as '|'."""
    text = _BARS.sub("" if re.search("[⎛⎞⎡⎤⎧⎫]", text) else "|", text)
    # Some right-hand brackets are left-hand ones drawn mirrored (WMA14 October 2022 6(b)), so the font calls both '['.
    if "⎤" not in text and text.count("⎡") % 2 == 0:
        text = re.sub("⎡([^⎡]*)⎡", r"⎡\1⎤", text)
    text = _REST.sub("", text).translate(_TOPS).translate(_LIGATURES)
    text = _UNREAD.sub("�", _INVISIBLE.sub("", text))
    return " ".join(_LEADERS.sub(" ", text).split())
