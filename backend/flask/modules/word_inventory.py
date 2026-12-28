"""
Word Inventory Module - the "My Knowledge" management surface.

Read + write access to everything the platform knows about a user's
vocabulary, unioned from the same three sources known_words.py uses:
  - mecab_words_collection - declared statuses
  - flashcard_db.words - SRS state
  - sentenceMining vocabulary - mined words

Endpoints:
  GET  /f-api/v1/word-inventory          - paginated, filterable word list + stats
  POST /f-api/v1/word-inventory/status   - bulk declare known/seen/unknown or clear
  POST /f-api/v1/anki-import/parse       - parse an uploaded Anki deck (.apkg or
                                           plain-text export) into a word preview;
                                           writes nothing - commit goes through
                                           /word-inventory/status with
                                           source "anki_import"
"""

import csv
import html
import io
import logging
import os
import re
import sqlite3
import tempfile
import zipfile

from datetime import datetime, timezone

from flask import Blueprint, Response, request, jsonify, g

from modules import jlpt_levels
from modules.known_words import (
    _is_due,
    _is_leech,
    _mining_query,
    _scoped,
    _srs_doc_state,
    knowledge_tier,
)
from modules.word_norm import normalize_word
from pymongo import MongoClient, UpdateOne

from auth import token_required

try:
    import zstandard  # modern .apkg (collection.anki21b) is zstd-compressed
except ImportError:  # keep the module importable if the dep is missing
    zstandard = None

logger = logging.getLogger(__name__)

word_inventory_bp = Blueprint("word_inventory", __name__)

# ---------------------------------------------------------------------------
# MongoDB connections (same layout as modules/known_words.py)
# ---------------------------------------------------------------------------
MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
client = MongoClient(MONGO_URI)

mecab_words_collection = client["mecabWords"]["mecab_words"]
vocabulary_collection = client["sentenceMining"]["vocabulary"]
# quick_vocab flip blobs (login_streak.py save-vocabulary): the Japanese doc
# has no lang field.
vocabulary_blob_collection = client["login_db"]["vocabulary"]
flashcard_db = client["flaskFlashcardDB"]
# The Tanos JLPT lists are NOT in flask's mongod - they live in express-db's.
# modules/jlpt_levels.py fetches them over e-api and answers from memory.

VALID_STATUSES = ("known", "seen", "unknown")
MAX_STATUS_WORDS = 20000
MAX_PAGE_SIZE = 200
MAX_UPLOAD_BYTES = 512 * 1024 * 1024  # media-heavy .apkg files can be large
MAX_DB_BYTES = 256 * 1024 * 1024  # decompressed collection DB cap (zip/zstd bombs)
MAX_TEXT_BYTES = 64 * 1024 * 1024  # plain-text export cap
MAX_NOTE_FLDS_CHARS = 100000  # skip pathological single notes
MAX_NOTES = 50000
MAX_IMPORT_WORDS = 20000

# Hard ceiling on declaration docs per user: bounds storage, the in-memory
# inventory union, and leaderboard gaming via mass imports.
MAX_USER_DECLARED = 150000

# Sources this module stamps on declaration docs it writes. Docs without a
# source field were written by the text parser ("parser" in API responses).
WRITE_SOURCES = (
    "manage", "anki_import", "bulk_add", "quick_vocab",
    "word_page", "ichiran", "my_vocabulary", "translate", "extension",
)

# Client-generated batch ids for undoable bulk declarations (§7 head start).
_BATCH_ID_RE = re.compile(r"^[A-Za-z0-9_-]{6,64}$")


def _lang_kind(lang):
    """"jp", or None for a language this build does not serve."""
    if lang is None or lang in ("jp", "ja"):
        return "jp"
    return None


def _status_collection(kind):
    return mecab_words_collection


def _now_iso():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


# ---------------------------------------------------------------------------
# GET /f-api/v1/word-inventory
# ---------------------------------------------------------------------------


def _jlpt_progress(known_words):
    """Per-level {known, total} for the user's known set (jp only)."""
    if not known_words:
        return None
    return jlpt_levels.known_by_level(known_words)


def _jlpt_by_word(words):
    """Hardest JLPT level per word from the Tanos lists (jp only)."""
    if not words:
        return {}
    return jlpt_levels.levels_for(words)


