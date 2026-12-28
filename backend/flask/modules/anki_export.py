"""
Export a learner's own flashcards to Anki (.apkg).

    GET /f-api/v1/anki-export
        collection  vocabulary (mined cards) | kanji | words | grammars
        lang        jp - required for mined cards (the only supported language)
        p_tag       static decks only: the level, e.g. JLPT_N5
        s_tag       mined: one source tag, a comma list (the merged Text
                    Parser deck) or "all"; static: one part or "all"
        deck        optional label for the Anki deck ("Manga", "Kanji JLPT N5")

The cards are always the caller's: every query is keyed by the token's
`sub`, never a client-supplied id. Static decks are joined with the public
e-api content the same way the review queue does it, so a card exports
exactly what the learner studies.

Why .apkg and not CSV: an .apkg is the only format Anki desktop, AnkiDroid
and AnkiMobile all import with pictures and audio inside it. A CSV import
needs the media copied into collection.media by hand.

The package:
  - three note types (Word, Kanji, Grammar) with stable ids, styled for
    light and night mode, CJK text tagged with lang= so Anki picks the right
    glyph shapes;
  - stable note GUIDs (per card), so exporting the same deck again updates
    the notes already in Anki instead of duplicating them;
  - pictures (manga panels, Netflix/Disney frames, YouTube thumbnails) and
    audio (word, sentence, grammar example, kanji) embedded, named by content
    hash so a re-import never clobbers another deck's file;
  - cards arrive as new cards: Anki schedules them from there.

Flask runs one gunicorn worker with four threads, so one export at a time
(a second gets 429 + Retry-After) and media fetching has a time budget -
past it the cards still export, just without the remaining media.
"""

import base64
import binascii
import hashlib
import html
import logging
import os
import re
import shutil
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote, urlencode, urlsplit

import requests
from flask import Blueprint, after_this_request, g, jsonify, request, send_file
from pymongo import MongoClient

from auth import token_required
from modules.flashcards import mining_deck_lang_filter
from modules.word_norm import normalize_word

try:  # the image installs it; a missing package must not take flask down
    import genanki
except ImportError:  # pragma: no cover
    genanki = None

logger = logging.getLogger(__name__)

anki_export_bp = Blueprint("anki_export", __name__)

MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
_client = MongoClient(MONGO_URI)
flashcard_db = _client["flaskFlashcardDB"]
mining_collection = _client["sentenceMining"]["vocabulary"]

_ENV = os.getenv("APP_ENV", "dev")
EXPRESS_URL = os.environ.get(
    "EXPRESS_SERVICE_URL", "http://express-db:8000" if _ENV == "prod" else "http://localhost:8000"
)
DICTIONARY_URL = os.environ.get("DICTIONARY_SERVICE_URL", "http://dictionary-db:5200")
# /audio/... and /img/... are the frontend's public files.
FRONTEND_URL = os.environ.get(
    "FRONTEND_INTERNAL_URL", "http://frontend-next:3000" if _ENV == "prod" else "http://localhost:3000"
)

STATIC_COLLECTIONS = ("kanji", "words", "grammars")
LANG_NAMES = {"jp": "Japanese"}
HTML_LANG = {"jp": "ja"}

MAX_MEDIA_BYTES = 6 * 1024 * 1024  # one file
MAX_PACKAGE_MEDIA_BYTES = 400 * 1024 * 1024  # the whole deck
MEDIA_TIME_BUDGET_S = 90
MEDIA_FETCH_TIMEOUT_S = 6
MEDIA_WORKERS = 8
# Remote pictures are fetched from these hosts only - a card's URL is user
# data, and the export must never become a way to make the server fetch
# arbitrary addresses.
REMOTE_MEDIA_HOSTS = {"img.youtube.com", "i.ytimg.com"}
MEDIA_EXTS = {"mp3", "ogg", "m4a", "wav", "jpg", "jpeg", "png", "webp", "gif"}
MIME_EXT = {
    "image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
    "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/wav": "wav",
}

_export_slot = threading.BoundedSemaphore(1)

