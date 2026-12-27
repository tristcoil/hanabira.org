"""
Known Words Module

Unions the user's word knowledge from four sources into known/learning sets
(plus a flip-derived "seen" tier) for the coverage engine (books, videos,
frequency milestones):
  - mecab_words_collection - text-parser statuses (known/seen)
  - vocabulary_collection  - sentence-mined words (learning)
  - flashcard_db.words     - SRS state (srs_stage >= 5 or difficulty "easy"
                             = known; stage 1-4 = learning)
  - login_db.vocabulary    - quick_vocab flip blob (isKnown = known;
                             flipCount exposure = seen tier + 1-9 heat)

Japanese only (lang jp / ja). Every SRS and mining read is scoped to the
study language with flashcards.study_lang_filter, so a foreign card left in a
shared database (KOREAN_*, HSK_*) never counts as Japanese.

One tier rule (knowledge_tier) turns a word's evidence into a ULP state 0-5;
/known-words, /lexeme-status, /lexeme-profile and /word-inventory all bucket
through it, so the same word gets the same tier everywhere. known_tiers()
exports the whole per-language union for the mirror backends.
"""

import logging
import math
import os
import re
from datetime import datetime, timezone
from urllib.parse import quote

from flask import Blueprint, request, jsonify, g
from pymongo import MongoClient

from auth import token_required
from modules import jlpt_levels
from modules.flashcards import LEECH_LAPSE_THRESHOLD, NEW_CARD_DIFFICULTIES, study_lang_filter
from modules.word_norm import normalize_word, word_match_variants

logger = logging.getLogger(__name__)

known_words_bp = Blueprint("known_words", __name__)

# ---------------------------------------------------------------------------
# MongoDB connections
# ---------------------------------------------------------------------------
MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
client = MongoClient(MONGO_URI)

# User vocabulary (sentence mining)
sentence_mining_db = client["sentenceMining"]
vocabulary_collection = sentence_mining_db["vocabulary"]

# MeCab word status (known/seen/unknown)
mecab_db = client["mecabWords"]
mecab_words_collection = mecab_db["mecab_words"]

# Flashcard progress
flashcard_db = client["flaskFlashcardDB"]

# Daily vocabulary-activity aggregates (flip evidence for ULP)
activity_db = client["login_db"]
vocabulary_activity_collection = activity_db["vocabulary_activity"]

# quick_vocab flip blob (written by save-vocabulary in modules/login_streak.py):
# {userId, vocabularyData: {word: {flipCount, isKnown, ...}}} - per-word flip
# counts, the richest exposure signal the portal collects.
vocabulary_blob_collection = activity_db["vocabulary"]

# Flip-count thresholds - mirror src/features/familiarity/constants.ts,
# keep both sides in sync.
SEEN_FLIPS = 2      # flipCount >= SEEN_FLIPS → "seen" exposure tier
FAMILIAR_FLIPS = 12  # flipCount >= FAMILIAR_FLIPS → familiar (ULP state 2)

# Heat: same log curve as the quick_vocab card tint (familiarityTint),
# bucketed 1-9 so server heat and card tint agree by construction.
HEAT_MAX_FLIPS = 2000
MAX_HEAT_ENTRIES = 20000


def _flip_blob(user_sub, words=None, lang="jp", collection=None):
    """The user's quick_vocab blob as ({word: flipCount}, isKnown set).

    With `words`, only those entries are projected - the blob can hold ~10k
    cards and the ULP endpoints only need a handful. Words that can't be a
    Mongo field path (dots, $-prefix) are skipped from the projection; they
    can't be looked up individually and simply resolve to no evidence.

    lang: "jp" reads the legacy doc keyed {userId} with NO lang field.
    """
    if words is None:
        projection = {"vocabularyData": 1}
    else:
        safe = [w for w in words if w and "." not in w and not w.startswith("$")]
        if not safe:
            return {}, set()
        projection = {f"vocabularyData.{w}": 1 for w in safe}
    query = {"userId": user_sub, "lang": {"$exists": False}}
    doc = (collection if collection is not None else vocabulary_blob_collection).find_one(query, projection)
    counts = {}
    known = set()
    for word, card in ((doc or {}).get("vocabularyData") or {}).items():
        if not word or not isinstance(card, dict):
            continue
        flips = card.get("flipCount")
        if isinstance(flips, (int, float)) and flips > 0:
            counts[word] = int(flips)
        if card.get("isKnown"):
            known.add(word)
    return counts, known


def _heat_bucket(flips):
    """flipCount → 1-9 on the familiarityTint log curve."""
    return max(1, min(9, round(9 * math.log(flips) / math.log(HEAT_MAX_FLIPS))))

# Exposure log (modules/lexeme_encounters.py owns writes; read here for dossiers)
lexeme_encounters_collection = activity_db["lexeme_encounters"]

# JLPT reference data (Tanos) for profile enrichment
# The Tanos JLPT lists live in express-db's mongod, which flask cannot reach;
# modules/jlpt_levels.py serves them over e-api instead.

# The study languages this build serves (f-api spellings).
_JAPANESE_LANGS = ("jp", "ja")


def _has_hangul(word):
    """True if the word contains any hangul (syllables or jamo)."""
    return any(
        "가" <= ch <= "힣"  # syllables
        or "ᄀ" <= ch <= "ᇿ"  # jamo
        or "ㄱ" <= ch <= "ㆎ"  # compatibility jamo
        for ch in word or ""
    )


def _study_lang(lang):
    """f-api lang (jp/ja) -> flashcards study language "ja"."""
    return "ja"


def _scoped(query, deck, lang):
    """`query` limited to `deck` cards of the study language (flashcards
    study_lang_filter). None when the deck holds no card of that language."""
    scope = study_lang_filter(deck, _study_lang(lang))
    if scope is None:
        return None
    return {"$and": [query, scope]} if scope else query


