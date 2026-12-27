"""
Manga library sync (/manga-reader) - a reader's shelf, on every device.

The browser keeps the working copy in IndexedDB. This module keeps a copy of
each volume's RECORD so a volume read on the desktop opens on the phone at the
same page, with its OCR and word list, and without spending OCR quota twice:

    volume record   per (user, contentKey): title, series, position, reading
                    totals, word list, explainer notes, mined words
    page OCR        per (user, page hash): the text blocks of one page

Never stored: page images, covers, or anything else made of pixels. The
reader's legal position - the server never stores or serves manga images - is
unchanged; a device that opens a volume still reads the pages from its own
disk, and the content hash is what ties them to this record.

Merge rules (order-independent, so devices can push in any order):

    title/series        newest titleAt wins
    lastPage            newest posAt wins
    pageCount, ocrPages max
    stats               per device, each counter only grows (a G-counter), so
                        two devices' reading adds up instead of overwriting
    vocab               newest vocabAt wins (with its pages and rule version)
    notes               union, the incoming copy of a word wins
    mined               union by word, newest kept, capped
    deleted             a tombstone; a later push with newer activity revives it
"""

import logging
import re
import time

from flask import g, jsonify, request
from pymongo import MongoClient

from auth import token_required

logger = logging.getLogger(__name__)

MAX_PAYLOAD_BYTES = 2_000_000
MAX_VOLUMES_PER_PUSH = 20
MAX_VOLUMES_PER_USER = 400
MAX_VOCAB = 400
MAX_VOCAB_PAGES = 5000
MAX_NOTES = 300
MAX_MINED = 500
MAX_DEVICES = 20
MAX_PAGE_OCR_PER_USER = 20_000
MAX_PAGES_PER_PUSH = 60
MAX_HASHES_PER_LOOKUP = 600
MAX_BLOCKS_PER_PAGE = 300
MAX_PAGE_INDEX = 100_000

KEY_RE = re.compile(r"^c1:\d{1,5}:[0-9a-z]{1,16}$")
HASH_RE = re.compile(r"^p1:[0-9a-f]{32}$")
DEVICE_RE = re.compile(r"^[A-Za-z0-9_-]{8,40}$")
JLPT = {"JLPT_N5", "JLPT_N4", "JLPT_N3", "JLPT_N2", "JLPT_N1"}
NOTE_KINDS = {"contraction", "dialect", "slang", "sfx", "name", "archaic", "ocr-noise", "standard"}


def _now_ms():
    return int(time.time() * 1000)


