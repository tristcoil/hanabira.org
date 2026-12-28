"""One kanji queue: what a learner reads and saves feeds their kanji flashcards.

Kanji flashcards live in flaskFlashcardDB.kanji as {userId, kanji, p_tag,
s_tag, difficulty, srs fields} and are joined back to the static decks
(e-api /kanji) by (kanji, p_tag, s_tag).

Queueing a kanji for a learner:
  - already studied (scheduled or rated)  -> left alone: "known" / "studying"
  - a new card they already own           -> stamped queued_at: "queued"
  - no card yet                           -> cloned from the static deck that
                                             teaches it, then stamped: "queued"
  - outside the N5-N3 decks               -> "not_in_deck"

The review queue serves queued kanji ahead of every other new card, oldest
first (flashcards.py gather_new). Queueing changes the ORDER new cards come
in, never how many: learn sessions stay the size the learner picks.

Sources: POST /f-api/v1/kanji-queue (kanji pages, "Learn N new kanji" on the
reading surfaces, the parser's word panel) and every newly mined Japanese
word (sentence_mining.py calls queue_word_kanji), so the kanji of the words a
learner saves are the next kanji they learn.
"""

import logging
import os
import re
import time
from datetime import datetime

import requests
from flask import Blueprint, g, jsonify, request
from pymongo import MongoClient

from auth import token_required
from modules.flashcards import NEW_CARD_DIFFICULTIES, NEW_CARD_TAG_ORDER

logger = logging.getLogger(__name__)

kanji_queue_bp = Blueprint("kanji_queue", __name__)

MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
client = MongoClient(MONGO_URI)
flashcard_db = client["flaskFlashcardDB"]

# Same address flashcards.py uses for the static content service.
E_API_HOST = "express-db" if os.getenv("APP_ENV", "dev") == "prod" else "localhost"
E_API_PORT = 8000

KANJI_LEVELS = ("JLPT_N5", "JLPT_N4", "JLPT_N3")
MAX_PER_REQUEST = 50
# A flashcard kanji at this SRS stage or rated easy counts as known - the
# same maturity rule as /f-api/v1/known-kanji.
KNOWN_STAGE = 5

_KANJI_RE = re.compile(r"[\u4e00-\u9fff\u3400-\u4dbf]")
_HANGUL_RE = re.compile(r"[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]")

# Static deck rows [(kanji, p_tag, s_tag)], refetched after STATIC_TTL. A
# failed fetch is remembered briefly so a down e-api cannot stall every save.
STATIC_TTL = 6 * 3600
STATIC_RETRY = 60
_static = {"rows": None, "at": 0.0, "failed_at": 0.0}


def _fetch_static_rows():
    rows = []
    for p_tag in KANJI_LEVELS:
        resp = requests.get(
            f"http://{E_API_HOST}:{E_API_PORT}/e-api/v1/kanji",
            params={"p_tag": p_tag},
            timeout=3,
        )
        if resp.status_code != 200:
            raise RuntimeError(f"e-api kanji {p_tag}: HTTP {resp.status_code}")
        for item in resp.json():
            if item.get("kanji") and item.get("p_tag") and item.get("s_tag"):
                rows.append((item["kanji"], item["p_tag"], item["s_tag"]))
    return rows


def static_rows():
    """Every (kanji, p_tag, s_tag) of the N5-N3 static decks, or None."""
    now = time.monotonic()
    if _static["rows"] is not None and now - _static["at"] < STATIC_TTL:
        return _static["rows"]
    if _static["failed_at"] and now - _static["failed_at"] < STATIC_RETRY:
        return _static["rows"]  # stale is better than nothing
    try:
        _static["rows"] = _fetch_static_rows()
        _static["at"] = now
        _static["failed_at"] = 0.0
    except Exception as e:
        _static["failed_at"] = now
        logger.warning(f"[kanji-queue] static decks unavailable: {e}")
    return _static["rows"]


def deck_home(rows):
    """kanji -> (p_tag, s_tag) of the easiest deck teaching it (号 is in N4
    and N3; a learner meets it in N4)."""
    home = {}
    for kanji, p_tag, s_tag in rows or []:
        best = home.get(kanji)
        if best is None or NEW_CARD_TAG_ORDER.get(p_tag, 99) < NEW_CARD_TAG_ORDER.get(best[0], 99):
            home[kanji] = (p_tag, s_tag)
    return home


def kanji_in(text):
    """The distinct kanji of `text`, in reading order."""
    seen = []
    for ch in _KANJI_RE.findall(text or ""):
        if ch not in seen:
            seen.append(ch)
    return seen


def _is_new(doc):
    return doc.get("next_review_at") is None and doc.get("difficulty") in NEW_CARD_DIFFICULTIES


