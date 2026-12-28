"""
Per-item coverage history (IDENTITY_AND_COVERAGE_PRODUCTION_PLAN.md C1).

Coverage was recomputed live on every visit and persisted nowhere, so the
platform could never say the one sentence a learner actually feels:

    "this video went from 71% to 84% since you last opened it"

modules/coverage_history.py already stores the GLOBAL number, which moves about
0.1% a day and is imperceptible. This module stores the per-item number, which
moves in visible jumps the learner personally caused.

Doc shape (login_db.item_coverage), one per (userId, contentType, contentId):
  { userId, contentType, contentId, label, lang,   # lang ja|ko|zh; absent = ja
    pct, seenPct, uniqueTotal, at,          # the current measurement
    baselinePct, baselineAt,                # what this visit is compared against
    history: [ {pct, at}, ... ] }           # one entry per visit, newest last

**Visit-based baselines, not measurement-based.** A naive "compare to the
previous measurement" makes the delta collapse to zero the moment a page
re-renders, and fragments a single session's progress into several small
deltas. So a measurement more than SESSION_GAP_HOURS after the last one starts
a new visit: the old value becomes the baseline and is pushed onto history.
Everything within a visit updates pct in place and leaves the baseline alone,
so the chip shows a stable "+13 since you last opened this" for the whole
session, including after the learner closes a gap mid-visit.

Privacy: percentages and a display label only. No word lists, no text.
"""

import logging
import os
from datetime import datetime, timedelta, timezone

from flask import Blueprint, request, jsonify, g
from pymongo import ASCENDING, DESCENDING, MongoClient

from auth import token_required

logger = logging.getLogger(__name__)

item_coverage_bp = Blueprint("item_coverage", __name__)

MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
client = MongoClient(MONGO_URI)
login_db = client["login_db"]
item_coverage_collection = login_db["item_coverage"]

#: Same vocabulary as modules/lexeme_encounters.py VALID_SOURCES, plus the two
#: local-only surfaces that carry coverage but never send encounters, plus
#: "stream": a Netflix / Disney+ episode measured by the browser extension
#: (contentId "netflix:<id>" / "disney:<id>"; docs/WATCH_READINESS.md).
VALID_TYPES = {"video", "book", "manga", "reading", "subtitle", "text", "stream"}

#: A measurement this long after the previous one starts a new visit, and
#: therefore a new baseline. Twelve hours keeps "yesterday evening" and "this
#: morning" as separate visits without splitting one long study session.
SESSION_GAP_HOURS = 12

#: Last N visits kept per item. Enough for a sparkline, bounded so one heavy
#: user cannot grow a document without limit.
MAX_HISTORY = 10

MAX_LABEL_LEN = 200
MAX_CONTENT_ID_LEN = 200
MAX_RECENT_LIMIT = 100

#: Study language of a measured item or plan (Knowledge Everywhere P8). Rows
#: written before the field existed are Japanese.
DEFAULT_LANG = "ja"
_LANG_ALIASES = {"ja": "ja", "jp": "ja"}


def _lang(value, default=DEFAULT_LANG):
    """'ja' for a body or query value; `default` when absent, None when it
    names no language this build serves."""
    if value is None or value == "":
        return default
    return _LANG_ALIASES.get(str(value).strip().lower())


def _lang_query(lang):
    """Mongo filter for rows of one study language (absent lang = ja)."""
    if lang == DEFAULT_LANG:
        return {"$or": [{"lang": DEFAULT_LANG}, {"lang": {"$exists": False}}]}
    return {"lang": lang}

_INDEXES_READY = False


def _ensure_indexes():
    global _INDEXES_READY
    if _INDEXES_READY:
        return
    try:
        item_coverage_collection.create_index(
            [("userId", ASCENDING), ("contentType", ASCENDING), ("contentId", ASCENDING)],
            unique=True,
        )
        # Drives /recent and the "almost ready" shelf (plan E3).
        item_coverage_collection.create_index(
            [("userId", ASCENDING), ("at", DESCENDING)]
        )
        _INDEXES_READY = True
    except Exception as e:
        logger.warning("[ITEM-COVERAGE] index creation skipped: %s", e)


def _iso_or_none(dt):
    if not dt:
        return None
    try:
        return dt.isoformat().replace("+00:00", "Z")
    except AttributeError:
        return str(dt)


def _pct(value):
    """A percentage in 0-100 rounded to one decimal, or None when unusable."""
    try:
        f = float(value)
    except (TypeError, ValueError):
        return None
    if f != f or f < 0 or f > 100:  # f != f catches NaN
        return None
    return round(f, 1)