# ---------------------------------------------------------------------------
# Note types. The ids are fixed forever: Anki matches a note type by id, so a
# changed id would add a second "Hanabira Word" on every re-import.
# ---------------------------------------------------------------------------

CSS = """
.card {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Hiragino Sans", "Hiragino Kaku Gothic ProN",
    "Noto Sans CJK JP", "Noto Sans JP", "Yu Gothic", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR",
    "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif;
  font-size: 20px; line-height: 1.55; text-align: center;
  color: #111827; background: #ffffff; padding: 12px;
}
.card.nightMode, .nightMode .card { color: #eceff4; background: #2e3440; }
.headword { font-size: 52px; font-weight: 700; line-height: 1.2; margin: 8px 0; }
.kanji { font-size: 96px; font-weight: 700; line-height: 1.1; margin: 8px 0; }
.pattern { font-size: 30px; font-weight: 700; margin: 8px 0; }
.reading { font-size: 22px; color: #4b5563; }
.meaning { font-size: 22px; margin-top: 6px; }
.sentence { font-size: 24px; margin-top: 18px; }
.sentence b { color: #4f46e5; font-weight: 700; }
.muted { font-size: 17px; color: #6b7280; margin-top: 4px; }
.small { font-size: 15px; color: #6b7280; }
.block { margin-top: 18px; }
.left { text-align: left; max-width: 640px; margin-left: auto; margin-right: auto; }
.label { font-size: 13px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: #9ca3af; }
.example { margin: 10px 0; }
.picture img { max-width: 100%; max-height: 360px; border-radius: 8px; margin-top: 16px; }
a { color: #4f46e5; text-decoration: none; }
hr#answer { border: 0; border-top: 1px solid #e5e7eb; margin: 18px 0; }
.nightMode .reading, .nightMode .muted, .nightMode .small { color: #d8dee9; }
.nightMode .label { color: #81a1c1; }
.nightMode .sentence b, .nightMode a { color: #88c0d0; }
.nightMode hr#answer { border-top-color: #4c566a; }
"""

if genanki is not None:
    WORD_MODEL = genanki.Model(
        1731850101,
        "Hanabira Word",
        fields=[{"name": n} for n in (
            "Word", "Reading", "Meaning", "Sentence", "SentenceReading", "SentenceMeaning",
            "Picture", "WordAudio", "SentenceAudio", "Extra", "Source", "Lang",
        )],
        templates=[{
            "name": "Recognition",
            "qfmt": (
                '<div class="headword" lang="{{Lang}}">{{Word}}</div>'
                '{{#Sentence}}<div class="sentence" lang="{{Lang}}">{{Sentence}}</div>{{/Sentence}}'
            ),
            "afmt": (
                '{{FrontSide}}<hr id="answer">'
                '{{#Reading}}<div class="reading" lang="{{Lang}}">{{Reading}}</div>{{/Reading}}'
                '<div class="meaning">{{Meaning}}</div>{{WordAudio}}'
                '{{#SentenceReading}}<div class="block muted" lang="{{Lang}}">{{SentenceReading}}</div>{{/SentenceReading}}'
                '{{#SentenceMeaning}}<div class="muted">{{SentenceMeaning}}</div>{{/SentenceMeaning}}'
                '{{SentenceAudio}}'
                '{{#Picture}}<div class="picture">{{Picture}}</div>{{/Picture}}'
                '{{#Extra}}<div class="block small" lang="{{Lang}}">{{Extra}}</div>{{/Extra}}'
                '{{#Source}}<div class="block small">{{Source}}</div>{{/Source}}'
            ),
        }],
        css=CSS,
    )

    KANJI_MODEL = genanki.Model(
        1731850102,
        "Hanabira Kanji",
        fields=[{"name": n} for n in (
            "Kanji", "Reading", "ExampleWord", "ExampleReading", "ExampleMeaning", "KanjiAudio", "ExampleAudio",
        )],
        templates=[{
            "name": "Recognition",
            "qfmt": '<div class="kanji" lang="ja">{{Kanji}}</div>',
            "afmt": (
                '{{FrontSide}}<hr id="answer">'
                '<div class="reading" lang="ja">{{Reading}}</div>{{KanjiAudio}}'
                '{{#ExampleWord}}<div class="block"><span class="label">Example</span>'
                '<div class="meaning" lang="ja">{{ExampleWord}}</div>'
                '{{#ExampleReading}}<div class="muted" lang="ja">{{ExampleReading}}</div>{{/ExampleReading}}'
                '<div class="muted">{{ExampleMeaning}}</div>{{ExampleAudio}}</div>{{/ExampleWord}}'
            ),
        }],
        css=CSS,
    )

    GRAMMAR_MODEL = genanki.Model(
        1731850103,
        "Hanabira Grammar",
        fields=[{"name": n} for n in ("Pattern", "Meaning", "Formation", "Explanation", "Examples", "Lang")],
        templates=[{
            "name": "Recognition",
            "qfmt": '<div class="pattern" lang="{{Lang}}">{{Pattern}}</div>',
            "afmt": (
                '{{FrontSide}}<hr id="answer">'
                '<div class="meaning">{{Meaning}}</div>'
                '{{#Formation}}<div class="block"><span class="label">Formation</span>'
                '<div class="muted" lang="{{Lang}}">{{Formation}}</div></div>{{/Formation}}'
                '{{#Examples}}<div class="block left" lang="{{Lang}}">{{Examples}}</div>{{/Examples}}'
                '{{#Explanation}}<div class="block left small">{{Explanation}}</div>{{/Explanation}}'
            ),
        }],
        css=CSS,
    )


