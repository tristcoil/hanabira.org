"""
Coverage history - comprehension growth over time (BEST_ON_MARKET_INSIGHTS §2).

Streaks measure obedience; coverage measures comprehension, which is the
stated mission. Nothing persisted a coverage number before this module, so the
platform could show "you know 78% of this video" but never "three months ago
you understood 41% of Japanese, today 78%".

**The reference corpus is the platform's own accumulated subtitle corpus** -
`library.video_word_lists`, the per-video frequency lists already cached for
comprehensibility scoring. That is real spoken Japanese, already token-weighted,
and it grows as the library grows. A static JLPT list would have been a worse
reference: it measures exam vocabulary, not what people actually say.

Coverage = (tokens in the corpus whose word the user knows) / (total tokens).
Token-weighted on purpose: knowing する once is worth more than knowing 20 rare
nouns, which is exactly how comprehension actually works.

**What counts as "known" here** - deliberately the same bar as the canonical
`/f-api/v1/known-words` union, so a percentage on this page can never disagree
with the coverage chip in the reader or player:

  - parser word status explicitly set to "known"
  - a words/mining SRS card at stage >= 5, or rated "easy"
  - a quick_vocab card explicitly marked `isKnown`

minus anything the learner explicitly declared "unknown" - a hard override that
beats every positive signal above.

**Flip counts do NOT make a word known.** Flipping a quick_vocab card puts it in
the "warming up" tier (>= SEEN_FLIPS), which is exposure, not knowledge. Those
words never count toward a coverage percentage; they are reported *beside* it as
`seenPct` ("+N% warming up"), the same additive tier the reader and player chips
have always shown, and they stay eligible as close-the-gap candidates - where
being warm makes them the cheapest words to convert. Only an explicit `isKnown`
on the card promotes one to known.

Simplification vs. the full ULP in modules/known_words.py (same precedent as
the knowledge snapshot in modules/login_streak.py): only "known" and "warming
up" are computed - no separate "learning" tier - because this runs over every
user in a cron job and has to stay cheap.
"""

import logging
import math
import os
import re
import time
from datetime import datetime, timedelta, timezone

import requests
from flask import Blueprint, jsonify, g, request
from pymongo import MongoClient, ASCENDING

from auth import token_required
from modules.word_norm import normalize_word

# Same ranges as modules/video_word_lists.py and the client tokenizer: keep a
# token only if it contains kana/kanji, so punctuation, digits and latin drop.
JP_TOKEN_RE = re.compile(r"[ぁ-ゖァ-ヺー々〆㐀-䶿一-鿿]")
# Same shape modules/video_word_lists.py validates ids against.
VIDEO_ID_RE = re.compile(r"^[0-9A-Za-z_-]{11}$")

logger = logging.getLogger(__name__)

coverage_history_bp = Blueprint("coverage_history", __name__)

MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
client = MongoClient(MONGO_URI)

library_db = client["library"]
video_word_lists_collection = library_db["video_word_lists"]
reading_word_lists_collection = library_db["reading_word_lists"]
corpus_cache_collection = library_db["coverage_corpus_cache"]

# Container-to-container URLs, never localhost (CLAUDE.md). Defaults match the
# host/port modules/flashcards.py already uses to reach the static-content
# container; override per environment rather than editing this file.
EXPRESS_SERVICE_URL = os.environ.get("EXPRESS_SERVICE_URL", "http://express-db:8000")
DICTIONARY_SERVICE_URL = os.environ.get(
    "DICTIONARY_SERVICE_URL", "http://dictionary-db:5200"
)

login_db = client["login_db"]
coverage_history_collection = login_db["coverage_history"]
vocabulary_blob_collection = login_db["vocabulary"]

mecab_words_collection = client["mecabWords"]["mecab_words"]
flashcard_db = client["flaskFlashcardDB"]

#: Rebuild the reference corpus at most this often - it changes slowly.
CORPUS_TTL_HOURS = 24
#: Cap the reference vocabulary. Beyond this the tail contributes ~nothing to a
#: token-weighted percentage but costs memory in every comparison.
CORPUS_MAX_WORDS = 30000
#: Status declarations made in bulk rather than proven here. They count toward
#: the PRIVATE known-word set (coverage of "this video" should include words the
#: learner genuinely knows, wherever they learned them) but never toward the
#: PUBLIC level - a 20,000-word Anki import must not be an instant Level 57 on
#: the forum. Owner decision 2026-09-10 (IDENTITY_AND_COVERAGE plan, D-1).
#: Values are the `source` tags modules/word_inventory.py writes; defined
#: once in modules/known_words.py, whose known_tiers computes `proven`.
from modules.known_words import BULK_DECLARATION_SOURCES  # noqa: E402,F401