def _int(value, low, high):
    """An int within [low, high], or None. Rejects bools, which are ints in Python."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    value = int(value)
    return value if low <= value <= high else None


def _num(value, low, high):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    value = float(value)
    return value if low <= value <= high else None


def _stamp(value, now):
    at = _int(value, 0, 2**53)
    return None if at is None else min(at, now)


def _text(value, limit):
    if not isinstance(value, str):
        return None
    value = value.strip()
    return value[:limit] if value else None


# ---------------------------------------------------------------------------
# Cleaning: everything a device sends is rebuilt field by field.
# ---------------------------------------------------------------------------


def clean_vocab_entry(raw):
    if not isinstance(raw, dict):
        return None
    w = _text(raw.get("w"), 40)
    n = _int(raw.get("n"), 1, 1_000_000)
    if not w or n is None:
        return None
    entry = {"w": w, "n": n}
    pages = raw.get("p")
    if isinstance(pages, list):
        entry["p"] = [p for p in (_int(x, 0, MAX_PAGE_INDEX) for x in pages[:12]) if p is not None]
    else:
        entry["p"] = []
    for field, limit in (("r", 60), ("g", 240)):
        value = _text(raw.get(field), limit)
        if value:
            entry[field] = value
    if raw.get("j") in JLPT:
        entry["j"] = raw["j"]
    elif raw.get("j") is None and "j" in raw:
        entry["j"] = None
    if isinstance(raw.get("f"), bool):
        entry["f"] = raw["f"]
    score = _num(raw.get("s"), -1e9, 1e9)
    if score is not None:
        entry["s"] = score
    surfaces = raw.get("sf")
    if isinstance(surfaces, list):
        cleaned = [s for s in (_text(x, 40) for x in surfaces[:4]) if s]
        if cleaned:
            entry["sf"] = cleaned
    return entry


def clean_note(raw):
    if not isinstance(raw, dict):
        return None
    kind = raw.get("kind")
    if kind not in NOTE_KINDS:
        return None
    note = {"kind": kind}
    for field, limit in (("base", 40), ("note", 300), ("gloss", 240)):
        value = _text(raw.get(field), limit)
        if value:
            note[field] = value
    return note


def clean_mined(raw, now):
    if not isinstance(raw, dict):
        return None
    w = _text(raw.get("w"), 40)
    at = _stamp(raw.get("at"), now)
    if not w or at is None:
        return None
    item = {"w": w, "at": at}
    for field, limit in (("r", 60), ("g", 240), ("s", 300)):
        value = _text(raw.get(field), limit)
        if value:
            item[field] = value
    page = _int(raw.get("p"), 0, MAX_PAGE_INDEX)
    if page is not None:
        item["p"] = page
    return item


def clean_volume(raw, now):
    """One device's view of one volume, rebuilt. None when it is unusable."""
    if not isinstance(raw, dict):
        return None
    key = raw.get("key")
    if not isinstance(key, str) or not KEY_RE.match(key):
        return None
    out = {"key": key}

    title_at = _stamp(raw.get("titleAt"), now)
    title = _text(raw.get("title"), 120)
    if title and title_at is not None:
        out["title"] = title
        out["titleAt"] = title_at
        out["titleLocked"] = bool(raw.get("titleLocked"))
        series = _text(raw.get("seriesTitle"), 120)
        if series:
            out["seriesTitle"] = series

    pos_at = _stamp(raw.get("posAt"), now)
    last_page = _int(raw.get("lastPage"), 0, MAX_PAGE_INDEX)
    if pos_at is not None and last_page is not None:
        out["lastPage"] = last_page
        out["posAt"] = pos_at

    for field in ("pageCount", "ocrPages"):
        value = _int(raw.get(field), 0, MAX_PAGE_INDEX)
        if value is not None:
            out[field] = value

    device = raw.get("device")
    stats = raw.get("stats")
    if isinstance(device, str) and DEVICE_RE.match(device) and isinstance(stats, dict):
        c = _int(stats.get("c"), 0, 10**10)
        p = _int(stats.get("p"), 0, 10**8)
        m = _int(stats.get("m"), 0, 10**12)
        if None not in (c, p, m):
            out["stats"] = {device: {"c": c, "p": p, "m": m}}

    vocab_at = _stamp(raw.get("vocabAt"), now)
    vocab = raw.get("vocab")
    if vocab_at is not None and isinstance(vocab, list):
        entries = [e for e in (clean_vocab_entry(x) for x in vocab[:MAX_VOCAB]) if e]
        pages = raw.get("vocabPages")
        out["vocab"] = entries
        out["vocabAt"] = vocab_at
        out["vocabV"] = _int(raw.get("vocabV"), 0, 1000) or 0
        out["vocabPages"] = (
            [p for p in (_int(x, 0, MAX_PAGE_INDEX) for x in pages[:MAX_VOCAB_PAGES]) if p is not None]
            if isinstance(pages, list) else []
        )

    notes = raw.get("notes")
    if isinstance(notes, dict):
        cleaned = {}
        for word, note in list(notes.items())[:MAX_NOTES]:
            w = _text(word, 40)
            n = clean_note(note)
            # Keys become Mongo field names under `notes`: no "." or "$".
            if w and n and "." not in w and not w.startswith("$"):
                cleaned[w] = n
        if cleaned:
            out["notes"] = cleaned

    mined = raw.get("mined")
    if isinstance(mined, list):
        cleaned = [m for m in (clean_mined(x, now) for x in mined[-MAX_MINED:]) if m]
        if cleaned:
            out["mined"] = cleaned

    if raw.get("deleted") is True:
        out["deleted"] = True
    return out


def _activity(doc):
    return max(doc.get("titleAt") or 0, doc.get("posAt") or 0, doc.get("vocabAt") or 0,
               max((m.get("at", 0) for m in doc.get("mined") or []), default=0))