def _mining_query(user_sub, lang, extra=None):
    """Mined word cards of one study language. Whole-sentence cards
    (card_kind "sentence") and the legacy placeholder word "xxx" are not
    words, so no knowledge reader counts them."""
    parts = [
        {"userId": user_sub, "p_tag": "sentence_mining"},
        {"card_kind": {"$ne": "sentence"}},
        {"vocabulary_original": {"$ne": "xxx"}},
    ]
    if extra:
        parts.append(extra)
    return _scoped({"$and": parts}, "mining", lang)


def _variant_map(words, lang):
    """{query key: {requested words}} - each word is its own key."""
    out = {}
    for w in words:
        if not w:
            continue
        out.setdefault(w, set()).add(w)
    return out


def _fold_set(found, vmap):
    """Requested words whose any variant is in `found`."""
    return {r for v in found for r in vmap.get(v, ())}


def _fold_best(values, vmap, better):
    """{requested word: best value over its variants}."""
    out = {}
    for v, val in values.items():
        for r in vmap.get(v, ()):
            if r not in out or better(val, out[r]):
                out[r] = val
    return out


# Declarations a learner made in bulk (an Anki import, a JLPT/frequency seed)
# rather than word by word; the public level only counts proven words.
BULK_DECLARATION_SOURCES = frozenset({"anki_import", "bulk_add"})


def _status_docs(user_sub, lang, collection=None):
    """(cursor, key fields) of the language's own parser statuses."""
    return (collection if collection is not None else mecab_words_collection).find(
        {"userId": user_sub}, {"dictionary": 1, "original": 1, "status": 1, "source": 1}
    ), ("dictionary", "original")


def _union(user_sub, lang, handles=None):
    """Every word the user has evidence for in one language, bucketed by
    knowledge_tier. Shared by GET /known-words and known_tiers().

    `handles` lets a caller that owns its own connections (coverage_history,
    login_streak) pass them: {"status", "words", "mining", "blob"}
    collections; anything missing reads this module's."""
    handles = handles or {}
    sources = {
        "parserKnown": 0,
        "srsMature": 0,
        "mined": 0,
        "parserSeen": 0,
        "quickVocabKnown": 0,
        "flipSeen": 0,
        "minedMature": 0,
    }

    # 1. Parser statuses (key = dictionary || original, baseForm || word, word)
    declared = {}
    hand_known, bulk_known = set(), set()
    cursor, key_fields = _status_docs(user_sub, lang, handles.get("status"))
    for doc in cursor:
        key = doc.get(key_fields[0]) or doc.get(key_fields[1], "")
        status = doc.get("status")
        if not key or status not in _DECLARED_RANK:
            continue
        if status == "known":
            sources["parserKnown"] += 1
            (bulk_known if doc.get("source") in BULK_DECLARATION_SOURCES else hand_known).add(key)
        elif status == "seen":
            sources["parserSeen"] += 1
        if _DECLARED_RANK[status] > _DECLARED_RANK.get(declared.get(key), 0):
            declared[key] = status

    # 2. SRS words deck of this language. Keys normalized: legacy
    #    essential-verbs clones stored 無くす_, which must merge with (not
    #    shadow) the bare parser/dictionary form.
    srs = {}
    query = _scoped({"userId": user_sub}, "words", lang)
    words_deck = handles.get("words")
    if words_deck is None:
        words_deck = flashcard_db["words"]
    for doc in words_deck.find(
        query, {"vocabulary_original": 1, "srs_stage": 1, "difficulty": 1}
    ) if query is not None else ():
        word = normalize_word(doc.get("vocabulary_original"))
        state = _srs_doc_state(doc)
        if not word or state is None:
            continue
        if state >= 4:
            sources["srsMature"] += 1
        if state > srs.get(word, -1):
            srs[word] = state

    # 3. Mined words: learning, or the mining deck's own SRS state when it
    #    has one (a mined card reviewed to stage 5 is known).
    mined = set()
    mining = handles.get("mining")
    for doc in (mining if mining is not None else vocabulary_collection).find(
        _mining_query(user_sub, lang),
        {"vocabulary_original": 1, "srs_stage": 1, "difficulty": 1},
    ):
        word = doc.get("vocabulary_original")
        if not word:
            continue
        if word not in mined:
            mined.add(word)
            sources["mined"] += 1
        state = _srs_doc_state(doc)
        if state is not None and state > srs.get(word, -1):
            srs[word] = state
            if state >= 4:
                sources["minedMature"] += 1

    # 4. quick_vocab flip blob of this language: isKnown + per-word flips.
    blob = handles.get("blob")
    flip_counts, blob_known = _flip_blob(
        user_sub, lang=_blob_lang(lang), **({"collection": blob} if blob is not None else {})
    )

    out = {k: set() for k in ("known", "learning", "familiar", "seen", "mastered")}
    words = set(declared) | set(srs) | mined | blob_known | set(flip_counts)
    for w in words:
        decl = declared.get(w)
        flips = flip_counts.get(w, 0)
        tier = knowledge_tier(decl, srs.get(w), w in mined, w in blob_known, flips)
        if tier >= 4:
            out["known"].add(w)
            if tier >= 5:
                out["mastered"].add(w)
            # Which source carried the word to known, for the counts block.
            if decl != "known" and (srs.get(w) or 0) < 4 and decl != "unknown":
                if w in blob_known:
                    sources["quickVocabKnown"] += 1
        elif tier == 3:
            out["learning"].add(w)
        elif decl != "unknown" and flips >= FAMILIAR_FLIPS:
            out["familiar"].add(w)
        elif decl != "unknown" and flips >= SEEN_FLIPS:
            out["seen"].add(w)

    # Proven = known minus words only ever declared in bulk with no other
    # proof (a mature card, quick-vocab isKnown).
    proven = set(out["known"])
    for w in bulk_known - hand_known:
        if w in proven and declared.get(w) == "known" and knowledge_tier(
            None, srs.get(w), w in mined, w in blob_known, flip_counts.get(w, 0)
        ) < 4:
            proven.discard(w)
    out["proven"] = proven
    out["declared_unknown"] = {w for w, st in declared.items() if st == "unknown"}
    sources["flipSeen"] = len(out["familiar"]) + len(out["seen"])
    out["_sources"] = sources
    out["_flips"] = flip_counts
    return out


