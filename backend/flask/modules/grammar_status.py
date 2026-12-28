"""
Grammar Status Module (audit §3.A - Grammar ULP, the second knowledge axis)

One endpoint: the user's SRS state for every grammar point in their
flashcard deck (flaskFlashcardDB.grammars, ≤ ~830 cards), mapped to the
same unified-learning-profile states as the lexical ULP in
modules/known_words.py:

  srs_stage 0 → 1 (aware), 1-4 → 3 (learning), 5-7 → 4 (known), 8 → 5 (burned)
  stageless difficulty: easy → 4, medium/hard → 3, unknown → 1

Cards with no SRS evidence at all still map to 1 - unlike arbitrary words,
a grammar card only exists because the user cloned it into their deck.

Per-level totals come from the static grammar lessons, read through
modules/jlpt_levels.py. They live in express-db's mongod, not flask's, so
the aggregation this used to run read an empty collection and reported
"0 total" for every level.

Knowledge Everywhere P4: ?lang=ja scopes the deck to the study language
(flashcards.study_lang_filter); every point
carries its s_tag and practiced {attempts, accuracy} from the grammar quiz
evidence (vocabulary_activity grammarQuiz.<title>), weak when under 60% over
3+ attempts. Under ?lang= a point with no card but 3+ attempts appears as
s=2 "practiced". Without ?lang= practice-only points are left out (the legacy
read); Korean/Chinese cards left in a shared database never count.

Grammar-pattern *detection* in text intentionally lives elsewhere: the
express service already ships POST /e-api/v1/grammar-patterns
(services/grammarPatterns.js), which the frontend calls directly.
"""

import logging
import os
from datetime import datetime

from flask import Blueprint, jsonify, g, request
from pymongo import MongoClient

from modules import jlpt_levels

from auth import token_required
from modules.flashcards import (
    LEECH_LAPSE_THRESHOLD,
    SRS_MAX_STAGE,
    normalize_study_lang,
    study_lang_filter,
)
from modules.vocabulary_activity import grammar_quiz_key, vocabulary_activity_collection

logger = logging.getLogger(__name__)

grammar_status_bp = Blueprint("grammar_status", __name__)

# ---------------------------------------------------------------------------
# MongoDB connections
# ---------------------------------------------------------------------------
MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
client = MongoClient(MONGO_URI)

# User grammar flashcards (same deck the SRS reviews write to)
user_grammar_collection = client["flaskFlashcardDB"]["grammars"]

# Static grammar content (828 points; express e-api serves this same DB)
# The static grammar lessons live in express-db's mongod, which flask cannot
# reach; modules/jlpt_levels.py serves their per-level counts over e-api.

JLPT_LEVELS = ["N5", "N4", "N3", "N2", "N1"]

# A point needs this many first-try quiz answers before practice says anything
PRACTICE_MIN_ATTEMPTS = 3
# ... and is weak below this accuracy (same rule as weak words / weak kanji)
PRACTICE_WEAK_ACCURACY = 0.6


def _grammar_doc_state(doc):
    """Map one grammar card to a ULP state (same ladder as known_words)."""
    stage = doc.get("srs_stage")
    if stage is not None:
        stage = int(stage)
        if stage <= 0:
            return 1
        if stage <= 4:
            return 3
        if stage <= 7:
            return 4
        return 5
    difficulty = doc.get("difficulty")
    if difficulty == "easy":
        return 4
    if difficulty in ("medium", "hard"):
        return 3
    # "unknown" or no evidence - the card exists, so the user is aware of it
    return 1


def _is_leech(doc):
    """Same rule as the lexical ULP: lapsed often, not yet burned."""
    stage = doc.get("srs_stage")
    return (
        stage is not None
        and int(stage) < SRS_MAX_STAGE
        and int(doc.get("lapse_count") or 0) >= LEECH_LAPSE_THRESHOLD
    )


def _static_totals_by_level():
    """{"JLPT_N5": count, ...} for the static grammar lessons."""
    return jlpt_levels.grammar_totals()


def _practice_by_title(user_id):
    """{"ja": {grammarQuiz key: [correct, wrong]}} summed over the learner's
    daily activity docs."""
    out = {"ja": {}}
    query = {"userId": user_id, "grammarQuiz": {"$exists": True}}
    for doc in vocabulary_activity_collection.find(query, {"_id": 0, "grammarQuiz": 1}):
        maps = doc.get("grammarQuiz")
        if not isinstance(maps, dict):
            continue
        for key, counts in maps.items():
            if not isinstance(counts, dict):
                continue
            t = out["ja"].setdefault(key, [0, 0])
            t[0] += int(counts.get("correct") or 0)
            t[1] += int(counts.get("wrong") or 0)
    return out


def _practiced(totals):
    """{attempts, accuracy} for [correct, wrong]; None when never answered."""
    if not totals:
        return None
    correct, wrong = totals
    attempts = correct + wrong
    if attempts <= 0:
        return None
    return {"attempts": attempts, "accuracy": round(correct / attempts, 3)}


def _is_weak(practiced):
    return bool(
        practiced
        and practiced["attempts"] >= PRACTICE_MIN_ATTEMPTS
        and practiced["accuracy"] < PRACTICE_WEAK_ACCURACY
    )