def _build_inventory(user_sub, lang):
    """Union the user's words into {word: row} plus source stats."""
    rows = {}

    def row(word):
        entry = rows.get(word)
        if entry is None:
            entry = {
                "word": word,
                "reading": None,
                "declared": None,
                "declaredSource": None,
                "srsStage": None,
                "srsMature": False,
                "srsYoung": False,
                "srsCard": False,
                "mined": False,
                "minedState": None,
                "blobKnown": False,
                "due": False,
                "leech": False,
                "updatedAt": None,
            }
            rows[word] = entry
        return entry

    def bump_time(entry, dt):
        if dt is None:
            return
        if entry["updatedAt"] is None or dt > entry["updatedAt"]:
            entry["updatedAt"] = dt

    # 1. Declared statuses
    cursor = mecab_words_collection.find(
        {"userId": user_sub},
        {"dictionary": 1, "original": 1, "furigana": 1, "status": 1, "source": 1, "updatedAt": 1},
    )
    for doc in cursor:
        word = doc.get("dictionary") or doc.get("original")
        if not word or doc.get("status") not in VALID_STATUSES:
            continue
        entry = row(word)
        entry["declared"] = doc["status"]
        entry["declaredSource"] = doc.get("source")
        if doc.get("furigana"):
            entry["reading"] = doc["furigana"]
        bump_time(entry, doc.get("updatedAt") or doc["_id"].generation_time.replace(tzinfo=None))

    # 2. SRS flashcards, the words deck scoped to this study language (a
    #    foreign card left in a shared database never lands here). Keys normalized: legacy essential-verbs
    #    cards (無くす_) fold into the bare lexeme's row instead of minting a
    #    second one.
    srs_query = _scoped({"userId": user_sub}, "words", lang)
    for doc in flashcard_db["words"].find(
        srs_query,
        {"vocabulary_original": 1, "srs_stage": 1, "difficulty": 1, "lapse_count": 1, "next_review_at": 1},
    ) if srs_query is not None else ():
        word = normalize_word(doc.get("vocabulary_original"))
        if not word:
            continue
        entry = row(word)
        stage = doc.get("srs_stage")
        difficulty = doc.get("difficulty")
        entry["srsCard"] = True
        entry["due"] = entry["due"] or _is_due(doc)
        entry["leech"] = entry["leech"] or _is_leech(doc)
        if stage is not None and (entry["srsStage"] is None or int(stage) > entry["srsStage"]):
            entry["srsStage"] = int(stage)
        # Difficulty is read the same way known_words._srs_doc_state reads
        # it, so this page and the lexeme profile it links to cannot
        # disagree about the same card. "unknown" is the value a clone
        # writes and means "never answered" - that is exposure, not
        # progress, and it is deliberately neither mature nor young here.
        if (stage is not None and int(stage) >= 5) or difficulty == "easy":
            entry["srsMature"] = True
        elif (stage is not None and 1 <= int(stage) <= 4) or (
            stage is None and difficulty in ("medium", "hard")
        ):
            entry["srsYoung"] = True
        bump_time(entry, doc["_id"].generation_time.replace(tzinfo=None))

    # 3. Mined vocabulary of this language (lang-less legacy cards are
    #    Japanese), with the mining deck's own SRS state. Whole-sentence cards
    #    and the "xxx" placeholder are not words.
    for doc in vocabulary_collection.find(
        _mining_query(user_sub, lang),
        {"vocabulary_original": 1, "vocabulary_simplified": 1, "srs_stage": 1,
         "difficulty": 1, "lapse_count": 1, "next_review_at": 1},
    ):
        word = doc.get("vocabulary_original")
        if not word:
            continue
        entry = row(word)
        entry["mined"] = True
        state = _srs_doc_state(doc)
        if state is not None and state > (entry["minedState"] or 0):
            entry["minedState"] = state
        entry["due"] = entry["due"] or _is_due(doc)
        entry["leech"] = entry["leech"] or _is_leech(doc)
        if not entry["reading"] and doc.get("vocabulary_simplified"):
            entry["reading"] = doc["vocabulary_simplified"]
        bump_time(entry, doc["_id"].generation_time.replace(tzinfo=None))

    # 4. Quick-vocab isKnown of this language: known unless declared
    #    unknown (knowledge_tier), as in /known-words' jlptCoverage.
    blob_query = {"userId": user_sub, "lang": {"$exists": False}}
    blob = vocabulary_blob_collection.find_one(blob_query, {"vocabularyData": 1})
    for word, card in ((blob or {}).get("vocabularyData") or {}).items():
        if word and isinstance(card, dict) and card.get("isKnown"):
            row(word)["blobKnown"] = True

    return rows