# ---------------------------------------------------------------------------
# Text helpers - every field is HTML in Anki, so user text is escaped.
# ---------------------------------------------------------------------------

def _esc(value):
    return html.escape(value.strip()) if isinstance(value, str) else ""


def _first(d, *keys):
    for k in keys:
        v = d.get(k)
        if isinstance(v, str) and v.strip():
            return v
    return ""


def _highlight(sentence, word):
    """Escaped sentence with the headword in <b>."""
    text = _esc(sentence)
    w = _esc(word)
    if w and w in text:
        return text.replace(w, f"<b>{w}</b>", 1)
    return text


_BOLD = re.compile(r"\*\*(.+?)\*\*")


def _rich(text):
    """The light markdown grammar explanations use: **bold**, blank-line paragraphs."""
    out = _BOLD.sub(r"<b>\1</b>", _esc(text))
    return out.replace("\n\n", "<br><br>").replace("\n", "<br>")


def _tag(value):
    """Anki tags cannot hold spaces."""
    return re.sub(r"\s+", "_", value.strip())[:60] if isinstance(value, str) else ""


def _clean_label(value, fallback):
    """A deck label from the client: printable, no '::' (the hierarchy is ours), short."""
    label = value if isinstance(value, str) else ""
    label = re.sub(r"[\x00-\x1f\x7f]", "", label).replace("::", " - ").strip()[:80]
    return label or fallback


def _slug(value):
    s = re.sub(r"[^A-Za-z0-9]+", "-", value).strip("-").lower()
    return s[:60] or "deck"


def _static_lang(p_tag):
    """Static decks are Japanese; a Korean/Chinese level tag is rejected."""
    return None if p_tag.startswith(("KOREAN_", "HSK_")) else "jp"


# ---------------------------------------------------------------------------
# Media: resolve a card's picture/audio reference to bytes, fetched through
# an allow-list only, written to the package's temp dir under a hash name.
# ---------------------------------------------------------------------------

_DATA_URI = re.compile(r"^data:([\w.+/-]+);base64,(.*)$", re.S)
_SAFE_PATH = re.compile(r"^/(audio|img)/[^?#\\]+$")


