"""
Dashboard Analytics Module

Provides endpoints for dashboard widgets:
- Recent activity timeline
- Community/aggregate stats
- SRS due cards count
"""

import logging
import os
from datetime import datetime, timezone, timedelta

from flask import Blueprint, request, jsonify, g
from pymongo import MongoClient, DESCENDING

from auth import token_required
from modules.flashcards import (
    mining_deck_lang_filter,
    srs_due_filter,
    srs_new_filter,
    study_lang_filter,
    STUDY_LANGS,
    LEECH_LAPSE_THRESHOLD,
    LEGACY_DUE_DIFFICULTIES,
    NEW_CARD_DIFFICULTIES,
)

logger = logging.getLogger(__name__)

dashboard_analytics_bp = Blueprint("dashboard_analytics", __name__)

MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
client = MongoClient(MONGO_URI)

login_db = client["login_db"]
email_db = client["email_db"]
flashcard_db = client["flaskFlashcardDB"]
sentence_mining_db = client["sentenceMining"]
mecab_db = client["mecabWords"]
library_db = client["library"]



# ---------------------------------------------------------------------------
# GET /f-api/v1/recent-activity
# ---------------------------------------------------------------------------

# Sort key for an activity without a usable timestamp - after every dated one.
_UNDATED = datetime.min.replace(tzinfo=timezone.utc)


def _as_utc(ts):
    """An activity timestamp as an aware UTC datetime, or None.

    The sources disagree: login and vocabulary_activity rows carry a bare UTC
    day ("2026-10-22"), subtitle downloads a naive UTC datetime, and word
    statuses an ObjectId generation_time, which is tz-aware. Sorting naive
    against aware raises TypeError, which emptied the whole timeline for
    anyone who had ever set a word status.
    """
    if isinstance(ts, datetime):
        dt = ts
    elif isinstance(ts, str) and ts:
        try:
            dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
        except ValueError:
            try:
                dt = datetime.strptime(ts[:10], "%Y-%m-%d")
            except ValueError:
                return None
    else:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _login_events(user_sub):
    # 1. Login events
    activities = []
    logins = list(
        login_db.logins.find(
            {"userId": user_sub},
            {"_id": 0, "date": 1, "count": 1},
        )
        .sort("date", DESCENDING)
        .limit(10)
    )
    for l in logins:
        activities.append({
            "type": "login",
            "icon": "BoltIcon",
            "title": "Logged in",
            "description": f"Day activity: {l.get('count', 1)} session(s)",
            "timestamp": l.get("date", ""),
        })
    return activities


def _vocabulary_events(user_sub):
    # 2. Vocabulary activity (aggregated daily docs with totalFlips, newKnownWords, wordsInteracted)
    activities = []
    vocab_acts = list(
        login_db.vocabulary_activity.find(
            {"userId": user_sub},
            {"_id": 0, "date": 1, "totalFlips": 1, "newKnownWords": 1, "wordsInteracted": 1, "levelBreakdown": 1},
        )
        .sort("date", DESCENDING)
        .limit(15)
    )
    for va in vocab_acts:
        date_str = va.get("date", "")
        total_flips = va.get("totalFlips", 0)
        new_known = va.get("newKnownWords", 0)
        words = va.get("wordsInteracted", [])
        word_sample = ", ".join(words[:3]) if words else ""
        if word_sample and len(words) > 3:
            word_sample += f" +{len(words) - 3} more"

        if total_flips > 0:
            activities.append({
                "type": "card_flip",
                "icon": "BookOpenIcon",
                "title": f"Reviewed {total_flips} cards",
                "description": word_sample or "Flashcard practice",
                "timestamp": date_str,
            })
        if new_known > 0:
            activities.append({
                "type": "vocab_known",
                "icon": "CheckCircleIcon",
                "title": f"Marked {new_known} word{'s' if new_known != 1 else ''} as known",
                "description": word_sample or "Vocabulary progress",
                "timestamp": date_str,
            })
    return activities


def _word_status_events(user_sub):
    # 3. Word knowledge statuses (mecab_words stores: original, dictionary,
    # furigana, status). These are declarations, not mined words - see the
    # title below.
    activities = []
    mined = list(
        mecab_db.mecab_words.find(
            {"userId": user_sub},
            {"_id": 1, "original": 1, "dictionary": 1, "status": 1},
        )
        .sort("_id", DESCENDING)
        .limit(10)
    )
    for m in mined:
        word_display = m.get("original") or m.get("dictionary") or "?"
        status = m.get("status") or "seen"
        # Extract approximate timestamp from ObjectId
        ts = ""
        if m.get("_id"):
            try:
                ts = m["_id"].generation_time.isoformat()
            except Exception:
                pass
        activities.append({
            "type": "mined_word",
            "icon": "SparklesIcon",
            "title": f"Marked '{word_display}' as {status}",
            "description": "Vocabulary status",
            "timestamp": ts,
        })
    return activities


