"""
Learner Insights Module (comprehension engine, docs/COMPREHENSION_ENGINE_INSIGHTS.md)

Read-only derivations over data other modules accrue - all three endpoints
return valid empty shapes today and light up as logs fill in:

  - /f-api/v1/decayed-words       (§4) known words the user keeps looking up
  - /f-api/v1/maintenance-words   (§4) declared-known words nothing protects
  - /f-api/v1/comprehension-debt  (§2) unknown words ranked by the user's own
                                  media diet (count × source spread)

"Known" semantics replicate modules/known_words.py (declared mecab status
"known", or words-deck srs_stage >= 5 / difficulty "easy"); the debt exclusion
is the whole known-words union (known + learning) plus any flashcard card -
see studied_subset and unstudied_rows, which harvest-candidates shares. This
module never writes.
"""

import logging
import os
from datetime import datetime, timedelta, timezone
from itertools import islice

from flask import Blueprint, request, jsonify, g

from modules import known_words
from modules.word_filters import function_words, is_study_worthy
from modules.word_norm import normalize_word, word_match_variants
from pymongo import DESCENDING, MongoClient

from auth import token_required

logger = logging.getLogger(__name__)

learner_insights_bp = Blueprint("learner_insights", __name__)

MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
client = MongoClient(MONGO_URI)

# Daily activity aggregates (modules/vocabulary_activity.py owns writes)
vocabulary_activity_collection = client["login_db"]["vocabulary_activity"]
# Exposure log (modules/lexeme_encounters.py owns writes)
lexeme_encounters_collection = client["login_db"]["lexeme_encounters"]
# SRS flashcards words deck (read-only join, same handle known_words uses)
flashcard_words_collection = client["flaskFlashcardDB"]["words"]
# Declared parser statuses (read-only)
mecab_words_collection = client["mecabWords"]["mecab_words"]

DECAY_WINDOW_DAYS = 30      # §4: lookups summed over the last 30 days
DECAY_MIN_LOOKUPS = 3       # §4: ≥3 lookups after known → decayed suggestion
MAINTENANCE_STALE_DAYS = 45 # §4: no encounters in 45 days → silently rotting
MIN_DEBT_ENCOUNTERS = 3     # §2: floor to keep one-off noise out of the ranking
# §2: ranked rows are checked against studied_subset a batch at a time until
# the feed is full (unstudied_rows). Any fixed window only moves the cliff: a
# head-start commit marks the top 2000-8000 frequency words known, so the
# most-met words of a learner's own media can be studied for thousands of
# rows.
STUDIED_BATCH_ROWS = 500
DEBT_SCAN_ROWS = 10000      # §2: cap on the ranked rows one request reads
MAX_INSIGHT_LIMIT = 50


def _parse_limit(default):
    try:
        limit = int(request.args.get("limit", default))
    except (TypeError, ValueError):
        limit = default
    return max(1, min(limit, MAX_INSIGHT_LIMIT))


def _generated_at():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _known_subset(user_sub, candidates):
    """Words from `candidates` the user knows - declared mecab status "known"
    OR words-deck srs_stage >= 5 / difficulty "easy" (known_words semantics)."""
    known = set()
    if not candidates:
        return known
    word_list = list(candidates)
    for doc in mecab_words_collection.find(
        {
            "userId": user_sub,
            "status": "known",
            "$or": [
                {"dictionary": {"$in": word_list}},
                {"original": {"$in": word_list}},
            ],
        },
        {"dictionary": 1, "original": 1},
    ):
        # Only admit requested candidates - a doc matched via one field must
        # not leak its *other* surface form into the result set.
        for field in ("dictionary", "original"):
            w = doc.get(field)
            if w and w in candidates:
                known.add(w)
    # Match + emit both key forms: legacy essential-verbs cards store 無くす_.
    # Japanese cards only (a KOREAN_* or HSK_* card never counts here).
    for doc in flashcard_words_collection.find(
        known_words._scoped(
            {
                "userId": user_sub,
                "vocabulary_original": {"$in": word_match_variants(word_list)},
                "$or": [{"srs_stage": {"$gte": 5}}, {"difficulty": "easy"}],
            },
            "words", "jp",
        ),
        {"vocabulary_original": 1},
    ):
        w = normalize_word(doc.get("vocabulary_original"))
        if w:
            known.add(w)
    return known