def _media_source(ref):
    """('inline', mime, b64) | ('url', url, ext) | None for a card's media reference."""
    if not isinstance(ref, str) or not ref.strip():
        return None
    ref = ref.strip()
    m = _DATA_URI.match(ref)
    if m:
        ext = MIME_EXT.get(m.group(1).lower())
        return ("inline", ext, m.group(2)) if ext else None
    if ref.startswith(("http://", "https://")):
        parts = urlsplit(ref)
        if parts.scheme != "https" or parts.hostname not in REMOTE_MEDIA_HOSTS:
            return None
        ext = parts.path.rsplit(".", 1)[-1].lower() if "." in parts.path else ""
        return ("url", ref, ext) if ext in MEDIA_EXTS else None
    if ".." in ref:
        return None
    if ref.startswith("/audio/jitendex_audio/"):
        # The vocabulary audio the dictionary service serves.
        name = ref.rsplit("/", 1)[-1]
        return ("url", f"{DICTIONARY_URL}/d-api/v1/audio/{quote(name)}", "mp3")
    if ref.startswith("/d-api/v1/audio/"):
        name = ref.rsplit("/", 1)[-1]
        return ("url", f"{DICTIONARY_URL}/d-api/v1/audio/{quote(name)}", "mp3")
    if _SAFE_PATH.match(ref):
        ext = ref.rsplit(".", 1)[-1].lower() if "." in ref else ""
        return ("url", f"{FRONTEND_URL}{quote(ref)}", ext) if ext in MEDIA_EXTS else None
    return None


class MediaStore:
    """Collects a package's media: resolves refs to file names, fetches the
    remote ones concurrently under a time and size budget."""

    def __init__(self, directory):
        self.dir = directory
        self.by_ref = {}  # ref -> file name (or None when it cannot be resolved)
        self.pending = {}  # file name -> url
        self.files = []
        self.total_bytes = 0
        self.skipped = 0

    def _write(self, name, data):
        if not data or len(data) > MAX_MEDIA_BYTES or self.total_bytes + len(data) > MAX_PACKAGE_MEDIA_BYTES:
            self.skipped += 1
            return False
        with open(os.path.join(self.dir, name), "wb") as f:
            f.write(data)
        self.total_bytes += len(data)
        self.files.append(os.path.join(self.dir, name))
        return True

    def add(self, ref):
        """File name the field will reference, or "" when there is no usable media."""
        if not isinstance(ref, str) or not ref.strip():
            return ""
        if ref in self.by_ref:
            return self.by_ref[ref] or ""
        src = _media_source(ref)
        name = None
        if src and src[0] == "inline":
            _, ext, b64 = src
            try:
                data = base64.b64decode(b64, validate=False)
            except (binascii.Error, ValueError):
                data = b""
            candidate = f"hanabira_{hashlib.sha1(data).hexdigest()[:20]}.{ext}"
            if data and (candidate in self.pending or os.path.exists(os.path.join(self.dir, candidate)) or self._write(candidate, data)):
                name = candidate
        elif src:
            _, url, ext = src
            name = f"hanabira_{hashlib.sha1(url.encode()).hexdigest()[:20]}.{ext}"
            self.pending.setdefault(name, url)
        self.by_ref[ref] = name
        return name or ""

    def fetch_pending(self):
        """Fetch every remote file. Names that fail are dropped from the
        notes afterwards (see `missing`)."""
        if not self.pending:
            return
        deadline = time.monotonic() + MEDIA_TIME_BUDGET_S
        session = requests.Session()

        def fetch(item):
            name, url = item
            if time.monotonic() > deadline:
                return name, None
            try:
                resp = session.get(url, timeout=MEDIA_FETCH_TIMEOUT_S, stream=True, allow_redirects=False)
                if resp.status_code != 200:
                    return name, None
                chunks, size = [], 0
                for chunk in resp.iter_content(64 * 1024):
                    size += len(chunk)
                    if size > MAX_MEDIA_BYTES:
                        return name, None
                    chunks.append(chunk)
                body = b"".join(chunks)
                # A 200 HTML page (an SPA fallback, an error page) is not media.
                ctype = resp.headers.get("Content-Type", "")
                if ctype.startswith("text/"):
                    return name, None
                return name, body
            except requests.RequestException:
                return name, None

        with ThreadPoolExecutor(max_workers=MEDIA_WORKERS) as pool:
            for name, data in pool.map(fetch, list(self.pending.items())):
                if data is None or not self._write(name, data):
                    if data is None:
                        self.skipped += 1
                    self.pending[name] = None
        session.close()

    def ok(self, name):
        return bool(name) and self.pending.get(name, True) is not None