def _row_srs_state(entry):
    """Best ULP state of the row's cards (words deck and mining deck)."""
    state = None
    if entry["srsMature"]:
        state = 5 if (entry["srsStage"] or 0) >= 8 else 4
    elif entry["srsYoung"]:
        state = 3
    elif entry["srsCard"]:
        state = 1
    mined_state = entry.get("minedState")
    if mined_state is not None and mined_state > (state or 0):
        state = mined_state
    return state


def _display_status(entry):
    """Bucket a row for the UI through known_words.knowledge_tier, the rule
    /known-words and /lexeme-status share: 4-5 known, 3 learning; below that
    a declared "unknown" shows as unknown and anything else is exposure only
    ("seen") - e.g. a card the auto-clone put in the deck that was never
    answered (cloned collections are inserted with no srs_stage and
    difficulty "unknown"); that is not learning."""
    tier = knowledge_tier(
        entry["declared"],
        _row_srs_state(entry),
        entry["mined"],
        entry.get("blobKnown", False),
    )
    if tier >= 4:
        return "known"
    if tier == 3:
        return "learning"
    if entry["declared"] == "unknown":
        return "unknown"
    return "seen"


def _row_sources(entry):
    sources = []
    if entry["declared"]:
        sources.append("import" if entry["declaredSource"] == "anki_import" else "parser")
    if entry["srsCard"]:
        sources.append("srs")
    if entry["mined"]:
        sources.append("mined")
    if entry.get("blobKnown"):
        sources.append("quick_vocab")
    return sources


@word_inventory_bp.route("/f-api/v1/word-inventory", methods=["GET"])
@token_required
def get_word_inventory():
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    lang = request.args.get("lang", "jp")
    if _lang_kind(lang) is None:
        return jsonify({"error": "lang must be jp"}), 400
    status_filter = request.args.get("status", "all")
    source_filter = request.args.get("source", "all")
    query_text = (request.args.get("q") or "").strip()
    sort = request.args.get("sort", "recent")
    try:
        page = max(1, int(request.args.get("page", 1)))
    except (TypeError, ValueError):
        page = 1
    try:
        page_size = int(request.args.get("pageSize", 50))
    except (TypeError, ValueError):
        page_size = 50
    page_size = max(1, min(page_size, MAX_PAGE_SIZE))

    try:
        rows = _build_inventory(user_sub, lang)

        stats = {
            "known": 0,
            "learning": 0,
            "seen": 0,
            "unknown": 0,
            "sources": {"parser": 0, "srs": 0, "mined": 0, "import": 0, "quick_vocab": 0},
        }
        items = []
        known_words = set()
        for entry in rows.values():
            status = _display_status(entry)
            sources = _row_sources(entry)
            stats[status] += 1
            for s in sources:
                stats["sources"][s] += 1
            if status == "known":
                known_words.add(entry["word"])
            items.append((entry, status, sources))
        stats["jlptProgress"] = _jlpt_progress(known_words) if _lang_kind(lang) == "jp" else None

        if status_filter in ("known", "learning", "seen", "unknown"):
            items = [it for it in items if it[1] == status_filter]
        if source_filter in ("parser", "srs", "mined", "import", "quick_vocab"):
            items = [it for it in items if source_filter in it[2]]
        if query_text:
            q = query_text.lower()
            items = [
                it
                for it in items
                if q in it[0]["word"].lower()
                or (it[0]["reading"] and q in it[0]["reading"].lower())
            ]

        if sort == "alpha":
            items.sort(key=lambda it: it[0]["word"])
        else:  # recent
            epoch = datetime(1970, 1, 1)
            items.sort(key=lambda it: it[0]["updatedAt"] or epoch, reverse=True)

        total = len(items)
        start = (page - 1) * page_size
        page_items = items[start : start + page_size]

        jlpt = _jlpt_by_word({it[0]["word"] for it in page_items}) if _lang_kind(lang) == "jp" else {}

        out_rows = []
        for entry, status, sources in page_items:
            out_rows.append({
                "word": entry["word"],
                "reading": entry["reading"],
                "status": status,
                "declared": entry["declared"],
                "sources": sources,
                "srsStage": entry["srsStage"],
                "due": entry["due"],
                "leech": entry["leech"],
                "jlpt": jlpt.get(entry["word"]),
                "updatedAt": (
                    entry["updatedAt"].isoformat() + "Z" if entry["updatedAt"] else None
                ),
            })

        return jsonify({
            "rows": out_rows,
            "total": total,
            "page": page,
            "pageSize": page_size,
            "stats": stats,
            "generatedAt": _now_iso(),
        }), 200

    except Exception as e:
        logger.error(f"[WORD-INVENTORY] failed for {user_sub}: {e}", exc_info=True)
        return jsonify({"error": "Failed to build word inventory"}), 500