#: Level curve - MUST stay identical to features/quest/level.ts levelFor():
#:   level = min(LEVEL_CAP, floor(sqrt(words / LEVEL_DIVISOR)))
#: No XP economy: the level IS the proven-word count, so the reward loop can
#: never decouple from real progress.
LEVEL_CAP = 60
LEVEL_DIVISOR = 6
#: Ceiling on a single library-ranking scan, so the endpoint stays predictable
#: as the cached-subtitle corpus grows.
MAX_SCAN_ITEMS = 3000

_INDEXES_READY = False


def _ensure_indexes():
    global _INDEXES_READY
    if _INDEXES_READY:
        return
    try:
        coverage_history_collection.create_index(
            [("userId", ASCENDING), ("date", ASCENDING)], unique=True
        )
        _INDEXES_READY = True
    except Exception as e:
        logger.warning("[COVERAGE-HISTORY] index creation skipped: %s", e)


# --------------------------------------------------------------------------
# reference corpus
# --------------------------------------------------------------------------

def build_reference_corpus(force: bool = False, lang: str = "jp") -> dict:
    """
    {word: token_count} summed across every cached video word list, plus the
    corpus totals. Cached in library.coverage_corpus_cache for CORPUS_TTL_HOURS
    because it walks the whole collection.

    `lang` is accepted for callers' sake; Japanese is the only corpus.
    """
    from modules.video_word_lists import collection_for, normalize_lang

    lang = normalize_lang(lang)
    cache_id = "corpus" if lang == "jp" else f"corpus:{lang}"
    source = video_word_lists_collection if lang == "jp" else collection_for(lang)
    now = datetime.now(timezone.utc)
    if not force:
        cached = corpus_cache_collection.find_one({"_id": cache_id})
        if cached and cached.get("builtAt"):
            built_at = cached["builtAt"]
            if built_at.tzinfo is None:
                built_at = built_at.replace(tzinfo=timezone.utc)
            if now - built_at < timedelta(hours=CORPUS_TTL_HOURS):
                return {
                    "counts": cached.get("counts", {}),
                    "docFreq": cached.get("docFreq", {}),
                    "totalTokens": cached.get("totalTokens", 0),
                    "videoCount": cached.get("videoCount", 0),
                }

    counts: dict[str, int] = {}
    # Document frequency: how many distinct pieces of content contain the word.
    # This is what makes a word worth a flashcard - "appears in 412 other
    # videos" is portfolio value, which raw token count inside one video misses.
    doc_freq: dict[str, int] = {}
    video_count = 0
    for doc in source.find(
        {"lang": lang}, {"words": 1, "_id": 0}
    ):
        video_count += 1
        seen_here = set()
        for pair in doc.get("words", []):
            if not isinstance(pair, (list, tuple)) or len(pair) != 2:
                continue
            word, count = pair
            if not word:
                continue
            key = (normalize_word(word) or word) if lang == "jp" else word
            counts[key] = counts.get(key, 0) + int(count or 0)
            seen_here.add(key)
        for key in seen_here:
            doc_freq[key] = doc_freq.get(key, 0) + 1

    if len(counts) > CORPUS_MAX_WORDS:
        top = sorted(counts.items(), key=lambda kv: kv[1], reverse=True)[:CORPUS_MAX_WORDS]
        counts = dict(top)
        doc_freq = {w: d for w, d in doc_freq.items() if w in counts}

    total_tokens = sum(counts.values())
    try:
        corpus_cache_collection.update_one(
            {"_id": cache_id},
            {"$set": {
                "counts": counts,
                "docFreq": doc_freq,
                "totalTokens": total_tokens,
                "videoCount": video_count,
                "builtAt": now,
            }},
            upsert=True,
        )
    except Exception as e:
        # Mongo caps documents at 16MB; a corpus that big just goes uncached.
        logger.warning("[COVERAGE-HISTORY] corpus cache write skipped: %s", e)

    logger.info(
        "[COVERAGE-HISTORY] corpus (%s) rebuilt: %d words, %d tokens, %d videos",
        lang, len(counts), total_tokens, video_count,
    )
    return {
        "counts": counts,
        "docFreq": doc_freq,
        "totalTokens": total_tokens,
        "videoCount": video_count,
    }


# --------------------------------------------------------------------------
# per-user known set
# --------------------------------------------------------------------------

def level_for(proven_words: int) -> int:
    """The Hanabira level for a proven-word count. Mirrors levelFor() in
    features/quest/level.ts exactly; a test pins the two together."""
    return min(LEVEL_CAP, int(math.sqrt(max(0, proven_words) / LEVEL_DIVISOR)))


def words_to_next_level(proven_words: int):
    """Proven words still needed for the next level, or None at the cap."""
    level = level_for(proven_words)
    if level >= LEVEL_CAP:
        return None
    return max(0, LEVEL_DIVISOR * (level + 1) ** 2 - max(0, proven_words))


def known_word_set(user_id: str) -> set:
    """Normalized set of words this user knows (see module docstring)."""
    return _known_sets(user_id)[0]


def proven_word_set(user_id: str) -> set:
    """The public-level bar: known_word_set minus bulk declarations."""
    return _known_sets(user_id)[1]