def _sound(store, name):
    return f"[sound:{name}]" if store.ok(name) else ""


def _image(store, name):
    return f'<img src="{name}">' if store.ok(name) else ""


# ---------------------------------------------------------------------------
# Card -> note rows. Each returns (model, [field values], guid parts, tags),
# with media as placeholders resolved after the fetch.
# ---------------------------------------------------------------------------

def _sentences(card):
    """Normalized example sentences across the corpora's shapes
    (sentence_original | jp)."""
    out = []
    for s in card.get("sentences") or []:
        if not isinstance(s, dict):
            continue
        text = _first(s, "sentence_original", "jp")
        if not text:
            continue
        out.append({
            "text": text,
            "reading": _first(s, "sentence_romaji", "romaji", "romanization", "pinyin"),
            "meaning": _first(s, "sentence_english", "en"),
            "audio": _first(s, "audio", "grammar_audio", "sentence_audio"),
            "picture": _first(s, "sentence_picture"),
            "source_url": _first(s, "source_url"),
            "source_title": _first(s, "source_title"),
            "video": _first(s, "videoUrl"),
            "start": s.get("startTime") if isinstance(s.get("startTime"), (int, float)) else None,
        })
    return out


def _source_html(card, sentence, s_tag):
    """Where the card came from, as a link when there is a safe one."""
    link = ""
    title = ""
    if sentence:
        title = sentence["source_title"]
        for candidate in (sentence["source_url"], sentence["video"]):
            if candidate.startswith("https://"):
                link = candidate
                break
        if not link and sentence["audio"].startswith("https://www.youtube.com/watch"):
            link = sentence["audio"]  # YouTube cards keep the moment URL here
        if link and sentence["start"] and "youtube.com/watch" in link and "&t=" not in link:
            link = f"{link}&t={int(sentence['start'])}s"
    for src in card.get("sources") or []:
        if isinstance(src, dict) and src.get("kind") == "manga" and not title:
            bits = [src.get("series") or "", f"vol. {src['volume']}" if src.get("volume") else "",
                    f"p. {src['page']}" if isinstance(src.get("page"), int) else ""]
            title = " · ".join(b for b in bits if b)
    label = _esc(title) or _esc(s_tag.replace("-", " ").capitalize()) if (title or link) else ""
    if link:
        return f'<a href="{html.escape(link, quote=True)}">{label or "Source"}</a>'
    return label


def _word_note(card, store, lang, s_tag, mined):
    word = normalize_word(card.get("vocabulary_original")) if not mined else _first(card, "vocabulary_original")
    if not word:
        return None
    sentences = _sentences(card)
    first = sentences[0] if sentences else None
    word_audio_ref = _first(card, "vocabulary_audio")
    if not word_audio_ref and lang == "jp":
        word_audio_ref = f"/d-api/v1/audio/v_{word}.mp3"
    if word_audio_ref.startswith("https://www.youtube.com"):
        word_audio_ref = ""
    sentence_audio_ref = first["audio"] if first and not first["audio"].startswith("http") else ""

    extra = []
    if card.get("vocabulary_traditional") and card["vocabulary_traditional"] != word:
        extra.append(f"Traditional: {_esc(card['vocabulary_traditional'])}")
    mws = card.get("measure_words")
    if isinstance(mws, list) and mws:
        extra.append("Measure words: " + "、".join(_esc(m) for m in mws if isinstance(m, str)))
    if card.get("word_type"):
        extra.append(_esc(card["word_type"]))
    if mined and _first(card, "notes"):
        extra.append(_esc(card["notes"]))
    for more in sentences[1:3]:
        line = _esc(more["text"])
        if more["meaning"]:
            line += f'<br><span class="small">{_esc(more["meaning"])}</span>'
        extra.append(line)

    return {
        "model": "word",
        "fields": {
            "Word": _esc(word),
            "Reading": _esc(_first(card, "vocabulary_simplified")),
            "Meaning": _esc(_first(card, "vocabulary_english")),
            "Sentence": _highlight(first["text"], word) if first else "",
            "SentenceReading": _esc(first["reading"]) if first else "",
            "SentenceMeaning": _esc(first["meaning"]) if first else "",
            "Extra": "<br>".join(extra),
            "Source": _source_html(card, first, s_tag) if mined else "",
            "Lang": HTML_LANG[lang],
        },
        "media": {
            "Picture": ("image", store.add(first["picture"]) if first else ""),
            "WordAudio": ("sound", store.add(word_audio_ref)),
            "SentenceAudio": ("sound", store.add(sentence_audio_ref)),
        },
        "guid": ("hanabira-mined", str(card.get("_id"))) if mined
        else ("hanabira", "words", card.get("p_tag", ""), card.get("s_tag", ""), normalize_word(word)),
    }


