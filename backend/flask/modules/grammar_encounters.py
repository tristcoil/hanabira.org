"""
Grammar Encounters Module

"Where did I personally meet this grammar point?" - scans the user's own
content history for occurrences of a single grammar pattern:

  1. Watched YouTube videos (library.video_progress) whose Japanese SRT is
     already cached on disk (subtitles/{videoId}_ja.srt) - per-cue matches
     with timestamps, deep-linkable to /text-parser?...&t=<seconds>.
     Only files that already exist are read; nothing is ever downloaded
     here (downloads burn residential-proxy bandwidth and quota).
  2. SRS-mined cards (sentenceMining.vocabulary) - each card's
     sentences[].sentence_original is a sentence the user personally mined.
  3. Graded readings the user has read (login_db.lexeme_encounters rows
     with contentId "reading:<slug>") - matched against the story's
     sentencePayload fetched from express and cached in-module.

Pattern derivation mirrors express services/grammarPatterns.js
extractSearchablePatterns (kana runs from the title), with one upgrade:
when the title contains kanji, the contiguous kanji-bearing run (e.g.
"を皮切りに") is used as a literal pattern instead of loose kana tails -
far better precision. Titles whose derived patterns are all one-char or
bare particles (～は, ～から) are reported searchable: false rather than
returning noise.

Manga and EPUB text intentionally never reaches the server (privacy rule
§8.4 - only dictionary-form words + counts leave the device), so those
surfaces cannot appear here without new opt-in logging.
"""

import logging
import os
import re
import threading
import time
from datetime import datetime

import requests as http_requests
from flask import Blueprint, jsonify, g
from pymongo import MongoClient

from auth import token_required

logger = logging.getLogger(__name__)

grammar_encounters_bp = Blueprint("grammar_encounters", __name__)

# ---------------------------------------------------------------------------
# Connections
# ---------------------------------------------------------------------------
MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
client = MongoClient(MONGO_URI)
video_progress_col = client["library"]["video_progress"]
subtitle_downloads_col = client["library"]["subtitle_downloads"]
mining_col = client["sentenceMining"]["vocabulary"]
encounters_col = client["login_db"]["lexeme_encounters"]

_env = os.getenv("APP_ENV", "dev")
_express_host = "express-db" if _env == "prod" else "localhost"
EXPRESS_BASE = os.environ.get("EXPRESS_API_URL", f"http://{_express_host}:8000")

# Same relative-path convention as server.py get_local_subtitle_path()
SUBTITLE_DIR = "subtitles"

# ---------------------------------------------------------------------------
# Caps - the panel shows a curated sample, not an exhaustive index
# ---------------------------------------------------------------------------
MAX_VIDEOS_SCANNED = 40
MAX_VIDEOS_RETURNED = 8
MAX_HITS_PER_VIDEO = 3
MAX_CARDS_SCANNED = 800
MAX_CARD_HITS = 10
MAX_READINGS_SCANNED = 30
MAX_READINGS_RETURNED = 8
MAX_HITS_PER_READING = 2

# ---------------------------------------------------------------------------
# Pattern derivation from a grammar title
#
# A title like "なにも～ないです" is one PATTERN with two ordered COMPONENTS
# (なにも … ないです): a sentence only counts when every component appears in
# order. Slash-separated variants ("～ても/でも") become ALTERNATIVES - any
# one matching counts. Components are contiguous Japanese runs (kana+kanji
# in one class, so "を皮切りに" stays whole); the ～ slot splits them.
# ---------------------------------------------------------------------------
# Bare particles: a 2-char kana component in this set is never usable evidence
_PARTICLES = {"は", "が", "を", "に", "の", "で", "と", "や", "か", "も", "へ", "から", "まで"}
# Hyper-common forms that are noise as a SOLE component (とても pollutes ても,
# every polite sentence contains です/ます...). Fine inside larger components.
_COMMON_FORMS = {
    "ても", "でも", "では", "じゃ", "です", "ます", "ない", "ある", "いる",
    "する", "なる", "いく", "くる", "います", "します", "ません", "ました",
    "でした", "ください",
}
_PAREN = re.compile(r"[（(][^)）]*[)）]")
_JP_RUN = re.compile(r"[ぁ-んァ-ヶー一-龯々]{2,}")
_JP_RUN_ALL = re.compile(r"[ぁ-んァ-ヶー一-龯々]+")
_HAS_KANJI = re.compile(r"[一-龯々]")
# Dictionary-form verb endings: a component ending in one also matches via its
# stem, so 帰ります covers 帰りました and ことができる covers ことができます
_VERB_ENDINGS = "るうくぐすつぬぶむ"

