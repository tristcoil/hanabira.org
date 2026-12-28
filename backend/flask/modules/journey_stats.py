"""Read-only numbers behind the dashboard's Journey charts. Nothing here writes.

- /memory-depth: how long each reviewed card can rest before it is asked again,
  per list tag, from the same srs_stage the review queue schedules with.
- /known-timeline: the first day each word was marked known. The daily
  `newKnownWords` cannot answer that: it is distinct within a day only, and the
  flashcard deck logs marked_known on every "easy" rating, so one word rated
  easy on ten days counts ten times across a month.
"""

import logging
import os
import re
from collections import Counter
from datetime import datetime

from flask import Blueprint, g, jsonify, request
from pymongo import ASCENDING, MongoClient

from auth import token_required
from modules import jlpt_levels
from modules.flashcards import (
    HANGUL_CLASS,
    SRS_MAX_STAGE,
    SRS_STAGE_INTERVALS_HOURS,
    study_lang_filter,
)

logger = logging.getLogger(__name__)

journey_stats_bp = Blueprint("journey_stats", __name__)

client = MongoClient(os.environ.get("MONGO_URI", "mongodb://localhost:27017/"))

flashcard_db = client["flaskFlashcardDB"]
sentence_mining_db = client["sentenceMining"]
vocabulary_activity_collection = client["login_db"]["vocabulary_activity"]

# Community Edition is Japanese-only.
STUDY_LANG = {"jp": "ja", "ja": "ja"}
_HANGUL = re.compile(HANGUL_CLASS)


def _decks():
    """The decks the review queue schedules (dashboard_analytics covers the same four)."""
    return [
        ("kanji", flashcard_db["kanji"]),
        ("words", flashcard_db["words"]),
        ("grammars", flashcard_db["grammars"]),
        ("mining", sentence_mining_db["vocabulary"]),
    ]


@journey_stats_bp.route("/f-api/v1/memory-depth", methods=["GET"])
@token_required
def memory_depth():
    """Reviewed cards per (p_tag, srs_stage). A card with no stage has never been
    reviewed, so it says nothing about memory and is left out."""
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401
    lang = STUDY_LANG.get(request.args.get("lang", "jp"))
    if lang is None:
        return jsonify({"error": "lang must be jp"}), 400

    try:
        now = datetime.utcnow()
        tags = {}
        due = 0
        for deck, coll in _decks():
            lang_query = study_lang_filter(deck, lang)
            if lang_query is None:
                continue
            reviewed = {"userId": user_sub, "srs_stage": {"$gte": 0}}
            match = {"$and": [reviewed, lang_query]} if lang_query else reviewed
            for row in coll.aggregate([
                {"$match": match},
                {
                    "$group": {
                        "_id": {"tag": "$p_tag", "stage": "$srs_stage"},
                        "cards": {"$sum": 1},
                        "reviews": {"$sum": {"$ifNull": ["$review_count", 0]}},
                        "lapses": {"$sum": {"$ifNull": ["$lapse_count", 0]}},
                    }
                },
            ]):
                key = row["_id"].get("tag") or ""
                stage = max(0, min(SRS_MAX_STAGE, int(row["_id"].get("stage") or 0)))
                entry = tags.setdefault(
                    key,
                    {"tag": key, "stages": [0] * (SRS_MAX_STAGE + 1), "reviews": 0, "lapses": 0},
                )
                entry["stages"][stage] += row["cards"]
                entry["reviews"] += row["reviews"]
                entry["lapses"] += row["lapses"]
            due += coll.count_documents({"$and": [match, {"next_review_at": {"$lte": now}}]})

        return jsonify({
            "tags": sorted(tags.values(), key=lambda t: t["tag"]),
            "due": due,
            # the labels on the chart come from the schedule itself, so they cannot drift
            "intervalsHours": SRS_STAGE_INTERVALS_HOURS,
        }), 200
    except Exception:
        logger.exception("[JOURNEY] memory-depth failed")
        return jsonify({"error": "Memory depth is unavailable right now"}), 503


@journey_stats_bp.route("/f-api/v1/known-timeline", methods=["GET"])
@token_required
def known_timeline():
    """Words first marked known, per day, ascending; Japanese days also split by JLPT
    level. A Korean word left in a shared database (Hangul) is skipped."""
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401
    lang = STUDY_LANG.get(request.args.get("lang", "jp"))
    if lang is None:
        return jsonify({"error": "lang must be jp"}), 400

    try:
        seen = set()
        days = []
        cursor = vocabulary_activity_collection.find(
            {"userId": user_sub, "knownWords.0": {"$exists": True}},
            {"_id": 0, "date": 1, "knownWords": 1},
        ).sort("date", ASCENDING)
        for doc in cursor:
            fresh = []
            for word in doc.get("knownWords") or []:
                if not isinstance(word, str) or not word or word in seen:
                    continue
                seen.add(word)
                if not _HANGUL.search(word):
                    fresh.append(word)
            if not fresh:
                continue
            levels = Counter(jlpt_levels.levels_for(fresh).values())
            days.append({"date": doc.get("date"), "count": len(fresh), "levels": dict(levels)})
        return jsonify({"days": days}), 200
    except Exception:
        logger.exception("[JOURNEY] known-timeline failed")
        return jsonify({"error": "The known-word timeline is unavailable right now"}), 503
