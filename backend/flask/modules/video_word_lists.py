"""
Video Word Lists Module (audit §3.E / §2.3)

Server-side per-video word frequency lists. They power the comprehensibility
badges on /podcasts and, more importantly, the whole-library ranking on
/comprehensible - which can only rank a video that has a row here.

build_word_list is the single entry point: cache hit at the current
WORD_LIST_VERSION -> return it; otherwise read the cached Japanese subtitle
subtitles/{videoId}_ja.srt (written by /f-api/v1/get-subtitles and
/f-api/v1/upload-subtitles in server.py), strip SRT cue metadata, tokenize to
dictionary forms (MeCab in-process when importable, else the dictionary
service /d-api/v1/parse) and store the frequency list. No cached subtitle ->
None, surfaced by the route as 404 {"reason": "no_subtitle"} - a valid,
expected outcome the client caches as "unscorable".

Three ways a row gets created, in order of how much of the library they cover:

  POST /f-api/v1/video-word-list   one video, on demand ("Score for me")
  ensure_word_list_async           server.py calls it the moment a Japanese
                                   subtitle is cached, so studying a video is
                                   enough to make it rankable
  backfill_word_lists              the coverage cron, over the whole subtitle
                                   directory; also migrates outdated rows

The Japanese-token filter mirrors features/coverage/videoCoverage.ts so
server-side percentages stay comparable with client-side coverage chips.
"""

import logging
import os
import re
import threading
from collections import Counter
from datetime import datetime, timezone

import requests
from flask import Blueprint, request, jsonify, g
from pymongo import MongoClient

from auth import token_required

try:
    import MeCab  # Optional in dev; gracefully degrade if missing
except Exception as _me:
    MeCab = None
    logging.warning(f"MeCab not available: {_me}")

logger = logging.getLogger(__name__)

video_word_lists_bp = Blueprint("video_word_lists", __name__)

MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
client = MongoClient(MONGO_URI)
video_word_lists_collection = client["library"]["video_word_lists"]

# Fallback tokenizer service - container-to-container URL, never localhost.
DICTIONARY_SERVICE_URL = os.environ.get(
    "DICTIONARY_SERVICE_URL", "http://dictionary-db:5200"
)

VIDEO_ID_RE = re.compile(r"^[0-9A-Za-z_-]{11}$")
# Same ranges as the client tokenizer (features/coverage/videoCoverage.ts):
# keep a token only if it contains kana/kanji; drops punctuation/digits/latin.
JP_TOKEN_RE = re.compile(r"[ぁ-ゖァ-ヺー々〆㐀-䶿一-鿿]")
SRT_TIMECODE_RE = re.compile(r"^\d{2}:\d{2}:\d{2},\d{3}\s*-->")
PARSE_CHUNK_CHARS = 10000  # per-request payload for /d-api/v1/parse
# Cap on stored [word, count] rows. It has to stay well above the distinct-word
# count of a real subtitle track (a long podcast reaches ~2,000): `totalTokens`
# below counts every token, so any word dropped here lands in the denominator
# and never in the numerator. At 500 that silently capped a long video's
# coverage in the high 80s, which is below the "just right" floor on
# /comprehensible - long videos could not be recommended at all. Same limit and
# same reasoning as WORDS_LIMIT in features/epub/bookScan.ts.
MAX_WORDS = 8000
#: Bumped when the stored shape changes in a way that invalidates existing rows.
#: v1 capped MAX_WORDS at 500 against a whole-track `totalTokens`, so every v1
#: row understates coverage; build_word_list rebuilds them from the cached SRT.
WORD_LIST_VERSION = 2
#: Where server.py's get_local_subtitle_path writes, relative to the flask
#: working directory (the container mounts ./subtitles there).
SUBTITLES_DIR = "subtitles"
#: How many videos one backfill pass will tokenize. The pass runs inside the
#: app container, so it must not turn into a thundering herd against the
#: dictionary service - which is exactly what an uncapped v1 -> v2 migration
#: over a large subtitle cache would be. Anything above the cap is picked up by
#: the next pass, and by ensure_word_list_async the moment somebody opens it,
#: so a backlog drains without ever spiking.
BACKFILL_BATCH = 250


def create_indexes():
    """videoId lookup key; guarded so import never fails."""
    try:
        video_word_lists_collection.create_index("videoId", unique=True)
        logger.info("Video word lists index created successfully")
    except Exception:
        logger.exception("Error creating video_word_lists index")


create_indexes()

# Initialize MeCab tagger if module is available (same optional pattern as
# modules/video_vocabulary_analysis.py).
if MeCab is not None:
    try:
        tagger = MeCab.Tagger()
    except Exception as e:
        logging.error(f"MeCab initialization failed: {e}")
        tagger = None
else:
    tagger = None