def _known_sets(user_id: str) -> tuple:
    """
    (known, proven) Japanese words - known_words.known_tiers, the union
    /f-api/v1/known-words reports, so coverage %, Level, the growth chart and
    the reader chips count the same words. Foreign cards and mined words left in
    a shared database never land here (each deck read is scoped to Japanese).

    `known` is the private bar every coverage number uses. `proven` is the
    same set minus words that were only ever declared in bulk
    (BULK_DECLARATION_SOURCES) - the bar the public level is computed on.
    """
    from modules.known_words import known_tiers

    tiers = known_tiers(user_id, "jp", {
        "status": mecab_words_collection,
        "words": flashcard_db["words"],
        "mining": client["sentenceMining"]["vocabulary"],
        "blob": vocabulary_blob_collection,
    })
    return tiers["known"], tiers["proven"]


def warming_word_set(user_id: str) -> set:
    """
    Words the learner is warming up by flipping in Quick Vocab (>= SEEN_FLIPS),
    excluding anything already known.

    Exposure, not knowledge - so these never count toward a coverage percentage.
    They are reported alongside it as "+N% warming up", the same additive tier
    the reader and player chips have always shown, so every surface tells the
    learner the same story about their flips.
    """
    try:
        from modules.known_words import SEEN_FLIPS
    except Exception:
        SEEN_FLIPS = 2

    blob = vocabulary_blob_collection.find_one(
        {"userId": user_id, "lang": {"$exists": False}}, {"vocabularyData": 1}
    )
    warming = set()
    for word, card in ((blob or {}).get("vocabularyData") or {}).items():
        if not word or not isinstance(card, dict):
            continue
        flips = card.get("flipCount")
        if isinstance(flips, (int, float)) and flips >= SEEN_FLIPS:
            warming.add(normalize_word(word) or word)
    return warming


def compute_coverage_pct(user_id: str, corpus: dict) -> tuple:
    """(rounded percent, known-word count, proven-word count) against the
    reference corpus. The percent uses the private bar; the level uses proven."""
    counts = corpus.get("counts") or {}
    total = corpus.get("totalTokens") or 0
    if not total:
        return None, 0, 0
    known, proven = _known_sets(user_id)
    covered = sum(count for word, count in counts.items() if word in known)
    return round(covered * 100.0 / total, 1), len(known), len(proven)


# --------------------------------------------------------------------------
# snapshot job
# --------------------------------------------------------------------------

def write_snapshot(user_id: str, corpus: dict, date_str: str = None) -> float:
    """Idempotent per (user, day). Returns the coverage percent written."""
    _ensure_indexes()
    date_str = date_str or datetime.utcnow().strftime("%Y-%m-%d")
    pct, known_count, proven_count = compute_coverage_pct(user_id, corpus)
    if pct is None:
        return None
    level = level_for(proven_count)
    # The ratchet lives in the database, not in whichever client happened to
    # observe the increase. Every row carries the TRUE running peak (seeded
    # from the user's prior rows), so any reader can take the newest row's
    # peakLevel at face value; $max keeps a same-day re-run from lowering it.
    prior = coverage_history_collection.find_one(
        {"userId": user_id, "peakLevel": {"$exists": True}},
        {"_id": 0, "peakLevel": 1},
        sort=[("peakLevel", -1)],
    ) or {}
    peak = max(level, int(prior.get("peakLevel") or 0))
    coverage_history_collection.update_one(
        {"userId": user_id, "date": date_str},
        {
            "$set": {
                "userId": user_id,
                "date": date_str,
                "pct": pct,
                "knownWords": known_count,
                "provenWords": proven_count,
                "level": level,
                "corpusTokens": corpus.get("totalTokens", 0),
                "writtenAt": datetime.now(timezone.utc),
            },
            "$max": {"peakLevel": peak},
        },
        upsert=True,
    )
    return pct


def run_coverage_snapshot_job(dry_run: bool = False) -> dict:
    """Snapshot every user who has logged in during the last 60 days."""
    # Keep the graded-reading word lists warm so /comprehensible can rank prose
    # alongside video. Cheap after the first run - only new stories tokenize.
    readings_cached = 0
    video_lists = {}
    if not dry_run:
        try:
            readings_cached = build_reading_word_lists()
        except Exception as e:
            logger.warning("[COVERAGE-HISTORY] reading word lists skipped: %s", e)
        # Same for video: every cached subtitle should have a word list, or it
        # is invisible to the ranking *and* missing from the reference corpus
        # this job snapshots against.
        try:
            from modules.video_word_lists import backfill_word_lists

            video_lists = backfill_word_lists()
        except Exception as e:
            logger.warning("[COVERAGE-HISTORY] video word lists skipped: %s", e)

    corpus = build_reference_corpus()
    if not corpus.get("totalTokens"):
        logger.warning("[COVERAGE-HISTORY] empty corpus - nothing to snapshot")
        return {"users": 0, "written": 0, "corpusTokens": 0}

    cutoff = (datetime.utcnow() - timedelta(days=60)).strftime("%Y-%m-%d")
    user_ids = login_db["logins"].distinct("userId", {"date": {"$gte": cutoff}})

    written = 0
    for user_id in user_ids:
        try:
            if dry_run:
                written += 1
                continue
            if write_snapshot(user_id, corpus) is not None:
                written += 1
        except Exception as e:
            logger.warning("[COVERAGE-HISTORY] snapshot failed for %s: %s", user_id, e)

    stats = {
        "users": len(user_ids),
        "written": written,
        "readingsCached": readings_cached,
        "videoLists": video_lists,
        "corpusTokens": corpus.get("totalTokens", 0),
        "corpusWords": len(corpus.get("counts") or {}),
    }
    logger.info("[COVERAGE-HISTORY] snapshot job %s", stats)
    return stats


