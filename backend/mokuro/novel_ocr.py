"""Full-page OCR for Japanese novel pages (vertical or horizontal) via NDLOCR-Lite.

NDLOCR-Lite (https://github.com/ndl-lab/ndlocr-lite, CC BY 4.0, © National Diet
Library, Japan) provides layout detection (DEIM), text-line recognition (PARSeq)
and reading-order sorting. Its layout model classifies furigana as block_rubi
and page furniture as block_folio/block_pillar, so those never become text
lines; a geometric kana-only filter below catches the rare rubi line that
leaks through as line_main.

Recognition strategy (empirically tuned on rendered Kindle-style pages - see
scripts/novel-ocr-eval/):
  * always the 100-char PARSeq model - its fixed 768px input width gives short
    crops MORE per-char resolution, and it beat the 30/50 models at every
    tested length (the stock cascade picks by estimated char count and garbles
    lines that contain 縦中横 or ruby-adjacent digits);
  * columns taller than ~560px are split at whitespace valleys into ~520px
    chunks - full-height columns squeezed 0.5x into the model input otherwise
    trigger autoregressive repetition loops and dropped spans;
  * 縦中横 (two half-width digits packed in one em) is out-of-distribution for
    the NDL scan-era training data: such squares are located by ink shape,
    verified by re-recognizing the isolated square as horizontal text, and the
    digits spliced between the surrounding segments. Verification means a
    look-alike kana (い) can never be converted - it does not read back as
    digits. (NDL's own --enable-tcy wrapper skips verification and turns い
    into "11" on clean fonts, so it stays off.)

The engine loads once (lazily) and is reused; inference must be serialized by
the caller (app.py routes everything through the shared single-worker executor).
"""

import logging
import os
import re
import sys
import threading
import time
from types import SimpleNamespace

import numpy as np

log = logging.getLogger(__name__)

NDL_SRC = os.environ.get("NDLOCR_LITE_SRC", "/opt/ndlocr-lite/src")

# Layout line types that make up the reading text of a novel page.
_TEXT_TYPES = {"line_main", "line_title"}

_INK_THRESHOLD = 160          # grayscale < this = ink
_CHUNK_MAX = 560              # chunk pathological columns taller than this …
_CHUNK_TARGET = 520           # … into ~this many px per chunk
_TCY_DIGITS = re.compile(r"[0-9０-９]{2,4}")

_HIRAGANA = (0x3041, 0x309F)
_KATAKANA = (0x30A0, 0x30FF)
_KANA_EXTRAS = {0x30FC, 0x309D, 0x309E, 0x30FD, 0x30FE}  # ー ゝ ゞ ヽ ヾ
_KANJI_RANGES = ((0x4E00, 0x9FFF), (0x3400, 0x4DBF))
_KANJI_EXTRAS = {0x3005}  # 々

# The NDLmoji charset emits ASCII forms for some punctuation; in CJK text the
# full-width forms are correct.
_PUNCT_MAP = str.maketrans({"?": "？", "!": "！", "(": "（", ")": "）"})


def _is_cjk(ch: str) -> bool:
    return ord(ch) > 0x2FFF


def _normalize_text(text: str) -> str:
    """Full-width punctuation + strip OCR-noise ASCII spaces between CJK chars."""
    if not any(_is_cjk(ch) for ch in text):
        return text.strip()
    text = text.translate(_PUNCT_MAP)
    out = []
    for i, ch in enumerate(text):
        if ch == " ":
            prev = out[-1] if out else ""
            nxt = text[i + 1] if i + 1 < len(text) else ""
            if (not prev or _is_cjk(prev)) and (not nxt or _is_cjk(nxt)):
                continue
        out.append(ch)
    return "".join(out).strip()


def _is_kana(ch: str) -> bool:
    cp = ord(ch)
    return (
        _HIRAGANA[0] <= cp <= _HIRAGANA[1]
        or _KATAKANA[0] <= cp <= _KATAKANA[1]
        or cp in _KANA_EXTRAS
    )


def _has_kanji(text: str) -> bool:
    for ch in text:
        cp = ord(ch)
        if cp in _KANJI_EXTRAS or any(lo <= cp <= hi for lo, hi in _KANJI_RANGES):
            return True
    return False


def _is_kana_only(text: str) -> bool:
    seen = False
    for ch in text:
        if ch.isspace():
            continue
        if not _is_kana(ch):
            return False
        seen = True
    return seen


def _v_overlap(a: dict, b: dict) -> float:
    top = max(a["y"], b["y"])
    bottom = min(a["y"] + a["h"], b["y"] + b["h"])
    if a["h"] <= 0:
        return 0.0
    return max(0.0, bottom - top) / a["h"]