def _kanji_note(card, store):
    kanji = _first(card, "kanji")
    if not kanji:
        return None
    return {
        "model": "kanji",
        "fields": {
            "Kanji": _esc(kanji),
            "Reading": _esc(_first(card, "reading")),
            "ExampleWord": _esc(_first(card, "exampleWord")),
            "ExampleReading": _esc(_first(card, "exampleReading")),
            "ExampleMeaning": _esc(_first(card, "translation")),
        },
        "media": {
            "KanjiAudio": ("sound", store.add(_first(card, "k_audio"))),
            "ExampleAudio": ("sound", store.add(_first(card, "audio"))),
        },
        "guid": ("hanabira", "kanji", card.get("p_tag", ""), card.get("s_tag", ""), kanji),
    }


def _grammar_note(card, store, lang):
    title = _first(card, "title")
    if not title:
        return None
    examples = []
    for ex in card.get("examples") or []:
        if not isinstance(ex, dict):
            continue
        text = _first(ex, "jp")
        if not text:
            continue
        examples.append({
            "text": _esc(text),
            "reading": _esc(_first(ex, "romaji", "romanization", "pinyin")),
            "meaning": _esc(_first(ex, "en")),
            "audio": store.add(_first(ex, "grammar_audio", "audio")),
        })
    return {
        "model": "grammar",
        "fields": {
            "Pattern": _esc(title),
            "Meaning": _esc(_first(card, "short_explanation")),
            "Formation": _esc(_first(card, "formation")),
            "Explanation": _rich(_first(card, "long_explanation")),
            "Lang": HTML_LANG[lang],
        },
        "examples": examples,
        "guid": ("hanabira", "grammars", card.get("p_tag", ""), title),
    }


def _render_examples(examples, store):
    rows = []
    for ex in examples[:6]:
        row = f'<div class="example">{ex["text"]} {_sound(store, ex["audio"])}'
        if ex["reading"]:
            row += f'<div class="small">{ex["reading"]}</div>'
        if ex["meaning"]:
            row += f'<div class="small">{ex["meaning"]}</div>'
        rows.append(row + "</div>")
    return "".join(rows)


# ---------------------------------------------------------------------------
# Loading the caller's cards
# ---------------------------------------------------------------------------