def latest_and_delta(user_id: str, days: int = 7):
    """
    (latest pct, delta over `days`) for the weekly email. Returns (None, None)
    when there is no snapshot yet, and (pct, None) when there is only one.
    """
    rows = list(
        coverage_history_collection.find(
            {"userId": user_id}, {"_id": 0, "date": 1, "pct": 1}
        ).sort("date", -1).limit(days + 14)
    )
    if not rows:
        return None, None
    latest = rows[0]
    cutoff = (datetime.utcnow().date() - timedelta(days=days)).strftime("%Y-%m-%d")
    earlier = next((r for r in rows if r["date"] <= cutoff), None)
    if not earlier:
        return latest["pct"], None
    return latest["pct"], round(latest["pct"] - earlier["pct"], 1)


# --------------------------------------------------------------------------
# routes
# --------------------------------------------------------------------------

# --------------------------------------------------------------------------
# public aggregate - the proof-of-value sentence (IDENTITY_AND_COVERAGE plan E2)
#
# "Learners who stayed 90 days understand a median of +22 points more real
# Japanese than when they started (n=143)." A claim no competitor can make,
# and one that is only worth making if it cannot be cherry-picked:
#   - aggregate only; no per-user value ever leaves this route
#   - a minimum cohort, below which the route says nothing at all
#   - recomputed from snapshots, never a stored number
#   - a learner counts only with a real span between first and last snapshot
# --------------------------------------------------------------------------

AGGREGATE_WINDOW_DAYS = 90
#: A learner's first and last snapshot must be at least this far apart to be
#: a 90-day story rather than a two-day one.
AGGREGATE_MIN_SPAN_DAYS = 60
#: Below this many qualifying learners the sentence is not statistics.
AGGREGATE_MIN_COHORT = int(os.environ.get("COVERAGE_AGGREGATE_MIN_COHORT", "20"))
AGGREGATE_TTL_SEC = 3600

_aggregate_cache = {"value": None, "expires_at": 0.0}


def _median(values):
    values = sorted(values)
    n = len(values)
    if n == 0:
        return None
    mid = n // 2
    return values[mid] if n % 2 else (values[mid - 1] + values[mid]) / 2.0


def compute_growth_aggregate():
    """{medianDelta, cohort, windowDays} or None when the cohort is too small."""
    start = (datetime.utcnow() - timedelta(days=AGGREGATE_WINDOW_DAYS)).strftime("%Y-%m-%d")
    rows = coverage_history_collection.aggregate([
        {"$match": {"date": {"$gte": start}}},
        {"$sort": {"userId": 1, "date": 1}},
        {"$group": {
            "_id": "$userId",
            "firstDate": {"$first": "$date"}, "firstPct": {"$first": "$pct"},
            "lastDate": {"$last": "$date"}, "lastPct": {"$last": "$pct"},
        }},
    ])
    deltas = []
    for r in rows:
        try:
            span = (
                datetime.strptime(r["lastDate"], "%Y-%m-%d")
                - datetime.strptime(r["firstDate"], "%Y-%m-%d")
            ).days
            delta = float(r["lastPct"]) - float(r["firstPct"])
        except (KeyError, ValueError, TypeError):
            continue  # one malformed row must not take the public route down
        if span < AGGREGATE_MIN_SPAN_DAYS:
            continue
        deltas.append(delta)
    if len(deltas) < AGGREGATE_MIN_COHORT:
        return None
    return {
        "medianDelta": round(_median(deltas), 1),
        "cohort": len(deltas),
        "windowDays": AGGREGATE_WINDOW_DAYS,
    }


@coverage_history_bp.route("/f-api/v1/coverage-history/aggregate", methods=["GET"])
def get_growth_aggregate():
    """Public. The median 90-day comprehension gain across learners, or
    {available: false} while the cohort is too small to be honest."""
    now = time.time()
    if now < _aggregate_cache["expires_at"]:
        value = _aggregate_cache["value"]
    else:
        try:
            value = compute_growth_aggregate()
        except Exception as e:
            logger.warning("[COVERAGE-HISTORY] aggregate failed: %s", e)
            value = None
        _aggregate_cache["value"] = value
        _aggregate_cache["expires_at"] = now + AGGREGATE_TTL_SEC
    if value is None:
        return jsonify({"available": False}), 200
    return jsonify({"available": True, **value}), 200