# ---------------------------------------------------------------------------
# GET /f-api/v1/word-inventory/export - CSV download of the full inventory.
# A Supporter feature since 2026-11-15 ("Supporter gets you yours"); the GDPR
# export (/f-api/v1/export-user-data) stays free and also carries the words.
# ---------------------------------------------------------------------------


@word_inventory_bp.route("/f-api/v1/word-inventory/export", methods=["GET"])
@token_required
def export_word_inventory():
    user = g.get("user", {})
    user_sub = user.get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    lang = request.args.get("lang", "jp")
    try:
        rows = _build_inventory(user_sub, lang)
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(["word", "reading", "status", "declared", "sources", "srs_stage", "updated_at"])
        for entry in sorted(rows.values(), key=lambda e: e["word"]):
            writer.writerow([
                entry["word"],
                entry["reading"] or "",
                _display_status(entry),
                entry["declared"] or "",
                "|".join(_row_sources(entry)),
                entry["srsStage"] if entry["srsStage"] is not None else "",
                entry["updatedAt"].isoformat() + "Z" if entry["updatedAt"] else "",
            ])
        filename = f"hanabira-words-{_lang_kind(lang) or 'jp'}.csv"
        return Response(
            buf.getvalue(),
            mimetype="text/csv; charset=utf-8",
            headers={"Content-Disposition": f"attachment; filename={filename}"},
        )
    except Exception as e:
        logger.error(f"[WORD-INVENTORY-EXPORT] failed for {user_sub}: {e}", exc_info=True)
        return jsonify({"error": "Failed to export word inventory"}), 500


# ---------------------------------------------------------------------------
# POST /f-api/v1/word-inventory/status - bulk declare / clear
# ---------------------------------------------------------------------------

_CONTROL_CHAR_RE = re.compile(r"[\x00-\x1f\x7f]")


def _acceptable_word(word):
    """Defense-in-depth for client-supplied words: they are only ever used as
    Mongo *values*, but other modules build field paths from stored words
    ($-prefix guards) and the frontend renders them, so keep the stored
    vocabulary boring: short, printable, no markup."""
    return (
        0 < len(word) <= 64
        and not _CONTROL_CHAR_RE.search(word)
        and "<" not in word
        and ">" not in word
        and not word.startswith("$")
    )