def _fetch_static(collection, p_tag, s_tag):
    """Static rows for one deck from e-api, keyed like the review queue joins them."""
    api_path, key, id_field = {
        "kanji": ("kanji", None, "kanji"),
        "words": ("words", "words", "vocabulary_original"),
        "grammars": ("grammars", "grammars", "title"),
    }[collection]
    params = {"p_tag": p_tag}
    if s_tag and s_tag != "all":
        params["s_tag"] = s_tag

    def get(path, response_key):
        try:
            resp = requests.get(f"{EXPRESS_URL}/e-api/v1/{path}?{urlencode(params)}", timeout=15)
            payload = resp.json() if resp.status_code == 200 else None
        except (requests.RequestException, ValueError):
            return []
        if response_key and isinstance(payload, dict):
            return payload.get(response_key) or []
        return payload if isinstance(payload, list) else []

    items = get(api_path, key)
    if collection == "words":
        # /e-api/v1/words ignores its params and returns every deck.
        items = [i for i in items if i.get("p_tag") == p_tag and (s_tag in (None, "", "all") or i.get("s_tag") == s_tag)]
        if p_tag.startswith("JLPT_"):
            items = items + get("tanos_words", "words")  # vocab-quiz cards (JLPT tanos lists)

    def k(item):
        ident = item.get(id_field)
        return (item.get("p_tag"), item.get("s_tag") if collection != "grammars" else None,
                normalize_word(ident) if collection == "words" else ident)

    table = {}
    for item in items:
        table.setdefault(k(item), item)
    return table, k


def _load_cards(user_id, collection, p_tag, s_tag, lang):
    """The caller's cards for one export, as plain dicts (static joined)."""
    if collection == "vocabulary":
        query = {"userId": user_id, "p_tag": "sentence_mining", **mining_deck_lang_filter(lang)}
        if s_tag and s_tag != "all":
            tags = [t for t in s_tag.split(",") if t][:20]
            query["s_tag"] = {"$in": tags}
        return list(mining_collection.find(query).sort("_id", 1))

    query = {"userId": user_id, "p_tag": p_tag}
    if s_tag and s_tag != "all":
        query["s_tag"] = s_tag
    user_cards = list(flashcard_db[collection].find(query).sort("_id", 1))
    if not user_cards:
        return []
    table, key = _fetch_static(collection, p_tag, s_tag)
    out = []
    for doc in user_cards:
        static = table.get(key(doc))
        if not static and collection == "words":
            # tanos rows carry their own s_tag numbering - match on the word
            word = normalize_word(doc.get("vocabulary_original"))
            static = next((v for (p, _, w), v in table.items() if p == p_tag and w == word), None)
        if not static:
            continue  # static content missing: the review queue skips it too
        out.append({**static, **{k: v for k, v in doc.items() if k != "_id"}, "_id": doc["_id"]})
    return out


# ---------------------------------------------------------------------------
# The route
# ---------------------------------------------------------------------------

def build_package(user_id, collection, p_tag, s_tag, lang, label, workdir):
    """Write the .apkg into `workdir`. Returns (path, note count, media skipped)
    or (None, 0, 0) when the selection holds no cards."""
    cards = _load_cards(user_id, collection, p_tag, s_tag, lang)
    store = MediaStore(workdir)
    notes = []
    for card in cards:
        if collection == "vocabulary":
            note = _word_note(card, store, lang, card.get("s_tag") or "", mined=True)
        elif collection == "words":
            note = _word_note(card, store, lang, card.get("s_tag") or "", mined=False)
        elif collection == "kanji":
            note = _kanji_note(card, store)
        else:
            note = _grammar_note(card, store, lang)
        if note:
            note["card"] = card
            notes.append(note)
    if not notes:
        return None, 0, 0

    store.fetch_pending()

    deck_name = f"Hanabira::{LANG_NAMES[lang]}::{label}"
    deck = genanki.Deck(
        int(hashlib.sha1(deck_name.encode()).hexdigest()[:8], 16) | 1 << 30,
        deck_name,
        description=(
            "Exported from Hanabira (hanabira.org). Export the same deck again any time: "
            "Anki updates these notes instead of adding duplicates."
        ),
    )
    models = {"word": WORD_MODEL, "kanji": KANJI_MODEL, "grammar": GRAMMAR_MODEL}
    for note in notes:
        model = models[note["model"]]
        values = dict(note["fields"])
        for field, (kind, name) in note.get("media", {}).items():
            values[field] = _image(store, name) if kind == "image" else _sound(store, name)
        if note["model"] == "grammar":
            values["Examples"] = _render_examples(note["examples"], store)
        card = note["card"]
        tags = ["hanabira", f"hanabira::{LANG_NAMES[lang].lower()}"]
        for t in (card.get("s_tag") if collection == "vocabulary" else card.get("p_tag"),):
            if _tag(t):
                tags.append(f"hanabira::{_tag(t)}")
        difficulty = card.get("difficulty")
        if difficulty in ("easy", "medium", "hard"):
            tags.append(f"hanabira::rated_{difficulty}")
        deck.add_note(genanki.Note(
            model=model,
            fields=[values.get(f["name"], "") for f in model.fields],
            guid=genanki.guid_for(*note["guid"]),
            tags=tags,
        ))

    path = os.path.join(workdir, "deck.apkg")
    package = genanki.Package(deck)
    package.media_files = store.files
    package.write_to_file(path)
    return path, len(notes), store.skipped