def studied_subset(user_sub, candidates, lang="jp", wide=None):
    """Words from `candidates` the user already studies, so no feed should
    offer them as new: any flashcard card (a stage-0 clone too), a declared
    parser status of known/seen, or a place in the known-words union (known +
    learning, what GET /f-api/v1/known-words reports). Shared by
    comprehension-debt and harvest-candidates (modules/lexeme_encounters.py)
    through unstudied_rows.

    The union is joined source by source (get_known_words builds it inline),
    so a source added there must also be added here.

    `wide` (a dict) is kept for callers that cache reads across batches; no
    source needs it at present."""
    words = {w for w in candidates if w}
    studied = set()
    if not words:
        return studied
    if wide is None:
        wide = {}
    word_list = list(words)

    # Already has a flashcard card of this study language - both key forms.
    # Foreign cards left in a shared deck are scoped out.
    card_query = known_words._scoped(
        {"userId": user_sub, "vocabulary_original": {"$in": word_match_variants(word_list)}},
        "words", lang,
    )
    studied.update(
        normalize_word(w)
        for w in flashcard_words_collection.distinct("vocabulary_original", card_query)
        if w
    )

    # The known-words union.
    # Declared known - or already harvested/marked seen. "unknown" is
    # the explicit demotion that known_words lets beat the blob.
    declared_unknown = set()
    for doc in mecab_words_collection.find(
        {
            "userId": user_sub,
            "status": {"$in": ["known", "seen", "unknown"]},
            "$or": [
                {"dictionary": {"$in": word_list}},
                {"original": {"$in": word_list}},
            ],
        },
        {"dictionary": 1, "original": 1, "status": 1},
    ):
        if doc.get("status") == "unknown":
            # Same key precedence as known_words: dictionary || original
            key = doc.get("dictionary") or doc.get("original")
            if key:
                declared_unknown.add(key)
            continue
        for field in ("dictionary", "original"):
            if doc.get(field):
                studied.add(doc[field])
    # known_words builds the Japanese union inline, so its remaining
    # sources are joined one by one: mined words (learning) and quick-vocab
    # isKnown - the last unless the word was declared unknown.
    studied |= known_words._mined_words(user_sub, word_list, "jp")
    _, blob_known = known_words._flip_blob(user_sub, word_list, lang="jp")
    studied |= blob_known - declared_unknown
    # Only requested candidates (as _known_subset): a parser doc matched via
    # one field must not leak its other surface form (食べた for 食べる).
    return studied & words


def unstudied_rows(user_sub, ranked, lang="jp"):
    """The rows of a ranked encounters aggregation (`_id` = word, best
    first) whose word is study-worthy and not in studied_subset, in rank
    order. Rows are checked STUDIED_BATCH_ROWS at a time: a feed that stops
    once it is full reads no further, and a learner whose most-met words are
    all studied still reaches the rest. Shared by comprehension-debt and
    harvest-candidates (modules/lexeme_encounters.py)."""
    ranked = iter(ranked)
    wide = {}
    while True:
        batch = list(islice(ranked, STUDIED_BATCH_ROWS))
        if not batch:
            return
        rows = [r for r in batch if r.get("_id") and is_study_worthy(r["_id"], lang)]
        studied = studied_subset(user_sub, [r["_id"] for r in rows], lang, wide)
        for r in rows:
            if r["_id"] not in studied:
                yield r


@learner_insights_bp.route("/f-api/v1/decayed-words", methods=["GET"])
@token_required
def get_decayed_words():
    """§4 lookup-after-known: words the user knows but has looked up ≥3 times
    in the last 30 days of daily lookupWords aggregates. Suggestion feed only
    - demotion is always the user's explicit choice (§8.2)."""
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401
    limit = _parse_limit(20)

    try:
        cutoff = (datetime.utcnow() - timedelta(days=DECAY_WINDOW_DAYS)).strftime("%Y-%m-%d")
        # word -> [summed lookups, latest date seen]
        lookups = {}
        for doc in vocabulary_activity_collection.find(
            {
                "userId": user_sub,
                "date": {"$gte": cutoff},
                "lookupWords": {"$exists": True},
            },
            {"lookupWords": 1, "date": 1},
        ):
            date_str = doc.get("date") or ""
            for w, c in (doc.get("lookupWords") or {}).items():
                try:
                    count = int(c)
                except (TypeError, ValueError):
                    continue
                if count <= 0:
                    continue
                entry = lookups.setdefault(w, [0, date_str])
                entry[0] += count
                if date_str > entry[1]:
                    entry[1] = date_str

        candidates = {
            w for w, (total, _) in lookups.items()
            if total >= DECAY_MIN_LOOKUPS and is_study_worthy(w)
        }
        known = _known_subset(user_sub, candidates)

        rows = sorted(
            (
                {"word": w, "lookups": lookups[w][0], "lastLookup": lookups[w][1]}
                for w in known
            ),
            key=lambda r: (-r["lookups"], r["word"]),
        )

        return jsonify({
            "words": rows[:limit],
            "generatedAt": _generated_at(),
        }), 200

    except Exception as e:
        logger.error(f"[DECAYED-WORDS] failed for {user_sub}: {e}", exc_info=True)
        return jsonify({"error": "Failed to compute decayed words"}), 500