def _subtitle_events(user_sub):
    # 4. Subtitle downloads, minus the ones cleared from the YouTube
    # history (those rows are kept for the quota, so they are only hidden)
    activities = []
    subs = list(
        library_db.subtitle_downloads.find(
            {"userId": user_sub, "hiddenFromHistory": {"$ne": True}},
            {"_id": 0, "title": 1, "timestamp": 1, "channel": 1},
        )
        .sort("timestamp", DESCENDING)
        .limit(5)
    )
    for s in subs:
        activities.append({
            "type": "subtitle_download",
            "icon": "DocumentTextIcon",
            "title": f"Downloaded subtitles",
            "description": s.get("title", "Video subtitles")[:60],
            "timestamp": s.get("timestamp", ""),
        })
    return activities


# Read one at a time: a source that cannot be read, or one malformed row in
# it (a null totalFlips, a null title), costs that source - never the rest.
_ACTIVITY_SOURCES = (
    ("login events", _login_events),
    ("vocabulary activity", _vocabulary_events),
    ("word statuses", _word_status_events),
    ("subtitle downloads", _subtitle_events),
)


@dashboard_analytics_bp.route("/f-api/v1/recent-activity", methods=["GET"])
@token_required
def recent_activity():
    """
    Return the most recent user activities from various sources,
    merged and sorted chronologically.
    """
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    limit = min(int(request.args.get("limit", 20)), 50)
    activities = []
    failed = 0

    for name, read in _ACTIVITY_SOURCES:
        try:
            activities.extend(read(user_sub))
        except Exception:
            logger.exception("[DASHBOARD] recent-activity: %s could not be read", name)
            failed += 1

    if failed == len(_ACTIVITY_SOURCES):
        # An error status, never an empty list: [] renders as "No activity
        # yet", which told active learners they had never studied
        return jsonify({"activities": [], "error": "Recent activity is unavailable right now"}), 503

    # Sort all by timestamp descending, every source on one aware UTC clock
    activities.sort(key=lambda a: _as_utc(a.get("timestamp")) or _UNDATED, reverse=True)
    activities = activities[:limit]

    # Stringify timestamps with an explicit offset - the browser reads a
    # naive "2026-10-22T09:30:00" as local time
    for a in activities:
        at = _as_utc(a.get("timestamp"))
        a["timestamp"] = at.isoformat(timespec="seconds") if at else ""

    return jsonify({"activities": activities}), 200


# ---------------------------------------------------------------------------
# GET /f-api/v1/srs-due-cards
# ---------------------------------------------------------------------------

def _due_cond_expr(now):
    """Aggregation $cond mirroring srs_due_filter: scheduled cards past
    next_review_at, plus unscheduled cards the legacy heuristic treats as due."""
    return {
        "$cond": [
            {
                "$or": [
                    {
                        "$and": [
                            {"$ne": [{"$ifNull": ["$next_review_at", None]}, None]},
                            {"$lte": ["$next_review_at", now]},
                        ]
                    },
                    {
                        "$and": [
                            {"$eq": [{"$ifNull": ["$next_review_at", None]}, None]},
                            {
                                "$in": [
                                    {"$ifNull": ["$difficulty", None]},
                                    LEGACY_DUE_DIFFICULTIES,
                                ]
                            },
                        ]
                    },
                ]
            },
            1,
            0,
        ]
    }


def _new_cond_expr():
    """Aggregation $cond mirroring srs_new_filter: never scheduled and never
    rated - a card to learn, reported separately from due reviews."""
    return {
        "$cond": [
            {
                "$and": [
                    {"$eq": [{"$ifNull": ["$next_review_at", None]}, None]},
                    {
                        "$in": [
                            {"$ifNull": ["$difficulty", None]},
                            NEW_CARD_DIFFICULTIES,
                        ]
                    },
                ]
            },
            1,
            0,
        ]
    }


def _srs_deck_collections():
    """(deck name, collection) pairs covered by the SRS system - the three
    static-clone decks plus the user's sentence-mining cards."""
    return [
        ("kanji", flashcard_db["kanji"]),
        ("words", flashcard_db["words"]),
        ("grammars", flashcard_db["grammars"]),
        ("mining", sentence_mining_db["vocabulary"]),
    ]


