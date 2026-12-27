#!/usr/bin/env python3
"""Visual kanji similarity from KanjiVG stroke data (docs/CONFUSABLES_PLAN.md §5).

For every kanji in src/data/kanjiDataComplete.json:
  - rasterize its KanjiVG strokes onto a GRID x GRID bitmap (shape overlap, IoU)
  - take its stroke-type sequence (㇐㇑㇒...) for sequence similarity
  - take its KanjiVG component set (kvg:element) for component overlap

Writes:
  src/data/kanjiSimilarity.json   {"未": "末来束米…"} top-30 visual neighbours,
                                   consumed by kanji-quiz/confusables.ts
  --candidates FILE (optional)    scored neighbour lists for Mix-ups authoring

Pure standard library on purpose (the dev box has no numpy/cairo).
Run:  python3 scripts/confusables/kanji_similarity.py [--bench] [--candidates out.json]
"""

import argparse
import difflib
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
FRONTEND = os.path.normpath(os.path.join(HERE, "..", ".."))
KANJI_JSON = os.path.join(FRONTEND, "src", "data", "kanjiDataComplete.json")
KVG_DIR = os.path.normpath(os.path.join(FRONTEND, "..", "backend", "dictionary", "kvg-kanji"))
OUT_JSON = os.path.join(FRONTEND, "src", "data", "kanjiSimilarity.json")

GRID = 32
VIEWBOX = 109.0
# 30, not 12: glyph questions draw distractors from the level's own pool
# (79 kanji at N5), and a shallow list leaves most of them to the heuristic
# fallback - top-12 gave 27/79 N5 kanji three in-level look-alikes, top-30 50/79.
TOP_N = int(os.environ.get("TOP_N", "30"))
PREFILTER = 60  # cheap-score shortlist before the (slow) sequence comparison

W_IOU, W_SEQ, W_COMP = 0.55, 0.30, 0.15
# "Siblings": one kanji inside the other (官/管) or a shared phonetic body
# with a different radical (険/験/検). Whole-bitmap overlap can't see these
# because the shared part moves and shrinks.
W_SIB = 0.2
SIB_MIN_STROKES = 5   # 日 inside 旧/申/旦 is not a look-alike; 官 inside 管 is
SIB_MIN_COVER = 0.4
# Learners confuse kanji they meet: common kanji (newspaper top 1,500) win ties
# against rare ones (右 vs 佑/祐).
W_COMMON = 0.06
COMMON_FREQ = 1500

# Pairs every learner resource lists - the partner should rank in the top 5.
BENCH = [
    ("未", "末"), ("土", "士"), ("人", "入"), ("待", "持"), ("待", "特"),
    ("問", "間"), ("問", "聞"), ("休", "体"), ("大", "犬"), ("大", "太"),
    ("日", "目"), ("右", "石"), ("牛", "午"), ("買", "貸"), ("鳥", "島"),
    ("鳥", "烏"), ("識", "織"), ("識", "職"), ("輸", "輪"), ("復", "複"),
    ("復", "腹"), ("義", "議"), ("官", "管"), ("績", "積"), ("険", "験"),
    ("検", "験"), ("微", "徴"), ("己", "已"), ("刀", "力"), ("失", "矢"),
]

TOKEN = re.compile(r"[MmCcSsLlHhVvZz]|-?\d*\.?\d+(?:e-?\d+)?")
TAG_RE = re.compile(r"<g\b[^>]*>|</g>|<path\b[^>]*>")
ATTR_RE = re.compile(r'([\w:]+)="([^"]*)"')


def path_points(d):
    """Sample points along a KanjiVG path (M/C/S/L, absolute + relative)."""
    toks = TOKEN.findall(d)
    i = 0
    cx = cy = 0.0
    last_ctrl = None
    cmd = "M"
    out = []

    def num():
        nonlocal i
        v = float(toks[i])
        i += 1
        return v

    while i < len(toks):
        if toks[i].isalpha():
            cmd = toks[i]
            i += 1
            continue
        rel = cmd.islower()
        c = cmd.upper()
        if c == "M" or c == "L":
            x, y = num(), num()
            if rel:
                x, y = cx + x, cy + y
            if c == "L":
                for s in range(1, 9):
                    u = s / 8
                    out.append((cx + (x - cx) * u, cy + (y - cy) * u))
            cx, cy = x, y
            out.append((cx, cy))
            last_ctrl = None
            if c == "M":
                cmd = "l" if rel else "L"  # implicit lineto after moveto
        elif c in "CS":
            if c == "C":
                x1, y1 = num(), num()
                if rel:
                    x1, y1 = cx + x1, cy + y1
            else:
                x1, y1 = (2 * cx - last_ctrl[0], 2 * cy - last_ctrl[1]) if last_ctrl else (cx, cy)
            x2, y2, x, y = num(), num(), num(), num()
            if rel:
                x2, y2, x, y = cx + x2, cy + y2, cx + x, cy + y
            for s in range(1, 13):
                u = s / 12
                a, b, cc, dd = (1 - u) ** 3, 3 * (1 - u) ** 2 * u, 3 * (1 - u) * u * u, u ** 3
                out.append((a * cx + b * x1 + cc * x2 + dd * x, a * cy + b * y1 + cc * y2 + dd * y))
            last_ctrl = (x2, y2)
            cx, cy = x, y
        else:  # H/V/Z never appear in KanjiVG stroke paths; skip defensively
            i += 1
    return out