@anki_export_bp.route("/f-api/v1/anki-export", methods=["GET"])
@token_required
def anki_export():
    user_id = g.get("user", {}).get("sub", "")
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401
    if genanki is None:
        return jsonify({"error": "Anki export is not available right now"}), 503

    collection = request.args.get("collection", "")
    s_tag = (request.args.get("s_tag") or "all").strip()
    if collection == "vocabulary":
        lang = request.args.get("lang", "")
        if lang not in LANG_NAMES:
            return jsonify({"error": "lang must be jp"}), 400
        p_tag = "sentence_mining"
        fallback = "Mined"
    elif collection in STATIC_COLLECTIONS:
        p_tag = (request.args.get("p_tag") or "").strip()
        if not p_tag or not re.fullmatch(r"[A-Za-z0-9_-]{1,60}", p_tag):
            return jsonify({"error": "p_tag is required"}), 400
        lang = _static_lang(p_tag)
        if lang is None:
            return jsonify({"error": "Only Japanese decks can be exported"}), 400
        fallback = f"{collection.capitalize()} {p_tag.replace('_', ' ')}"
    else:
        return jsonify({"error": "Invalid collection"}), 400
    if len(s_tag) > 400 or not re.fullmatch(r"[\w,.-]+", s_tag):
        return jsonify({"error": "Invalid s_tag"}), 400
    label = _clean_label(request.args.get("deck"), fallback)

    if not _export_slot.acquire(blocking=False):
        resp = jsonify({"error": "Another Anki export is being prepared. Try again in a few seconds."})
        resp.headers["Retry-After"] = "15"
        return resp, 429

    workdir = tempfile.mkdtemp(prefix="anki-export-")
    try:
        started = time.monotonic()
        path, count, skipped = build_package(user_id, collection, p_tag, s_tag, lang, label, workdir)
        if not path:
            shutil.rmtree(workdir, ignore_errors=True)
            return jsonify({"error": "There are no cards in this deck yet"}), 404
        logger.info(
            "[ANKI-EXPORT] %s %s/%s/%s: %d notes, %d media skipped, %.1fs",
            user_id[:12], collection, p_tag, s_tag[:40], count, skipped, time.monotonic() - started,
        )
    except Exception:
        shutil.rmtree(workdir, ignore_errors=True)
        logger.exception("[ANKI-EXPORT] failed")
        return jsonify({"error": "Could not build the Anki deck"}), 500
    finally:
        _export_slot.release()

    @after_this_request
    def _cleanup(response):
        # send_file streams from disk; remove the dir once the body is done.
        response.call_on_close(lambda: shutil.rmtree(workdir, ignore_errors=True))
        return response

    file_name = f"hanabira-{LANG_NAMES[lang].lower()}-{_slug(label)}.apkg"
    response = send_file(path, mimetype="application/octet-stream", as_attachment=True, download_name=file_name)
    response.headers["X-Anki-Notes"] = str(count)
    response.headers["X-Anki-Media-Skipped"] = str(skipped)
    response.headers["Access-Control-Expose-Headers"] = "Content-Disposition, X-Anki-Notes, X-Anki-Media-Skipped"
    response.headers["Cache-Control"] = "no-store"
    return response
