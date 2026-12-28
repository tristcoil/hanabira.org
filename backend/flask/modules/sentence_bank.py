"""
Sentence Bank Module (docs/COMPREHENSION_ENGINE_INSIGHTS.md §1, item 1)

i+1 sentence selection over the tokenized sentence bank:
zenRelationshipsAutomated.sentences (~8.8k, native audio) and .vocabexamples
(~1.3k, JLPT-tagged). Both carry `words: [dictionary forms]` written by
scripts/tokenize_sentence_bank.py; docs without `words` (script not yet run
in an environment) are simply skipped - an empty result is valid.

POST /f-api/v1/best-sentences
  {"word": str|null, "mode": "i1"|"i0" (default "i1"), "limit": <=20 (default 5)}
  - mode "i1" (requires word): sentences containing the target word, ranked
    by count of *other* non-known words ascending (0 first = true i+1), then
    shorter sentences first. Response rows carry that count as unknownCount.
  - mode "i0": sentences where every word is known - a random sample. No
    seen-tracking exists yet, so repeats across calls are expected (the CI
    feed follow-up owns de-duplication).
  - mode "kanji" (no word): sentences built mostly from kanji the learner has
    studied (known | learning of known_words.known_kanji_planes: kanji cards,
    drawing declarations) - fewest other kanji first.
    Rows add yourKanji, the studied kanji they contain, so the client can drop
    furigana over exactly those.
  - mode "grammar" ({"title": str}): sentences that show the grammar point
    (grammar_encounters' searchable alternatives, components in order),
    fewest unknown words first, then shorter. Rows carry unknownCount.

The known set is the "known" bucket of known_words.known_tiers (the
/f-api/v1/known-words union, Japanese only); `learning` words count as
unknown for i+1.
"""

import logging
import os
import random
import re
from datetime import datetime, timezone

from flask import Blueprint, request, jsonify, g

from modules.word_norm import normalize_word
from pymongo import MongoClient

from auth import token_required

logger = logging.getLogger(__name__)

sentence_bank_bp = Blueprint("sentence_bank", __name__)

MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
client = MongoClient(MONGO_URI)

# Known-set sources (same collections as modules/known_words.py)
mecab_words_collection = client["mecabWords"]["mecab_words"]
flashcard_words_collection = client["flaskFlashcardDB"]["words"]

MAX_LIMIT = 20
DEFAULT_LIMIT = 5
KANJI_POOL = 40
_KANJI_RE = re.compile(r"[㐀-䶿一-鿿]")



def _load_bank():
    """Tokenized sentences from both collections (display fields + word sets).

    Served from modules/sentence_corpus.py - the in-memory bridge to express,
    where the bank actually lives. The direct MongoClient read this used to do
    returned an empty collection in prod (flask's mongod has no static
    content), which is why the i+1 engine was quietly returning nothing.
    Row keys are kept as they were so _rank_i1 and the route are unchanged.
    """
    from modules.sentence_corpus import rows as corpus_rows

    return [
        {
            "original": r["jp"],
            "english": r["en"],
            "audio": r["audio"],
            "key": r["key"],
            "words": r["words"],
        }
        for r in corpus_rows()
    ]


def _known_set(user_sub):
    """The user's known Japanese words - known-words' "known" bucket."""
    from modules.known_words import known_tiers

    return known_tiers(user_sub, "jp", {
        "status": mecab_words_collection,
        "words": flashcard_words_collection,
    })["known"]


def _rank_grammar(rows, title, known, limit):
    """Sentences showing the grammar point `title`, easiest first: fewest
    words outside the known set, then shorter."""
    from modules.grammar_encounters import _match_alternative, _searchable_alternatives

    alternatives = _searchable_alternatives(title)
    scored = []
    for r in rows:
        if any(_match_alternative(r["original"], alt) for alt in alternatives):
            scored.append((len(r["words"] - known), len(r["original"]), r))
    scored.sort(key=lambda t: (t[0], t[1]))
    return [(r, unknown, None) for unknown, _length, r in scored[:limit]]