def extract_dialogue_lines(srt_content: str):
    """Strip SRT cue metadata: index lines, timecode lines, blank lines."""
    lines = []
    for line in srt_content.splitlines():
        stripped = line.strip()
        if not stripped or stripped.isdigit() or SRT_TIMECODE_RE.match(stripped):
            continue
        lines.append(stripped)
    return lines


def _chunk_lines(lines, size=PARSE_CHUNK_CHARS):
    """Join dialogue lines into ~size-char chunks, breaking only at lines."""
    buf, buf_len = [], 0
    for ln in lines:
        if buf and buf_len + len(ln) + 1 > size:
            yield "\n".join(buf)
            buf, buf_len = [], 0
        buf.append(ln)
        buf_len += len(ln) + 1
    if buf:
        yield "\n".join(buf)


def tokenize_mecab(text: str) -> Counter:
    """In-process MeCab pass -> Counter of Japanese dictionary forms."""
    counts = Counter()
    parsed = tagger.parse(text)
    for line in parsed.split("\n"):
        if line == "EOS" or line == "":
            continue
        parts = line.split("\t")
        if len(parts) < 2:
            continue
        surface = parts[0]
        features = parts[1].split(",")
        base = features[6] if len(features) > 6 and features[6] != "*" else surface
        if JP_TOKEN_RE.search(base):
            counts[base] += 1
    return counts


def tokenize_dictionary_service(dialogue_lines) -> Counter:
    """Fallback: dictionary service /d-api/v1/parse (array of base forms)."""
    counts = Counter()
    for chunk in _chunk_lines(dialogue_lines):
        resp = requests.post(
            f"{DICTIONARY_SERVICE_URL}/d-api/v1/parse",
            json={"text": chunk},
            timeout=15,
        )
        resp.raise_for_status()
        tokens = resp.json()
        if not isinstance(tokens, list):
            raise ValueError("parse: unexpected response shape")
        for tok in tokens:
            if isinstance(tok, str) and JP_TOKEN_RE.search(tok):
                counts[tok] += 1
    return counts


#: Per language: the cached subtitle suffix and the collection (looked up by
#: name at call time so tests can swap the module attribute).
_LANGS = {
    "jp": {"suffix": "_ja.srt", "collection": "video_word_lists_collection"},
}


def normalize_lang(lang) -> str:
    """Always "jp": Japanese is the only study language (and the legacy
    default of every caller)."""
    return "jp"


def collection_for(lang="jp"):
    return globals()[_LANGS[normalize_lang(lang)]["collection"]]


def subtitle_path(video_id: str, lang: str = "jp") -> str:
    """Where server.py's get_local_subtitle_path cached this video's track."""
    return os.path.join(SUBTITLES_DIR, f"{video_id}{_LANGS[normalize_lang(lang)]['suffix']}")