def _h_overlap(a: dict, b: dict) -> float:
    left = max(a["x"], b["x"])
    right = min(a["x"] + a["w"], b["x"] + b["w"])
    if a["w"] <= 0:
        return 0.0
    return max(0.0, right - left) / a["w"]


def _mark_leaked_rubi(lines: list) -> int:
    """Safety net behind the block_rubi layout class: drop kana-only lines that
    sit where furigana sits relative to a kanji-bearing base line (right of the
    column for vertical text, above the line for horizontal) at < 0.85x its
    character size. Sets in_text=False on matches, returns how many were dropped.
    """
    dropped = 0
    for cand in lines:
        if not cand["in_text"] or not _is_kana_only(cand["text"]):
            continue
        for base in lines:
            if base is cand or not base["in_text"] or not _has_kanji(base["text"]):
                continue
            if cand["vertical"] and base["vertical"]:
                if cand["w"] >= 0.85 * base["w"]:
                    continue
                gap = cand["x"] - (base["x"] + base["w"])
                if -0.3 * base["w"] <= gap <= 0.8 * base["w"] and _v_overlap(cand, base) > 0.4:
                    cand["in_text"] = False
                    cand["rubi"] = True
                    dropped += 1
                    break
            elif not cand["vertical"] and not base["vertical"]:
                if cand["h"] >= 0.85 * base["h"]:
                    continue
                gap = base["y"] - (cand["y"] + cand["h"])
                if -0.3 * base["h"] <= gap <= 0.8 * base["h"] and _h_overlap(cand, base) > 0.4:
                    cand["in_text"] = False
                    cand["rubi"] = True
                    dropped += 1
                    break
    return dropped


# ── crop segmentation helpers (all on RGB ndarrays) ─────────────────────────


def _ink_profile(crop: np.ndarray, axis: int) -> np.ndarray:
    gray = crop.mean(axis=2)
    return (gray < _INK_THRESHOLD).sum(axis=axis)