@word_inventory_bp.route("/f-api/v1/word-inventory/status", methods=["POST"])
@token_required
def set_word_statuses():
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    status = data.get("status")
    if status not in VALID_STATUSES and status != "clear":
        return jsonify({"error": "status must be known, seen, unknown or clear"}), 400

    raw_words = data.get("words")
    if not isinstance(raw_words, list) or not raw_words:
        return jsonify({"error": "words must be a non-empty list"}), 400
    if len(raw_words) > MAX_STATUS_WORDS:
        return jsonify(
            {"error": f"Too many words: {len(raw_words)} (max {MAX_STATUS_WORDS})"}
        ), 400

    # Dedupe, preserve order; drop anything that isn't a plausible word.
    # normalize_word retires the legacy essential-verbs "_" suffix - statuses
    # declared from old SRS rows (無くす_) must land on the bare lexeme.
    cleaned = list(dict.fromkeys(
        normalize_word(w.strip()) for w in raw_words if isinstance(w, str) and w.strip()
    ))
    words = [w for w in cleaned if _acceptable_word(w)]
    rejected = len(cleaned) - len(words)
    if not words:
        return jsonify({"error": "words must contain valid, non-empty strings"}), 400

    lang = data.get("lang", "jp")
    source = data.get("source")
    if source not in WRITE_SOURCES:
        source = "manage"

    # Head-start / bulk-assume support (BEST_ON_MARKET_INSIGHTS §7):
    #  - batchId groups a bulk declaration so it can be listed and undone as a
    #    unit (JLPT seed, frequency seed, "I understood this" harvest).
    #  - skipExisting makes the write additive-only: a bulk assumption must
    #    never overwrite a status the learner set by hand - especially an
    #    explicit "unknown", which is the self-healing override.
    batch_id = data.get("batchId")
    if not (isinstance(batch_id, str) and _BATCH_ID_RE.match(batch_id)):
        batch_id = None
    batch_label = data.get("label")
    if not isinstance(batch_label, str) or not batch_label.strip():
        batch_label = None
    else:
        batch_label = batch_label.strip()[:80]
    skip_existing = bool(data.get("skipExisting"))

    kind = _lang_kind(lang)
    if kind is None:
        return jsonify({"error": "lang must be jp"}), 400
    collection = _status_collection(kind)

    skipped_existing = 0
    if skip_existing and status != "clear":
        existing_words = set()
        id_fields = ("original", "dictionary")
        for i in range(0, len(words), 5000):
            chunk = words[i : i + 5000]
            for doc in collection.find(
                {
                    "userId": user_sub,
                    "$or": [
                        {id_fields[0]: {"$in": chunk}},
                        {id_fields[1]: {"$in": chunk}},
                    ],
                },
                {id_fields[0]: 1, id_fields[1]: 1, "_id": 0},
            ):
                for f in id_fields:
                    v = normalize_word(doc.get(f))
                    if v:
                        existing_words.add(v)
        before = len(words)
        words = [w for w in words if w not in existing_words]
        skipped_existing = before - len(words)
        if not words:
            return jsonify({
                "updated": 0,
                "requested": before,
                "rejected": rejected,
                "skippedExisting": skipped_existing,
                "status": status,
            }), 200

    try:
        now = datetime.utcnow()
        if status == "clear":
            result = collection.delete_many({
                "userId": user_sub,
                "$or": [{"original": {"$in": words}}, {"dictionary": {"$in": words}}],
            })
            return jsonify({"cleared": result.deleted_count, "requested": len(words)}), 200

        # Storage ceiling: bulk imports must not grow one user's declarations
        # without bound (upserts of existing words over-count here - acceptable
        # slack at this limit).
        existing = collection.count_documents({"userId": user_sub})
        if existing + len(words) > MAX_USER_DECLARED:
            return jsonify({
                "error": (
                    f"Word inventory limit reached ({MAX_USER_DECLARED:,} entries). "
                    "Clear unused declarations before importing more."
                )
            }), 429

        set_fields = {"status": status, "source": source, "updatedAt": now}
        if batch_id:
            set_fields["batchId"] = batch_id
            if batch_label:
                set_fields["batchLabel"] = batch_label

        ops = []
        for word in words:
            # Same identity key the text parser upserts with ({userId, original});
            # keep existing furigana/dictionary when the doc already exists.
            ops.append(UpdateOne(
                {"userId": user_sub, "original": word},
                {
                    "$set": dict(set_fields),
                    "$setOnInsert": {
                        "userId": user_sub,
                        "original": word,
                        "dictionary": word,
                        "furigana": "",
                    },
                },
                upsert=True,
            ))

        result = collection.bulk_write(ops, ordered=False)
        updated = result.modified_count + len(result.upserted_ids or {})
        return jsonify({
            "updated": updated,
            "requested": len(words) + skipped_existing,
            "rejected": rejected,
            "skippedExisting": skipped_existing,
            "batchId": batch_id,
            "status": status,
        }), 200

    except Exception as e:
        logger.error(f"[WORD-INVENTORY-STATUS] failed for {user_sub}: {e}", exc_info=True)
        return jsonify({"error": "Failed to update word statuses"}), 500


# ---------------------------------------------------------------------------
# Bulk-declaration batches - list and undo (BEST_ON_MARKET_INSIGHTS §7)
# ---------------------------------------------------------------------------

@word_inventory_bp.route("/f-api/v1/word-inventory/batches", methods=["GET"])
@token_required
def list_bulk_batches():
    """The user's undoable bulk batches, newest first."""
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    kind = _lang_kind(request.args.get("lang", "jp"))
    if kind is None:
        return jsonify({"error": "lang must be jp"}), 400
    collection = _status_collection(kind)
    try:
        rows = list(collection.aggregate([
            {"$match": {"userId": user_sub, "batchId": {"$type": "string"}}},
            {"$group": {
                "_id": "$batchId",
                "label": {"$first": "$batchLabel"},
                "words": {"$sum": 1},
                # Rows still carrying the bulk status - what undo would remove.
                "undoable": {
                    "$sum": {"$cond": [{"$eq": ["$status", "known"]}, 1, 0]}
                },
                "updatedAt": {"$max": "$updatedAt"},
            }},
            {"$sort": {"updatedAt": -1}},
            {"$limit": 50},
        ]))
        return jsonify({
            "batches": [
                {
                    "batchId": r["_id"],
                    "label": r.get("label") or r["_id"],
                    "words": r["words"],
                    "undoable": r["undoable"],
                    "updatedAt": (
                        r["updatedAt"].isoformat() + "Z"
                        if isinstance(r.get("updatedAt"), datetime)
                        else None
                    ),
                }
                for r in rows
            ]
        }), 200
    except Exception as e:
        logger.error(f"[WORD-INVENTORY-BATCHES] failed for {user_sub}: {e}", exc_info=True)
        return jsonify({"error": "Failed to list batches"}), 500