def _srs_counts_by_lang(user_sub, now):
    """{ja: {due, new, total}} over the SRS decks. The language
    filters are the review queue's own (study_lang_filter), so a count is
    what ?lang= serves, and every card counts in exactly one language."""
    by_lang = {lang: {"due": 0, "new": 0, "total": 0} for lang in STUDY_LANGS}
    due_cond = _due_cond_expr(now)
    new_cond = _new_cond_expr()
    for deck, coll in _srs_deck_collections():
        for lang in STUDY_LANGS:
            lang_query = study_lang_filter(deck, lang)
            if lang_query is None:
                continue
            match = {"$and": [{"userId": user_sub}, lang_query]} if lang_query else {"userId": user_sub}
            for row in coll.aggregate([
                {"$match": match},
                {
                    "$group": {
                        "_id": None,
                        "total": {"$sum": 1},
                        "due": {"$sum": due_cond},
                        "new": {"$sum": new_cond},
                    }
                },
            ]):
                for field in ("due", "new", "total"):
                    by_lang[lang][field] += row[field]
    return by_lang


@dashboard_analytics_bp.route("/f-api/v1/srs-due-cards", methods=["GET"])
@token_required
def srs_due_cards():
    """
    Return counts of cards by difficulty level for the user.
    'Due' uses real SRS scheduling (next_review_at <= now); cards that have
    never been rated under the SRS system fall back to the legacy heuristic
    (difficulty unknown/hard counts as due).

    Also returns:
    - tags: per (collection, p_tag, s_tag) totals/due/difficulty counts, for
      section headers and deck tiles on the flashcards page
    - forecastDaily: scheduled review counts for each of the next 7 days
    - byLang: {ja: {due, new, total}}, matching srs-review-queue?lang=
    """
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    try:
        result = {"total": 0, "due": 0, "newCards": 0, "byDeck": {}, "byDifficulty": {}}
        now = datetime.utcnow()

        for coll_name, coll in _srs_deck_collections():
            total = coll.count_documents({"userId": user_sub})
            unknown = coll.count_documents({"userId": user_sub, "difficulty": "unknown"})
            hard = coll.count_documents({"userId": user_sub, "difficulty": "hard"})
            medium = coll.count_documents({"userId": user_sub, "difficulty": "medium"})
            easy = coll.count_documents({"userId": user_sub, "difficulty": "easy"})
            due = coll.count_documents(srs_due_filter(user_sub))
            new = coll.count_documents(srs_new_filter(user_sub))
            # platform-canonical "known": srs_stage >= 5 OR rated easy -
            # same bar as known-words/word-inventory/collection-progress
            known = coll.count_documents({
                "userId": user_sub,
                "$or": [{"srs_stage": {"$gte": 5}}, {"difficulty": "easy"}],
            })

            result["byDeck"][coll_name] = {
                "total": total,
                "unknown": unknown,
                "hard": hard,
                "medium": medium,
                "easy": easy,
                "due": due,
                "new": new,
                "known": known,
            }
            result["total"] += total
            result["due"] += due
            result["newCards"] += new

        result["byDifficulty"] = {
            "unknown": sum(d["unknown"] for d in result["byDeck"].values()),
            "hard": sum(d["hard"] for d in result["byDeck"].values()),
            "medium": sum(d["medium"] for d in result["byDeck"].values()),
            "easy": sum(d["easy"] for d in result["byDeck"].values()),
        }
        result["byLang"] = _srs_counts_by_lang(user_sub, now)

        # Per-tag breakdown: one aggregation per collection, grouped by
        # (p_tag, s_tag) - powers per-section progress bars and per-tile
        # due badges without extra requests.
        due_cond = _due_cond_expr(now)

        def diff_cond(level):
            return {"$cond": [{"$eq": ["$difficulty", level]}, 1, 0]}

        new_cond = _new_cond_expr()
        tags = []
        for coll_name, coll in _srs_deck_collections():
            pipeline = [
                {"$match": {"userId": user_sub}},
                {
                    "$group": {
                        "_id": {"p": "$p_tag", "s": "$s_tag"},
                        "total": {"$sum": 1},
                        "due": {"$sum": due_cond},
                        "new": {"$sum": new_cond},
                        "unknown": {
                            "$sum": {
                                "$cond": [
                                    {
                                        "$in": [
                                            {"$ifNull": ["$difficulty", None]},
                                            [None, "unknown"],
                                        ]
                                    },
                                    1,
                                    0,
                                ]
                            }
                        },
                        "hard": {"$sum": diff_cond("hard")},
                        "medium": {"$sum": diff_cond("medium")},
                        "easy": {"$sum": diff_cond("easy")},
                    }
                },
            ]
            for row in coll.aggregate(pipeline):
                tags.append(
                    {
                        "collection": coll_name,
                        "p_tag": row["_id"].get("p") or "",
                        "s_tag": row["_id"].get("s") or "",
                        "total": row["total"],
                        "due": row["due"],
                        "new": row["new"],
                        "unknown": row["unknown"],
                        "hard": row["hard"],
                        "medium": row["medium"],
                        "easy": row["easy"],
                    }
                )
        result["tags"] = tags

        # Review forecast from scheduled cards (next_review_at in the future)
        # plus leech count (repeatedly forgotten cards, for the leech trainer)
        next24h = 0
        next7d = 0
        leeches = 0
        daily = [0] * 7
        for coll_name, coll in _srs_deck_collections():
            next24h += coll.count_documents({
                "userId": user_sub,
                "next_review_at": {"$gt": now, "$lte": now + timedelta(hours=24)},
            })
            next7d += coll.count_documents({
                "userId": user_sub,
                "next_review_at": {"$gt": now, "$lte": now + timedelta(days=7)},
            })
            leeches += coll.count_documents({
                "userId": user_sub,
                "lapse_count": {"$gte": LEECH_LAPSE_THRESHOLD},
                "srs_stage": {"$lt": 8},
            })
            # Per-day buckets for the hero's 7-day forecast bars
            for row in coll.aggregate([
                {
                    "$match": {
                        "userId": user_sub,
                        "next_review_at": {"$gt": now, "$lte": now + timedelta(days=7)},
                    }
                },
                {
                    "$group": {
                        "_id": {
                            "$floor": {
                                "$divide": [
                                    {"$subtract": ["$next_review_at", now]},
                                    86400000,
                                ]
                            }
                        },
                        "n": {"$sum": 1},
                    }
                },
            ]):
                idx = int(row["_id"])
                if 0 <= idx < 7:
                    daily[idx] += row["n"]
        result["forecast"] = {"next24h": next24h, "next7d": next7d}
        result["forecastDaily"] = daily
        result["leeches"] = leeches
        return jsonify(result), 200

    except Exception:
        # An error status, never a 200 of zeros: zeros read as "no decks,
        # nothing due" and were cached that way. Every caller (useSrsDue, the
        # grammar quiz badge, the extension popup badge, shipped or not)
        # already treats a non-2xx as unknown and keeps what it had.
        logger.exception("[DASHBOARD] srs-due-cards error")
        return jsonify({"error": "Review counts are unavailable right now"}), 503


