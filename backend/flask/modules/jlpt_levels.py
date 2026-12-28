"""
Static JLPT reference data (Tanos vocabulary lists + JLPT kanji), read from
express and held in memory.

The lists live in `zenRelationshipsAutomated.tanoswords`, which is seeded into
**express-db's** mongod. flask runs its own mongod (`/data/db`, user data
only) and cannot see that database at all - so every flask module that held a
`client["zenRelationshipsAutomated"]["tanoswords"]` handle was querying an
empty collection and getting a silent, plausible-looking zero:

  - /my-knowledge JLPT coverage read "0 / 0" on every level
  - the JLPT badge was missing from every word row and from the dossier
  - /f-api/v1/almost-readable returned an empty list, always
  - knowledge-map nodes lost their JLPT tier and their fallback meaning
  - knowledge-map district labels lost their on'yomi reading
  - /f-api/v1/grammar-status reported "0 total" for every JLPT level

They are static exam lists of ~8.4k rows that never change, so the fix is not
a query per request: fetch all five levels from express once an hour and
answer from memory. That is both correct and faster than the mongo join it
replaces.

Fails soft by design. If express is unreachable the maps stay empty and every
caller degrades to exactly today's behaviour (no badge, hidden coverage,
empty feed) rather than raising.
"""

import logging
import os
import threading
import time

import requests

logger = logging.getLogger(__name__)

_env = os.getenv("APP_ENV", "dev")
_express_host = "express-db" if _env == "prod" else "localhost"
EXPRESS_BASE = os.environ.get("EXPRESS_API_URL", f"http://{_express_host}:8000")

LEVELS = ["JLPT_N5", "JLPT_N4", "JLPT_N3", "JLPT_N2", "JLPT_N1"]

#: The kanji collection only covers these three; N2/N1 were never seeded.
KANJI_LEVELS = ["JLPT_N5", "JLPT_N4", "JLPT_N3"]

#: Lower number = harder. A word listed at several levels is reported at the
#: hardest one, which is the rule every call site already applied.
_PRIORITY = {"JLPT_N1": 1, "JLPT_N2": 2, "JLPT_N3": 3, "JLPT_N4": 4, "JLPT_N5": 5}

_TTL_SECONDS = 3600
_FETCH_TIMEOUT = 10

#: After a failed rebuild, serve what we have and do not hammer express again
#: until this passes. Without it a down express turns every single request into
#: five timing-out HTTP calls, which takes /my-knowledge down with it.
_RETRY_AFTER_FAILURE = 60

#: A request that finds a *cold* index waits this long for whichever thread is
#: building it, rather than returning an empty answer. Bounded so a hung
#: express degrades the feature instead of pinning the worker's threads.
_COLD_WAIT_SECONDS = 15

_lock = threading.Lock()
_cache = {
    "at": 0.0,
    # None, not 0.0: time.monotonic() is time since boot, so a 0.0 sentinel
    # reads as "failed just now" for the first _RETRY_AFTER_FAILURE seconds of
    # machine uptime and would suppress the very first fetch.
    "failed_at": None,
    "level_of": {},     # word (either form) -> "JLPT_N3", hardest wins
    "meaning_of": {},   # word (either form) -> english gloss
    "reading_of": {},   # kanji spelling -> kana reading (Tanos vocabulary_simplified)
    "entries": {},        # "JLPT_N3" -> [(headword, {every accepted spelling})]
    "kanji_reading": {},  # kanji glyph -> on'yomi
    "grammar_total": {},  # "JLPT_N3" -> number of grammar points
}


def _fetch_level(level):
    """One level's rows from express, or None when the call fails."""
    res = requests.get(
        f"{EXPRESS_BASE}/e-api/v1/tanos_words",
        params={"p_tag": level},
        timeout=_FETCH_TIMEOUT,
    )
    res.raise_for_status()
    return res.json().get("words") or []


def _variants(field):
    """Tanos stores variant spellings joined with "/" in a single cell -
    "川/河", "いい/よい", "堅/硬/固い", "コンピュータ/コンピューター" (20 rows across the five
    lists). Indexed raw, none of them ever matches a learner's word: someone
    who knows 川 has "川" in their known set, never "川/河". Splitting is what
    makes the JLPT badge appear on those words, lets the coverage bars credit
    them, and stops /almost-readable offering "川/河" as vocabulary."""
    if not field:
        return []
    return [part for part in (p.strip() for p in field.split("/")) if part]