def load_kvg(ch):
    f = os.path.join(KVG_DIR, "%05x.svg" % ord(ch))
    if not os.path.exists(f):
        return None
    svg = open(f, encoding="utf-8").read()
    strokes = []
    # Strokes under each KanjiVG component (nested <g kvg:element>), so two
    # kanji that share a phonetic part in different positions (険/験/検,
    # 官/管) still score as look-alikes even when their bitmaps don't overlap.
    element_strokes = {}
    stack = []
    for tag in TAG_RE.findall(svg):
        if tag == "</g>":
            if stack:
                stack.pop()
        elif tag.startswith("<g"):
            stack.append(dict(ATTR_RE.findall(tag)).get("kvg:element"))
        else:
            attrs = dict(ATTR_RE.findall(tag))
            if "d" not in attrs:
                continue
            strokes.append((attrs.get("kvg:type", "")[:1], attrs["d"]))
            for el in set(e for e in stack if e and e != ch):
                element_strokes[el] = element_strokes.get(el, 0) + 1
    if not strokes:
        return None
    bits = 0
    for _, d in strokes:
        for x, y in path_points(d):
            gx = min(GRID - 1, max(0, int(x / VIEWBOX * GRID)))
            gy = min(GRID - 1, max(0, int(y / VIEWBOX * GRID)))
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    X, Y = gx + dx, gy + dy
                    if 0 <= X < GRID and 0 <= Y < GRID:
                        bits |= 1 << (Y * GRID + X)
    return {
        "bits": bits,
        "types": [t for t, _ in strokes],
        "elements": set(element_strokes),
        "element_strokes": element_strokes,
    }


def siblings(ch_a, A, ch_b, B):
    """True when a part of >= SIB_MIN_STROKES strokes covers >= SIB_MIN_COVER of both kanji."""
    na, nb = len(A["types"]), len(B["types"])
    shared = []
    if ch_a in B["element_strokes"]:
        shared.append((na, na))
    if ch_b in A["element_strokes"]:
        shared.append((nb, nb))
    for el in A["elements"] & B["elements"]:
        shared.append((A["element_strokes"][el], B["element_strokes"][el]))
    return any(
        min(sa, sb) >= SIB_MIN_STROKES and sa / na >= SIB_MIN_COVER and sb / nb >= SIB_MIN_COVER
        for sa, sb in shared
    )


def popcount(n):
    return bin(n).count("1")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bench", action="store_true", help="print benchmark ranks")
    ap.add_argument("--candidates", help="write scored neighbour lists here")
    ap.add_argument("--dry", action="store_true", help="do not write kanjiSimilarity.json")
    args = ap.parse_args()

    kanji = json.load(open(KANJI_JSON, encoding="utf-8"))
    literals = [k["literal"] for k in kanji]
    data = {}
    for ch in literals + [b for pair in BENCH for b in pair]:
        if ch not in data:
            v = load_kvg(ch)
            if v:
                data[ch] = v
    missing = [c for c in literals if c not in data]
    if missing:
        print(f"no KanjiVG data for {len(missing)} kanji: {''.join(missing[:40])}", file=sys.stderr)

    chars = [c for c in literals if c in data]
    # Bench-only partners (己/已 may be outside kanjidic's 2,211) join the pool.
    for a, b in BENCH:
        for c in (a, b):
            if c in data and c not in chars:
                chars.append(c)
    areas = {c: popcount(data[c]["bits"]) for c in chars}
    common = {
        k["literal"] for k in kanji if k.get("frequency") and int(k["frequency"]) <= COMMON_FREQ
    }

    neighbours = {}
    for ch in chars:
        A = data[ch]
        cheap = []
        for o in chars:
            if o == ch:
                continue
            B = data[o]
            inter = popcount(A["bits"] & B["bits"])
            iou = inter / (areas[ch] + areas[o] - inter)
            ea, eb = A["elements"], B["elements"]
            comp = len(ea & eb) / len(ea | eb) if (ea or eb) else 0.0
            base = (
                W_IOU * iou
                + W_COMP * comp
                + (W_SIB if siblings(ch, A, o, B) else 0.0)
                + (W_COMMON if o in common else 0.0)
            )
            cheap.append((base + 0.3 * (1 - min(1, abs(len(A["types"]) - len(B["types"])) / 6)), o, base))
        cheap.sort(reverse=True)
        scored = []
        for _, o, base in cheap[:PREFILTER]:
            seq = difflib.SequenceMatcher(None, A["types"], data[o]["types"], autojunk=False).ratio()
            scored.append((base + W_SEQ * seq, o))
        scored.sort(reverse=True)
        neighbours[ch] = scored[:TOP_N]

    if args.bench:
        hits = 0
        for a, b in BENCH:
            ranked = [o for _, o in neighbours.get(a, [])]
            rank = ranked.index(b) + 1 if b in ranked else None
            ok = rank is not None and rank <= 5
            hits += ok
            print(f"{'OK ' if ok else 'MISS'} {a}→{b} rank={rank}  top5={''.join(ranked[:5])}")
        print(f"bench: {hits}/{len(BENCH)} partners in top 5")

    kanjidic = set(literals)
    table = {c: "".join(o for _, o in neighbours[c] if o in kanjidic) for c in chars if c in kanjidic}
    if not args.dry:
        with open(OUT_JSON, "w", encoding="utf-8") as fh:
            json.dump(table, fh, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
        print(f"wrote {OUT_JSON} ({len(table)} kanji)")
    if args.candidates:
        cand = {c: [[o, round(s, 3)] for s, o in neighbours[c]] for c in chars}
        with open(args.candidates, "w", encoding="utf-8") as fh:
            json.dump(cand, fh, ensure_ascii=False)
        print(f"wrote {args.candidates}")


if __name__ == "__main__":
    main()