@coverage_history_bp.route("/f-api/v1/coverage-history", methods=["GET"])
@token_required
def get_coverage_history():
    """The user's coverage snapshots, ascending by date, for the growth chart."""
    user_sub = g.get("user", {}).get("sub")
    if not user_sub:
        return jsonify({"error": "Invalid token payload"}), 400

    try:
        days = int(request.args.get("days", 180))
    except (TypeError, ValueError):
        days = 180
    days = max(1, min(days, 730))

    start = (datetime.utcnow() - timedelta(days=days)).strftime("%Y-%m-%d")
    try:
        rows = list(
            coverage_history_collection.find(
                {"userId": user_sub, "date": {"$gte": start}},
                {"_id": 0, "date": 1, "pct": 1, "knownWords": 1, "level": 1},
            ).sort("date", 1)
        )
        latest, delta = latest_and_delta(user_sub, days=7)
        # Level fields come from the newest snapshot regardless of the window.
        # Its peakLevel is the running per-user max (write_snapshot seeds it
        # from prior rows), so one read is enough.
        newest = coverage_history_collection.find_one(
            {"userId": user_sub},
            {"_id": 0, "level": 1, "peakLevel": 1, "provenWords": 1, "knownWords": 1},
            sort=[("date", -1)],
        ) or {}
        proven = newest.get("provenWords")
        return jsonify({
            "snapshots": rows,
            "latest": latest,
            "delta7d": delta,
            "total": len(rows),
            "level": newest.get("level"),
            "peakLevel": newest.get("peakLevel", newest.get("level")),
            "knownWords": newest.get("knownWords"),
            "provenWords": proven,
            "toNextLevel": words_to_next_level(proven) if proven is not None else None,
        }), 200
    except Exception as e:
        logger.error("[COVERAGE-HISTORY] fetch failed: %s", e)
        return jsonify({"error": "Failed to fetch coverage history"}), 500


def _tokenize(text: str):
    """Dictionary-form tokens via d-api MeCab. Returns [] on any failure."""
    try:
        resp = requests.post(
            f"{DICTIONARY_SERVICE_URL}/d-api/v1/parse",
            json={"text": text[:20000]},
            timeout=20,
        )
        if resp.status_code != 200:
            return []
        data = resp.json()
        return data if isinstance(data, list) else data.get("words", [])
    except Exception as e:
        logger.warning("[COVERAGE-HISTORY] tokenizer unreachable: %s", e)
        return []


def build_reading_word_lists(force: bool = False) -> int:
    """
    Tokenize every graded reading once and cache its word list, mirroring
    library.video_word_lists. Readings were only ever tokenized client-side,
    per story, which cannot support library-wide ranking.

    Returns the number of readings cached. Safe to call repeatedly; only
    uncached (or forced) stories cost a tokenizer round trip.
    """
    try:
        resp = requests.get(f"{EXPRESS_SERVICE_URL}/e-api/v1/readings", timeout=20)
        if resp.status_code != 200:
            logger.warning("[COVERAGE-HISTORY] readings list HTTP %s", resp.status_code)
            return 0
        listing = resp.json()
    except Exception as e:
        logger.warning("[COVERAGE-HISTORY] readings list unreachable: %s", e)
        return 0

    stories = listing if isinstance(listing, list) else listing.get("readings", [])
    cached = 0
    for entry in stories:
        key = (entry or {}).get("key") if isinstance(entry, dict) else entry
        if not key:
            continue
        if not force and reading_word_lists_collection.find_one({"key": key}, {"_id": 1}):
            cached += 1
            continue
        try:
            r = requests.get(
                f"{EXPRESS_SERVICE_URL}/e-api/v1/reading",
                params={"key": key},
                timeout=20,
            )
            if r.status_code != 200:
                continue
            story = r.json()
        except Exception:
            continue

        paragraphs = story.get("japaneseText") or []
        text = "\n".join(p for p in paragraphs if isinstance(p, str))
        if not text.strip():
            continue

        tokens = [t for t in _tokenize(text) if t and JP_TOKEN_RE.search(str(t))]
        if not tokens:
            continue
        counts = {}
        for raw in tokens:
            w = normalize_word(str(raw)) or str(raw)
            counts[w] = counts.get(w, 0) + 1

        reading_word_lists_collection.update_one(
            {"key": key},
            {"$set": {
                "key": key,
                "title": story.get("title") or key,
                "pTag": story.get("p_tag"),
                "words": sorted(counts.items(), key=lambda kv: kv[1], reverse=True)[:500],
                "totalTokens": sum(counts.values()),
                "generatedAt": datetime.now(timezone.utc),
            }},
            upsert=True,
        )
        cached += 1

    logger.info("[COVERAGE-HISTORY] reading word lists cached: %d", cached)
    return cached