def _fetch_kanji_readings():
    """{glyph: on'yomi} across the seeded kanji levels. Cosmetic data (district
    labels), so a failure here degrades the label rather than the whole index -
    and an unseeded level answers 404, which is "nothing here", not an error."""
    readings = {}
    for level in KANJI_LEVELS:
        try:
            res = requests.get(
                f"{EXPRESS_BASE}/e-api/v1/kanji",
                params={"p_tag": level},
                timeout=_FETCH_TIMEOUT,
            )
            if res.status_code == 404:
                continue
            res.raise_for_status()
            for row in res.json() or []:
                glyph, reading = row.get("kanji"), row.get("reading")
                if glyph and reading and glyph not in readings:
                    readings[glyph] = reading
        except Exception as e:
            logger.warning("[JLPT] kanji readings for %s unavailable: %s", level, e)
    return readings


def _fetch_grammar_totals():
    """{"JLPT_N3": 87, ...}. Uses grammar-titles rather than grammars: it is
    the same count off a titles-only projection instead of full lesson bodies."""
    totals = {}
    for level in LEVELS:
        try:
            res = requests.get(
                f"{EXPRESS_BASE}/e-api/v1/grammar-titles",
                params={"p_tag": level},
                timeout=_FETCH_TIMEOUT,
            )
            if res.status_code >= 400:
                continue
            totals[level] = len(res.json().get("titles") or [])
        except Exception as e:
            logger.warning("[JLPT] grammar totals for %s unavailable: %s", level, e)
    return totals


def _rebuild():
    """Refetch all five levels. Leaves the previous cache in place on failure -
    a stale index beats an empty one."""
    level_of, meaning_of, reading_of, entries = {}, {}, {}, {}

    for level in LEVELS:
        try:
            rows = _fetch_level(level)
        except Exception as e:
            logger.warning("[JLPT] %s could not be fetched from %s: %s", level, EXPRESS_BASE, e)
            return False
        seen = set()
        ordered = []
        for row in rows:
            original = row.get("vocabulary_original")
            if not original:
                continue
            spellings = set(_variants(original)) | set(
                _variants(row.get("vocabulary_simplified"))
            )
            # One entry per distinct headword: the lists repeat a word across
            # sub-batches, and counting those twice inflates the denominator.
            # A variant row is still one headword - 川 and 河 are one word
            # spelled two ways, not two words to learn.
            if original not in seen:
                seen.add(original)
                ordered.append((_variants(original)[0], spellings))
            english = row.get("vocabulary_english") or ""
            # The kana reading, for surfaces that show a word before its
            # meaning (Flow's flip card). Only meaningful when it differs.
            # Both cells can be variant lists ("いい/よい"); compare split
            # forms, never the raw cell, or いい gets "いい" as its reading.
            reading_forms = _variants(row.get("vocabulary_simplified"))
            for kanji_form in _variants(original):
                reading = next((r for r in reading_forms if r and r != kanji_form), None)
                if reading and kanji_form not in reading_of and kanji_form not in reading_forms:
                    reading_of[kanji_form] = reading
            for form in spellings:
                current = level_of.get(form)
                if current is None or _PRIORITY[level] < _PRIORITY[current]:
                    level_of[form] = level
                if english and not meaning_of.get(form):
                    meaning_of[form] = english
        entries[level] = ordered

    if not any(entries.values()):
        logger.warning("[JLPT] express returned no Tanos words for any level")
        return False

    _cache.update({
        "at": time.monotonic(),
        "failed_at": None,
        "level_of": level_of,
        "meaning_of": meaning_of,
        "reading_of": reading_of,
        "entries": entries,
        "kanji_reading": _fetch_kanji_readings(),
        "grammar_total": _fetch_grammar_totals(),
    })
    logger.info(
        "[JLPT] index built from %s: %d forms, %s",
        EXPRESS_BASE,
        len(level_of),
        {lvl.replace("JLPT_", ""): len(ws) for lvl, ws in entries.items()},
    )
    return True