@word_inventory_bp.route("/f-api/v1/word-inventory/batches/undo", methods=["POST"])
@token_required
def undo_bulk_batch():
    """
    Remove a bulk batch's declarations. Only rows still at status "known" are
    deleted - a word the learner has since demoted to "unknown"/"seen" is real
    evidence and survives the undo.
    """
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    batch_id = data.get("batchId")
    if not (isinstance(batch_id, str) and _BATCH_ID_RE.match(batch_id)):
        return jsonify({"error": "Invalid batchId"}), 400

    kind = _lang_kind(data.get("lang", "jp"))
    if kind is None:
        return jsonify({"error": "lang must be jp"}), 400
    collection = _status_collection(kind)
    try:
        result = collection.delete_many({
            "userId": user_sub,
            "batchId": batch_id,
            "status": "known",
        })
        return jsonify({"removed": result.deleted_count}), 200
    except Exception as e:
        logger.error(f"[WORD-INVENTORY-UNDO] failed for {user_sub}: {e}", exc_info=True)
        return jsonify({"error": "Failed to undo batch"}), 500


# ---------------------------------------------------------------------------
# Anki deck parsing
# ---------------------------------------------------------------------------

_FIELD_SEP = "\x1f"  # Anki note field separator in notes.flds

_SOUND_RE = re.compile(r"\[sound:[^\]]*\]")
# Cloze deletions: {{c1::word}} or {{c1::word::hint}} - keep the word
_CLOZE_RE = re.compile(r"\{\{c\d+::(.*?)(?:::[^{}]*)?\}\}", re.S)
# Ruby annotations: drop the reading/parenthesis parts so 漢字 doesn't become 漢字かんじ
_RUBY_ANNOTATION_RE = re.compile(r"<rt[^>]*>.*?</rt>|<rp[^>]*>.*?</rp>", re.I | re.S)
_HTML_TAG_RE = re.compile(r"<[^>]+>")
# Anki Japanese-support furigana: 漢字[かんじ]; also 【かんじ】 in some decks
_BRACKET_READING_RE = re.compile(r"\[([^\]]*)\]")
_FULLWIDTH_READING_RE = re.compile(r"【([^】]*)】")

# Kana/kanji incl. half-width katakana (ｱ-ﾝ etc.)
_JP_CHAR_RE = re.compile(r"[ぁ-んァ-ヶー一-鿿㐀-䶿々〆ｦ-ﾟ]")
_KANJI_ONLY_RE = re.compile(r"[一-鿿㐀-䶿]")
_KANA_ONLY_RE = re.compile(r"^[ぁ-んァ-ヶー・ｦ-ﾟ]+$")
# Anything that marks a field as sentence/annotation rather than a single word
_NOT_WORD_RE = re.compile(r"[\s。、．，！？!?.,;:／/()（）]")

# Wrapping punctuation stripped from field edges (quotes, CJK brackets, tildes)
_EDGE_STRIP = "〜~・「」『』〈〉《》≪≫\"'“”‘’…"

MAX_WORD_LEN = 20


def _clean_field(raw):
    """Strip Anki markup from one note field; returns (text, bracket_reading)."""
    text = _SOUND_RE.sub("", raw)
    text = _CLOZE_RE.sub(r"\1", text)
    text = _RUBY_ANNOTATION_RE.sub("", text)
    text = _HTML_TAG_RE.sub("", text)
    text = html.unescape(text)
    reading = None
    m = _FULLWIDTH_READING_RE.search(text)
    if m:
        reading = m.group(1).strip() or None
        text = _FULLWIDTH_READING_RE.sub("", text)
    brackets = _BRACKET_READING_RE.findall(text)
    if brackets and reading is None:
        candidate = "".join(brackets).strip()
        if candidate and _KANA_ONLY_RE.match(candidate):
            reading = candidate
    text = _BRACKET_READING_RE.sub("", text)
    return text.strip().strip(_EDGE_STRIP), reading




def _is_word(text, kind="jp"):
    """A Japanese word-like field (kana or kanji)."""
    if not text or len(text) > MAX_WORD_LEN:
        return False
    if _NOT_WORD_RE.search(text):
        return False
    return bool(_JP_CHAR_RE.search(text))