def build_word_list(video_id: str, force: bool = False, lang: str = "jp"):
    """
    This video's current-version word list, building it from the cached
    subtitle when there isn't one (or when the stored row predates
    WORD_LIST_VERSION).

    Returns the stored document, or None when there is neither a row nor a
    cached subtitle to build one from - an expected outcome, not an error.
    Raises only when the tokenizer itself fails, so callers can tell "nothing
    to do" from "broken".
    """
    lang = normalize_lang(lang)
    collection = collection_for(lang)
    existing = collection.find_one({"videoId": video_id}, {"_id": 0})
    if existing and not force and existing.get("version") == WORD_LIST_VERSION:
        return existing

    srt_path = subtitle_path(video_id, lang)
    if not os.path.exists(srt_path):
        # Nothing to rebuild from. An outdated row still scores better than no
        # row at all, so serve it rather than calling the video unscorable.
        return existing

    with open(srt_path, "r", encoding="utf-8") as f:
        dialogue = extract_dialogue_lines(f.read())
    if tagger is not None:
        counts = tokenize_mecab("\n".join(dialogue))
    else:
        counts = tokenize_dictionary_service(dialogue)

    doc = {
        "videoId": video_id,
        "words": [[w, int(c)] for w, c in counts.most_common(MAX_WORDS)],
        "totalTokens": int(sum(counts.values())),
        "lang": lang,
        "version": WORD_LIST_VERSION,
        "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }
    try:
        collection.update_one(
            {"videoId": video_id}, {"$set": doc}, upsert=True
        )
    except Exception:
        # Cache write failure is non-fatal - still return the computed list.
        logger.exception(f"[VIDEO-WORD-LIST] cache write failed for {video_id}")
    return doc


def ensure_word_list(video_id: str, lang: str = "jp") -> bool:
    """Build for the side effect only; never raises. True when a list exists."""
    if not VIDEO_ID_RE.match(video_id or ""):
        return False
    try:
        return build_word_list(video_id, lang=lang) is not None
    except Exception as e:
        logger.warning("[VIDEO-WORD-LIST] build failed for %s: %s", video_id, e)
        return False


#: Videos being built right now, so a burst of requests for one video cannot
#: start a thread and a duplicate tokenizer pass each. Bounds thread count to
#: one per distinct video rather than one per request.
_inflight = set()
_inflight_lock = threading.Lock()


def ensure_word_list_async(video_id: str, lang: str = "jp") -> None:
    """
    Fire-and-forget build, for the moment a Japanese subtitle lands on disk.

    Tokenizing costs seconds, so it must stay off the subtitle response path.
    Without this hook the collection only ever grew when somebody pressed
    "Score for me" on /podcasts, which left /comprehensible ranking a corpus of
    a few dozen videos out of a subtitle cache holding far more.
    """
    key = (video_id, normalize_lang(lang))
    with _inflight_lock:
        if key in _inflight:
            return
        _inflight.add(key)

    def _run():
        try:
            ensure_word_list(video_id, lang)
        finally:
            with _inflight_lock:
                _inflight.discard(key)

    threading.Thread(target=_run, daemon=True, name=f"word-list-{video_id}").start()


def measurement_backlog(lang: str = "jp") -> dict:
    """
    How much of the cached subtitle library still has no current word list.

    /comprehensible needs this to explain itself. "212 videos cached, 43
    measured so far" is a completely different message to a learner than
    "nothing is at your level", and showing neither reads as a broken page.
    """
    lang = normalize_lang(lang)
    suffix = _LANGS[lang]["suffix"]
    try:
        cached = sum(
            1 for n in os.listdir(SUBTITLES_DIR)
            if n.endswith(suffix) and VIDEO_ID_RE.match(n[: -len(suffix)])
        )
    except OSError:
        cached = 0
    try:
        measured = collection_for(lang).count_documents(
            {"lang": lang, "version": WORD_LIST_VERSION}
        )
    except Exception:
        measured = 0
    return {
        "subtitlesCached": cached,
        "measured": measured,
        "pending": max(0, cached - measured),
    }


def backfill_word_lists(force: bool = False, limit: int = BACKFILL_BATCH, lang: str = "jp") -> dict:
    """
    Give cached Japanese subtitles a current word list, up to `limit` per pass.

    This is what turns the accumulated subtitle cache into a rankable library,
    and it is also the migration path off v1: a v1 row is rebuilt in place, so
    /comprehensible stops understating long videos as the job walks the dir.
    Cheap on repeat runs - only missing and outdated rows cost a tokenizer pass,
    and `pending` reports how many are left for the next one.
    """
    stats = {"seen": 0, "built": 0, "rebuilt": 0, "failed": 0, "pending": 0}
    try:
        names = os.listdir(SUBTITLES_DIR)
    except OSError as e:
        logger.warning("[VIDEO-WORD-LIST] subtitle dir unreadable: %s", e)
        return stats

    lang = normalize_lang(lang)
    suffix = _LANGS[lang]["suffix"]
    collection = collection_for(lang)
    for name in names:
        if not name.endswith(suffix):
            continue
        video_id = name[: -len(suffix)]
        if not VIDEO_ID_RE.match(video_id):
            continue
        stats["seen"] += 1
        existing = collection.find_one(
            {"videoId": video_id}, {"version": 1}
        )
        if not force and existing and existing.get("version") == WORD_LIST_VERSION:
            continue
        if stats["built"] + stats["rebuilt"] + stats["failed"] >= limit:
            stats["pending"] += 1
            continue
        try:
            if build_word_list(video_id, force=True, lang=lang) is not None:
                stats["rebuilt" if existing else "built"] += 1
        except Exception as e:
            stats["failed"] += 1
            logger.warning("[VIDEO-WORD-LIST] backfill failed for %s: %s", video_id, e)

    logger.info("[VIDEO-WORD-LIST] backfill (%s) %s", lang, stats)
    return stats


@video_word_lists_bp.route("/f-api/v1/video-word-list", methods=["POST"])
@token_required
def get_video_word_list():
    """Cached word frequency list for one curated video. Body: {videoId}."""
    user_sub = g.get("user", {}).get("sub", "")
    if not user_sub:
        return jsonify({"error": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    video_id = (data.get("videoId") or "").strip() if isinstance(data.get("videoId"), str) else ""
    if not VIDEO_ID_RE.match(video_id):
        return jsonify({"error": "videoId must be an 11-character YouTube id"}), 400

    try:
        doc = build_word_list(video_id, lang=normalize_lang(data.get("lang")))
    except Exception as e:
        logger.error(f"[VIDEO-WORD-LIST] tokenization failed for {video_id}: {e}", exc_info=True)
        return jsonify({"error": "Failed to tokenize subtitle"}), 502
    if doc is None:
        return jsonify({"reason": "no_subtitle"}), 404
    return jsonify(doc), 200