def merge_volume(stored, incoming, now):
    """Merge one device's push into the stored record (order-independent)."""
    doc = dict(stored or {})
    doc["key"] = incoming["key"]

    if incoming.get("deleted"):
        doc["deletedAt"] = now
        return doc
    # A push with nothing newer than the deletion must not bring it back.
    if doc.get("deletedAt") and _activity(incoming) <= doc["deletedAt"]:
        return doc
    doc.pop("deletedAt", None)

    if "titleAt" in incoming and incoming["titleAt"] >= (doc.get("titleAt") or 0):
        doc["title"] = incoming["title"]
        doc["titleAt"] = incoming["titleAt"]
        doc["titleLocked"] = incoming["titleLocked"]
        if incoming.get("seriesTitle"):
            doc["seriesTitle"] = incoming["seriesTitle"]
    if "posAt" in incoming and incoming["posAt"] >= (doc.get("posAt") or 0):
        doc["lastPage"] = incoming["lastPage"]
        doc["posAt"] = incoming["posAt"]
    for field in ("pageCount", "ocrPages"):
        if field in incoming:
            doc[field] = max(doc.get(field) or 0, incoming[field])

    stats = dict(doc.get("stats") or {})
    for device, counters in (incoming.get("stats") or {}).items():
        old = stats.get(device) or {}
        stats[device] = {k: max(old.get(k, 0), counters[k]) for k in ("c", "p", "m")}
    if len(stats) > MAX_DEVICES:
        stats = dict(sorted(stats.items(), key=lambda kv: kv[1]["c"], reverse=True)[:MAX_DEVICES])
    if stats:
        doc["stats"] = stats

    if "vocabAt" in incoming and incoming["vocabAt"] >= (doc.get("vocabAt") or 0):
        for field in ("vocab", "vocabAt", "vocabV", "vocabPages"):
            doc[field] = incoming[field]

    if incoming.get("notes"):
        notes = dict(doc.get("notes") or {})
        notes.update(incoming["notes"])
        doc["notes"] = dict(list(notes.items())[-MAX_NOTES:])

    if incoming.get("mined"):
        by_word = {m["w"]: m for m in doc.get("mined") or []}
        for item in incoming["mined"]:
            if item["w"] not in by_word or item["at"] >= by_word[item["w"]]["at"]:
                by_word[item["w"]] = item
        doc["mined"] = sorted(by_word.values(), key=lambda m: m["at"])[-MAX_MINED:]
    return doc


def totals(doc):
    stats = doc.get("stats") or {}
    return {
        "chars": sum(s.get("c", 0) for s in stats.values()),
        "pages": sum(s.get("p", 0) for s in stats.values()),
        "ms": sum(s.get("m", 0) for s in stats.values()),
    }


def view(doc, full=False):
    """What a device gets back. The list view leaves the heavy fields out."""
    out = {
        "key": doc["key"],
        "title": doc.get("title") or "",
        "titleLocked": bool(doc.get("titleLocked")),
        "titleAt": doc.get("titleAt") or 0,
        "seriesTitle": doc.get("seriesTitle") or "",
        "pageCount": doc.get("pageCount") or 0,
        "ocrPages": doc.get("ocrPages") or 0,
        "lastPage": doc.get("lastPage") or 0,
        "posAt": doc.get("posAt") or 0,
        "stats": doc.get("stats") or {},
        "totals": totals(doc),
        "vocabCount": len(doc.get("vocab") or []),
        "vocabAt": doc.get("vocabAt") or 0,
        "minedCount": len(doc.get("mined") or []),
        "updatedAt": doc.get("updatedAt") or 0,
    }
    if full:
        out["vocab"] = doc.get("vocab") or []
        out["vocabPages"] = doc.get("vocabPages") or []
        out["vocabV"] = doc.get("vocabV") or 0
        out["notes"] = doc.get("notes") or {}
        out["mined"] = doc.get("mined") or []
    return out


def clean_block(raw):
    if not isinstance(raw, dict):
        return None
    text = _text(raw.get("text"), 2000)
    bbox = raw.get("bbox")
    if not text or not isinstance(bbox, dict):
        return None
    box = {k: _num(bbox.get(k), -1e5, 1e6) for k in ("x0", "y0", "x1", "y1")}
    if None in box.values():
        return None
    block = {"text": text, "confidence": _num(raw.get("confidence"), 0, 100) or 95, "bbox": box}
    if isinstance(raw.get("vertical"), bool):
        block["vertical"] = raw["vertical"]
    lines = raw.get("lines")
    if isinstance(lines, list):
        cleaned = [line[:500] for line in lines[:60] if isinstance(line, str)]
        if cleaned:
            block["lines"] = cleaned
    font = _num(raw.get("fontSize"), 0, 10_000)
    if font:
        block["fontSize"] = font
    return block