def _extract_note_word(fields, kind="jp"):
    """Pick the first word-like field of a note; returns (word, reading)."""
    word = None
    word_reading = None
    word_idx = -1
    for idx, raw in enumerate(fields):
        text, reading = _clean_field(raw)
        if _is_word(text, kind):
            word, word_reading, word_idx = text, reading, idx
            break
    if word is None:
        return None, None
    # jp: if the word has kanji but no bracket reading, look at the following
    # fields for a pure-kana reading (Core-style Expression/Reading layouts)
    if word_reading is None and _KANJI_ONLY_RE.search(word):
        for raw in fields[word_idx + 1 : word_idx + 3]:
            text, _ = _clean_field(raw)
            if text and len(text) <= 24 and _KANA_ONLY_RE.match(text):
                word_reading = text
                break
    return word, word_reading


def _read_capped(fh, cap, what):
    """Read a decompressing stream with a hard output cap (zip/zstd bombs)."""
    data = fh.read(cap + 1)
    if len(data) > cap:
        raise ValueError(f"{what} is too large to import")
    return data


def _read_apkg_notes(file_storage):
    """Yield note field-lists from an .apkg/.colpkg upload.

    Handles every apkg generation: collection.anki21b (Anki 2.1.50+, zstd),
    collection.anki21 (Anki 2.1 exports, where collection.anki2 is only a
    please-upgrade stub note), and collection.anki2 (legacy / compatibility
    exports). Only the collection entry is read - media never leaves the zip.
    """
    try:
        zf = zipfile.ZipFile(file_storage.stream)
    except Exception:
        raise ValueError("Not a valid .apkg file (could not open as zip)")

    names = set(zf.namelist())
    if "collection.anki21b" in names:
        if zstandard is None:
            raise ValueError(
                "This deck uses the newer Anki export format. Re-export it with "
                "'Support older Anki versions' checked, or use a plain-text export."
            )
        dctx = zstandard.ZstdDecompressor()
        with zf.open("collection.anki21b") as fh:
            db_bytes = _read_capped(dctx.stream_reader(fh), MAX_DB_BYTES, "This deck")
    elif "collection.anki21" in names:
        with zf.open("collection.anki21") as fh:
            db_bytes = _read_capped(fh, MAX_DB_BYTES, "This deck")
    elif "collection.anki2" in names:
        with zf.open("collection.anki2") as fh:
            db_bytes = _read_capped(fh, MAX_DB_BYTES, "This deck")
    else:
        raise ValueError("No Anki collection found inside the file")

    tmp = tempfile.NamedTemporaryFile(suffix=".anki2", delete=False)
    try:
        tmp.write(db_bytes)
        tmp.close()
        del db_bytes
        conn = sqlite3.connect(f"file:{tmp.name}?mode=ro", uri=True)
        try:
            # Never execute SQL functions an attacker embedded in views/triggers
            try:
                conn.execute("PRAGMA trusted_schema=OFF")
            except sqlite3.Error:
                pass
            cursor = conn.execute("SELECT flds FROM notes LIMIT ?", (MAX_NOTES,))
            for (flds,) in cursor:
                if isinstance(flds, bytes):
                    flds = flds.decode("utf-8", errors="replace")
                if not isinstance(flds, str) or len(flds) > MAX_NOTE_FLDS_CHARS:
                    continue
                yield flds.split(_FIELD_SEP)
        finally:
            conn.close()
    except sqlite3.Error:
        raise ValueError("The deck's database could not be read")
    finally:
        os.unlink(tmp.name)


# Anki "Notes in Plain Text" #separator: header values
_SEPARATOR_NAMES = {
    "tab": "\t", "comma": ",", "semicolon": ";", "colon": ":",
    "pipe": "|", "space": " ",
}


