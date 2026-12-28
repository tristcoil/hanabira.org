"""
Media difficulty - how much vocabulary a piece of content asks for, before
anyone has an account (docs/WATCH_READINESS.md).

Personal coverage ("you know 84% of this") needs a vocabulary profile. This is
the other half: a property of the content alone, in the unit a learner can act
on - "the ~3,400 most common words cover 95% of this". It answers the same
question as Kimchi Reader's complexity score (the 95th percentile frequency
rank of a title's distinct words), but token-weighted: a rare word said once
costs far less comprehension than a common one said forty times, and the
coverage research the 95% / 98% thresholds come from is token-based.

Frequency ranks come from the platform's own spoken corpus -
coverage_history.build_reference_corpus over every cached video word list - so
they are keyed by exactly the lemmas our tokenizers emit. A third-party list
would rank surface forms (wordfreq splits 食べた into 食べ + た) and misplace
every verb.

A word the corpus has never seen is usually a name or a one-off, and the
coverage research counts proper nouns as known. So up to NAMES_ALLOWANCE of a
title's tokens may be unranked for free. Past that, unranked tokens are real
vocabulary our spoken corpus does not reach (literature, jargon) and count as
out of reach - otherwise out-of-domain content would read as deceptively easy.
The whole unranked share is reported as `rarePct`.

Nothing here reads or stores text: callers send word counts.
"""

import logging
import re
import time

from flask import Blueprint, jsonify, request

from modules import coverage_history
from modules import video_word_lists
from modules.word_norm import normalize_word

logger = logging.getLogger(__name__)

media_difficulty_bp = Blueprint("media_difficulty", __name__)

#: Coverage levels reported, in percent of ranked tokens.
THRESHOLDS = (90, 95, 98)
#: Vocabulary sizes the coverage curve is sampled at ("know the top 2,000: 88%").
CURVE_POINTS = (1000, 2000, 3000, 5000, 8000, 12000)
#: Bands by the words needed for 95%. First estimates - recalibrate them
#: against the spread of the production library once it has been measured.
BANDS = (
    (1500, "beginner"),
    (3000, "elementary"),
    (6000, "intermediate"),
    (10000, "upper_intermediate"),
)
ADVANCED = "advanced"
#: Share of a title's tokens that may be words the corpus never saw (cast and
#: place names, one-offs) without counting against it.
NAMES_ALLOWANCE = 0.05
#: Below this many measured videos the ranks are too noisy to publish.
MIN_CORPUS_DOCS = 25
#: An item with fewer ranked tokens than this is too short to say anything about.
MIN_RANKED_TOKENS = 30
#: Ceiling on the rows one request may send - a long film has ~3,000 distinct words.
MAX_WORD_ROWS = 20000
MAX_LIBRARY_ITEMS = 3000
#: Ranks follow the corpus, which is itself rebuilt daily.
RANKS_TTL_SECONDS = 3600
#: The library answer is public and the same for everyone - keep it briefly.
LIBRARY_TTL_SECONDS = 600
LIBRARY_MEMO_MAX = 32

VIDEO_ID_RE = re.compile(r"^[0-9A-Za-z_-]{11}$")

_ranks_memo = {}
_library_memo = {}


# Community Edition is Japanese-only; a missing lang means Japanese.
_JAPANESE = (None, "", "jp", "ja")


def reference_ranks(lang="jp"):
    """({word: rank}, measured video count) for this language's corpus.

    Rank 1 is the most frequent word. Memoized for RANKS_TTL_SECONDS because
    sorting 30,000 words on every request would be the expensive part of an
    otherwise cheap endpoint.
    """
    lang = video_word_lists.normalize_lang(lang)
    now = time.monotonic()
    hit = _ranks_memo.get(lang)
    if hit and now - hit[0] < RANKS_TTL_SECONDS:
        return hit[1], hit[2]
    corpus = coverage_history.build_reference_corpus(lang=lang)
    counts = corpus.get("counts") or {}
    ordered = sorted(counts.items(), key=lambda kv: kv[1], reverse=True)
    ranks = {word: i + 1 for i, (word, _) in enumerate(ordered)}
    docs = int(corpus.get("videoCount") or 0)
    _ranks_memo[lang] = (now, ranks, docs)
    return ranks, docs


