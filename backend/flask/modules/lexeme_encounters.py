"""
Lexeme Encounters Module (blueprint §5.2)

Exposure log: aggregated per-(user, word, lang, source, content) counters of
words the user has met in real media. Writes are batched upserts only - one
doc per content piece per word, never one doc per token. Privacy rule (§8.4):
clients send dictionary-form words + counts only; text never reaches here.

Doc shape (login_db.lexeme_encounters):
  { userId, word, lang, source: "video"|"book"|"reading"|"subtitle"|...,
    contentId, contentTitle, count, days, firstAt, lastAt }

Reads (Knowledge Everywhere P6): per-word rows with their contentId (the
dossier links back to the place), a summary and today's words for the
learner's own reading history, and DELETE of the caller's own rows.
"""

import logging
import os
from datetime import datetime, timezone

from flask import Blueprint, request, jsonify, g
from pymongo import ASCENDING, DESCENDING, MongoClient, UpdateOne

from auth import token_required
from modules.word_filters import function_words, is_study_worthy

logger = logging.getLogger(__name__)

lexeme_encounters_bp = Blueprint("lexeme_encounters", __name__)

MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
client = MongoClient(MONGO_URI)
login_db = client["login_db"]
lexeme_encounters_collection = login_db["lexeme_encounters"]

VALID_SOURCES = {"video", "book", "reading", "subtitle", "manga", "conversation", "flow"}
# Stored lang values are the f-api spellings; reads also accept StudyLang.
# Community Edition is Japanese-only.
_LANG_ALIASES = {"jp": "jp", "ja": "jp"}
# Spellings a language's rows were stored under (clients sent both).
_STORED_LANGS = {"jp": ["jp", "ja"]}
MAX_TODAY_WORDS = 500
MAX_BATCH_WORDS = 200  # blueprint §5.2 cap: ≤200 words per session batch
MAX_TITLE_LEN = 200
MAX_DOSSIER_ROWS = 20
MIN_HARVEST_ENCOUNTERS = 8  # blueprint §6.1: high-exposure threshold
# Cap on the ranked rows one harvest request reads. They are checked against
# learner_insights.studied_subset a batch at a time until the feed is full
# (unstudied_rows): a head-start commit marks the top 2000-8000 frequency
# words known, so a fixed window could leave the feed empty for a learner
# past the basics.
HARVEST_SCAN_ROWS = 10000
MAX_HARVEST_LIMIT = 50


def create_indexes():
    """Key + dossier-lookup indexes; guarded so import never fails."""
    try:
        lexeme_encounters_collection.create_index(
            [
                ("userId", ASCENDING),
                ("word", ASCENDING),
                ("lang", ASCENDING),
                ("source", ASCENDING),
                ("contentId", ASCENDING),
            ],
            unique=True,
        )
        lexeme_encounters_collection.create_index(
            [("userId", ASCENDING), ("word", ASCENDING), ("lang", ASCENDING)]
        )
        logger.info("Lexeme encounters indexes created successfully")
    except Exception:
        logger.exception("Error creating lexeme_encounters indexes")


create_indexes()


def _read_lang(default="jp"):
    """?lang= as stored (jp), StudyLang spellings accepted; an
    unknown value passes through unchanged (it simply matches nothing)."""
    raw = request.args.get("lang", default)
    return _LANG_ALIASES.get(raw, raw)


def _iso_or_none(dt):
    if not dt:
        return None
    try:
        return dt.isoformat().replace("+00:00", "Z")
    except AttributeError:
        return str(dt)