def _as_aware(dt):
    """Mongo hands back naive UTC datetimes; comparisons need tz-aware ones."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _public_row(doc):
    return {
        "contentType": doc.get("contentType"),
        "contentId": doc.get("contentId"),
        "label": doc.get("label"),
        "lang": doc.get("lang") or DEFAULT_LANG,
        "pct": doc.get("pct"),
        "seenPct": doc.get("seenPct"),
        "uniqueTotal": doc.get("uniqueTotal"),
        "at": _iso_or_none(doc.get("at")),
        "prevPct": doc.get("baselinePct"),
        "prevAt": _iso_or_none(doc.get("baselineAt")),
        "history": [
            {"pct": h.get("pct"), "at": _iso_or_none(h.get("at"))}
            for h in (doc.get("history") or [])
        ],
    }


@item_coverage_bp.route("/f-api/v1/item-coverage", methods=["POST"])
@token_required
def upsert_item_coverage():
    """
    Record one coverage measurement for one piece of content.

    Returns the baseline this visit is measured against, so the caller can
    render the delta from the same round trip that stores the measurement.
    """
    _ensure_indexes()
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}

    content_type = data.get("contentType")
    if content_type not in VALID_TYPES:
        return jsonify({"error": f"contentType must be one of {sorted(VALID_TYPES)}"}), 400

    content_id = (data.get("contentId") or "").strip()[:MAX_CONTENT_ID_LEN]
    if not content_id:
        return jsonify({"error": "contentId is required"}), 400

    pct = _pct(data.get("pct"))
    if pct is None:
        return jsonify({"error": "pct must be a number in 0-100"}), 400

    seen_pct = _pct(data.get("seenPct")) or 0.0
    try:
        unique_total = max(0, int(data.get("uniqueTotal") or 0))
    except (TypeError, ValueError):
        unique_total = 0
    label = (data.get("label") or "").strip()[:MAX_LABEL_LEN]
    lang = _lang(data.get("lang"))
    if lang is None:
        return jsonify({"error": "lang must be ja"}), 400

    now = datetime.now(timezone.utc)
    key = {"userId": user_sub, "contentType": content_type, "contentId": content_id}

    try:
        existing = item_coverage_collection.find_one(key)
    except Exception as e:
        logger.error("[ITEM-COVERAGE] lookup failed: %s", e)
        return jsonify({"error": "Failed to record coverage"}), 500

    fields = {
        **key,
        "pct": pct,
        "seenPct": seen_pct,
        "uniqueTotal": unique_total,
        "lang": lang,
        "at": now,
    }
    if label:
        fields["label"] = label

    update = {"$set": fields}

    if existing is None:
        # First ever measurement: no baseline, so the caller renders no delta.
        update["$set"]["baselinePct"] = None
        update["$set"]["baselineAt"] = None
        update["$set"]["history"] = []
        prev_pct, prev_at = None, None
    else:
        last_at = _as_aware(existing.get("at"))
        new_visit = last_at is None or (now - last_at) > timedelta(hours=SESSION_GAP_HOURS)
        if new_visit:
            # Roll the baseline forward: what the learner left this content at
            # becomes what their next look is compared against.
            prev_pct = existing.get("pct")
            prev_at = last_at
            update["$set"]["baselinePct"] = prev_pct
            update["$set"]["baselineAt"] = prev_at
            if prev_pct is not None:
                update["$push"] = {
                    "history": {
                        "$each": [{"pct": prev_pct, "at": prev_at}],
                        "$slice": -MAX_HISTORY,
                    }
                }
        else:
            # Same visit: refresh the measurement, keep the baseline stable so
            # the delta does not shrink as the learner improves mid-session.
            prev_pct = existing.get("baselinePct")
            prev_at = _as_aware(existing.get("baselineAt"))

    try:
        item_coverage_collection.update_one(key, update, upsert=True)
    except Exception as e:
        logger.error("[ITEM-COVERAGE] upsert failed: %s", e)
        return jsonify({"error": "Failed to record coverage"}), 500

    return jsonify({
        "pct": pct,
        "prevPct": prev_pct,
        "prevAt": _iso_or_none(prev_at),
    }), 200


@item_coverage_bp.route("/f-api/v1/item-coverage", methods=["GET"])
@token_required
def get_item_coverage():
    """Stored coverage for one item, for a cold render before any write."""
    _ensure_indexes()
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    content_type = request.args.get("contentType")
    content_id = (request.args.get("contentId") or "").strip()[:MAX_CONTENT_ID_LEN]
    if content_type not in VALID_TYPES or not content_id:
        return jsonify({"error": "contentType and contentId are required"}), 400

    try:
        doc = item_coverage_collection.find_one({
            "userId": user_sub,
            "contentType": content_type,
            "contentId": content_id,
        })
    except Exception as e:
        logger.error("[ITEM-COVERAGE] fetch failed: %s", e)
        return jsonify({"error": "Failed to fetch coverage"}), 500

    if not doc:
        return jsonify({"item": None}), 200
    return jsonify({"item": _public_row(doc)}), 200


@item_coverage_bp.route("/f-api/v1/item-coverage/recent", methods=["GET"])
@token_required
def recent_item_coverage():
    """Most recently measured items - feeds the dashboard and the E3 shelf."""
    _ensure_indexes()
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    try:
        limit = int(request.args.get("limit", 20))
    except (TypeError, ValueError):
        limit = 20
    limit = max(1, min(limit, MAX_RECENT_LIMIT))
    query = {"userId": user_sub}
    # Japanese-only: rows a shared database holds in another language are
    # never served, with or without ?lang=.
    lang = _lang(request.args.get("lang"))
    if lang is None:
        return jsonify({"error": "lang must be ja"}), 400
    query = {"$and": [query, _lang_query(lang)]}

    try:
        rows = list(
            item_coverage_collection.find(query)
            .sort("at", DESCENDING)
            .limit(limit)
        )
    except Exception as e:
        logger.error("[ITEM-COVERAGE] recent fetch failed: %s", e)
        return jsonify({"error": "Failed to fetch coverage"}), 500

    return jsonify({"items": [_public_row(d) for d in rows], "total": len(rows)}), 200


# ==========================================================================
# Coverage plans (plan D1/D2)
#
# A "close the gap" plan the learner accepted, and the job that notices when
# they have actually closed it. Before this, CloseTheGapPanel wrote the cards,
# showed a toast and forgot: nothing recorded that a plan existed, so nothing
# could ever report back that it worked. The whole mechanic exists to deliver
# one moment - the thing you could not understand, you now can - and that
# moment was unreachable by construction.
#
# Doc shape (login_db.coverage_plans):
#   { userId, contentType, contentId, label,
#     words: [...], pctAtPlan, projectedPct,
#     status: "open" | "complete" | "abandoned",
#     createdAt, completedAt, wordsKnownAtCompletion, pctAtCompletion,
#     notifiedAt,        # set by the notification job (D3), not here
#     seenAt }           # set when the learner has seen the in-app banner
# ==========================================================================

coverage_plans_collection = login_db["coverage_plans"]

#: A plan of 20 words with 19 known is a delivered promise. Holding it open on
#: one stubborn leech turns the best moment in the product into a nag, so the
#: bar is deliberately short of everything.
COMPLETION_RATIO = 0.8

#: Same cap the client planner uses (features/coverage/gap.ts MAX_PLAN_WORDS).
MAX_PLAN_WORDS = 25

_PLAN_INDEXES_READY = False


def _ensure_plan_indexes():
    global _PLAN_INDEXES_READY
    if _PLAN_INDEXES_READY:
        return
    try:
        coverage_plans_collection.create_index(
            [("userId", ASCENDING), ("contentType", ASCENDING), ("contentId", ASCENDING),
             ("status", ASCENDING)]
        )
        # The completion job scans open plans across all users.
        coverage_plans_collection.create_index([("status", ASCENDING)])
        _PLAN_INDEXES_READY = True
    except Exception as e:
        logger.warning("[ITEM-COVERAGE] plan index creation skipped: %s", e)


def _plan_row(doc):
    return {
        "contentType": doc.get("contentType"),
        "contentId": doc.get("contentId"),
        "label": doc.get("label"),
        "lang": doc.get("lang") or DEFAULT_LANG,
        "words": doc.get("words") or [],
        "pctAtPlan": doc.get("pctAtPlan"),
        "projectedPct": doc.get("projectedPct"),
        "status": doc.get("status"),
        "createdAt": _iso_or_none(doc.get("createdAt")),
        "completedAt": _iso_or_none(doc.get("completedAt")),
        "wordsKnownAtCompletion": doc.get("wordsKnownAtCompletion"),
        "pctAtCompletion": doc.get("pctAtCompletion"),
        "seenAt": _iso_or_none(doc.get("seenAt")),
    }


@item_coverage_bp.route("/f-api/v1/coverage-plan", methods=["POST"])
@token_required
def create_coverage_plan():
    """Record a plan the learner just accepted."""
    _ensure_plan_indexes()
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}

    content_type = data.get("contentType")
    if content_type not in VALID_TYPES:
        return jsonify({"error": f"contentType must be one of {sorted(VALID_TYPES)}"}), 400

    content_id = (data.get("contentId") or "").strip()[:MAX_CONTENT_ID_LEN]
    if not content_id:
        return jsonify({"error": "contentId is required"}), 400

    raw_words = data.get("words")
    if not isinstance(raw_words, list) or not raw_words:
        return jsonify({"error": "words must be a non-empty list"}), 400
    words = []
    for w in raw_words[:MAX_PLAN_WORDS]:
        if isinstance(w, str) and w.strip():
            words.append(w.strip()[:100])
    if not words:
        return jsonify({"error": "words must contain at least one word"}), 400

    pct_at_plan = _pct(data.get("pctAtPlan"))
    projected = _pct(data.get("projectedPct"))
    if pct_at_plan is None or projected is None:
        return jsonify({"error": "pctAtPlan and projectedPct must be numbers in 0-100"}), 400

    label = (data.get("label") or "").strip()[:MAX_LABEL_LEN]
    lang = _lang(data.get("lang"))
    if lang is None:
        return jsonify({"error": "lang must be ja"}), 400
    now = datetime.now(timezone.utc)
    key = {"userId": user_sub, "contentType": content_type, "contentId": content_id}

    try:
        # One live plan per piece of content: re-planning replaces rather than
        # stacks, so the learner cannot accumulate half-finished promises.
        coverage_plans_collection.update_many(
            {**key, "status": "open"}, {"$set": {"status": "abandoned"}}
        )
        coverage_plans_collection.insert_one({
            **key,
            "label": label,
            "lang": lang,
            "words": words,
            "pctAtPlan": pct_at_plan,
            "projectedPct": projected,
            "status": "open",
            "createdAt": now,
            "completedAt": None,
            "notifiedAt": None,
            "seenAt": None,
        })
    except Exception as e:
        logger.error("[ITEM-COVERAGE] plan create failed: %s", e)
        return jsonify({"error": "Failed to record plan"}), 500

    return jsonify({"ok": True, "words": len(words)}), 200


@item_coverage_bp.route("/f-api/v1/coverage-plan", methods=["GET"])
@token_required
def get_coverage_plan():
    """The newest plan for one item, so the reader can show the D4 banner."""
    _ensure_plan_indexes()
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    content_type = request.args.get("contentType")
    content_id = (request.args.get("contentId") or "").strip()[:MAX_CONTENT_ID_LEN]
    if content_type not in VALID_TYPES or not content_id:
        return jsonify({"error": "contentType and contentId are required"}), 400

    try:
        doc = coverage_plans_collection.find_one(
            {
                "userId": user_sub,
                "contentType": content_type,
                "contentId": content_id,
                "status": {"$ne": "abandoned"},
            },
            sort=[("createdAt", DESCENDING)],
        )
    except Exception as e:
        logger.error("[ITEM-COVERAGE] plan fetch failed: %s", e)
        return jsonify({"error": "Failed to fetch plan"}), 500

    return jsonify({"plan": _plan_row(doc) if doc else None}), 200


@item_coverage_bp.route("/f-api/v1/coverage-plans/recent", methods=["GET"])
@token_required
def recent_completed_plans():
    """The newest completed plan the learner has not seen yet (?lang= for
    one study language) - the "you closed a gap" moment, wherever it
    surfaces. {"plans": [row]} with at most one row."""
    _ensure_plan_indexes()
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    query = {"userId": user_sub, "status": "complete", "seenAt": None}
    # Japanese-only: rows a shared database holds in another language are
    # never served, with or without ?lang=.
    lang = _lang(request.args.get("lang"))
    if lang is None:
        return jsonify({"error": "lang must be ja"}), 400
    query = {"$and": [query, _lang_query(lang)]}

    try:
        docs = list(
            coverage_plans_collection.find(query)
            .sort("completedAt", DESCENDING)
            .limit(1)
        )
    except Exception as e:
        logger.error("[ITEM-COVERAGE] recent plans fetch failed: %s", e)
        return jsonify({"error": "Failed to fetch plans"}), 500

    return jsonify({"plans": [_plan_row(d) for d in docs]}), 200


@item_coverage_bp.route("/f-api/v1/coverage-plan/seen", methods=["POST"])
@token_required
def mark_plan_seen():
    """The learner has seen the celebration; do not show it again."""
    _ensure_plan_indexes()
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    content_type = data.get("contentType")
    content_id = (data.get("contentId") or "").strip()[:MAX_CONTENT_ID_LEN]
    if content_type not in VALID_TYPES or not content_id:
        return jsonify({"error": "contentType and contentId are required"}), 400

    try:
        coverage_plans_collection.update_many(
            {
                "userId": user_sub,
                "contentType": content_type,
                "contentId": content_id,
                "status": "complete",
                "seenAt": None,
            },
            {"$set": {"seenAt": datetime.now(timezone.utc)}},
        )
    except Exception as e:
        logger.error("[ITEM-COVERAGE] plan seen failed: %s", e)
        return jsonify({"error": "Failed to update plan"}), 500

    return jsonify({"ok": True}), 200


def _measured_pct(user_id: str, content_type: str, content_id: str, plan: dict):
    """
    A real measurement taken AFTER the plan was made and higher than where it
    started - so completion copy quotes what the learner will actually see.

    Measurements are written when the content is opened, and the cards are
    studied elsewhere, so at completion time the stored value is usually still
    the pre-plan number. Quoting that would read "71% -> 71%"; the projection
    is the honest fallback until the learner reopens the content.
    """
    try:
        doc = item_coverage_collection.find_one(
            {"userId": user_id, "contentType": content_type, "contentId": content_id},
            {"pct": 1, "at": 1},
        )
    except Exception:
        return None
    if not doc:
        return None
    measured_at = _as_aware(doc.get("at"))
    created_at = _as_aware(plan.get("createdAt"))
    pct = doc.get("pct")
    if measured_at is None or created_at is None or measured_at <= created_at:
        return None
    if pct is None or pct <= (plan.get("pctAtPlan") or 0):
        return None
    return pct


def _plan_word_known(lang, word, known):
    """A plan word counts when it is in the known set."""
    from modules.word_norm import normalize_word

    key = normalize_word(word) or word
    return key in known


def run_coverage_plans_job(dry_run: bool = False) -> dict:
    """
    Flip accepted plans to "complete" once the learner knows enough of the words.

    Runs after the nightly coverage job, which has already refreshed the
    knowledge signals this reads. known_word_set is computed once per user
    rather than once per plan - a heavy learner can have many open plans and
    the set is the expensive half.
    """
    _ensure_plan_indexes()
    from modules.coverage_history import known_word_set

    stats = {"open": 0, "completed": 0, "users": 0}

    try:
        open_plans = list(coverage_plans_collection.find({"status": "open"}))
    except Exception as e:
        logger.warning("[COVERAGE-PLANS] fetch failed: %s", e)
        return stats

    stats["open"] = len(open_plans)
    by_user = {}
    for plan in open_plans:
        by_user.setdefault(plan.get("userId"), []).append(plan)
    stats["users"] = len(by_user)

    now = datetime.now(timezone.utc)
    for user_id, plans in by_user.items():
        if not user_id:
            continue
        # One known set per user, computed only when a plan is open.
        known_by_lang = {}

        def known_for(lang):
            if lang not in known_by_lang:
                known_by_lang[lang] = known_word_set(user_id)
            return known_by_lang[lang]

        for plan in plans:
            words = plan.get("words") or []
            if not words:
                continue
            lang = _lang(plan.get("lang"))
            if lang is None:
                # A foreign plan left in a shared database: not ours to judge.
                continue
            try:
                known = known_for(lang)
            except Exception as e:
                logger.warning("[COVERAGE-PLANS] known set failed for %s/%s: %s", user_id, lang, e)
                continue
            hits = sum(1 for w in words if _plan_word_known(lang, w, known))
            if hits < len(words) * COMPLETION_RATIO:
                continue
            if dry_run:
                stats["completed"] += 1
                continue
            try:
                coverage_plans_collection.update_one(
                    {"_id": plan["_id"], "status": "open"},
                    {"$set": {
                        "status": "complete",
                        "completedAt": now,
                        "wordsKnownAtCompletion": hits,
                        "pctAtCompletion": _measured_pct(
                            user_id, plan.get("contentType"), plan.get("contentId"), plan
                        ),
                    }},
                )
                stats["completed"] += 1
            except Exception as e:
                logger.warning("[COVERAGE-PLANS] completion write failed: %s", e)

    logger.info("[COVERAGE-PLANS] job %s", stats)
    return stats