def band_for(words_for_95):
    """The level label for a "words needed for 95%" figure."""
    if words_for_95 is None:
        return ADVANCED
    for limit, name in BANDS:
        if words_for_95 <= limit:
            return name
    return ADVANCED


def difficulty_profile(words, ranks, lang="jp"):
    """
    Difficulty of one [word, count] list against the corpus ranks.

    wordsFor["95"] is the smallest vocabulary - taken in frequency order - that
    covers 95% of the content, names excused; None when no vocabulary the
    corpus can rank gets there (too much of it is beyond the corpus).
    """
    japanese = video_word_lists.normalize_lang(lang) == "jp"
    by_rank = {}
    ranked_total = 0
    rare = 0
    for pair in words or []:
        if not isinstance(pair, (list, tuple)) or len(pair) != 2:
            continue
        word, count = pair
        if not isinstance(word, str) or not word:
            continue
        try:
            count = int(count)
        except (TypeError, ValueError):
            continue
        if count <= 0:
            continue
        key = (normalize_word(word) or word) if japanese else word
        rank = ranks.get(key)
        if rank is None:
            rare += count
            continue
        by_rank[rank] = by_rank.get(rank, 0) + count
        ranked_total += count

    if ranked_total < MIN_RANKED_TOKENS:
        return {"ready": False, "reason": "too_short"}

    total = ranked_total + rare
    # Names are free up to the allowance; unranked tokens past it stay in the
    # denominator and can never be covered.
    denominator = total - min(rare, total * NAMES_ALLOWANCE)

    words_for = {str(t): None for t in THRESHOLDS}
    pending_thresholds = list(THRESHOLDS)
    pending_points = list(CURVE_POINTS)
    curve = []
    covered = 0
    for rank in sorted(by_rank):
        # Knowing the top N words covers every rank <= N, so a curve point
        # below this rank is worth exactly what has been covered so far.
        while pending_points and pending_points[0] < rank:
            curve.append({
                "words": pending_points.pop(0),
                "pct": round(covered * 100.0 / denominator, 1),
            })
        covered += by_rank[rank]
        pct = covered * 100.0 / denominator
        while pending_thresholds and pct >= pending_thresholds[0]:
            words_for[str(pending_thresholds.pop(0))] = rank
    final = round(covered * 100.0 / denominator, 1)
    for point in pending_points:
        curve.append({"words": point, "pct": final})

    return {
        "ready": True,
        "wordsFor": words_for,
        "band": band_for(words_for["95"]),
        "rarePct": round(rare * 100.0 / total, 1),
        "curve": curve,
        "rankedTokens": ranked_total,
    }


@media_difficulty_bp.route("/f-api/v1/difficulty-profile", methods=["POST"])
def difficulty_profile_route():
    """
    Account-free difficulty for one word list.

    Body: {"lang": "jp", "words": [[word, count], ...]}

    Unauthenticated on purpose, like /corpus-reach: word counts in, corpus
    statistics out. The season checker and the extension call it for content
    the server never sees as text.
    """
    data = request.get_json(silent=True) or {}
    words = data.get("words")
    if not isinstance(words, list) or not words:
        return jsonify({"error": "words must be a non-empty array"}), 400
    if data.get("lang") not in _JAPANESE:
        return jsonify({"error": "lang must be jp"}), 400
    lang = video_word_lists.normalize_lang(data.get("lang"))

    try:
        ranks, docs = reference_ranks(lang)
    except Exception as e:
        logger.error("[MEDIA-DIFFICULTY] corpus unavailable: %s", e)
        return jsonify({"error": "Corpus unavailable"}), 503
    if docs < MIN_CORPUS_DOCS:
        return jsonify({"ready": False, "reason": "corpus_small", "corpusDocs": docs}), 200

    profile = difficulty_profile(words[:MAX_WORD_ROWS], ranks, lang)
    profile["corpusDocs"] = docs
    return jsonify(profile), 200


