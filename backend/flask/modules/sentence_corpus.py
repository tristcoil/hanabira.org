"""
The tokenized sentence bank, in memory, fetched from express.

flask runs its own mongod and cannot see zenRelationshipsAutomated (see the
flask-cannot-see-static-mongo note and modules/jlpt_levels.py). Until this
module, modules/sentence_bank.py read that collection through a local
MongoClient and got an empty answer in prod - the i+1 engine failed quietly
as "no sentences". This is the bridge: GET /e-api/v1/sentence-bank once an
hour, answer from memory.

Availability rules are the ones jlpt_levels.py learned the hard way, and each
has a test there; they are reproduced rather than imported so the two caches
cannot take each other down:
  - failure backoff: a down express costs one slow request a minute, not a
    timing-out call on every request;
  - cold-wait vs stale-serve: a cold corpus is worth blocking on (bounded);
    a stale one is served as-is;
  - the failed_at sentinel is None, never 0.0.

Row shape (both collections unified):
  {id, source: "bank"|"example", jp, en, romaji, audio, key, level,
   words: frozenset}
"""

import logging
import os
import threading
import time

import requests

from modules.word_norm import normalize_word

logger = logging.getLogger(__name__)

_env = os.getenv("APP_ENV", "dev")
_express_host = "express-db" if _env == "prod" else "localhost"
EXPRESS_BASE = os.environ.get("EXPRESS_API_URL", f"http://{_express_host}:8000")

_TTL_SECONDS = 3600
_FETCH_TIMEOUT = 20
_RETRY_AFTER_FAILURE = 60
_COLD_WAIT_SECONDS = 15

_lock = threading.Lock()
_cache = {"at": 0.0, "failed_at": None, "rows": []}


def _fetch():
    res = requests.get(f"{EXPRESS_BASE}/e-api/v1/sentence-bank", timeout=_FETCH_TIMEOUT)
    res.raise_for_status()
    return res.json() or {}


def _row(doc, source):
    jp = doc.get("jp")
    words = doc.get("words")
    if not jp or not words:
        return None
    # The bank's `key` still carries the legacy underscore namespace
    # (愛用する_); the tokenizer output does not. Normalise so a key can be
    # matched against words[] and shown to a learner as-is.
    key = normalize_word(doc.get("key")) if doc.get("key") else None
    return {
        "id": str(doc.get("id") or ""),
        "source": source,
        "jp": jp,
        "en": doc.get("en") or None,
        "romaji": doc.get("romaji") or None,
        "audio": doc.get("audio") or None,
        "key": key or None,
        "level": doc.get("level") or None,
        "words": frozenset(w for w in words if isinstance(w, str) and w),
    }


def _rebuild():
    """Leaves the previous corpus in place on failure - stale beats empty."""
    try:
        payload = _fetch()
    except Exception as e:
        logger.warning("[SENTENCE-CORPUS] fetch from %s failed: %s", EXPRESS_BASE, e)
        return False

    rows = []
    seen = set()
    for source, key in (("bank", "sentences"), ("example", "vocabexamples")):
        for doc in payload.get(key) or []:
            row = _row(doc, source)
            # The bank has duplicate originals (5,191 distinct of 8,852) -
            # keep the first, which is also what sentence_bank always did.
            if row and row["jp"] not in seen:
                seen.add(row["jp"])
                rows.append(row)

    if not rows:
        logger.warning("[SENTENCE-CORPUS] express returned no tokenized sentences")
        return False

    _cache.update({"at": time.monotonic(), "failed_at": None, "rows": rows})
    logger.info("[SENTENCE-CORPUS] loaded %d sentences from %s", len(rows), EXPRESS_BASE)
    return True


def _fresh():
    return bool(_cache["rows"]) and time.monotonic() - _cache["at"] < _TTL_SECONDS


def _backing_off():
    failed_at = _cache["failed_at"]
    return failed_at is not None and time.monotonic() - failed_at < _RETRY_AFTER_FAILURE


def _ensure():
    if _fresh():
        return
    if _backing_off():
        return
    cold = not _cache["rows"]
    if not _lock.acquire(timeout=_COLD_WAIT_SECONDS if cold else 0):
        return
    try:
        if _fresh() or _backing_off():
            return
        if not _rebuild():
            _cache["failed_at"] = time.monotonic()
    finally:
        _lock.release()


def rows():
    """Every tokenized sentence. Empty (never None) when express is unreachable
    and nothing has been loaded yet - callers hide the feature, never 500."""
    _ensure()
    return _cache["rows"]