def known_tiers(user_sub, lang="jp", handles=None):
    """The user's words in one language, bucketed by knowledge_tier:
    {known, learning, familiar, seen, proven, declared_unknown, mastered}.
    familiar/seen are quick-vocab flip exposure (never coverage); proven is
    known minus bulk-only declarations (the public level's bar). Keys are as
    stored."""
    out = _union(user_sub, lang, handles)
    out.pop("_sources")
    out.pop("_flips")
    return out


@known_words_bp.route("/f-api/v1/known-words", methods=["GET"])
@token_required
def get_known_words():
    """Union of the user's known/learning words across parser, mining and SRS."""
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    lang = request.args.get("lang", "jp")
    if lang not in _JAPANESE_LANGS:
        return jsonify({"error": "lang must be jp"}), 400

    try:
        union = _union(user_sub, lang)
        known = union["known"]
        learning = union["learning"]
        # Flip exposure: the additive "seen" tier + 1-9 heat map.
        seen = union["familiar"] | union["seen"]
        heat = {}
        for word, flips in union["_flips"].items():
            if flips >= SEEN_FLIPS and len(heat) < MAX_HEAT_ENTRIES:
                heat[word] = _heat_bucket(flips)

        return jsonify({
            "known": sorted(known),
            "learning": sorted(learning),
            "seen": sorted(seen),
            "heat": heat,
            # Declared "unknown": the learner's own demotions, so a surface
            # can show them without a second request.
            "flagged": sorted(union["declared_unknown"]),
            "counts": {
                "known": len(known),
                "learning": len(learning),
                "seen": len(seen),
                "sources": union["_sources"],
            },
            # Per-JLPT-level progress computed here rather than client-side
            # against a bundled word list: the milestone widgets used to ship
            # their own copy of the Tanos tiers, which drifted from the live
            # lists (N5 663 vs 662) and split variant spellings differently.
            # None when the lists are unavailable, so callers hide instead of
            # rendering zeros.
            "jlptCoverage": jlpt_levels.known_by_level(known),
            # ?levels=1: each word's hardest JLPT level, for views that place
            # single words by level (dashboard Worlds). Opt-in: it makes the
            # body noticeably larger.
            **(
                {"wordLevels": jlpt_levels.levels_for(known | learning)}
                if request.args.get("levels") == "1"
                else {}
            ),
            "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        }), 200

    except Exception as e:
        logger.error(f"[KNOWN-WORDS] failed for {user_sub}: {e}", exc_info=True)
        return jsonify({"error": "Failed to compute known words"}), 500


# ---------------------------------------------------------------------------
# Unified Lexeme Profile (ULP) v1 - docs/KNOWLEDGE_INTEGRATION_BLUEPRINT.md §4
# ---------------------------------------------------------------------------

MAX_LEXEME_WORDS = 2000

# Blueprint §4.3 familiarity threshold. login_db.vocabulary_activity daily
# aggregates only store the per-day *set* of interacted words
# (wordsInteracted), not per-word flip counts - so "flips" throughout ULP v1
# means "days the word was interacted with", a lower bound on true flips.
FAMILIAR_FLIP_DAYS = 15

_DECLARED_RANK = {"known": 3, "unknown": 2, "seen": 1}

# JLPT level priority: lower N = harder = higher priority

# Flashcard srs_stage 0-8 -> a 1-9 display scale (flashcards.py ladder: 5 guru,
# 6 master, 7 enlightened, 8 burned; 0-4 apprentice).
_STAGE_GURU = 5
_FC_TO_STAGE_1_9 = [1, 2, 3, 4, 4, 5, 7, 8, 9]


def _srs_doc_state(doc):
    """Map one flashcard doc to a ULP state, or None if it has no SRS evidence."""
    stage = doc.get("srs_stage")
    difficulty = doc.get("difficulty")
    if stage is not None:
        stage = int(stage)
        if stage >= 8:
            return 5
        # Rated easy = known at any stage: the rule /known-words, the word
        # inventory and the kanji plane have always used.
        if stage >= 5 or difficulty == "easy":
            return 4
        if stage >= 1:
            return 3
        return 1
    if difficulty == "easy":
        return 4
    if difficulty in ("medium", "hard"):
        return 3
    if difficulty == "unknown":
        return 1
    return None


def _is_leech(doc):
    """Same rule as dashboard_analytics: lapsed often, not yet burned."""
    stage = doc.get("srs_stage")
    return (
        stage is not None
        and int(stage) < 8
        and int(doc.get("lapse_count") or 0) >= LEECH_LAPSE_THRESHOLD
    )


def _is_due(doc):
    """Card due for review now (pymongo returns naive UTC datetimes)."""
    next_review = doc.get("next_review_at")
    return isinstance(next_review, datetime) and next_review <= datetime.utcnow()


def _declared_by_word(user_sub, words, lang="jp"):
    """Declared statuses keyed by requested word.

    mecab_words (dictionary or original form).
    """
    vmap = _variant_map(words, lang)
    keys = list(vmap)
    cursor = mecab_words_collection.find(
        {"userId": user_sub, "$or": [{"dictionary": {"$in": keys}}, {"original": {"$in": keys}}]},
        {"dictionary": 1, "original": 1, "status": 1},
    )
    fields = ("dictionary", "original")
    raw = {}
    for doc in cursor:
        status = doc.get("status")
        if status not in _DECLARED_RANK:
            continue
        for field in fields:
            w = doc.get(field)
            if w and w in vmap and _DECLARED_RANK[status] > _DECLARED_RANK.get(raw.get(w), 0):
                raw[w] = status
    return _fold_best(raw, vmap, lambda a, b: _DECLARED_RANK[a] > _DECLARED_RANK[b])


def _merge_srs(result, key, doc, deck):
    """Fold one card into result[key]: best state wins (its doc and deck come
    along), leech and due are OR-ed."""
    state = _srs_doc_state(doc)
    entry = result.get(key)
    if entry is None:
        result[key] = {"state": state, "leech": _is_leech(doc), "due": _is_due(doc), "doc": doc, "deck": deck}
        return
    entry["leech"] = entry["leech"] or _is_leech(doc)
    entry["due"] = entry["due"] or _is_due(doc)
    if (state or 0) > (entry["state"] or 0):
        entry["state"] = state
        entry["doc"] = doc
        entry["deck"] = deck


_SRS_FIELDS = {
    "vocabulary_original": 1,
    "srs_stage": 1,
    "difficulty": 1,
    "lapse_count": 1,
    "next_review_at": 1,
    "p_tag": 1,
}


def _mining_srs_by_word(user_sub, words, lang="jp"):
    """SRS evidence of the user's mined cards in one language, keyed by
    stored word: {word: {"state", "leech", "due", "doc", "deck": "Mining"}}."""
    result = {}
    for doc in vocabulary_collection.find(
        _mining_query(user_sub, lang, {"vocabulary_original": {"$in": list(words)}}),
        _SRS_FIELDS,
    ):
        w = doc.get("vocabulary_original")
        if w:
            _merge_srs(result, w, doc, "Mining")
    return result


def _srs_by_word(user_sub, words, lang="jp"):
    """Best SRS evidence per word: {word: {"state": int|None, "leech": bool,
    "due": bool, "doc": doc, "deck": str}}.

    Reads the words deck scoped to the study language (a KOREAN_* or HSK_*
    card never answers for a Japanese word) and the mining deck. Queries
    both key forms and normalizes result keys - clients send bare parsed
    words, but legacy essential-verbs cards are stored underscored."""
    vmap = _variant_map(words, lang)
    raw = {}
    query = _scoped(
        {"userId": user_sub, "vocabulary_original": {"$in": word_match_variants(vmap)}},
        "words", lang,
    )
    for doc in flashcard_db["words"].find(query, _SRS_FIELDS) if query is not None else ():
        w = normalize_word(doc.get("vocabulary_original"))
        if w:
            _merge_srs(raw, w, doc, doc.get("p_tag"))
    for w, entry in _mining_srs_by_word(user_sub, vmap, lang).items():
        if w not in raw:
            raw[w] = entry
            continue
        merged = raw[w]
        merged["leech"] = merged["leech"] or entry["leech"]
        merged["due"] = merged["due"] or entry["due"]
        if (entry["state"] or 0) > (merged["state"] or 0):
            merged.update(state=entry["state"], doc=entry["doc"], deck=entry["deck"])
    result = {}
    for variant, entry in raw.items():
        for r in vmap.get(variant, ()):
            if r not in result:
                result[r] = dict(entry)
                continue
            cur = result[r]
            cur["leech"] = cur["leech"] or entry["leech"]
            cur["due"] = cur["due"] or entry["due"]
            if (entry["state"] or 0) > (cur["state"] or 0):
                cur.update(state=entry["state"], doc=entry["doc"], deck=entry["deck"])
    return result


def _dig(doc, path):
    """doc["a"]["b"] for "a.b" (None when any step is missing)."""
    for part in path.split("."):
        if not isinstance(doc, dict):
            return None
        doc = doc.get(part)
    return doc


def _activity_paths(field, lang):
    """Where vocabulary_activity keeps a per-word map: Japanese keeps the
    bare top-level maps (modules/vocabulary_activity.py)."""
    return [field]


def _flip_days_by_word(user_sub, words, lang="jp"):
    """Days each word appears in the daily activity aggregates (lower bound on flips)."""
    vmap = _variant_map(words, lang)
    keys = list(vmap)
    paths = [f"{p}" for p in _activity_paths("wordsInteracted", lang)]
    counts = {}
    for doc in vocabulary_activity_collection.find(
        {"userId": user_sub, "$or": [{p: {"$in": keys}} for p in paths]},
        {p: 1 for p in paths},
    ):
        present = set()
        for p in paths:
            present.update(w for w in (_dig(doc, p) or []) if w in vmap)
        for r in _fold_set(present, vmap):
            counts[r] = counts.get(r, 0) + 1
    return counts


def _activity_totals(user_sub, words, lang, field):
    """One word's lifetime total of a per-word daily map (quizWords,
    productionWords: {"correct", "wrong"}; lookupWords: a count), summed over
    its variants. Words that cannot be Mongo field names were never written."""
    safe = [w for w in _variant_map(words, lang) if "." not in w and not w.startswith("$")]
    paths = [f"{p}.{w}" for p in _activity_paths(field, lang) for w in safe]
    totals = {"correct": 0, "wrong": 0, "count": 0}
    if not paths:
        return totals
    for doc in vocabulary_activity_collection.find(
        {"userId": user_sub, "$or": [{p: {"$exists": True}} for p in paths]},
        {p: 1 for p in paths},
    ):
        for p in paths:
            val = _dig(doc, p)
            if isinstance(val, dict):
                totals["correct"] += int(val.get("correct") or 0)
                totals["wrong"] += int(val.get("wrong") or 0)
            elif isinstance(val, (int, float)):
                totals["count"] += int(val)
    return totals


def _encounter_lang(lang):
    """lexeme_encounters stores the lang the client sent."""
    return {"$in": list(_JAPANESE_LANGS)}


def _encounters_by_word(user_sub, words, lang="jp"):
    """{requested word: total encounters} from the exposure log."""
    vmap = _variant_map(words, lang)
    raw = {}
    for doc in lexeme_encounters_collection.find(
        {"userId": user_sub, "word": {"$in": list(vmap)}, "lang": _encounter_lang(lang)},
        {"word": 1, "count": 1},
    ):
        w = doc.get("word")
        raw[w] = raw.get(w, 0) + int(doc.get("count") or 0)
    out = {}
    for v, n in raw.items():
        for r in vmap.get(v, ()):
            out[r] = out.get(r, 0) + n
    return out


def _mined_words(user_sub, words, lang):
    """Requested words the user has mined (word cards of `lang` only)."""
    vmap = _variant_map(words, lang)
    found = vocabulary_collection.distinct(
        "vocabulary_original",
        _mining_query(user_sub, lang, {"vocabulary_original": {"$in": list(vmap)}}),
    )
    return _fold_set({w for w in found if w}, vmap)


def _blob_lang(lang):
    return "jp"


def _blob_by_word(user_sub, words, lang):
    """({requested word: flipCount}, {requested words isKnown}) from the
    language's quick-vocab blob, variants folded."""
    vmap = _variant_map(words, lang)
    counts, known = _flip_blob(user_sub, list(vmap), lang=_blob_lang(lang))
    return _fold_best(counts, vmap, lambda a, b: a > b), _fold_set(known, vmap)


# Exposure with no other signal: this many encounters (words actually shown
# in content the learner read or watched) reads as Familiar on the per-word
# surfaces. /known-words tiers ignore encounters.
FAMILIAR_ENCOUNTERS = 8


def knowledge_tier(declared=None, srs_state=None, mined=False,
                   blob_known=False, flip_count=0, flip_days=0, encounters=0):
    """The one tier rule: a word's evidence -> ULP state 0-5.

    0 new, 1 seen, 2 familiar, 3 learning, 4 known, 5 mastered. /known-words
    buckets 4-5 as known and 3 as learning; /lexeme-status, /lexeme-profile
    and /word-inventory read the state itself.

    - declared "known" is a hard override (4, or 5 with a burned card).
    - Evidence is combined with max, so an unanswered clone (srs_state 1) is
      a floor, never an override.
    - srs_state is the best ULP state over the language's words-deck and
      mining cards (_srs_doc_state); mined without SRS progress = 3 Learning.
    - declared "seen" = 3 Learning everywhere (owner decision 1).
    - declared "unknown" (owner decision 9, the /known-words rule): SRS and
      mining evidence still count, so a mature card stays known; the
      quick-vocab blob, flips and encounters do not.
    - 8+ encounters with no other signal = 2 Familiar.
    """
    if declared == "known":
        return max(4, srs_state or 0)
    unknown = declared == "unknown"
    tier = 0
    if srs_state is not None:
        tier = max(tier, srs_state)
    if mined:
        tier = max(tier, 3)
    if not unknown:
        if blob_known:
            tier = max(tier, 4)
        if flip_days >= FAMILIAR_FLIP_DAYS or flip_count >= FAMILIAR_FLIPS:
            tier = max(tier, 2)
        elif flip_count >= SEEN_FLIPS:
            tier = max(tier, 1)
    if declared == "seen":
        tier = max(tier, 3)
    if tier == 0 and not unknown and encounters >= FAMILIAR_ENCOUNTERS:
        tier = 2
    return tier


def _iso_or_none(dt):
    if not dt:
        return None
    try:
        return dt.isoformat().replace("+00:00", "Z")
    except AttributeError:
        return str(dt)


_LEXEME_LANGS = _JAPANESE_LANGS


def _word_evidence(user_sub, words, lang):
    """Every per-word signal knowledge_tier reads, for a set of words."""
    flip_counts, blob_known = _blob_by_word(user_sub, words, lang)
    return {
        "declared": _declared_by_word(user_sub, words, lang),
        "srs": _srs_by_word(user_sub, words, lang),
        "flip_days": _flip_days_by_word(user_sub, words, lang),
        "mined": _mined_words(user_sub, words, lang),
        "flip_counts": flip_counts,
        "blob_known": blob_known,
        "encounters": _encounters_by_word(user_sub, words, lang),
    }


def _tier_of(word, ev):
    srs_entry = ev["srs"].get(word)
    return knowledge_tier(
        ev["declared"].get(word),
        srs_entry["state"] if srs_entry else None,
        word in ev["mined"],
        word in ev["blob_known"],
        ev["flip_counts"].get(word, 0),
        ev["flip_days"].get(word, 0),
        ev["encounters"].get(word, 0),
    )


@known_words_bp.route("/f-api/v1/lexeme-status", methods=["POST"])
@token_required
def lexeme_status():
    """Bulk knowledge states for a list of words (ULP v1), lang jp."""
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    raw_words = data.get("words")
    if not isinstance(raw_words, list) or not raw_words:
        return jsonify({"error": "words must be a non-empty list"}), 400
    if len(raw_words) > MAX_LEXEME_WORDS:
        return jsonify(
            {"error": f"Too many words: {len(raw_words)} (max {MAX_LEXEME_WORDS})"}
        ), 400
    lang = data.get("lang") or request.args.get("lang") or "jp"
    if lang not in _LEXEME_LANGS:
        return jsonify({"error": "lang must be jp"}), 400

    words = {w for w in raw_words if isinstance(w, str) and w}
    if not words:
        return jsonify({"error": "words must contain non-empty strings"}), 400

    try:
        ev = _word_evidence(user_sub, words, lang)
        states = {}
        for w in words:
            srs_entry = ev["srs"].get(w)
            states[w] = {
                "s": _tier_of(w, ev),
                "leech": bool(srs_entry and srs_entry["leech"]),
                "due": bool(srs_entry and srs_entry["due"]),
            }

        return jsonify({
            "states": states,
            "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        }), 200

    except Exception as e:
        logger.error(f"[LEXEME-STATUS] failed for {user_sub}: {e}", exc_info=True)
        return jsonify({"error": "Failed to compute lexeme states"}), 500


@known_words_bp.route("/f-api/v1/lexeme-profile/<path:word>", methods=["GET"])
@token_required
def lexeme_profile(word):
    """Evidence dossier for a single word (ULP v1), lang jp."""
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    # Legacy clients pass underscored headwords from old SRS cards (無くす_) -
    # profile the bare lexeme so audio/Tanos/dictionary joins resolve.
    word = normalize_word((word or "").strip())
    if not word:
        return jsonify({"error": "word is required"}), 400
    lang = request.args.get("lang", "jp")
    if lang not in _LEXEME_LANGS:
        return jsonify({"error": "lang must be jp"}), 400

    try:
        words = {word}
        ev = _word_evidence(user_sub, words, lang)
        state = _tier_of(word, ev)
        declared = ev["declared"].get(word)
        # Blob isKnown reads as a declaration where there is none (or only a
        # soft "seen"), as it always has on this endpoint.
        if declared in (None, "seen") and word in ev["blob_known"]:
            declared = "known"
        srs_entry = ev["srs"].get(word)
        flips = ev["flip_days"].get(word, 0)

        vmap = _variant_map(words, lang)
        # sentence_picture can be ~500KB base64 - project sentence text only
        mining_docs = list(vocabulary_collection.find(
            _mining_query(user_sub, lang, {"vocabulary_original": {"$in": list(vmap)}}),
            {"sentences.sentence_original": 1},
        ))

        srs_evidence = None
        if srs_entry:
            doc = srs_entry["doc"]
            srs_evidence = {
                "stage": doc.get("srs_stage"),
                "lapses": int(doc.get("lapse_count") or 0),
                "nextReview": _iso_or_none(doc.get("next_review_at")),
                "deck": srs_entry.get("deck", doc.get("p_tag")),
            }

        mined_evidence = None
        first_seen = None
        if mining_docs:
            sentence = None
            for mdoc in mining_docs:
                for s in mdoc.get("sentences") or []:
                    if isinstance(s, dict) and s.get("sentence_original"):
                        sentence = s["sentence_original"]
                        break
                if sentence:
                    break
            first_seen = _iso_or_none(
                min(mdoc["_id"].generation_time for mdoc in mining_docs)
            )
            mined_evidence = {"count": len(mining_docs), "sentence": sentence}

        # Exposure evidence from the encounters log (blueprint §5.2)
        encounters_evidence = None
        enc_docs = list(
            lexeme_encounters_collection.find(
                {"userId": user_sub, "word": {"$in": list(vmap)}, "lang": _encounter_lang(lang)},
                {"count": 1, "lastAt": 1},
            )
        )
        if enc_docs:
            last_at = max(
                (d.get("lastAt") for d in enc_docs if d.get("lastAt")), default=None
            )
            encounters_evidence = {
                "total": sum(int(d.get("count") or 0) for d in enc_docs),
                "sources": len(enc_docs),
                "lastAt": _iso_or_none(last_at),
            }

        # Quiz, production (answers produced from memory: drawing recall,
        # conjugation typing) and dictionary lookups, summed from the daily
        # per-word maps of this language. null when the word has no history.
        quiz = _activity_totals(user_sub, words, lang, "quizWords")
        production = _activity_totals(user_sub, words, lang, "productionWords")
        lookups = _activity_totals(user_sub, words, lang, "lookupWords")["count"]
        quiz_evidence = (
            {"correct": quiz["correct"], "wrong": quiz["wrong"]}
            if quiz["correct"] or quiz["wrong"] else None
        )
        production_evidence = (
            {"correct": production["correct"], "wrong": production["wrong"]}
            if production["correct"] or production["wrong"] else None
        )

        # JLPT tier from the Tanos lists (hardest level wins on duplicates).
        jlpt = jlpt_levels.level_of(word)
        audio = f"/d-api/v1/audio/v_{quote(word)}.mp3"

        return jsonify({
            "word": word,
            "state": state,
            "leech": bool(srs_entry and srs_entry["leech"]),
            "due": bool(srs_entry and srs_entry["due"]),
            "userDeclared": declared,
            "evidence": {
                "srs": srs_evidence,
                "flips": flips,
                "encounters": encounters_evidence,
                "mined": mined_evidence,
                "quiz": quiz_evidence,
                "production": production_evidence,
                "lookups": lookups,
                "firstSeen": first_seen,
                "declaredAt": None,  # status docs carry no declare timestamp
            },
            "enrichment": {
                "jlpt": jlpt.replace("JLPT_", "") if jlpt else None,
                "audio": audio,
            },
            "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        }), 200

    except Exception as e:
        logger.error(f"[LEXEME-PROFILE] failed for {user_sub}/{word}: {e}", exc_info=True)
        return jsonify({"error": "Failed to build lexeme profile"}), 500


# ---------------------------------------------------------------------------
# Weak words (P3.1) - quiz seeding feed, blueprint §6.4
# ---------------------------------------------------------------------------

MAX_WEAK_WORDS = 100
WEAK_QUIZ_MIN_ATTEMPTS = 3
WEAK_QUIZ_ACCURACY = 0.6


@known_words_bp.route("/f-api/v1/weak-words", methods=["GET"])
@token_required
def get_weak_words():
    """The user's weakest lexemes, ranked: SRS leeches (worst lapse counts
    first), then words under 60% quiz accuracy over 3+ attempts (aggregated
    from the daily quizWords maps), then young SRS cards (stage 1-2)."""
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    try:
        limit = int(request.args.get("limit", 50))
    except (TypeError, ValueError):
        limit = 50
    limit = max(1, min(limit, MAX_WEAK_WORDS))
    lang = request.args.get("lang", "jp")
    if lang not in _LEXEME_LANGS:
        return jsonify({"error": "lang must be jp"}), 400

    try:
        ranked = []
        picked = set()

        # 1. Leeches - lapsed often, not yet burned (same rule as _is_leech),
        #    from this language's words deck and its mined cards.
        #    $lt is type-bracketed, so missing/None srs_stage never matches.
        leech_filter = {"srs_stage": {"$lt": 8}, "lapse_count": {"$gte": LEECH_LAPSE_THRESHOLD}}
        leeches = []
        words_query = _scoped({"userId": user_sub, **leech_filter}, "words", lang)
        for doc in flashcard_db["words"].find(
            words_query, {"vocabulary_original": 1, "lapse_count": 1}
        ) if words_query is not None else ():
            leeches.append((normalize_word(doc.get("vocabulary_original")), int(doc.get("lapse_count") or 0)))
        for doc in vocabulary_collection.find(
            _mining_query(user_sub, lang, leech_filter), {"vocabulary_original": 1, "lapse_count": 1}
        ):
            leeches.append((doc.get("vocabulary_original"), int(doc.get("lapse_count") or 0)))
        leeches.sort(key=lambda r: -r[1])
        for w, lapses in leeches:
            if w and w not in picked:
                picked.add(w)
                ranked.append({"word": w, "reason": "leech", "score": lapses})

        # 2. Low quiz accuracy - sum the per-day quizWords.<word> counters of
        # this language (_activity_paths). Hangul keys are dropped at read
        # time: a shared database can hold legacy Korean review events in the
        # top-level map.
        if len(ranked) < limit:
            totals = {}
            paths = _activity_paths("quizWords", lang)
            for doc in vocabulary_activity_collection.find(
                {"userId": user_sub, "$or": [{p: {"$exists": True}} for p in paths]},
                {p: 1 for p in paths},
            ):
                for p in paths:
                    for w, counts in (_dig(doc, p) or {}).items():
                        if not isinstance(counts, dict):
                            continue
                        if _has_hangul(w):
                            continue
                        t = totals.setdefault(w, [0, 0])
                        t[0] += int(counts.get("correct") or 0)
                        t[1] += int(counts.get("wrong") or 0)
            quiz_rows = []
            for w, (correct, wrong) in totals.items():
                attempts = correct + wrong
                if (
                    attempts >= WEAK_QUIZ_MIN_ATTEMPTS
                    and correct / attempts < WEAK_QUIZ_ACCURACY
                ):
                    # score = error rate as a percentage (rough badness)
                    quiz_rows.append((w, round((wrong / attempts) * 100), attempts))
            quiz_rows.sort(key=lambda r: (-r[1], -r[2]))
            for w, score, _attempts in quiz_rows:
                if w not in picked:
                    picked.add(w)
                    ranked.append({"word": w, "reason": "quiz", "score": score})

        # 3. Young SRS cards (stage 1-2) - barely-started material.
        young_query = _scoped({"userId": user_sub, "srs_stage": {"$in": [1, 2]}}, "words", lang)
        if len(ranked) < limit and young_query is not None:
            for doc in flashcard_db["words"].find(
                young_query,
                {"vocabulary_original": 1, "srs_stage": 1},
            ).sort("srs_stage", 1):
                w = normalize_word(doc.get("vocabulary_original"))
                if w and w not in picked:
                    picked.add(w)
                    ranked.append(
                        {"word": w, "reason": "young", "score": 3 - int(doc.get("srs_stage") or 1)}
                    )

        return jsonify({
            "words": ranked[:limit],
            "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        }), 200

    except Exception as e:
        logger.error(f"[WEAK-WORDS] failed for {user_sub}: {e}", exc_info=True)
        return jsonify({"error": "Failed to compute weak words"}), 500


# ---------------------------------------------------------------------------
# Almost readable (§3a) - words whose every kanji the user already knows
# ---------------------------------------------------------------------------

MAX_ALMOST_READABLE = 100

# CJK Extension A + CJK Unified Ideographs
_KANJI_RE = re.compile(r"[㐀-䶿一-鿿]")

# Easiest level first - these words are meant to be near-free wins.
_ALMOST_READABLE_LEVELS = ["JLPT_N5", "JLPT_N4", "JLPT_N3", "JLPT_N2", "JLPT_N1"]


def _known_kanji_set(user_sub):
    """The user's known kanji: known_kanji_planes()["known"] (kanji-deck cards
    at stage >= 5 or rated easy, single-kanji declared-known parser entries)."""
    return known_kanji_planes(user_sub)["known"]


def _kanji_union(user_sub):
    """Every kanji plane signal in one pass: known / learning / queued sets,
    due and leech kanji cards, sources and the per-kanji 1-9 stages."""
    known, learning, queued = set(), set(), set()
    due, leech = set(), set()
    sources = {"flashcards": 0, "declared": 0}
    # Studied kanji flashcards on the same 1-9 scale, so collections and
    # stage labels count a kanji wherever it was learned (one queue).
    fc_stages = {}

    # 1. Kanji flashcard decks - same maturity rule as the words deck.
    #    Queued = a new card waiting at the front of the learn queue
    #    (modules/kanji_queue.py), not studied yet.
    for doc in flashcard_db["kanji"].find(
        {"userId": user_sub},
        {"kanji": 1, "srs_stage": 1, "difficulty": 1, "queued_at": 1, "next_review_at": 1,
         "lapse_count": 1},
    ):
        ch = doc.get("kanji")
        if not (isinstance(ch, str) and len(ch) == 1 and _KANJI_RE.match(ch)):
            continue
        if _is_due(doc):
            due.add(ch)
        if _is_leech(doc):
            leech.add(ch)
        stage = doc.get("srs_stage") or 0
        if stage >= 5 or doc.get("difficulty") == "easy":
            known.add(ch)
            sources["flashcards"] += 1
        elif stage >= 1:
            learning.add(ch)
        elif (doc.get("queued_at") and doc.get("next_review_at") is None
              and doc.get("difficulty") in NEW_CARD_DIFFICULTIES):
            queued.add(ch)
        studied = (doc.get("srs_stage") is not None or doc.get("next_review_at") is not None
                   or doc.get("difficulty") not in NEW_CARD_DIFFICULTIES)
        if studied:
            # Pre-SRS cards rated easy have no stage: known = guru.
            num = _FC_TO_STAGE_1_9[min(int(stage), len(_FC_TO_STAGE_1_9) - 1)]
            if doc.get("srs_stage") is None and doc.get("difficulty") == "easy":
                num = _STAGE_GURU
            fc_stages[ch] = max(num, fc_stages.get(ch, 0))

    # 2. Single-kanji declared-known parser entries (drawing declarations).
    for doc in mecab_words_collection.find(
        {"userId": user_sub, "status": "known"},
        {"dictionary": 1, "original": 1},
    ):
        ch = doc.get("dictionary") or doc.get("original") or ""
        if len(ch) == 1 and _KANJI_RE.match(ch) and ch not in known:
            known.add(ch)
            sources["declared"] += 1

    learning -= known
    queued -= known | learning
    return {
        "known": known, "learning": learning, "queued": queued,
        "due": due, "leech": leech, "sources": sources,
        "fcStages": fc_stages,
    }


def known_kanji_planes(user_sub):
    """{known, learning, queued} kanji sets - the one kanji-plane definition
    shared by /known-kanji, /almost-readable and best-sentences."""
    u = _kanji_union(user_sub)
    return {"known": u["known"], "learning": u["learning"], "queued": u["queued"]}


def _weak_kanji(user_sub):
    """Kanji under 60% accuracy over 3+ drill attempts, from the daily
    kanjiWords.<c>.{correct, wrong} maps (subject "kanji" events)."""
    totals = {}
    for doc in vocabulary_activity_collection.find(
        {"userId": user_sub, "kanjiWords": {"$exists": True}}, {"kanjiWords": 1}
    ):
        for ch, counts in (doc.get("kanjiWords") or {}).items():
            if not isinstance(counts, dict):
                continue
            t = totals.setdefault(ch, [0, 0])
            t[0] += int(counts.get("correct") or 0)
            t[1] += int(counts.get("wrong") or 0)
    return sorted(
        ch for ch, (correct, wrong) in totals.items()
        if correct + wrong >= WEAK_QUIZ_MIN_ATTEMPTS and correct / (correct + wrong) < WEAK_QUIZ_ACCURACY
    )


@known_words_bp.route("/f-api/v1/known-kanji", methods=["GET"])
@token_required
def get_known_kanji():
    """Unified per-kanji knowledge - the kanji-plane counterpart of /known-words.

    Unions kanji flashcard decks and single-kanji parser declarations
    (drawing page). Mature → known, anything started → learning. fcStages
    exposes the 1-9 stage per kanji for stage-aware tinting. due / leech: kanji cards due now / lapsed
    LEECH_LAPSE_THRESHOLD+ times and not burned; weak: under 60% over 3+
    drill attempts."""
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401
    try:
        u = _kanji_union(user_sub)
        known, learning, queued = u["known"], u["learning"], u["queued"]
        try:
            weak = _weak_kanji(user_sub)
        except Exception as e:
            logger.warning(f"[known-kanji] weak kanji skipped for {user_sub}: {e}")
            weak = []
        return jsonify({
            "known": sorted(known),
            "learning": sorted(learning),
            "queued": sorted(queued),
            "due": sorted(u["due"]),
            "leech": sorted(u["leech"]),
            "weak": weak,
            "fcStages": u["fcStages"],
            "counts": {"known": len(known), "learning": len(learning), "queued": len(queued)},
            "sources": u["sources"],
        }), 200
    except Exception as e:
        logger.error(f"[known-kanji] failed for {user_sub}: {e}", exc_info=True)
        return jsonify({"error": "Failed to compute known kanji"}), 500


@known_words_bp.route("/f-api/v1/almost-readable", methods=["GET"])
@token_required
def get_almost_readable():
    """Tanos words containing >= 1 kanji where every kanji is already known to
    the user but the word itself is neither known, learning, nor carded -
    reading is pre-solved, so these are the cheapest vocabulary wins (§3a)."""
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    generated_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

    # Kanji-based by construction - Japanese only.
    if request.args.get("lang", "jp") not in _JAPANESE_LANGS:
        return jsonify({"words": [], "knownKanji": 0, "generatedAt": generated_at}), 200

    try:
        limit = int(request.args.get("limit", 30))
    except (TypeError, ValueError):
        limit = 30
    limit = max(1, min(limit, MAX_ALMOST_READABLE))

    try:
        known_kanji = _known_kanji_set(user_sub)
        if not known_kanji:
            return jsonify(
                {"words": [], "knownKanji": 0, "generatedAt": generated_at}
            ), 200

        # Exclusion set - everything the known-words union already counts as
        # known or learning, plus any word the user holds a flashcard for
        # (a stage-0 cloned card is not "new" either).
        exclude = set()
        for doc in mecab_words_collection.find(
            {"userId": user_sub, "status": {"$in": ["known", "seen"]}},
            {"dictionary": 1, "original": 1},
        ):
            for field in ("dictionary", "original"):
                w = doc.get(field)
                if w:
                    exclude.add(w)
        for w in vocabulary_collection.distinct("vocabulary_original", _mining_query(user_sub, "jp")):
            if w:
                exclude.add(w)
        for w in flashcard_db["words"].distinct(
            "vocabulary_original", _scoped({"userId": user_sub}, "words", "jp")
        ):
            if w:
                # Normalized - a legacy 無くす_ card must exclude bare 無くす
                # from the recommendations.
                exclude.add(normalize_word(w))

        words = []
        seen_words = set()
        for level in _ALMOST_READABLE_LEVELS:
            if len(words) >= limit:
                break
            for w in jlpt_levels.words_in_level(level):
                if not w or w in seen_words or w in exclude:
                    continue
                seen_words.add(w)
                chars = list(dict.fromkeys(_KANJI_RE.findall(w)))
                if not chars or not all(ch in known_kanji for ch in chars):
                    continue
                words.append(
                    {"word": w, "jlpt": level.replace("JLPT_", ""), "kanji": chars}
                )
                if len(words) >= limit:
                    break

        return jsonify({
            "words": words,
            "knownKanji": len(known_kanji),
            "generatedAt": generated_at,
        }), 200

    except Exception as e:
        logger.error(f"[ALMOST-READABLE] failed for {user_sub}: {e}", exc_info=True)
        return jsonify({"error": "Failed to compute almost-readable words"}), 500