def _read_text_notes(file_storage):
    """Yield note field-lists from an Anki plain-text export (or any word list).

    Anki exports declare `#separator:` in a header block and CSV-quote fields
    that contain the separator, quotes or newlines; both are honored here.
    """
    raw = _read_capped(file_storage, MAX_TEXT_BYTES, "This file")
    text = raw.decode("utf-8-sig", errors="replace")

    lines = text.splitlines()
    delimiter = None
    body_start = 0
    for i, line in enumerate(lines):
        if not line.startswith("#"):
            body_start = i
            break
        body_start = i + 1
        m = re.match(r"#separator:\s*(.+)\s*$", line, re.I)
        if m:
            value = m.group(1).strip()
            delimiter = _SEPARATOR_NAMES.get(value.lower(), value[:1] or None)

    body = [ln for ln in lines[body_start:] if ln.strip() and not ln.startswith("#")]
    if delimiter is None:
        # No header - sniff from the first data line
        first = body[0] if body else ""
        if "\t" in first:
            delimiter = "\t"
        elif ";" in first:
            delimiter = ";"
        elif "," in first:
            delimiter = ","

    if delimiter:
        reader = csv.reader(io.StringIO("\n".join(body)), delimiter=delimiter)
        count = 0
        try:
            for fields in reader:
                if not fields:
                    continue
                yield fields
                count += 1
                if count >= MAX_NOTES:
                    break
        except csv.Error:
            raise ValueError("Could not parse the text export")
    else:
        # Plain one-word-per-line list
        for line in body[:MAX_NOTES]:
            yield [line.strip()]


@word_inventory_bp.route("/f-api/v1/anki-import/parse", methods=["POST"])
@token_required
def parse_anki_import():
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    if request.content_length and request.content_length > MAX_UPLOAD_BYTES:
        return jsonify({"error": "File too large (max 512 MB)"}), 413

    uploaded = request.files.get("file")
    if not uploaded:
        return jsonify({"error": "Missing 'file' in form data"}), 400

    lang = request.form.get("lang", "jp")
    kind = _lang_kind(lang)
    if kind is None:
        return jsonify({"error": "lang must be jp"}), 400
    filename = (uploaded.filename or "").lower()

    try:
        if filename.endswith((".apkg", ".colpkg")):
            notes = _read_apkg_notes(uploaded)
            file_type = "apkg"
        elif filename.endswith((".txt", ".csv", ".tsv")):
            notes = _read_text_notes(uploaded)
            file_type = "text"
        else:
            return jsonify({
                "error": "Unsupported file type. Upload an Anki .apkg deck or a plain-text export (.txt/.csv/.tsv)."
            }), 400

        words = {}
        note_count = 0
        for fields in notes:
            note_count += 1
            word, reading = _extract_note_word(fields, kind)
            if word and word not in words:
                words[word] = reading
                if len(words) >= MAX_IMPORT_WORDS:
                    break

        if not words:
            return jsonify({"error": "No Japanese words found in this file"}), 422

        word_list = list(words)

        # Enrich: current declared status
        current = {}
        cursor = mecab_words_collection.find(
            {
                "userId": user_sub,
                "$or": [
                    {"original": {"$in": word_list}},
                    {"dictionary": {"$in": word_list}},
                ],
            },
            {"original": 1, "dictionary": 1, "status": 1},
        )
        fields_pair = ("original", "dictionary")
        for doc in cursor:
            if doc.get("status") not in VALID_STATUSES:
                continue
            for field in fields_pair:
                w = doc.get(field)
                if w in words:
                    current[w] = doc["status"]

        # Enrich: already in this language's SRS words deck
        in_srs = set()
        srs_filter = _scoped({"userId": user_sub, "vocabulary_original": {"$in": word_list}}, "words", lang)
        if srs_filter is not None:
            in_srs = set(flashcard_db["words"].distinct("vocabulary_original", srs_filter))

        jlpt = _jlpt_by_word(set(word_list)) if kind == "jp" else {}

        out_words = []
        jlpt_breakdown = {}
        already_known = 0
        for w in word_list:
            cur = current.get(w)
            if cur == "known":
                already_known += 1
            level = jlpt.get(w)
            if level:
                jlpt_breakdown[level] = jlpt_breakdown.get(level, 0) + 1
            out_words.append({
                "word": w,
                "reading": words[w],
                "current": cur,
                "inSrs": w in in_srs,
                "jlpt": level,
            })

        return jsonify({
            "fileType": file_type,
            "noteCount": note_count,
            "words": out_words,
            "counts": {
                "total": len(out_words),
                "new": len(out_words) - len(current),
                "alreadyKnown": already_known,
                "alreadyTracked": len(current),
            },
            "jlptBreakdown": jlpt_breakdown,
            "truncated": len(out_words) >= MAX_IMPORT_WORDS,
            "generatedAt": _now_iso(),
        }), 200

    except ValueError as ve:
        return jsonify({"error": str(ve)}), 422
    except Exception as e:
        logger.error(f"[ANKI-IMPORT] parse failed for {user_sub}: {e}", exc_info=True)
        return jsonify({"error": "Failed to parse the uploaded file"}), 500