@lexeme_encounters_bp.route("/f-api/v1/lexeme-encounters/batch", methods=["POST"])
@token_required
def upsert_lexeme_encounters():
    """One aggregated upsert batch per session (per source + content piece)."""
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    source = data.get("source")
    if source not in VALID_SOURCES:
        return jsonify({"error": f"source must be one of {sorted(VALID_SOURCES)}"}), 400
    content_id = data.get("contentId")
    if not isinstance(content_id, str) or not content_id.strip():
        return jsonify({"error": "contentId is required"}), 400
    content_id = content_id.strip()
    content_title = data.get("contentTitle")
    content_title = (content_title if isinstance(content_title, str) else "")[:MAX_TITLE_LEN]
    # Stored in the f-api spelling (jp) every reader matches on.
    lang = data.get("lang") or "jp"
    lang = _LANG_ALIASES.get(lang) if isinstance(lang, str) else None
    if lang is None:
        return jsonify({"error": "lang must be jp"}), 400

    raw_words = data.get("words")
    if not isinstance(raw_words, dict) or not raw_words:
        return jsonify({"error": "words must be a non-empty object of {word: count}"}), 400
    if len(raw_words) > MAX_BATCH_WORDS:
        return jsonify(
            {"error": f"Too many words: {len(raw_words)} (max {MAX_BATCH_WORDS})"}
        ), 400

    words = {}
    dropped = 0
    for w, c in raw_words.items():
        if not isinstance(w, str) or not w.strip():
            continue
        try:
            count = int(c)
        except (TypeError, ValueError):
            continue
        if count <= 0:
            continue
        # Producers send their top 200 tokens by frequency, and Japanese text
        # is roughly a third particles - so without this the log fills with
        # の/に/が and tokenizer residue (ます, います), crowding out the real
        # vocabulary the suggestion feeds are supposed to find.
        if not is_study_worthy(w.strip(), lang):
            dropped += 1
            continue
        words[w.strip()] = count
    if not words:
        # A batch of nothing but glue is a successful no-op, not a client
        # error. Same response shape as a real batch so callers need no
        # special case.
        if dropped:
            return jsonify({
                "words": 0,
                "created": 0,
                "skipped": dropped,
                "generatedAt": datetime.now(timezone.utc)
                .isoformat().replace("+00:00", "Z"),
            }), 200
        return jsonify({"error": "words contained no valid {word: positive count} entries"}), 400

    now = datetime.now(timezone.utc)
    # pymongo stores/returns naive UTC datetimes - keep comparisons naive.
    now_naive = now.replace(tzinfo=None)
    day_start = datetime(now.year, now.month, now.day)

    try:
        ops = []
        for word, count in words.items():
            key = {
                "userId": user_sub,
                "word": word,
                "lang": lang,
                "source": source,
                "contentId": content_id,
            }
            # 1. Existing doc last touched on a previous UTC day → one more
            #    exposure day. No upsert: new docs get days via $setOnInsert.
            ops.append(
                UpdateOne(
                    {**key, "lastAt": {"$lt": day_start}},
                    {"$inc": {"days": 1}},
                )
            )
            # 2. The aggregated counter upsert itself.
            ops.append(
                UpdateOne(
                    key,
                    {
                        "$inc": {"count": count},
                        "$set": {"lastAt": now_naive, "contentTitle": content_title},
                        "$setOnInsert": {"firstAt": now_naive, "days": 1},
                    },
                    upsert=True,
                )
            )
        result = lexeme_encounters_collection.bulk_write(ops, ordered=True)

        return jsonify({
            "words": len(words),
            "created": len(result.upserted_ids or {}),
            "skipped": dropped,
            "generatedAt": now.isoformat().replace("+00:00", "Z"),
        }), 200

    except Exception as e:
        logger.error(f"[LEXEME-ENCOUNTERS] batch failed for {user_sub}: {e}", exc_info=True)
        return jsonify({"error": "Failed to record encounters"}), 500