def queue_kanji(user_id, characters, word=None):
    """Queue each kanji in `characters` for `user_id`; see the module doc.

    Returns [{character, status}] in input order (duplicates folded)."""
    coll = flashcard_db["kanji"]
    now = datetime.utcnow()
    results = []
    home = None  # static decks are only needed to clone a card the learner lacks
    for ch in kanji_in("".join(characters))[:MAX_PER_REQUEST]:
        docs = list(coll.find(
            {"userId": user_id, "kanji": ch},
            {"p_tag": 1, "srs_stage": 1, "difficulty": 1, "next_review_at": 1, "queued_at": 1},
        ))
        studied = [d for d in docs if not _is_new(d)]
        if studied:
            known = any((d.get("srs_stage") or 0) >= KNOWN_STAGE or d.get("difficulty") == "easy" for d in studied)
            results.append({"character": ch, "status": "known" if known else "studying"})
            continue
        if docs:
            if not any(d.get("queued_at") for d in docs):
                # A kanji two decks teach (号: N4 and N3) is one card in the
                # queue - the easier deck's.
                first = min(docs, key=lambda d: NEW_CARD_TAG_ORDER.get(d.get("p_tag"), 99))
                stamp = {"queued_at": now}
                if word:
                    stamp["queued_word"] = word
                coll.update_one({"_id": first["_id"]}, {"$set": stamp})
            results.append({"character": ch, "status": "queued"})
            continue
        if home is None:
            home = deck_home(static_rows())
        if ch not in home:
            results.append({"character": ch, "status": "not_in_deck"})
            continue
        p_tag, s_tag = home[ch]
        fields = {"difficulty": "unknown", "queued_at": now}
        if word:
            fields["queued_word"] = word
        # Upsert on the card's identity: two saves racing on one kanji make one card.
        coll.update_one(
            {"userId": user_id, "kanji": ch, "p_tag": p_tag, "s_tag": s_tag},
            {"$setOnInsert": fields},
            upsert=True,
        )
        results.append({"character": ch, "status": "queued"})
    return results


def queue_word_kanji(user_id, word, lang=None):
    """Queue the kanji of a freshly mined word. Never raises: a save must not
    fail because its kanji could not be queued."""
    try:
        if not user_id or not isinstance(word, str):
            return []
        lang = (lang or "").lower()
        # Chinese shares the characters but not the decks; Korean has none.
        if lang in ("zh", "chinese") or lang.startswith(("ko", "kr")) or _HANGUL_RE.search(word):
            return []
        chars = kanji_in(word)
        return queue_kanji(user_id, chars, word=word) if chars else []
    except Exception as e:
        logger.warning(f"[kanji-queue] mined word {word!r} not queued: {e}")
        return []


def sync_owned_decks(user_id):
    """Clone the static kanji a learner's decks gained since they were cloned.

    The decks grew from 334 entries to all 672 N5-N3 kanji; a learner who
    cloned before that only owns the old rows. Tops up each part they own at
    least one card of - parts they never cloned stay uncloned."""
    rows = static_rows()
    if rows is None:
        return None
    coll = flashcard_db["kanji"]
    owned = {}
    for doc in coll.find({"userId": user_id, "p_tag": {"$in": list(KANJI_LEVELS)}}, {"kanji": 1, "p_tag": 1, "s_tag": 1}):
        owned.setdefault((doc.get("p_tag"), doc.get("s_tag")), set()).add(doc.get("kanji"))
    added = 0
    for kanji, p_tag, s_tag in rows:
        have = owned.get((p_tag, s_tag))
        if have is None or kanji in have:
            continue
        result = coll.update_one(
            {"userId": user_id, "kanji": kanji, "p_tag": p_tag, "s_tag": s_tag},
            {"$setOnInsert": {"difficulty": "unknown"}},
            upsert=True,
        )
        if result.upserted_id is not None:
            added += 1
        have.add(kanji)
    return added


@kanji_queue_bp.route("/f-api/v1/kanji-queue", methods=["POST"])
@token_required
def post_kanji_queue():
    """Body: {characters: "語言" | ["語", "言"], word?: "日本語"}.
    Answer: {results: [{character, status}], queued: n}."""
    user_id = g.get("user", {}).get("sub", "")
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401
    data = request.get_json(silent=True) or {}
    chars = data.get("characters")
    if isinstance(chars, list):
        chars = "".join(c for c in chars if isinstance(c, str))
    if not isinstance(chars, str) or not kanji_in(chars):
        return jsonify({"error": "characters must contain kanji"}), 400
    word = data.get("word")
    word = word[:40] if isinstance(word, str) and word.strip() else None
    try:
        results = queue_kanji(user_id, chars, word=word)
    except Exception as e:
        logger.error(f"[kanji-queue] failed for {user_id}: {e}", exc_info=True)
        return jsonify({"error": "Failed to queue kanji"}), 500
    return jsonify({
        "results": results,
        "queued": sum(1 for r in results if r["status"] == "queued"),
    }), 200


@kanji_queue_bp.route("/f-api/v1/kanji-deck-sync", methods=["POST"])
@token_required
def post_kanji_deck_sync():
    """Top up the learner's kanji decks with entries added since they cloned."""
    user_id = g.get("user", {}).get("sub", "")
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401
    try:
        added = sync_owned_decks(user_id)
    except Exception as e:
        logger.error(f"[kanji-queue] deck sync failed for {user_id}: {e}", exc_info=True)
        return jsonify({"error": "Failed to sync kanji decks"}), 500
    if added is None:
        return jsonify({"error": "Static decks unavailable"}), 503
    return jsonify({"added": added}), 200