MAX_TITLE_LEN = 200
MAX_ALTERNATIVES = 8


def _usable(run: str) -> bool:
    if _HAS_KANJI.search(run):
        return True
    return len(run) >= 3 or (len(run) == 2 and run not in _PARTICLES)


def _searchable_alternatives(title: str) -> list[list[str]]:
    """Ordered-component alternatives for one grammar title."""
    base = _PAREN.sub(" ", title[:MAX_TITLE_LEN])
    alternatives = []
    for part in re.split(r"[/／]", base):
        all_runs = _JP_RUN_ALL.findall(part)
        components = [r for r in _JP_RUN.findall(part) if _usable(r)]
        if not components:
            continue
        # A defining morpheme was dropped (1-char run or bare particle): what
        # remains only stands alone when one component is strong evidence by
        # itself (has kanji, or kana of 3+ chars). ～ば～ほど must not degrade
        # to a bare ほど search.
        lost = len(components) < len(all_runs)
        strong = any(_HAS_KANJI.search(c) or len(c) >= 3 for c in components)
        if lost and not strong:
            continue
        # A lone hyper-common form is noise, not evidence (とても vs ～ても)
        if len(components) == 1 and components[0] in _COMMON_FORMS:
            continue
        if components not in alternatives:
            alternatives.append(components)
        # Conjugation tolerance: strip a final dictionary-form verb ending so
        # the pattern also matches polite/past forms in real text
        stemmed = [
            c[:-1] if (len(c) >= 4 and c[-1] in _VERB_ENDINGS) else c
            for c in components
        ]
        if stemmed != components and stemmed not in alternatives:
            alternatives.append(stemmed)
    # Most specific first: more components, then more total characters
    alternatives.sort(key=lambda c: (len(c), sum(len(x) for x in c)), reverse=True)
    return alternatives[:MAX_ALTERNATIVES]


def _match_alternative(text: str, components: list[str]):
    """All components present in order -> the components, else None."""
    pos = 0
    for c in components:
        idx = text.find(c, pos)
        if idx < 0:
            return None
        pos = idx + len(c)
    return components


def _match(text: str, alternatives: list[list[str]]):
    for components in alternatives:
        if _match_alternative(text, components):
            return components
    return None


# ---------------------------------------------------------------------------
# SRT parsing (cached per videoId + file mtime)
# ---------------------------------------------------------------------------
_TIME_RE = re.compile(r"^(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->")
_VIDEO_ID_RE = re.compile(r"(?:v=|\/)([0-9A-Za-z_-]{11})(?:\?|&|$)")
_SAFE_VIDEO_ID = re.compile(r"^[0-9A-Za-z_-]{1,20}$")

_srt_cache: dict[str, tuple[float, list]] = {}
_srt_lock = threading.Lock()
_SRT_CACHE_MAX = 256


def _parse_srt(content: str) -> list[dict]:
    """SRT text -> [{"start": seconds, "text": "..."}] per cue."""
    cues = []
    start = None
    lines: list[str] = []

    def flush():
        nonlocal start, lines
        if start is not None and lines:
            cues.append({"start": start, "text": " ".join(lines)})
        start = None
        lines = []

    for raw in content.splitlines():
        line = raw.strip().lstrip("﻿")
        m = _TIME_RE.match(line)
        if m:
            flush()
            start = int(m[1]) * 3600 + int(m[2]) * 60 + int(m[3]) + int(m[4]) / 1000.0
        elif not line:
            flush()
        elif start is None:
            continue  # cue index line (or stray header)
        else:
            lines.append(line)
    flush()
    return cues


def _cues_for(video_id: str, path: str) -> list[dict]:
    try:
        mtime = os.path.getmtime(path)
    except OSError:
        return []
    with _srt_lock:
        cached = _srt_cache.get(video_id)
        if cached and cached[0] == mtime:
            return cached[1]
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            cues = _parse_srt(f.read())
    except OSError:
        return []
    with _srt_lock:
        if len(_srt_cache) >= _SRT_CACHE_MAX:
            _srt_cache.pop(next(iter(_srt_cache)))
        _srt_cache[video_id] = (mtime, cues)
    return cues


# ---------------------------------------------------------------------------
# Source scanners
# ---------------------------------------------------------------------------

def _video_title(user_id: str, video_id: str):
    doc = subtitle_downloads_col.find_one(
        {"userId": user_id, "videoId": video_id, "title": {"$exists": True, "$ne": ""}},
        {"_id": 0, "title": 1, "channel": 1},
        sort=[("timestamp", -1)],
    )
    return doc if doc else None