def _rank_i1(rows, word, known, limit):
    """Sentences containing `word`, best-for-learning first."""
    # The tokenizer splits suru-verbs (愛用する -> 愛用 + する), so a card
    # word like 愛用する never appears verbatim in `words`. Fall back to the
    # stem when the verbatim word matches nothing (~1/3 of bank keys).
    targets = {word}
    candidates = [r for r in rows if word in r["words"]]
    if not candidates and word.endswith("する") and len(word) > 2:
        stem = word[: -len("する")]
        targets = {stem, "する"}
        candidates = [r for r in rows if stem in r["words"]]

    scored = [
        (len(r["words"] - known - targets), len(r["original"]), r)
        for r in candidates
    ]
    scored.sort(key=lambda t: (t[0], t[1]))
    return [(r, unknown) for unknown, _length, r in scored[:limit]]


def _rank_kanji(rows, mine, limit):
    """Sentences built mostly from kanji the learner has studied.

    Fewest *other* kanji first (the bank is kanji-dense: for a beginner
    no sentence is made of studied kanji alone), then the most of theirs, then
    shorter. A random draw from the best KANJI_POOL keeps "another one" from
    repeating the same sentence.
    """
    scored = []
    for r in rows:
        chars = set(_KANJI_RE.findall(r["original"]))
        yours = chars & mine
        if not yours:
            continue
        scored.append((len(chars - mine), -len(yours), len(r["original"]), r, sorted(yours)))
    scored.sort(key=lambda t: t[:3])
    picked = random.sample(scored[:KANJI_POOL], min(limit, len(scored[:KANJI_POOL])))
    picked.sort(key=lambda t: t[:3])
    return [(r, unknown, yours) for unknown, _mine, _len, r, yours in picked]


@sentence_bank_bp.route("/f-api/v1/best-sentences", methods=["POST"])
@token_required
def best_sentences():
    """i+1 / i+0 sentence selection against the user's known-word set."""
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    mode = data.get("mode", "i1")
    if mode not in ("i1", "i0", "kanji", "grammar"):
        return jsonify({"error": 'mode must be "i1", "i0", "kanji" or "grammar"'}), 400
    title = data.get("title")
    if mode == "grammar" and not (isinstance(title, str) and title.strip()):
        return jsonify({"error": "title is required for mode grammar"}), 400
    word = data.get("word")
    if word is not None and not isinstance(word, str):
        return jsonify({"error": "word must be a string"}), 400
    # Bare form: legacy clients pass underscored SRS card keys (愛用する_),
    # which would defeat both the verbatim match and the する-stem fallback.
    word = normalize_word((word or "").strip())
    if mode == "i1" and not word:
        return jsonify({"error": "word is required for mode i1"}), 400
    try:
        limit = int(data.get("limit", DEFAULT_LIMIT))
    except (TypeError, ValueError):
        limit = DEFAULT_LIMIT
    limit = max(1, min(limit, MAX_LIMIT))

    try:
        rows = _load_bank()

        if mode == "kanji":
            # Studied = known | learning: a kanji in the learner's kanji
            # flashcards counts while it is being learned, not only once mature.
            from modules.known_words import known_kanji_planes
            planes = known_kanji_planes(user_sub)
            picked = _rank_kanji(rows, planes["known"] | planes["learning"], limit)
        elif mode == "grammar":
            picked = _rank_grammar(rows, title.strip(), _known_set(user_sub), limit)
        elif mode == "i1":
            picked = [(r, u, None) for r, u in _rank_i1(rows, word, _known_set(user_sub), limit)]
        else:
            known = _known_set(user_sub)
            pool = [r for r in rows if r["words"] <= known]
            picked = [(r, 0, None) for r in random.sample(pool, min(limit, len(pool)))]

        return jsonify({
            "sentences": [
                {
                    "original": r["original"],
                    "english": r["english"],
                    "audio": r["audio"],
                    "key": r["key"],
                    "unknownCount": unknown,
                    **({"yourKanji": yours} if yours is not None else {}),
                }
                for r, unknown, yours in picked
            ],
            "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        }), 200

    except Exception as e:
        logger.error(f"[SENTENCE-BANK] best-sentences failed for {user_sub}: {e}", exc_info=True)
        return jsonify({"error": "Failed to select sentences"}), 500