def _valley_chunks(length: int, profile: np.ndarray, target: int) -> list:
    """Split [0,length) into ~target-px spans. Cuts go to the whitespace valley
    NEAREST the target position (a "largest valley" rule prefers the internal
    void of sparse characters like 二 and slices them in half)."""
    cuts = [0]
    pos = 0
    while length - pos > target * 1.4:
        want = pos + target
        lo = pos + int(target * 0.6)
        hi = min(pos + int(target * 1.4), length - 1)
        valleys = []  # (center, width)
        run_start = None
        for i in range(lo, hi):
            if profile[i] == 0:
                if run_start is None:
                    run_start = i
            elif run_start is not None:
                valleys.append(((run_start + i - 1) // 2, i - run_start))
                run_start = None
        if run_start is not None:
            valleys.append(((run_start + hi - 1) // 2, hi - run_start))
        valleys = [v for v in valleys if v[1] >= 3]
        cut = min(valleys, key=lambda v: abs(v[0] - want))[0] if valleys else want
        cuts.append(cut)
        pos = cut
    cuts.append(length)
    return [(a, b) for a, b in zip(cuts, cuts[1:]) if b - a > 8]


def _looks_bad(text: str, px_len: int, pitch: float) -> bool:
    """Pathology check for a recognized run: length far off the geometric char
    estimate, or an autoregressive repetition loop (a 4-gram 3+ times)."""
    est = px_len / max(pitch, 8.0)
    n = len(text)
    if est >= 8 and (n < 0.72 * est or n > 1.3 * est + 3):
        return True
    if n >= 12:
        seen = {}
        for i in range(n - 3):
            g = text[i:i + 4]
            seen[g] = seen.get(g, 0) + 1
            if seen[g] >= 3:
                return True
    return False


def _find_tcy_bands(crop: np.ndarray) -> list:
    """Candidate 縦中横 squares in a vertical column: 2-4 side-by-side
    digit-sized connected components with matched heights and aligned
    tops/bottoms (which excludes い - its strokes differ ~40% in height).
    Candidates are only *candidates*: the caller re-recognizes the square and
    splices only if it reads back as digits."""
    import cv2

    W = crop.shape[1]
    if W < 16:
        return []
    gray = cv2.cvtColor(crop, cv2.COLOR_RGB2GRAY)
    ink = (gray < _INK_THRESHOLD).astype(np.uint8)
    n, _labels, stats, _cent = cv2.connectedComponentsWithStats(ink, connectivity=8)
    comps = []
    for i in range(1, n):
        x, y, w, h = stats[i][0], stats[i][1], stats[i][2], stats[i][3]
        if not (0.35 * W <= h <= 1.05 * W):
            continue
        if not (0.12 * W <= w <= 0.62 * W):
            continue
        aspect = h / max(w, 1)
        if not (0.9 <= aspect <= 3.2):
            continue
        comps.append((int(x), int(y), int(w), int(h)))
    comps.sort()
    tol = max(3.0, 0.12 * W)
    bands, used = [], [False] * len(comps)
    for i in range(len(comps)):
        if used[i]:
            continue
        group = [comps[i]]
        for j in range(i + 1, len(comps)):
            if used[j]:
                continue
            prev, cand = group[-1], comps[j]
            gap = cand[0] - (prev[0] + prev[2])
            top_diff = abs(cand[1] - group[0][1])
            bot_diff = abs((cand[1] + cand[3]) - (group[0][1] + group[0][3]))
            h_diff = abs(cand[3] - group[0][3]) / max(group[0][3], 1)
            if -3 <= gap <= 0.3 * W and top_diff <= tol and bot_diff <= tol and h_diff <= 0.2:
                group.append(cand)
                used[j] = True
        if not (2 <= len(group) <= 4):
            continue
        gx0 = min(c[0] for c in group)
        gx1 = max(c[0] + c[2] for c in group)
        gy0 = min(c[1] for c in group)
        gy1 = max(c[1] + c[3] for c in group)
        if gx1 - gx0 >= 0.5 * W and 0.4 * W <= gy1 - gy0 <= 1.4 * W:
            bands.append((gy0, gy1))
    bands.sort()
    # merge overlaps
    merged = []
    for a, b in bands:
        if merged and a <= merged[-1][1] + 2:
            merged[-1] = (merged[-1][0], max(merged[-1][1], b))
        else:
            merged.append((a, b))
    return merged


class NovelOcrEngine:
    """Load-once wrapper around the NDLOCR-Lite detector + PARSeq recognizer."""

    def __init__(self, src_dir: str = NDL_SRC):
        if not os.path.isdir(src_dir):
            raise RuntimeError(
                f"NDLOCR-Lite source not found at {src_dir} - set NDLOCR_LITE_SRC"
            )
        if src_dir not in sys.path:
            sys.path.insert(0, src_dir)
        # Their reading-order module logs at DEBUG by default - silence it.
        logging.getLogger("reading_order").setLevel(logging.WARNING)

        from ocr import get_detector, get_recognizer
        from ndl_parser import convert_to_xml_string3, categories_org_name_index
        from reading_order.xy_cut.eval import eval_xml

        model = os.path.join(src_dir, "model")
        config = os.path.join(src_dir, "config")
        args = SimpleNamespace(
            det_weights=os.path.join(model, "deim-s-1024x1024.onnx"),
            det_classes=os.path.join(config, "ndl.yaml"),
            det_score_threshold=0.2,
            det_conf_threshold=0.25,
            det_iou_threshold=0.2,
            device="cpu",
            rec_weights=os.path.join(model, "parseq-ndl-24x768-100-tiny-153epoch-tegaki3-r8data-202604.onnx"),
            rec_weights30=os.path.join(model, "parseq-ndl-24x256-30-tiny-189epoch-tegaki3-r8data-202604.onnx"),
            rec_weights50=os.path.join(model, "parseq-ndl-24x384-50-tiny-300epoch-tegaki3-r8data-202604.onnx"),
            rec_classes=os.path.join(config, "NDLmoji.yaml"),
            enable_tcy=False,
        )
        t0 = time.time()
        self._detector = get_detector(args)
        self._rec = get_recognizer(args)  # 100-char model, used for everything
        self._convert_to_xml = convert_to_xml_string3
        self._eval_xml = eval_xml
        self._classes = list(self._detector.classes.values())
        self._org_to_name = {org: c["name"] for org, c in categories_org_name_index.items()}
        log.info("NovelOcrEngine loaded in %.1fs (src=%s)", time.time() - t0, src_dir)

    # ── recognition ──────────────────────────────────────────────────────────

    def _read_simple(self, crop: np.ndarray, vertical: bool) -> str:
        """Recognize one crop. Whole-crop reads are cleanest, so chunking is a
        REPAIR path only: if the whole read looks pathological (dropped span /
        repetition loop - happens on some full-height columns squeezed 0.5x
        into the model input), re-read in ~520px valley chunks, which keeps
        glyphs near native resolution but risks boundary artifacts."""
        length = crop.shape[0] if vertical else crop.shape[1]
        pitch = float(crop.shape[1] if vertical else crop.shape[0])
        whole = self._rec.read(crop)
        if length <= _CHUNK_MAX or not _looks_bad(whole, length, pitch):
            return whole
        profile = _ink_profile(crop, axis=1 if vertical else 0)
        parts = []
        for a, b in _valley_chunks(length, profile, _CHUNK_TARGET):
            seg = crop[a:b, :, :] if vertical else crop[:, a:b, :]
            parts.append(self._rec.read(seg))
        chunked = "".join(parts)
        # keep whichever read passes the sanity check; prefer chunked on a tie
        if _looks_bad(chunked, length, pitch) and not _looks_bad(whole, length, pitch):
            return whole
        return chunked

    def _read_tcy_square(self, crop: np.ndarray, band: tuple) -> str | None:
        """Verify a candidate 縦中横 band by recognizing it in isolation as
        horizontal text; returns the digit string or None."""
        a, b = band
        pad = 3
        square = crop[max(0, a - pad):min(crop.shape[0], b + pad), :, :]
        h, w = square.shape[:2]
        if h == 0 or w == 0:
            return None
        # pad white on both sides so w > h → PARSeq treats it as horizontal
        side = np.full((h, max(1, (int(h * 1.4) - w) // 2 + 4), 3), 255, dtype=np.uint8)
        wide = np.concatenate([side, square, side], axis=1)
        out = (self._rec.read(wide) or "").strip()
        return out if _TCY_DIGITS.fullmatch(out) else None

    def _read_line(self, crop: np.ndarray, vertical: bool) -> str:
        if not vertical:
            return self._read_simple(crop, vertical=False)
        segments = []
        pos = 0
        for band in _find_tcy_bands(crop):
            digits = self._read_tcy_square(crop, band)
            if digits is None:
                continue
            a, b = band
            if a - pos > 8:
                segments.append(self._read_simple(crop[pos:a, :, :], vertical=True))
            segments.append(digits)
            pos = b
        if crop.shape[0] - pos > 8:
            segments.append(self._read_simple(crop[pos:, :, :], vertical=True))
        return "".join(segments)

    # ── full page ────────────────────────────────────────────────────────────

    def ocr(self, img: np.ndarray, name: str = "page.png") -> dict:
        """OCR an RGB ndarray. Returns text (reading order, furigana-free) + lines."""
        import xml.etree.ElementTree as ET

        t0 = time.time()
        img_h, img_w = img.shape[:2]
        detections = self._detector.detect(img)

        resultobj = [dict(), dict()]
        resultobj[0][0] = list()
        for i in range(len(self._classes)):
            resultobj[1][i] = []
        for det in detections:
            xmin, ymin, xmax, ymax = det["box"]
            if det["class_index"] == 0:
                resultobj[0][0].append([xmin, ymin, xmax, ymax])
            resultobj[1][det["class_index"]].append(
                [xmin, ymin, xmax, ymax, det["confidence"], det["pred_char_count"]]
            )

        xmlstr = "<OCRDATASET>" + self._convert_to_xml(
            img_w, img_h, name, self._classes, resultobj
        ) + "</OCRDATASET>"
        root = ET.fromstring(xmlstr)
        self._eval_xml(root, logger=None)  # reading order (vertical → RTL columns)

        lines = []
        for line_el in root.findall(".//LINE"):
            x = int(line_el.get("X"))
            y = int(line_el.get("Y"))
            w = int(line_el.get("WIDTH"))
            h = int(line_el.get("HEIGHT"))
            if w <= 2 or h <= 2:
                continue
            crop = img[y:y + h, x:x + w, :]
            vertical = h > w
            text = _normalize_text(self._read_line(crop, vertical))
            if not text:
                continue
            org_type = line_el.get("TYPE", "本文")
            type_name = self._org_to_name.get(org_type, "line_main")
            try:
                conf = float(line_el.get("CONF"))
            except (TypeError, ValueError):
                conf = 0.0
            lines.append({
                "text": text,
                "x": x, "y": y, "w": w, "h": h,
                "vertical": vertical,
                "confidence": round(conf, 3),
                "type": type_name,
                "in_text": type_name in _TEXT_TYPES,
            })

        dropped_rubi = _mark_leaked_rubi(lines)
        text = "\n".join(l["text"] for l in lines if l["in_text"])
        return {
            "text": text,
            "lines": [
                {
                    "text": l["text"],
                    "box": [l["x"], l["y"], l["w"], l["h"]],
                    "vertical": l["vertical"],
                    "confidence": l["confidence"],
                    "type": l["type"],
                    "in_text": l["in_text"],
                }
                for l in lines
            ],
            "img_width": img_w,
            "img_height": img_h,
            "line_count": len(lines),
            "vertical_line_count": sum(1 for l in lines if l["vertical"]),
            "dropped_rubi_count": dropped_rubi,
            "elapsed_ms": round((time.time() - t0) * 1000),
        }


_engine: NovelOcrEngine | None = None
_engine_lock = threading.Lock()


def get_engine() -> NovelOcrEngine:
    """Lazily create the singleton engine (first call pays the ~6s model load)."""
    global _engine
    if _engine is None:
        with _engine_lock:
            if _engine is None:
                _engine = NovelOcrEngine()
    return _engine