def _library_item(words, ranks, lang, base):
    profile = difficulty_profile(words, ranks, lang)
    if not profile.get("ready"):
        return None
    return {
        **base,
        "wordsFor95": profile["wordsFor"]["95"],
        "band": profile["band"],
        "rarePct": profile["rarePct"],
    }


@media_difficulty_bp.route("/f-api/v1/library-difficulty", methods=["GET", "POST"])
def library_difficulty():
    """
    Every measured library item with its difficulty, easiest first - the view
    of /comprehensible that works without an account.

    POST {"ids": [...]} scopes the video scan to the YouTube ids the caller can
    name, for the same reason /comprehensible-content does: the collection is
    global, and a row the page cannot title is a row it drops.
    """
    if request.args.get("lang") not in _JAPANESE:
        return jsonify({"error": "lang must be jp"}), 400
    lang = video_word_lists.normalize_lang(request.args.get("lang"))
    ids = None
    if request.method == "POST":
        raw = (request.get_json(silent=True) or {}).get("ids")
        if isinstance(raw, list):
            ids = sorted({i for i in raw if isinstance(i, str) and VIDEO_ID_RE.match(i)})
            ids = ids[:MAX_LIBRARY_ITEMS] or None

    memo_key = (lang, tuple(ids) if ids else None)
    now = time.monotonic()
    hit = _library_memo.get(memo_key)
    if hit and now - hit[0] < LIBRARY_TTL_SECONDS:
        return jsonify(hit[1]), 200

    try:
        ranks, docs = reference_ranks(lang)
    except Exception as e:
        logger.error("[MEDIA-DIFFICULTY] corpus unavailable: %s", e)
        return jsonify({"error": "Corpus unavailable"}), 503

    if docs < MIN_CORPUS_DOCS:
        result = {"ready": False, "reason": "corpus_small", "items": [], "corpusDocs": docs}
    else:
        items = []
        video_filter = {"lang": lang}
        if ids:
            video_filter["videoId"] = {"$in": ids}
        try:
            for doc in video_word_lists.collection_for(lang).find(
                video_filter, {"videoId": 1, "words": 1, "_id": 0}
            ).limit(MAX_LIBRARY_ITEMS):
                item = _library_item(
                    doc.get("words"), ranks, lang, {"type": "video", "id": doc.get("videoId")}
                )
                if item:
                    items.append(item)
            # Graded readings have Japanese word lists only, as on /comprehensible.
            if lang == "jp":
                for doc in coverage_history.reading_word_lists_collection.find(
                    {}, {"key": 1, "title": 1, "pTag": 1, "words": 1, "_id": 0}
                ).limit(MAX_LIBRARY_ITEMS):
                    item = _library_item(doc.get("words"), ranks, lang, {
                        "type": "reading",
                        "id": doc.get("key"),
                        "title": doc.get("title"),
                        "level": doc.get("pTag"),
                    })
                    if item:
                        items.append(item)
        except Exception as e:
            logger.error("[MEDIA-DIFFICULTY] library scan failed: %s", e)
            return jsonify({"error": "Could not rank the library"}), 500

        items.sort(key=lambda i: i["wordsFor95"] if i["wordsFor95"] is not None else float("inf"))
        result = {"ready": True, "items": items, "corpusDocs": docs}

    if len(_library_memo) >= LIBRARY_MEMO_MAX:
        _library_memo.clear()
    _library_memo[memo_key] = (now, result)
    return jsonify(result), 200