@lexeme_encounters_bp.route("/f-api/v1/lexeme-encounters/summary", methods=["GET"])
@token_required
def get_lexeme_encounters_summary():
    """The size of the learner's reading history: distinct words and
    distinct content pieces met (?lang= limits it to one language)."""
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401
    query = {"userId": user_sub}
    if request.args.get("lang"):
        query["lang"] = _read_lang()
    try:
        row = next(lexeme_encounters_collection.aggregate([
            {"$match": query},
            {"$group": {"_id": None, "words": {"$addToSet": "$word"}, "contents": {"$addToSet": "$contentId"}}},
            {"$project": {"_id": 0, "words": {"$size": "$words"}, "contents": {"$size": "$contents"}}},
        ]), None) or {}
        return jsonify({
            "words": int(row.get("words") or 0),
            "contents": int(row.get("contents") or 0),
            "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        }), 200
    except Exception as e:
        logger.error(f"[LEXEME-ENCOUNTERS] summary failed for {user_sub}: {e}", exc_info=True)
        return jsonify({"error": "Failed to load encounter summary"}), 500


@lexeme_encounters_bp.route("/f-api/v1/lexeme-encounters/today", methods=["GET"])
@token_required
def get_lexeme_encounters_today():
    """Distinct words met since the start of the UTC day, plus how many
    came from each source (?lang= limits it to one language)."""
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401
    now = datetime.now(timezone.utc)
    day_start = datetime(now.year, now.month, now.day)
    query = {"userId": user_sub, "lastAt": {"$gte": day_start}}
    if request.args.get("lang"):
        query["lang"] = _read_lang()
    try:
        words = {}
        sources = {}
        for doc in lexeme_encounters_collection.find(query, {"word": 1, "source": 1, "count": 1}):
            w = doc.get("word")
            if not w:
                continue
            words[w] = words.get(w, 0) + int(doc.get("count") or 0)
            src = doc.get("source") or ""
            sources.setdefault(src, set()).add(w)
        ranked = sorted(words, key=lambda w: -words[w])
        return jsonify({
            "words": ranked[:MAX_TODAY_WORDS],
            "count": len(ranked),
            "sources": {src: len(ws) for src, ws in sources.items()},
            "generatedAt": now.isoformat().replace("+00:00", "Z"),
        }), 200
    except Exception as e:
        logger.error(f"[LEXEME-ENCOUNTERS] today failed for {user_sub}: {e}", exc_info=True)
        return jsonify({"error": "Failed to load today's encounters"}), 500


@lexeme_encounters_bp.route("/f-api/v1/lexeme-encounters", methods=["DELETE"])
@token_required
def delete_lexeme_encounters():
    """Delete the caller's own reading history (every row, or one
    language with ?lang=). Never touches another user's rows."""
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401
    query = {"userId": user_sub}
    if request.args.get("lang"):
        query["lang"] = _read_lang()
    try:
        result = lexeme_encounters_collection.delete_many(query)
        return jsonify({"deleted": int(result.deleted_count)}), 200
    except Exception as e:
        logger.error(f"[LEXEME-ENCOUNTERS] delete failed for {user_sub}: {e}", exc_info=True)
        return jsonify({"error": "Failed to delete encounters"}), 500


@lexeme_encounters_bp.route("/f-api/v1/lexeme-encounters/<path:word>", methods=["GET"])
@token_required
def get_lexeme_encounters(word):
    """Per-source encounter rows for one word - feeds the dossier UI."""
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    word = (word or "").strip()
    if not word:
        return jsonify({"error": "word is required"}), 400
    lang = _read_lang()
    # The same rows the lexeme profile's "Met N×" counts (known_words
    # _encounter_lang / _variant_map): both stored spellings of the language.
    forms = [word]

    try:
        rows = []
        for doc in (
            lexeme_encounters_collection.find(
                {"userId": user_sub, "word": {"$in": forms}, "lang": {"$in": _STORED_LANGS.get(lang, [lang])}},
                {"source": 1, "contentId": 1, "contentTitle": 1, "count": 1, "lastAt": 1},
            )
            .sort("lastAt", DESCENDING)
            .limit(MAX_DOSSIER_ROWS)
        ):
            rows.append({
                "word": word,
                "source": doc.get("source"),
                "contentId": doc.get("contentId") or "",
                "contentTitle": doc.get("contentTitle") or "",
                "count": int(doc.get("count") or 0),
                "lastAt": _iso_or_none(doc.get("lastAt")),
            })

        return jsonify({
            "word": word,
            "rows": rows,
            "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        }), 200

    except Exception as e:
        logger.error(f"[LEXEME-ENCOUNTERS] lookup failed for {user_sub}/{word}: {e}", exc_info=True)
        return jsonify({"error": "Failed to load encounters"}), 500


@lexeme_encounters_bp.route("/f-api/v1/harvest-candidates", methods=["GET"])
@token_required
def get_harvest_candidates():
    """Familiar-word harvesting feed (blueprint §6.1): words the user has met
    8+ times across their media but never studied - nothing in the
    known-words union, no flashcard card and no declared parser status
    known/seen (learner_insights.studied_subset, shared with
    comprehension-debt)."""
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    try:
        limit = int(request.args.get("limit", 20))
    except (TypeError, ValueError):
        limit = 20
    limit = max(1, min(limit, MAX_HARVEST_LIMIT))
    lang = _LANG_ALIASES.get(request.args.get("lang", "jp"))
    if lang is None:
        return jsonify({"error": "lang must be jp"}), 400

    try:
        # Imported here, not at the top: this module also serves the
        # encounter write every producer posts to, and server.py drops a
        # blueprint whose import fails - a broken read stack (learner_insights
        # pulls in known_words) must cost harvest only.
        from modules.learner_insights import STUDIED_BATCH_ROWS, unstudied_rows

        # Per-word exposure totals; $sort before $group makes $first pick the
        # contentTitle of the single highest-count content piece per word.
        pipeline = [
            {"$match": {
                "userId": user_sub,
                "lang": lang,
                # Grammar glue outranks every real word on frequency, so it is
                # excluded here rather than after $limit - otherwise the whole
                # page is particles and the feed returns nothing.
                "word": {"$nin": function_words(lang)},
            }},
            {"$sort": {"count": DESCENDING}},
            {"$group": {
                "_id": "$word",
                "encounters": {"$sum": "$count"},
                "sources": {"$sum": 1},
                "topSource": {"$first": "$contentTitle"},
            }},
            {"$match": {"encounters": {"$gte": MIN_HARVEST_ENCOUNTERS}}},
            {"$sort": {"encounters": -1}},
            # A cap only: unstudied_rows checks the rows a batch at a time
            # and stops reading once the feed is full.
            {"$limit": HARVEST_SCAN_ROWS},
        ]
        # Skips anything already studied - a card (both key forms), the
        # known-words union, or a parser known/seen (the add flow writes
        # status "seen", so this also stops weekly re-offers)
        words = []
        with lexeme_encounters_collection.aggregate(
            pipeline, batchSize=STUDIED_BATCH_ROWS
        ) as ranked:
            for r in unstudied_rows(user_sub, ranked, lang):
                words.append({
                    "word": r["_id"],
                    "encounters": int(r.get("encounters") or 0),
                    "sources": int(r.get("sources") or 0),
                    "topSource": r.get("topSource") or "",
                })
                if len(words) >= limit:
                    break

        return jsonify({
            "words": words,
            "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        }), 200

    except Exception as e:
        logger.error(f"[HARVEST-CANDIDATES] failed for {user_sub}: {e}", exc_info=True)
        return jsonify({"error": "Failed to compute harvest candidates"}), 500