@grammar_status_bp.route("/f-api/v1/grammar-status", methods=["GET"])
@token_required
def get_grammar_status():
    """
    ULP state for every grammar card the user has, plus known/learning
    counts and per-level progress against the static totals.

    ?lang=ja (also jp): adds practice-only points. Without it, cards only
    (the legacy read). Either way only Japanese cards count.

    Response:
      {
        "points": {"<title>": {"s": 1-5 (2 = practiced, no card),
                               "stage": 0-8 | null, "due": bool,
                               "leech": bool, "p_tag": "JLPT_N4",
                               "s_tag": "3", "lang": "ja",
                               "practiced": {"attempts": n, "accuracy": 0-1} | null,
                               "weak": bool}},
        "counts": {"known": n, "learning": n, "practiced": n, "due": n,
                   "byLevel": {"N5": {"known": k, "learning": l, "due": d,
                                      "cards": c, "total": t}, ...}},
        "lang": "ja" | null,
        "generatedAt": "<iso8601>"
      }
    """
    user_id = g.get("user", {}).get("sub", "")
    now = datetime.utcnow()
    raw_lang = request.args.get("lang")
    lang = normalize_study_lang(raw_lang) if raw_lang else None
    if raw_lang and lang is None:
        return jsonify({"error": "lang must be ja"}), 400

    # Always Japanese-scoped: a Korean/Chinese card left in a shared database
    # never shows up, with or without ?lang=.
    query = {"userId": user_id}
    scope = study_lang_filter("grammars", "ja")
    if scope:
        query = {"$and": [query, scope]}

    try:
        practice = _practice_by_title(user_id)
    except Exception as e:
        logger.warning(f"[grammar-status] practice skipped for {user_id}: {e}")
        practice = {}

    points = {}
    cursor = user_grammar_collection.find(
        query,
        {
            "_id": 0,
            "title": 1,
            "p_tag": 1,
            "s_tag": 1,
            "lang": 1,
            "srs_stage": 1,
            "difficulty": 1,
            "lapse_count": 1,
            "next_review_at": 1,
        },
    )
    for doc in cursor:
        title = doc.get("title")
        if not title:
            continue
        next_review = doc.get("next_review_at")
        stage = doc.get("srs_stage")
        p_tag = doc.get("p_tag") or ""
        point_lang = "ja"
        practiced = _practiced(practice.get(point_lang, {}).get(grammar_quiz_key(title)))
        entry = {
            "s": _grammar_doc_state(doc),
            # the raw SRS stage (None for pre-SRS cards) - grammar cards take their finish from it
            "stage": int(stage) if stage is not None else None,
            "due": isinstance(next_review, datetime) and next_review <= now,
            "leech": _is_leech(doc),
            "p_tag": p_tag,
            "s_tag": doc.get("s_tag") or "",
            "lang": point_lang,
            "practiced": practiced,
            "weak": _is_weak(practiced),
        }
        # A few titles exist at two JLPT levels - keep the stronger card
        prev = points.get(title)
        if prev is None or entry["s"] > prev["s"]:
            points[title] = entry

    # Practice-only points (scoped reads only, so legacy consumers keep
    # seeing cards alone): answered 3+ times in quizzes, no card yet.
    if lang:
        title_of_key = {grammar_quiz_key(t): t for t in points}
        for key, totals in practice.get(lang, {}).items():
            if key in title_of_key:
                continue
            practiced = _practiced(totals)
            if not practiced or practiced["attempts"] < PRACTICE_MIN_ATTEMPTS:
                continue
            # the stored key is the title with '.' / leading '$' made full-width
            title = key.replace("\uff0e", ".")
            if title.startswith("\uff04"):
                title = "$" + title[1:]
            points[title] = {
                "s": 2,
                "stage": None,
                "due": False,
                "leech": False,
                "p_tag": "",
                "s_tag": "",
                "lang": lang,
                "practiced": practiced,
                "weak": _is_weak(practiced),
            }

    known = learning = practiced_n = due_n = 0
    per_tag = {}
    for entry in points.values():
        if entry["s"] == 2:
            practiced_n += 1
            continue
        tag = per_tag.setdefault(entry["p_tag"], {"known": 0, "learning": 0, "due": 0, "cards": 0})
        tag["cards"] += 1
        if entry["due"]:
            due_n += 1
            tag["due"] += 1
        if entry["s"] >= 4:
            known += 1
            tag["known"] += 1
        elif entry["s"] == 3:
            learning += 1
            tag["learning"] += 1

    def level_row(tag, total):
        row = per_tag.get(tag, {})
        return {
            "known": row.get("known", 0),
            "learning": row.get("learning", 0),
            "due": row.get("due", 0),
            "cards": row.get("cards", 0),
            "total": total,
        }

    totals = _static_totals_by_level()
    by_level = {
        level: level_row(f"JLPT_{level}", totals.get(f"JLPT_{level}", 0))
        for level in JLPT_LEVELS
    }

    return jsonify({
        "points": points,
        "counts": {
            "known": known,
            "learning": learning,
            "practiced": practiced_n,
            "due": due_n,
            "byLevel": by_level,
        },
        "lang": lang,
        "generatedAt": now.isoformat() + "Z",
    }), 200