def _scan_videos(user_id: str, alternatives: list[list[str]]) -> list[dict]:
    docs = video_progress_col.find(
        {"userId": user_id},
        {"_id": 0, "videoUrl": 1, "title": 1, "lastWatched": 1},
    ).sort("lastWatched", -1).limit(MAX_VIDEOS_SCANNED)

    results = []
    seen_ids: set[str] = set()
    for doc in docs:
        m = _VIDEO_ID_RE.search(doc.get("videoUrl") or "")
        if not m:
            continue
        vid = m.group(1)
        if not _SAFE_VIDEO_ID.match(vid) or vid in seen_ids:
            continue
        seen_ids.add(vid)  # url variants of one video collapse to one entry
        path = os.path.join(SUBTITLE_DIR, f"{vid}_ja.srt")
        if not os.path.exists(path):
            continue  # never trigger a download - disk cache only
        hits = []
        for cue in _cues_for(vid, path):
            m = _match(cue["text"], alternatives)
            if m:
                hits.append({"text": cue["text"], "startSeconds": int(cue["start"]), "matched": m})
                if len(hits) >= MAX_HITS_PER_VIDEO:
                    break
        if not hits:
            continue
        title = doc.get("title") or ""
        channel = ""
        if not title:
            meta = _video_title(user_id, vid)
            if meta:
                title = meta.get("title", "")
                channel = meta.get("channel", "")
        results.append({
            "videoId": vid,
            "videoUrl": f"https://www.youtube.com/watch?v={vid}",
            "title": title or f"YouTube video {vid}",
            "channel": channel,
            "lastWatched": doc.get("lastWatched"),
            "hits": hits,
        })
        if len(results) >= MAX_VIDEOS_RETURNED:
            break
    return results


def _scan_cards(user_id: str, alternatives: list[list[str]]) -> list[dict]:
    # $nin keeps missing/None/""/"jp" (peers treat missing/"" as Japanese);
    # filtering foreign cards left in a shared database mongo-side +
    # newest-first keeps the scan window the user's most recent Japanese
    # cards instead of their oldest 800 raw docs
    cursor = mining_col.find(
        {"userId": user_id, "lang": {"$nin": ["ko", "kr", "zh"]}},
        {"sentences.sentence_picture": 0},  # up to 500 KB base64 per sentence
    ).sort("_id", -1).limit(MAX_CARDS_SCANNED)

    hits = []
    for doc in cursor:
        for s in doc.get("sentences", []):
            text = s.get("sentence_original") or ""
            m = _match(text, alternatives)
            if m:
                hits.append({
                    "cardId": str(doc.get("_id", "")),
                    "word": doc.get("vocabulary_original", ""),
                    "wordEnglish": doc.get("vocabulary_english", ""),
                    "sentence": text,
                    "english": s.get("sentence_english", ""),
                    "audio": s.get("sentence_audio", ""),
                    "videoUrl": s.get("videoUrl", ""),
                    "startTime": s.get("startTime", 0),
                    "sTag": doc.get("s_tag", ""),
                    "notes": doc.get("notes", ""),
                    "matched": m,
                })
                break  # one hit per card is enough
        if len(hits) >= MAX_CARD_HITS:
            break
    return hits


# Story sentences are static content - cache like grammar_graph's static graph.
# Failures (express down, 5xx) get a short negative TTL instead of the 6h one
# so a transient outage neither blanks the section for hours nor triggers a
# full sequential fan-out on every panel open.
_story_cache: dict[str, tuple[float, list]] = {}
_story_fail_cache: dict[str, float] = {}
_story_lock = threading.Lock()
_STORY_CACHE_TTL = 6 * 3600
_STORY_FAIL_TTL = 60
_STORY_CACHE_MAX = 512