@coverage_history_bp.route(
    "/f-api/v1/comprehensible-content", methods=["GET", "POST"]
)
@token_required
def comprehensible_content():
    """
    The whole library, ranked by what this user can actually understand.

    This is the query jpdb answers for text only and nobody answers across
    formats. Scoring every cached word list server-side in one pass replaces
    the client scoring videos two at a time, so a library-wide ranking becomes
    a single request instead of hundreds.

    Ranked by distance from the user's personal comprehensibility band: the
    best next thing to watch is the hardest thing you can still follow, not the
    easiest thing available.

    Query: ?ideal=93&limit=40&min=50&kinds=reading|video

    POST with {"ids": [...]} additionally scopes the video scan to those
    YouTube ids. The caller can only render a video it can name - the static
    catalogue plus the user's own uploads - and the collection is global, so an
    unscoped scan spent its `limit` on rows the page then dropped and came back
    with a near-empty page while reporting a full result.
    """
    user_sub = g.get("user", {}).get("sub")
    if not user_sub:
        return jsonify({"error": "Invalid token payload"}), 400

    def _int_arg(name, default, lo, hi):
        try:
            return max(lo, min(hi, int(request.args.get(name, default))))
        except (TypeError, ValueError):
            return default

    ideal = _int_arg("ideal", 93, 50, 100)
    limit = _int_arg("limit", 40, 1, 200)
    floor = _int_arg("min", 40, 0, 100)
    # ?kinds=reading: graded readings only, every scored one, no floor.
    # ?kinds=video: videos only, so graded readings never crowd a page of
    # requested video ids out of `limit`. Absent: both, as before.
    kinds = request.args.get("kinds")
    want_video = kinds != "reading"
    want_reading = kinds != "video"
    if kinds == "reading":
        floor = 0
    from modules.video_word_lists import normalize_lang

    lang = normalize_lang(request.args.get("lang"))

    video_filter = {"lang": lang}
    if request.method == "POST":
        raw_ids = (request.get_json(silent=True) or {}).get("ids")
        if isinstance(raw_ids, list):
            ids = [
                i for i in raw_ids
                if isinstance(i, str) and VIDEO_ID_RE.match(i)
            ][:MAX_SCAN_ITEMS]
            # An empty list means the caller sent nothing usable, not that it
            # wants zero videos - fall back to the unscoped scan.
            if ids:
                video_filter["videoId"] = {"$in": ids}

    try:
        known = known_word_set(user_sub)
    except Exception as e:
        logger.error("[COVERAGE-HISTORY] known set failed: %s", e)
        return jsonify({"error": "Could not read your vocabulary"}), 500
    is_known = known.__contains__
    key_of = lambda word: normalize_word(word) or word  # noqa: E731

    # Additive exposure tier - never counted into pct, always reported beside
    # it. Computed before the empty-known-set exit on purpose: a learner who
    # has mined hundreds of words but marked none of them known is the single
    # most likely reason this page comes back empty, and it can only say so if
    # it knows the number.
    try:
        warming = warming_word_set(user_sub) - known
    except Exception:
        warming = set()

    try:
        from modules.video_word_lists import measurement_backlog

        backlog = measurement_backlog(lang)
    except Exception:
        backlog = {}

    if not known:
        return jsonify({
            "items": [],
            "ideal": ideal,
            "scanned": 0,
            "knownWords": 0,
            "diagnostics": {
                "reason": "no_known_words",
                "warmingWords": len(warming),
                "floor": floor,
                **backlog,
            },
        }), 200

    def score(doc, kind, id_field, extra=None):
        """Coverage of one cached word list against the user's known set."""
        total = doc.get("totalTokens") or 0
        if total <= 0:
            return None
        covered = 0
        warming_tokens = 0
        unknown = 0
        for pair in doc.get("words", []):
            if not isinstance(pair, (list, tuple)) or len(pair) != 2:
                continue
            word, count = pair
            key = key_of(word)
            if is_known(key):
                covered += int(count or 0)
            else:
                if key in warming:
                    warming_tokens += int(count or 0)
                unknown += 1
        pct = round(covered * 100.0 / total, 1)
        item = {
            "type": kind,
            "id": doc.get(id_field),
            "pct": pct,
            "seenPct": round(warming_tokens * 100.0 / total, 1),
            "newWords": unknown,
            # Distance from the sweet spot; content slightly too hard is
            # preferable to content far too easy, so overshoot is penalised
            # more gently than undershoot.
            "_d": (ideal - pct) if pct <= ideal else (pct - ideal) * 1.6,
        }
        if extra:
            item.update(extra)
        return item

    scored = []
    counts = {"video": 0, "reading": 0}
    scanned = 0
    video_collection = video_word_lists_collection
    try:
        for doc in video_collection.find(
            video_filter,
            {"videoId": 1, "words": 1, "totalTokens": 1, "_id": 0},
        ).limit(MAX_SCAN_ITEMS) if want_video else ():
            scanned += 1
            item = score(doc, "video", "videoId")
            if item:
                scored.append(item)
                counts["video"] += 1

        # Graded readings rank alongside video - the cross-format ranking is
        # the part no competitor can follow, because none of them hold video
        # and prose against one vocabulary profile.
        # Graded readings have Japanese word lists only (for now).
        for doc in ([] if not want_reading else reading_word_lists_collection.find(
            {}, {"key": 1, "title": 1, "pTag": 1, "words": 1, "totalTokens": 1, "_id": 0}
        ).limit(MAX_SCAN_ITEMS)):
            scanned += 1
            item = score(
                doc, "reading", "key",
                {"title": doc.get("title"), "level": doc.get("pTag")},
            )
            if item:
                scored.append(item)
                counts["reading"] += 1
    except Exception as e:
        logger.error("[COVERAGE-HISTORY] library scan failed: %s", e)
        return jsonify({"error": "Could not rank the library"}), 500

    scored.sort(key=lambda i: i["_d"])
    above = [i for i in scored if i["pct"] >= floor]

    # An empty page reads as a broken feature, so the floor is a preference,
    # not a wall: when nothing clears it, hand back the closest matches anyway
    # and say so. The learner can then see how far off they are instead of
    # being told nothing, which is the whole difference between "keep going"
    # and "this is broken".
    items = above if above else scored
    for i in items:
        i.pop("_d", None)

    return jsonify({
        "items": items if kinds == "reading" else items[:limit],
        "ideal": ideal,
        "scanned": scanned,
        "knownWords": len(known),
        "diagnostics": {
            "reason": (
                "ok" if above
                else "all_below_floor" if scored
                else "nothing_measured"
            ),
            "warmingWords": len(warming),
            "floor": floor,
            # True only when there is something to show *and* it is all below
            # the floor - not when there was nothing to score in the first place.
            "belowFloor": bool(scored) and not above,
            "scored": len(scored),
            "videosScored": counts["video"],
            "readingsScored": counts["reading"],
            "bestPct": max((i["pct"] for i in scored), default=None),
            **backlog,
        },
    }), 200