@learner_insights_bp.route("/f-api/v1/maintenance-words", methods=["GET"])
@token_required
def get_maintenance_words():
    """§4 words at risk: declared-known parser words (mecab status "known")
    with no flashcard card at all and no lexeme_encounters row touched in the
    last 45 days - nothing protects them, so quiz them occasionally."""
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401
    limit = _parse_limit(10)

    try:
        declared = set()
        for doc in mecab_words_collection.find(
            {"userId": user_sub, "status": "known"},
            {"dictionary": 1, "original": 1},
        ):
            # Same key precedence as known_words: dictionary || original
            key = doc.get("dictionary") or doc.get("original")
            if key:
                declared.add(key)

        if declared:
            carded = {
                normalize_word(w)
                for w in flashcard_words_collection.distinct(
                    "vocabulary_original", {"userId": user_sub}
                )
                if w
            }
            # pymongo stores naive UTC datetimes (see lexeme_encounters.py)
            cutoff = datetime.utcnow() - timedelta(days=MAINTENANCE_STALE_DAYS)
            recent = set(
                lexeme_encounters_collection.distinct(
                    "word", {"userId": user_sub, "lastAt": {"$gte": cutoff}}
                )
            )
            # A head-start top-N commit marks grammar glue known too (see
            # coverage_history._DISPLAY_SKIP), and this sorts by codepoint -
            # which puts hiragana before kanji, so without the filter the
            # slice below was mostly particles.
            stale = sorted(
                w for w in (declared - carded - recent) if is_study_worthy(w)
            )
        else:
            stale = []

        return jsonify({
            "words": [{"word": w} for w in stale[:limit]],
            "generatedAt": _generated_at(),
        }), 200

    except Exception as e:
        logger.error(f"[MAINTENANCE-WORDS] failed for {user_sub}: {e}", exc_info=True)
        return jsonify({"error": "Failed to compute maintenance words"}), 500


@learner_insights_bp.route("/f-api/v1/comprehension-debt", methods=["GET"])
@token_required
def get_comprehension_debt():
    """§2 comprehension debt: unstudied words ranked by the user's own media
    diet - encounters × distinct-content spread. The ranked upgrade of the
    harvest feed (which keeps its flat threshold for its own weekly prompt);
    a word the user already studies anywhere is never offered (studied_subset)."""
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401
    limit = _parse_limit(20)
    lang = request.args.get("lang", "jp")

    try:
        # Per-word totals; $sort before $group makes $first pick the
        # contentTitle of the highest-count content piece (harvest idiom).
        pipeline = [
            {"$match": {
                "userId": user_sub,
                "lang": lang,
                # Same exclusion as harvest-candidates, and it matters more
                # here: debt is encounters x sources, and glue wins both.
                "word": {"$nin": function_words(lang)},
            }},
            {"$sort": {"count": DESCENDING}},
            {"$group": {
                "_id": "$word",
                "encounters": {"$sum": "$count"},
                "sources": {"$sum": 1},
                "topSource": {"$first": "$contentTitle"},
            }},
            {"$match": {"encounters": {"$gte": MIN_DEBT_ENCOUNTERS}}},
            {"$addFields": {"debt": {"$multiply": ["$encounters", "$sources"]}}},
            {"$sort": {"debt": DESCENDING, "encounters": DESCENDING}},
            # A cap only: unstudied_rows checks the rows a batch at a time
            # and stops reading once the card is full.
            {"$limit": DEBT_SCAN_ROWS},
        ]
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
            "generatedAt": _generated_at(),
        }), 200

    except Exception as e:
        logger.error(f"[COMPREHENSION-DEBT] failed for {user_sub}: {e}", exc_info=True)
        return jsonify({"error": "Failed to compute comprehension debt"}), 500