def _story_sentences(slug: str) -> list[dict]:
    now = time.time()
    with _story_lock:
        cached = _story_cache.get(slug)
        if cached and now - cached[0] < _STORY_CACHE_TTL:
            return cached[1]
        failed_at = _story_fail_cache.get(slug)
        if failed_at and now - failed_at < _STORY_FAIL_TTL:
            return []

    sentences: list[dict] = []
    cacheable = False
    try:
        resp = http_requests.get(
            f"{EXPRESS_BASE}/e-api/v1/reading", params={"key": slug},
            timeout=(1, 3),  # same-host/compose hop - fail fast
        )
        if resp.ok:
            doc = resp.json() or {}
            payload = doc.get("sentencePayload") or []
            if payload:
                sentences = [
                    {
                        "japanese": s.get("japanese", ""),
                        "translation": s.get("translation", ""),
                        "audioPath": s.get("audioPath", ""),
                    }
                    for s in payload
                ]
            else:
                jp = doc.get("japaneseText") or []
                en = doc.get("englishTranslation") or []
                sentences = [
                    {"japanese": p, "translation": en[i] if i < len(en) else "", "audioPath": ""}
                    for i, p in enumerate(jp)
                ]
            cacheable = True
        elif resp.status_code == 404:
            cacheable = True  # story genuinely absent - [] is its correct value
        else:
            logger.warning(f"Reading fetch for {slug} returned {resp.status_code}")
    except Exception as e:
        logger.warning(f"Reading fetch failed for {slug}: {e}")

    with _story_lock:
        if cacheable:
            if len(_story_cache) >= _STORY_CACHE_MAX:
                _story_cache.pop(next(iter(_story_cache)))
            _story_cache[slug] = (now, sentences)
            _story_fail_cache.pop(slug, None)
        else:
            if len(_story_fail_cache) >= _STORY_CACHE_MAX:
                _story_fail_cache.pop(next(iter(_story_fail_cache)))
            _story_fail_cache[slug] = now
    return sentences


def _scan_readings(user_id: str, alternatives: list[list[str]]) -> list[dict]:
    pipeline = [
        # "^reading:" does not match "reading-ko:" / "custom:" / "word-relations:"
        {"$match": {"userId": user_id, "source": "reading", "contentId": {"$regex": "^reading:"}}},
        {"$group": {"_id": "$contentId", "title": {"$first": "$contentTitle"}, "lastAt": {"$max": "$lastAt"}}},
        {"$sort": {"lastAt": -1}},
        {"$limit": MAX_READINGS_SCANNED},
    ]
    results = []
    # Wall-clock budget: on a cold story cache each miss costs a network
    # fetch; stop starting new ones after ~5s so one request can't stall
    deadline = time.monotonic() + 5.0
    for row in encounters_col.aggregate(pipeline):
        if time.monotonic() > deadline:
            break
        slug = row["_id"].split(":", 1)[1]
        hits = []
        for s in _story_sentences(slug):
            m = _match(s["japanese"], alternatives)
            if m:
                hits.append({
                    "text": s["japanese"],
                    "english": s.get("translation", ""),
                    "audio": s.get("audioPath", ""),
                    "matched": m,
                })
                if len(hits) >= MAX_HITS_PER_READING:
                    break
        if not hits:
            continue
        last_at = row.get("lastAt")
        results.append({
            "slug": slug,
            "title": row.get("title") or slug,
            "lastReadAt": last_at.isoformat() + "Z" if isinstance(last_at, datetime) else None,
            "hits": hits,
        })
        if len(results) >= MAX_READINGS_RETURNED:
            break
    return results


# ---------------------------------------------------------------------------
# Route
# ---------------------------------------------------------------------------

@grammar_encounters_bp.route("/f-api/v1/grammar-encounters/<path:title>", methods=["GET"])
@token_required
def get_grammar_encounters(title: str):
    """
    Personal occurrences of one grammar point across the user's content.

    Response:
      {
        "title": "...", "searchable": bool,
        "patterns": ["なにも…ないです", ...],   // display form per alternative
        "videos":   [{videoId, videoUrl, title, channel, lastWatched,
                      hits: [{text, startSeconds, matched: [component,...]}]}],
        "cards":    [{cardId, word, wordEnglish, sentence, english, audio,
                      videoUrl, startTime, sTag, notes, matched}],
        "readings": [{slug, title, lastReadAt,
                      hits: [{text, english, audio, matched}]}],
        "generatedAt": "<iso8601>"
      }
    """
    user_id = g.get("user", {}).get("sub", "")
    generated_at = datetime.utcnow().isoformat() + "Z"

    alternatives = _searchable_alternatives(title)
    if not alternatives:
        return jsonify({
            "title": title, "searchable": False, "patterns": [],
            "videos": [], "cards": [], "readings": [],
            "generatedAt": generated_at,
        }), 200

    return jsonify({
        "title": title,
        "searchable": True,
        "patterns": ["…".join(c) for c in alternatives],
        "videos": _scan_videos(user_id, alternatives),
        "cards": _scan_cards(user_id, alternatives),
        "readings": _scan_readings(user_id, alternatives),
        "generatedAt": generated_at,
    }), 200