# ---------------------------------------------------------------------------
# GET /f-api/v1/mining-deck-summary
# ---------------------------------------------------------------------------

@dashboard_analytics_bp.route("/f-api/v1/mining-deck-summary", methods=["GET"])
@token_required
def mining_deck_summary():
    """
    One-shot summary of the user's sentence-mining decks for the flashcards
    page: per s_tag card count, due count, most recent words, and up to 3
    recent sentence_picture thumbnails for the tile backdrop.

    lang=jp also matches legacy cards without a lang field. Replaces the previous one-count-request-per-tile flow.
    """
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    lang = request.args.get("lang")
    # Shared with the tile's study session (srs-review-queue?deck_lang=), so
    # a tile serves exactly the cards counted here.
    match = {"userId": user_sub, "p_tag": "sentence_mining", **mining_deck_lang_filter(lang)}

    try:
        vocab_coll = sentence_mining_db["vocabulary"]
        now = datetime.utcnow()
        decks = {}
        for row in vocab_coll.aggregate([
            {"$match": match},
            {"$sort": {"_id": -1}},
            {
                "$group": {
                    "_id": "$s_tag",
                    "total": {"$sum": 1},
                    "due": {"$sum": _due_cond_expr(now)},
                    "new": {"$sum": _new_cond_expr()},
                    "words": {"$push": "$vocabulary_original"},
                }
            },
        ]):
            s_tag = row["_id"] or ""
            decks[s_tag] = {
                "total": row["total"],
                "due": row["due"],
                "new": row["new"],
                "recentWords": [w for w in row["words"] if w][:3],
                "thumbs": [],
            }

        # Thumbnails: newest cards carrying a non-empty sentence_picture.
        # URL thumbs (YouTube) are cheap; inline base64 pictures (manga OCR)
        # can reach 500KB, so at most one inline image per deck.
        for s_tag, info in decks.items():
            docs = (
                vocab_coll.find(
                    {
                        **match,
                        "s_tag": s_tag,
                        "sentences": {
                            "$elemMatch": {
                                "sentence_picture": {"$exists": True, "$nin": ["", None]}
                            }
                        },
                    },
                    {"sentences.sentence_picture": 1},
                )
                .sort("_id", -1)
                .limit(6)
            )
            thumbs = []
            has_inline = False
            for d in docs:
                for s in d.get("sentences", []):
                    pic = s.get("sentence_picture") or ""
                    if not pic or pic in thumbs:
                        continue
                    inline = not pic.startswith("http")
                    if inline and has_inline:
                        continue
                    thumbs.append(pic)
                    has_inline = has_inline or inline
                    break
                if len(thumbs) >= 3:
                    break
            info["thumbs"] = thumbs

        return jsonify({"decks": decks}), 200

    except Exception as e:
        logger.error(f"[DASHBOARD] mining-deck-summary error: {e}")
        return jsonify({"decks": {}}), 200