def _fresh():
    return bool(_cache["level_of"]) and time.monotonic() - _cache["at"] < _TTL_SECONDS


def _backing_off():
    failed_at = _cache["failed_at"]
    return failed_at is not None and time.monotonic() - failed_at < _RETRY_AFTER_FAILURE


def _ensure():
    """Refresh when stale.

    Concurrency rule: a *cold* index is worth waiting for (there is nothing to
    serve, and returning empty renders the feature as missing), a *stale* one
    is not (serving slightly old lists beats blocking the request). Flask runs
    gunicorn with threads, so without the cold wait the first few requests
    after a restart would each render a half-empty page until someone
    refreshed."""
    if _fresh():
        return

    # Back off after a failure so a down express costs one slow request a
    # minute rather than five timing-out calls on every single one.
    if _backing_off():
        return

    cold = not _cache["level_of"]
    if not _lock.acquire(timeout=_COLD_WAIT_SECONDS if cold else 0):
        return  # someone else is building; serve what is there
    try:
        if _fresh() or _backing_off():
            return
        if not _rebuild():
            _cache["failed_at"] = time.monotonic()
    finally:
        _lock.release()


def level_of(word, short=False):
    """"JLPT_N3" for a word at its hardest listed level, else None.
    `short=True` returns "N3"."""
    _ensure()
    level = _cache["level_of"].get(word)
    if level and short:
        return level.replace("JLPT_", "")
    return level


def levels_for(words, short=True):
    """{word: level} for the words that are listed; absent words are omitted."""
    _ensure()
    index = _cache["level_of"]
    out = {}
    for w in words:
        level = index.get(w)
        if level:
            out[w] = level.replace("JLPT_", "") if short else level
    return out


def level_totals():
    """{"N5": 662, ...} distinct headwords per level, or {} when unavailable."""
    _ensure()
    return {
        lvl.replace("JLPT_", ""): len(rows)
        for lvl, rows in _cache["entries"].items()
    }


def known_by_level(known_words):
    """{"N5": {"known": n, "total": t}, ...} for a set of the user's words, or
    None when the lists are unavailable.

    Two rules, both chosen to match what a learner would count:
    - membership is per level, not deduped to the hardest one, so a word
      listed at both N5 and N3 counts toward both denominators;
    - a headword counts as known if *any* of its spellings is known, so
      declaring べんきょう counts for 勉強 and 河 counts for 川. (The
      /my-knowledge bars used to match the kanji form only while the daily
      snapshot matched both - same number, two answers.)"""
    _ensure()
    if not any(_cache["entries"].values()):
        return None
    known = set(known_words)
    return {
        lvl.replace("JLPT_", ""): {
            "known": sum(1 for _, spellings in rows if spellings & known),
            "total": len(rows),
        }
        for lvl, rows in _cache["entries"].items()
    }


def meaning_of(word):
    """English gloss from the Tanos lists, or None."""
    _ensure()
    return _cache["meaning_of"].get(word) or None


def reading_of(word):
    """Kana reading from the Tanos lists, or None (kana-only words have none)."""
    _ensure()
    return _cache["reading_of"].get(word) or None


def meanings_for(words):
    """{word: gloss} for the words that have one."""
    _ensure()
    index = _cache["meaning_of"]
    return {w: index[w] for w in words if index.get(w)}


def words_in_level(level):
    """One headword per entry for "JLPT_Nx", in list order. Always a single
    real spelling - never a raw "川/河" variant cell, which callers such as
    /almost-readable would otherwise offer to a learner as a word."""
    _ensure()
    return [headword for headword, _ in _cache["entries"].get(level, [])]


def kanji_readings_for(kanji_list):
    """{glyph: on'yomi} for the JLPT kanji among `kanji_list`; others omitted
    so the caller can fall back to the bare glyph."""
    _ensure()
    index = _cache["kanji_reading"]
    return {k: index[k] for k in kanji_list if index.get(k)}


def grammar_totals():
    """{"JLPT_N3": 87, ...} grammar points per level, or {} when unavailable."""
    _ensure()
    return dict(_cache["grammar_total"])