# --------------------------------------------------------------------------
# corpus frequency - head-start seeding + calibration (§7)
# --------------------------------------------------------------------------

#: Ceiling on a frequency-based bulk mark. Beyond this the tail is noise even
#: for a very advanced learner, and the word-inventory endpoint has its own cap.
FREQUENCY_TOP_N_MAX = 8000

#: Sampling floor: everyone who reaches this feature knows the top ~30 tokens
#: (particles, copula), so quizzing them wastes taps and flattens the fit.
CALIBRATION_MIN_RANK = 30
CALIBRATION_MAX_RANK = 12000

# Grammatical glue and single kana make useless quiz/preview items - the
# learner "knows" them trivially. They still count in coverage denominators
# and still get MARKED by a top-N commit; they are only skipped for display.
_DISPLAY_SKIP = {
    "は", "が", "を", "に", "で", "と", "も", "の", "か", "ね", "よ", "や", "へ",
    "から", "まで", "より", "など", "です", "ます", "だ", "た", "て", "ない",
    "ある", "いる", "する", "なる", "くる", "いく", "この", "その", "あの",
    "こと", "もの", "それ", "これ", "あれ", "そう", "よう",
}

_ranked_memo = {"builtAt": None, "ranked": []}


def _ranked_corpus():
    """Corpus words sorted by token count desc, memoized per corpus build."""
    corpus = build_reference_corpus()
    counts = corpus.get("counts") or {}
    if not counts:
        return [], 0
    built_at = None
    cached = corpus_cache_collection.find_one({"_id": "corpus"}, {"builtAt": 1})
    if cached:
        built_at = cached.get("builtAt")
    if _ranked_memo["builtAt"] != built_at or not _ranked_memo["ranked"]:
        _ranked_memo["ranked"] = sorted(
            counts.items(), key=lambda kv: kv[1], reverse=True
        )
        _ranked_memo["builtAt"] = built_at
    return _ranked_memo["ranked"], corpus.get("totalTokens") or 0


def _displayable(word):
    return (
        word not in _DISPLAY_SKIP
        and JP_TOKEN_RE.search(word)
        and not (len(word) == 1 and not re.search(r"[一-鿿㐀-䶿]", word))
    )


@coverage_history_bp.route("/f-api/v1/corpus-frequency/preview", methods=["GET"])
def corpus_frequency_preview():
    """
    What marking the top-N corpus words as known would buy: the predicted
    library coverage (corpus self-coverage of those N words) plus a sample of
    words around the boundary so the learner can calibrate the slider by eye.
    Unauthenticated - global corpus statistics, like /corpus-reach.
    """
    try:
        top_n = max(0, min(FREQUENCY_TOP_N_MAX, int(request.args.get("topN", 2000))))
    except (TypeError, ValueError):
        top_n = 2000

    ranked, total_tokens = _ranked_corpus()
    if not ranked or not total_tokens:
        return jsonify({"ready": False, "reason": "corpus_empty"}), 200

    covered = sum(count for _, count in ranked[:top_n])
    boundary = [
        w for w, _ in ranked[max(0, top_n - 40): top_n + 40] if _displayable(w)
    ][:8]

    return jsonify({
        "ready": True,
        "topN": top_n,
        "predictedPct": round(covered * 100.0 / total_tokens, 1),
        "boundarySample": boundary,
        "availableWords": len(ranked),
    }), 200