def clean_page(raw):
    if not isinstance(raw, dict):
        return None
    page_hash = raw.get("hash")
    blocks = raw.get("blocks")
    if not isinstance(page_hash, str) or not HASH_RE.match(page_hash) or not isinstance(blocks, list):
        return None
    return page_hash, [b for b in (clean_block(x) for x in blocks[:MAX_BLOCKS_PER_PAGE]) if b]


class MangaLibrary:
    def __init__(self, volumes=None, pages=None):
        if volumes is None or pages is None:
            db = MongoClient("mongodb://localhost:27017/")["library"]
            volumes = volumes if volumes is not None else db["manga_library"]
            pages = pages if pages is not None else db["manga_page_ocr"]
        try:
            volumes.create_index([("userId", 1), ("key", 1)], unique=True)
            pages.create_index([("userId", 1), ("hash", 1)], unique=True)
            pages.create_index([("userId", 1), ("updatedAt", 1)])
        except Exception:
            logger.exception("manga library: index creation failed")
        self.volumes = volumes
        self.pages = pages

    # -- volumes ------------------------------------------------------------

    def push(self, user_sub, raw_volumes, now):
        merged = []
        for raw in raw_volumes[:MAX_VOLUMES_PER_PUSH]:
            incoming = clean_volume(raw, now)
            if not incoming:
                continue
            stored = self.volumes.find_one({"userId": user_sub, "key": incoming["key"]}, {"_id": 0})
            if stored is None and self.volumes.count_documents({"userId": user_sub}) >= MAX_VOLUMES_PER_USER:
                continue
            doc = merge_volume(stored, incoming, now)
            doc["updatedAt"] = now
            doc.pop("userId", None)
            update = {"$set": doc}
            # Reading a removed volume again revives it: $set alone would
            # leave the old tombstone in place.
            if stored and stored.get("deletedAt") and not doc.get("deletedAt"):
                update["$unset"] = {"deletedAt": ""}
            self.volumes.update_one({"userId": user_sub, "key": doc["key"]}, update, upsert=True)
            if not doc.get("deletedAt"):
                merged.append(view(doc))
        return merged

    def listing(self, user_sub):
        volumes, tombstones = [], []
        for doc in self.volumes.find({"userId": user_sub}, {"_id": 0}):
            if doc.get("deletedAt"):
                tombstones.append({"key": doc["key"], "deletedAt": doc["deletedAt"]})
            else:
                volumes.append(view(doc))
        volumes.sort(key=lambda v: v["updatedAt"], reverse=True)
        return {"volumes": volumes, "tombstones": tombstones}

    def one(self, user_sub, key):
        doc = self.volumes.find_one({"userId": user_sub, "key": key}, {"_id": 0})
        if not doc or doc.get("deletedAt"):
            return None
        return view(doc, full=True)

    # -- page OCR -----------------------------------------------------------

    def lookup_pages(self, user_sub, hashes):
        wanted = [h for h in hashes[:MAX_HASHES_PER_LOOKUP] if isinstance(h, str) and HASH_RE.match(h)]
        if not wanted:
            return {}
        found = {}
        for doc in self.pages.find({"userId": user_sub, "hash": {"$in": wanted}}, {"_id": 0, "hash": 1, "blocks": 1}):
            found[doc["hash"]] = doc.get("blocks") or []
        return found

    def store_pages(self, user_sub, raw_pages, now):
        stored = 0
        for raw in raw_pages[:MAX_PAGES_PER_PUSH]:
            cleaned = clean_page(raw)
            if not cleaned:
                continue
            page_hash, blocks = cleaned
            self.pages.update_one(
                {"userId": user_sub, "hash": page_hash},
                {"$set": {"blocks": blocks, "updatedAt": now}},
                upsert=True,
            )
            stored += 1
        if stored:
            self._prune_pages(user_sub)
        return stored

    def _prune_pages(self, user_sub):
        count = self.pages.count_documents({"userId": user_sub})
        excess = count - MAX_PAGE_OCR_PER_USER
        if excess <= 0:
            return
        oldest = self.pages.find({"userId": user_sub}, {"_id": 1}).sort("updatedAt", 1).limit(excess)
        self.pages.delete_many({"_id": {"$in": [d["_id"] for d in oldest]}})

    # -- routes -------------------------------------------------------------

    def register_routes(self, app):
        def user_sub():
            sub = (g.get("user") or {}).get("sub")
            return sub if isinstance(sub, str) and sub else None

        def too_big():
            return len(request.get_data(cache=True)) > MAX_PAYLOAD_BYTES

        @app.route("/f-api/v1/manga/library", methods=["GET"])
        @token_required
        def manga_library_list():
            sub = user_sub()
            if not sub:
                return jsonify({"error": "Invalid token payload"}), 400
            try:
                return jsonify(self.listing(sub)), 200
            except Exception as err:
                logger.error(f"manga library: list failed: {err}")
                return jsonify({"error": "Could not load your manga library"}), 500

        @app.route("/f-api/v1/manga/library", methods=["POST"])
        @token_required
        def manga_library_push():
            sub = user_sub()
            if not sub:
                return jsonify({"error": "Invalid token payload"}), 400
            if too_big():
                return jsonify({"error": "Library payload too large"}), 413
            body = request.get_json(silent=True)
            if not isinstance(body, dict) or not isinstance(body.get("volumes"), list):
                return jsonify({"error": "Expected {volumes: [...]}"}), 400
            try:
                return jsonify({"volumes": self.push(sub, body["volumes"], _now_ms())}), 200
            except Exception as err:
                logger.error(f"manga library: push failed: {err}")
                return jsonify({"error": "Could not save your manga library"}), 500

        @app.route("/f-api/v1/manga/library/<key>", methods=["GET"])
        @token_required
        def manga_library_one(key):
            sub = user_sub()
            if not sub:
                return jsonify({"error": "Invalid token payload"}), 400
            if not KEY_RE.match(key or ""):
                return jsonify({"error": "Bad volume key"}), 400
            # Not synced yet is an ordinary answer on a first open, not an error.
            return jsonify({"volume": self.one(sub, key)}), 200

        @app.route("/f-api/v1/manga/library/<key>", methods=["DELETE"])
        @token_required
        def manga_library_delete(key):
            sub = user_sub()
            if not sub:
                return jsonify({"error": "Invalid token payload"}), 400
            if not KEY_RE.match(key or ""):
                return jsonify({"error": "Bad volume key"}), 400
            try:
                self.push(sub, [{"key": key, "deleted": True}], _now_ms())
            except Exception as err:
                logger.error(f"manga library: delete failed: {err}")
                return jsonify({"error": "Could not remove that volume"}), 500
            return jsonify({"deleted": key}), 200

        @app.route("/f-api/v1/manga/page-ocr/lookup", methods=["POST"])
        @token_required
        def manga_page_ocr_lookup():
            sub = user_sub()
            if not sub:
                return jsonify({"error": "Invalid token payload"}), 400
            body = request.get_json(silent=True)
            hashes = body.get("hashes") if isinstance(body, dict) else None
            if not isinstance(hashes, list):
                return jsonify({"error": "Expected {hashes: [...]}"}), 400
            try:
                return jsonify({"pages": self.lookup_pages(sub, hashes)}), 200
            except Exception as err:
                logger.error(f"manga page ocr: lookup failed: {err}")
                return jsonify({"error": "Could not load page text"}), 500

        @app.route("/f-api/v1/manga/page-ocr", methods=["POST"])
        @token_required
        def manga_page_ocr_store():
            sub = user_sub()
            if not sub:
                return jsonify({"error": "Invalid token payload"}), 400
            if too_big():
                return jsonify({"error": "Page payload too large"}), 413
            body = request.get_json(silent=True)
            pages = body.get("pages") if isinstance(body, dict) else None
            if not isinstance(pages, list):
                return jsonify({"error": "Expected {pages: [...]}"}), 400
            try:
                return jsonify({"stored": self.store_pages(sub, pages, _now_ms())}), 200
            except Exception as err:
                logger.error(f"manga page ocr: store failed: {err}")
                return jsonify({"error": "Could not save page text"}), 500