@coverage_history_bp.route("/f-api/v1/corpus-frequency/words", methods=["GET"])
def corpus_frequency_words():
    """The top-N corpus words themselves - the commit list for a frequency
    seed. The client sends these to /word-inventory/status with a batchId."""
    try:
        top_n = max(0, min(FREQUENCY_TOP_N_MAX, int(request.args.get("topN", 2000))))
    except (TypeError, ValueError):
        top_n = 2000

    ranked, _ = _ranked_corpus()
    if not ranked:
        return jsonify({"ready": False, "words": []}), 200
    return jsonify({"ready": True, "words": [w for w, _ in ranked[:top_n]]}), 200


@coverage_history_bp.route("/f-api/v1/corpus-frequency/calibration-sample", methods=["GET"])
def corpus_calibration_sample():
    """
    Words sampled across log-spaced frequency-rank bands for the vocabulary
    calibration quiz. Each item carries its rank so the client can fit
    p(known) over log-rank and derive a personal top-N.
    """
    import math
    import random

    try:
        bands = max(3, min(10, int(request.args.get("bands", 7))))
        per_band = max(2, min(8, int(request.args.get("perBand", 5))))
    except (TypeError, ValueError):
        bands, per_band = 7, 5

    ranked, _ = _ranked_corpus()
    if len(ranked) < CALIBRATION_MIN_RANK * 2:
        return jsonify({"ready": False, "sample": []}), 200

    max_rank = min(CALIBRATION_MAX_RANK, len(ranked))
    lo, hi = math.log(CALIBRATION_MIN_RANK), math.log(max_rank)
    sample = []
    for i in range(bands):
        center = int(round(math.exp(lo + (hi - lo) * i / (bands - 1))))
        # Window around the band center, display-filtered.
        window = [
            (w, rank + 1)
            for rank, (w, _) in enumerate(
                ranked[max(0, center - 25): center + 25],
                start=max(0, center - 25),
            )
            if _displayable(w)
        ]
        if not window:
            continue
        for w, rank in random.sample(window, min(per_band, len(window))):
            sample.append({"word": w, "rank": rank})

    return jsonify({"ready": True, "sample": sample, "maxRank": max_rank}), 200


@coverage_history_bp.route("/f-api/v1/corpus-reach", methods=["POST"])
def corpus_reach():
    """
    Portfolio value for a batch of candidate words: how much of the whole
    library each one unlocks, not just the item in front of you.

    Body: {"words": ["猫", "犬", ...], "lang"?: "jp"}  (cap 200)
    Returns per word: {"docs": <how many library items contain it>,
                       "tokens": <total occurrences corpus-wide>}

    Unauthenticated on purpose - this is corpus statistics, not user data, and
    the gap planner needs it before a visitor has committed to anything.
    """
    from modules.video_word_lists import normalize_lang

    body = request.get_json(silent=True) or {}
    words = body.get("words")
    if not isinstance(words, list) or not words:
        return jsonify({"error": "words must be a non-empty array"}), 400
    lang = normalize_lang(body.get("lang"))

    try:
        corpus = build_reference_corpus(lang=lang)
    except Exception as e:
        logger.error("[COVERAGE-HISTORY] corpus unavailable: %s", e)
        return jsonify({"error": "Corpus unavailable"}), 503

    counts = corpus.get("counts") or {}
    doc_freq = corpus.get("docFreq") or {}
    total_docs = corpus.get("videoCount") or 0

    reach = {}
    for raw in words[:200]:
        if not isinstance(raw, str) or not raw:
            continue
        key = (normalize_word(raw) or raw) if lang == "jp" else raw
        reach[raw] = {
            "docs": int(doc_freq.get(key, 0)),
            "tokens": int(counts.get(key, 0)),
        }

    return jsonify({"reach": reach, "corpusDocs": total_docs}), 200


@coverage_history_bp.route("/f-api/v1/coverage-history/refresh", methods=["POST"])
@token_required
def refresh_my_coverage():
    """
    Snapshot the caller now instead of waiting for the nightly job - used by
    the dashboard so a brand-new user sees a first data point immediately.
    """
    user_sub = g.get("user", {}).get("sub")
    if not user_sub:
        return jsonify({"error": "Invalid token payload"}), 400
    try:
        pct = write_snapshot(user_sub, build_reference_corpus())
        if pct is None:
            return jsonify({"error": "Reference corpus is empty"}), 503
        return jsonify({"pct": pct}), 200
    except Exception as e:
        logger.error("[COVERAGE-HISTORY] refresh failed: %s", e)
        return jsonify({"error": "Failed to refresh coverage"}), 500
