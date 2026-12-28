import os
import json
import logging
import tempfile
import threading
from flask_pymongo import PyMongo
import time

import concurrent.futures
from datetime import datetime as _datetime, timezone as _timezone

import requests
from flask import Flask, request, jsonify, g
from flask_cors import CORS


import re
from youtube_transcript_api import YouTubeTranscriptApi
from youtube_transcript_api.formatters import SRTFormatter
from youtube_transcript_api.proxies import GenericProxyConfig


from auth import token_required  # attaches the static local user (no auth)
from modules.subtitle_quota import init_subtitle_quota_manager
from modules.subtitle_segmentation_quota import (
    init_subtitle_segmentation_quota_manager,
)
from modules.subtitle_translation_quota import (
    init_subtitle_translation_quota_manager,
)

# ANSI color codes for terminal output
class Colors:
    GREEN = '\033[92m'
    YELLOW = '\033[93m'
    BLUE = '\033[94m'
    CYAN = '\033[96m'
    RED = '\033[91m'
    RESET = '\033[0m'
    BOLD = '\033[1m'

# Per-video download lock registry.
# Prevents multiple concurrent gunicorn workers (or async requests) from
# simultaneously downloading the same subtitle via the residential proxy,
# which would multiply proxy bandwidth usage without any benefit.
# Key: video_id  →  Value: threading.Lock()
_subtitle_download_locks: dict = {}
_subtitle_locks_meta_lock = threading.Lock()  # guards _subtitle_download_locks dict


def _get_video_lock(video_id: str) -> threading.Lock:
    """Return (or create) a per-video threading lock."""
    with _subtitle_locks_meta_lock:
        if video_id not in _subtitle_download_locks:
            _subtitle_download_locks[video_id] = threading.Lock()
        return _subtitle_download_locks[video_id]

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(threadName)s : %(message)s",
)

app = Flask(__name__)

# Initialize subtitle quota manager - fail hard if DB is unavailable
subtitle_quota_manager = None
try:
    subtitle_quota_manager = init_subtitle_quota_manager(app)
    app.logger.info("Subtitle quota manager initialized successfully")
except Exception as e:
    app.logger.critical(f"Failed to initialize subtitle quota manager: {e}")
    raise RuntimeError("Subtitle quota manager initialization failed - check MongoDB") from e

# Initialize subtitle segmentation quota/audit manager
subtitle_segmentation_quota_manager = None
try:
    subtitle_segmentation_quota_manager = init_subtitle_segmentation_quota_manager(app)
    app.logger.info("Subtitle segmentation quota manager initialized successfully")
except Exception as e:
    app.logger.critical(f"Failed to initialize subtitle segmentation quota manager: {e}")
    raise RuntimeError("Subtitle segmentation quota manager initialization failed") from e

# Initialize subtitle translation quota/audit manager
subtitle_translation_quota_manager = None
try:
    subtitle_translation_quota_manager = init_subtitle_translation_quota_manager(app)
    app.logger.info("Subtitle translation quota manager initialized successfully")
except Exception as e:
    app.logger.critical(f"Failed to initialize subtitle translation quota manager: {e}")
    raise RuntimeError("Subtitle translation quota manager initialization failed") from e

# ----------------------------
# 1. Configuration
# ----------------------------
app.config.from_object("config.Config")  # Load from Config class in config.py


# Manga page images can be several MB; raise the limit to 32 MB so that
# /f-api/v1/mokuro-ocr can accept full-page base64 payloads.
app.config["MAX_CONTENT_LENGTH"] = 32 * 1024 * 1024  # 32 MB


# Database configuration
app.config["MONGO_URI_FLASKFLASHCARDDATABASE"] = (
    "mongodb://localhost:27017/flaskFlashcardDB"
)
mongo_flaskFlashcardDB = PyMongo(app, uri="mongodb://localhost:27017/flaskFlashcardDB")

# Validate MongoDB connectivity at startup
from pymongo import MongoClient as _StartupMongoClient
try:
    _startup_client = _StartupMongoClient("mongodb://localhost:27017/", serverSelectionTimeoutMS=5000)
    _startup_client.admin.command('ping')
    app.logger.info("MongoDB connectivity verified at startup")
    _startup_client.close()
except Exception as e:
    app.logger.critical(f"MongoDB is not reachable at startup: {e}")
    raise RuntimeError("MongoDB connectivity check failed at startup") from e

# ---------------------------------- Global vars ----------------------------------------------

flask_port = 5100

# Determine the environment (dev or prod) to use the correct port
# Reading environment variable with a default value of "dev"
# env var is baked into Dockerfile
env = os.getenv("APP_ENV", "dev")  # prod/dev
port = "8000"  # port of static DB container
host = "host.docker.internal" if env == "prod" else "localhost"


# --- universal API endpoints ---- #


# curl -X GET http://localhost:5100/health
@app.route("/health", methods=["GET"])
def health_check():
    # Responds with a simple JSON message and a 200 OK status
    return jsonify({"message": "OK"}), 200


# ----------------------------
# 2. Logger Configuration
# ----------------------------
logging.basicConfig(level=logging.INFO)
app.logger.setLevel(logging.INFO)
logger = logging.getLogger(__name__)

# CORS: there is no login, so only pages served from this machine may call the
# API from a browser. With "*", any website open in the user's browser could
# read, export or delete their data. The app itself does not need CORS: it calls
# the API on its own origin (the Next.js server passes requests on).
LOCAL_ORIGINS = r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$"
CORS(app, origins=[LOCAL_ORIGINS])


def create_youtube_transcript_api():
    """
    Creates a YouTubeTranscriptApi instance with proxy configuration if available.
    Handles cases where PROXIES is:
    - None
    - Empty dict {}
    - Dict with http/https proxy URLs
    """
    proxies = app.config.get("PROXIES")
    
    # Check if proxies is a non-empty dict with actual proxy URLs
    if proxies and isinstance(proxies, dict) and len(proxies) > 0:
        http_url = proxies.get("http")
        https_url = proxies.get("https")
        
        # Only create proxy config if at least one URL is provided
        if http_url or https_url:
            try:
                proxy_config = GenericProxyConfig(
                    http_url=http_url,
                    https_url=https_url
                )
                app.logger.info(f"{Colors.BLUE}Using PROXY - http={bool(http_url)}, https={bool(https_url)}{Colors.RESET}")
                return YouTubeTranscriptApi(proxy_config=proxy_config)
            except Exception as e:
                app.logger.warning(f"{Colors.RED}Proxy config failed: {e}. Falling back to direct connection.{Colors.RESET}")
    
    # No proxy configuration or empty dict
    app.logger.debug(f"{Colors.CYAN}Direct connection (no proxy){Colors.RESET}")
    return YouTubeTranscriptApi()

def extract_video_id(url):
    """
    Extracts the video ID from a YouTube URL.
    Supports ALL known YouTube URL formats including mobile app shares.
    """
    app.logger.debug(f"Extracting video ID from URL: {url}")
    
    try:
        from urllib.parse import urlparse, parse_qs
        parsed = urlparse(url if '://' in url else f'https://{url}')
        hostname = (parsed.hostname or '').replace('www.', '')
        
        if hostname == 'youtu.be':
            video_id = parsed.path.lstrip('/')
            if re.match(r'^[0-9A-Za-z_-]{11}$', video_id):
                return video_id
        
        if hostname in ('youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com'):
            qs = parse_qs(parsed.query)
            if 'v' in qs and qs['v']:
                video_id = qs['v'][0]
                if re.match(r'^[0-9A-Za-z_-]{11}$', video_id):
                    return video_id
            
            path_parts = [p for p in parsed.path.split('/') if p]
            if len(path_parts) >= 2 and path_parts[0] in ('embed', 'v', 'shorts', 'live', 'e'):
                video_id = path_parts[1]
                if re.match(r'^[0-9A-Za-z_-]{11}$', video_id):
                    return video_id
    except Exception as e:
        app.logger.debug(f"URL parsing failed, falling back to regex: {e}")
    
    regex = r"(?:v=|\/|v=)([0-9A-Za-z_-]{11})(?:\?|&|#|$)"
    match = re.search(regex, url)
    if match:
        return match.group(1)
    
    app.logger.error(f"Failed to extract video ID from URL: {url}")
    raise ValueError("Invalid YouTube URL.")

from modules.subtitle_langs import SUBTITLE_LANGS, SUBTITLE_LANG_LABEL, caption_codes, chosen_caption_code


def download_and_format_transcript(video_id, language, timeout=10):
    """
    Downloads the transcript for the given video_id and language,
    formats it to SRT using SRTFormatter, and returns the SRT string.
    Enforces a timeout using a ThreadPoolExecutor. `language` is a study
    language or an exact code.
    """
    app.logger.debug(f"Starting transcript download for video '{video_id}' in language '{language}'.")
    formatter = SRTFormatter()
    ytt_api = create_youtube_transcript_api()
    
    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as executor:
        future = executor.submit(
            ytt_api.fetch,
            video_id,
            languages=caption_codes(language)
        )
        fetched_transcript = future.result(timeout=timeout)
    
    app.logger.debug(f"Transcript downloaded successfully for video '{video_id}' in language '{language}'.")
    srt_formatted = formatter.format_transcript(fetched_transcript)
    app.logger.debug(f"Transcript formatted to SRT for video '{video_id}' in language '{language}'.")
    return srt_formatted


def _ensure_video_word_list_async(video_id, language="ja"):
    """
    Queue a word-list build for a video whose Japanese subtitle just landed.

    /comprehensible ranks library.video_word_lists, and nothing else fills it
    on its own - before this hook a row only appeared when somebody pressed
    "Score for me" on /podcasts, so the ranked library was a fraction of the
    subtitle cache. Best effort by design: the build runs on a daemon thread
    and a failure here must never affect the subtitle response.
    """
    try:
        from modules.video_word_lists import ensure_word_list_async
        ensure_word_list_async(video_id, {"ja": "jp"}[language])
    except Exception as e:
        app.logger.warning(f"Could not queue word-list build for '{video_id}': {e}")


def get_local_subtitle_path(video_id, language):
    """
    Returns the local file path for the subtitle for a given video and language.
    Creates the 'subtitles' directory if it does not exist.
    """
    # Validate video_id to prevent path traversal attacks
    if not re.match(r'^[0-9A-Za-z_-]{1,20}$', video_id):
        raise ValueError(f"Invalid video_id format: {video_id}")
    if not re.match(r'^[a-z]{2}$', language):
        raise ValueError(f"Invalid language format: {language}")
    directory = "subtitles"
    if not os.path.exists(directory):
        os.makedirs(directory)
        app.logger.debug(f"Created directory for subtitles: {directory}")
    file_path = os.path.join(directory, f"{video_id}_{language}.srt")
    app.logger.debug(f"Local subtitle file path for video '{video_id}', language '{language}': {file_path}")
    return file_path


def _subtitle_meta_path(video_id: str, language: str) -> str:
    return os.path.join("subtitles", f"{video_id}_{language}.meta.json")


def write_subtitle_meta(video_id: str, language: str, source: str) -> None:
    """Persist native/auto source for a subtitle file so it can be served from cache."""
    try:
        with open(_subtitle_meta_path(video_id, language), "w", encoding="utf-8") as f:
            json.dump({"source": source}, f)
    except Exception:
        pass  # Non-fatal


def read_subtitle_meta(video_id: str, language: str):
    """Return the cached subtitle source ('native'/'auto') or None."""
    try:
        path = _subtitle_meta_path(video_id, language)
        if os.path.exists(path):
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f).get("source")
    except Exception:
        pass
    return None


def get_subtitle(video_id, language, timeout=10, retries=1, return_meta=False):
    """
    Retrieves subtitles for a given video and language.
    
    First, it checks if a subtitle file already exists locally.
    If it exists, it returns the file content.
    Otherwise, it attempts to download and format the transcript,
    saving the result to a file for future use.
    
    The download process is retried 'retries' times before failing.
    A per-video lock prevents concurrent workers from downloading the
    same subtitle simultaneously, which would multiply proxy bandwidth usage.
    
    Returns:
        By default: Tuple of (content, was_cached)
        If return_meta=True: Tuple of (content, was_cached, meta)
        where meta includes attempts and retries used.
    """
    file_path = get_local_subtitle_path(video_id, language)
    
    if os.path.exists(file_path):
        app.logger.debug(f"************** Local subtitle found for video '{video_id}' in language '{language}'. Reading from file.")
        # A track cached before the hook below existed still has no word list,
        # so /comprehensible cannot rank it. Checking costs one indexed lookup
        # when the row is already current, and this way the ranked library
        # heals as people study rather than only when the cron runs.
        if language in SUBTITLE_LANGS:
            _ensure_video_word_list_async(video_id, language)
        with open(file_path, "r", encoding="utf-8") as f:
            content = f.read()
            app.logger.debug(f"Read local subtitle file for video '{video_id}' in language '{language}'.")
            if return_meta:
                return content, True, {"attempts": 0, "retries": 0, "language": language}
            return content, True  # Return tuple with cache flag

    # Acquire a per-video lock so only one worker downloads a given video+language pair.
    # Other workers that arrive while the download is in progress will wait, then
    # find the file already written and serve it from cache - no extra proxy call.
    video_lock = _get_video_lock(f"{video_id}_{language}")
    with video_lock:
        # Double-check after acquiring the lock - another worker may have
        # already written the file while we were waiting.
        if os.path.exists(file_path):
            app.logger.debug(f"Subtitle for '{video_id}' ({language}) was written by concurrent worker - serving from cache.")
            with open(file_path, "r", encoding="utf-8") as f:
                content = f.read()
            if return_meta:
                return content, True, {"attempts": 0, "retries": 0, "language": language}
            return content, True

        last_exception = None
        for attempt in range(retries):
            try:
                app.logger.debug(f"Attempt {attempt + 1} to download subtitle for video '{video_id}' in language '{language}'.")
                srt_text = download_and_format_transcript(video_id, language, timeout=timeout)
                # Atomic write: write to temp file then rename to prevent corruption from concurrent requests
                temp_path = file_path + ".tmp"
                with open(temp_path, "w", encoding="utf-8") as f:
                    f.write(srt_text)
                os.rename(temp_path, file_path)
                app.logger.debug(f"Subtitle downloaded and saved to {file_path} for video '{video_id}' in language '{language}'.")
                if language in SUBTITLE_LANGS:
                    _ensure_video_word_list_async(video_id, language)
                if return_meta:
                    attempts = attempt + 1
                    return srt_text, False, {
                        "attempts": attempts,
                        "retries": max(0, attempts - 1),
                        "language": language,
                    }
                return srt_text, False  # Return tuple with cache flag (not cached)
            except Exception as e:
                last_exception = e
                app.logger.error(f"Attempt {attempt + 1} for {language} transcript failed for video '{video_id}': {e}")
                time.sleep(0.3)
        app.logger.error(f"All attempts failed for video '{video_id}' in language '{language}'.")
        raise last_exception


# --- MODIFIED/NEW: DeepL Translation Functions ---


# 5000
# Akane
# curl -X POST http://localhost:5100/f-api/v1/get-subtitles   -H "Content-Type: application/json"   -d '{"videoUrl": "https://www.youtube.com/watch?v=eShOGfMx9FI"}'
# Bite Size Japanese
# curl -X POST http://localhost:5100/f-api/v1/get-subtitles   -H "Content-Type: application/json"   -d '{"videoUrl": "https://www.youtube.com/watch?v=nD2UpSFdd-A"}'

@app.route("/f-api/v1/get-subtitles", methods=["OPTIONS", "POST"])
@token_required
def get_subtitles_route():
    """
    Expects a JSON payload with a "videoUrl" key.

    For the provided YouTube URL, it:
      - Extracts the video ID.
      - Retrieves local subtitle files if available (counts as cached).
      - Downloads Japanese subtitles (mandatory).
      - For English subtitles, it first checks if a local file exists.
        If not, it then verifies if an English transcript is available on YouTube
        using the proxy configuration and detailed logging.
      - Logs all requests to MongoDB with cache status
    """
    if request.method == "OPTIONS":
        return jsonify({"message": "Preflight OK"}), 200

    data = request.get_json()
    if not data or "videoUrl" not in data:
        app.logger.error("Request missing 'videoUrl'.")
        return jsonify({"error": "Missing videoUrl in request"}), 400

    video_url = data["videoUrl"]
    # Get target language - default to 'ja' (Japanese) for backwards compatibility
    target_language = data.get("targetLanguage", "ja")
    if target_language not in SUBTITLE_LANGS:
        target_language = "ja"  # Fallback to Japanese for invalid values
    
    app.logger.info(f"Received request for subtitles with URL: {video_url}, target language: {target_language}")

    # Get user ID from token (set by @token_required decorator)
    user_payload = g.get("user", {})
    user_id = user_payload.get("sub", "unknown")
    user_email = user_payload.get("email", None)  # Extract email for audit logging

    try:
        video_id = extract_video_id(video_url)
    except ValueError:
        return jsonify({"error": "Invalid video URL"}), 400

    # ------------------------------------------------------------------
    # FAST PATH: if every subtitle file is already on disk, serve from
    # local cache immediately - zero proxy / VPN calls.
    # ------------------------------------------------------------------
    _primary_path_pre   = get_local_subtitle_path(video_id, target_language)
    _en_path_pre        = get_local_subtitle_path(video_id, "en")
    _no_en_marker_fast  = os.path.join("subtitles", f"{video_id}_no_en.marker")
    _en_resolved_fast   = os.path.exists(_en_path_pre) or os.path.exists(_no_en_marker_fast)
    # Marker written when primary-language subtitles are confirmed unavailable
    # (music videos, movies with no CC, etc.) - skip all proxy calls entirely.
    _no_primary_marker  = os.path.join("subtitles", f"{video_id}_{target_language}.nosubs.marker")

    if os.path.exists(_no_primary_marker):
        app.logger.info(
            f"{Colors.CYAN}FAST-NOSUBS - '{video_id}' has no {target_language} subtitles (cached marker), zero proxy call{Colors.RESET}"
        )
        return jsonify({"videoId": video_id, "subtitles": {target_language: None, "en": None}}), 404

    if os.path.exists(_primary_path_pre) and _en_resolved_fast:
        app.logger.info(
            f"{Colors.CYAN}FAST-CACHE - serving '{video_id}' from local disk, no proxy call{Colors.RESET}"
        )
        _fast_subtitles: dict = {}
        _fast_langs: list = []
        with open(_primary_path_pre, "r", encoding="utf-8") as _f:
            _fast_subtitles[target_language] = _f.read()
        _fast_langs.append(target_language)
        if os.path.exists(_en_path_pre):
            with open(_en_path_pre, "r", encoding="utf-8") as _f:
                _fast_subtitles["en"] = _f.read()
            _fast_langs.append("en")
        else:
            _fast_subtitles["en"] = None  # no_en_marker exists

        if subtitle_quota_manager:
            subtitle_quota_manager.log_download(
                user_id=user_id,
                video_id=video_id,
                video_url=video_url,
                cached=True,
                languages=_fast_langs,
                user_email=user_email,
                metadata={
                    "targetLanguage": target_language,
                    "requestedLanguages": [target_language, "en"],
                    "englishSourceLanguage": None,
                    "thumbnailUrl": f"https://img.youtube.com/vi/{video_id}/hqdefault.jpg",
                    "primaryAttempts": 0,
                    "primaryRetries": 0,
                    "englishAttempts": 0,
                    "englishRetries": 0,
                    "totalAttempts": 0,
                    "retryCount": 0,
                    "proxyListCalls": 0,
                },
            )
        _fast_meta = {
            target_language: read_subtitle_meta(video_id, target_language),
            "en": read_subtitle_meta(video_id, "en"),
        }
        return jsonify({"videoId": video_id, "subtitles": _fast_subtitles, "subtitleMeta": _fast_meta})

    subtitles = {}
    languages_retrieved = []
    was_cached = True  # Assume cached until we download something
    primary_meta = {"attempts": 0, "retries": 0, "language": target_language}
    english_meta = {"attempts": 0, "retries": 0, "language": "en"}
    english_source_lang = None
    # Track proxy list() calls separately - these consume proxy bandwidth but are
    # not counted in attempts/retries and were previously invisible in the dashboard.
    proxy_list_calls = 0
    
    # Language label for error messages
    lang_label = SUBTITLE_LANG_LABEL[target_language]

    # Retrieve primary language (Japanese) subtitles
    try:
        app.logger.info(f"Retrieving {lang_label} subtitles for video '{video_id}'.")
        primary_content, primary_was_cached, primary_meta = get_subtitle(
            video_id,
            target_language,
            timeout=10,
            retries=3,
            return_meta=True,
        )
        subtitles[target_language] = primary_content
        languages_retrieved.append(target_language)
        if not primary_was_cached:
            was_cached = False  # Mark as not cached if we downloaded
        
        # Color-coded logging
        if primary_was_cached:
            app.logger.info(f"{Colors.GREEN}{lang_label} subtitles CACHED for video '{video_id}'{Colors.RESET}")
        else:
            app.logger.info(f"{Colors.YELLOW}{lang_label} subtitles DOWNLOADED for video '{video_id}'{Colors.RESET}")
    except Exception as e:
        error_msg = str(e)
        app.logger.error(f"Failed to retrieve {lang_label} subtitles for video '{video_id}': {e}")

        # Write a marker for cases where the video simply has no primary-language
        # subtitles - music videos, films with no CC, etc.  This prevents every
        # subsequent rewatch from burning proxy bandwidth retrying a hopeless fetch.
        # We do NOT write a marker for "Video unavailable" - that's a transient state
        # (video may come back, or the URL may just be wrong).
        _no_primary_marker_path = os.path.join("subtitles", f"{video_id}_{target_language}.nosubs.marker")
        if "No transcripts found" in error_msg or "No transcript" in error_msg:
            try:
                os.makedirs("subtitles", exist_ok=True)
                with open(_no_primary_marker_path, "w", encoding="utf-8") as _mf:
                    _mf.write("unavailable")
                app.logger.info(
                    f"{Colors.YELLOW}Wrote nosubs marker for '{video_id}' ({target_language}) - will skip proxy on future requests{Colors.RESET}"
                )
            except Exception as _me:
                app.logger.warning(f"Could not write nosubs marker for '{video_id}': {_me}")
            return jsonify({"error": f"This video does not have {lang_label} subtitles available."}), 404
        elif "Video unavailable" in error_msg:
            return jsonify({"error": "This video is unavailable or has been removed."}), 404
        else:
            # Transient failure (network error, timeout, etc.) - do NOT write a marker
            # so the next request will retry normally.
            return jsonify({"error": f"Failed to retrieve {lang_label} subtitles: {error_msg}"}), 500

    # Retrieve English subtitles
    english_file_path = get_local_subtitle_path(video_id, "en")
    # Marker file written after confirming YouTube has no English subtitles for this video.
    # This avoids a redundant list() API call on every subsequent request.
    no_en_marker_path = os.path.join("subtitles", f"{video_id}_no_en.marker")
    if os.path.exists(english_file_path):
        app.logger.info(f"{Colors.GREEN}English subtitles CACHED (local file) for video '{video_id}'{Colors.RESET}")
        with open(english_file_path, "r", encoding="utf-8") as f:
            subtitles["en"] = f.read()
        languages_retrieved.append("en")
        english_meta = {"attempts": 0, "retries": 0, "language": "en"}
        english_source_lang = "en"
    elif os.path.exists(no_en_marker_path):
        app.logger.info(f"{Colors.CYAN}English subtitles KNOWN UNAVAILABLE (cached marker) for video '{video_id}' - skipping YouTube list call{Colors.RESET}")
        subtitles["en"] = None
    else:
        try:
            # Use proxy for this list() call - we only reach here when English has
            # not been resolved yet, so a proxy call is unavoidable.
            ytt_api = create_youtube_transcript_api()
            transcript_list = ytt_api.list(video_id)
            proxy_list_calls += 1  # This call goes through the residential proxy

            app.logger.debug(f"Transcript list retrieved: {transcript_list}")

            # Gather all available language codes (manual + auto)
            available_manual = [t.language_code for t in transcript_list._manually_created_transcripts.values()]
            available_auto   = [t.language_code for t in transcript_list._generated_transcripts.values()]
            all_langs = set(available_manual + available_auto)
            app.logger.debug(f"Available transcript languages: {all_langs}")

            # Persist native/auto source for primary language so the FAST PATH can return it
            _, primary_source = chosen_caption_code(target_language, available_manual, available_auto)
            if primary_source:
                write_subtitle_meta(video_id, target_language, primary_source)

            # First, prefer exactly "en"
            if "en" in all_langs:
                chosen_lang = "en"
                app.logger.debug("Exact 'en' transcript found.")
            else:
                # Otherwise, pick the first variant that starts with "en-"
                fallback = next((lang for lang in all_langs if lang.startswith("en-")), None)
                if fallback:
                    chosen_lang = fallback
                    app.logger.debug(f"No plain 'en' – using fallback '{fallback}'.")
                else:
                    chosen_lang = None
                    app.logger.debug("No English (or en-*) transcript available.")

            # Persist native/auto source for English so it can be returned from cache later
            if chosen_lang:
                en_source = "native" if chosen_lang in available_manual else "auto"
                write_subtitle_meta(video_id, "en", en_source)
        except Exception as e:
            app.logger.error(f"Error while checking available transcripts: {e}", exc_info=True)
            chosen_lang = None

        # ----------------------------
        # Then replace the existing 'if has_en:' block with this:
        #
        if chosen_lang:
            # Pause briefly to avoid hammering the API
            time.sleep(1.1)
            _en_download_ok = False
            try:
                app.logger.info(
                    f"Retrieving subtitles for video '{video_id}' in language '{chosen_lang}'."
                )
                # For en-variants (e.g. "en-US", "en-GB"), download using the variant
                # code but save/cache under the canonical "en" key so lookups work.
                if chosen_lang == "en":
                    en_content, en_cached, english_meta = get_subtitle(
                        video_id,
                        "en",
                        timeout=10,
                        retries=3,  # 3 attempts - mirrors primary-language retry count
                        return_meta=True,
                    )
                else:
                    # chosen_lang is an en-variant like "en-US" - can't pass to
                    # get_subtitle because the path validator only accepts 2-letter codes.
                    # Download directly and save under "en" with a 3-attempt retry loop.
                    en_file_path = get_local_subtitle_path(video_id, "en")
                    _en_last_exc = None
                    _en_attempts = 0
                    for _en_attempt in range(3):
                        try:
                            en_content = download_and_format_transcript(video_id, chosen_lang, timeout=10)
                            # Atomic write
                            temp_path = en_file_path + ".tmp"
                            with open(temp_path, "w", encoding="utf-8") as f:
                                f.write(en_content)
                            os.rename(temp_path, en_file_path)
                            _en_attempts = _en_attempt + 1
                            _en_last_exc = None
                            break
                        except Exception as _exc:
                            _en_last_exc = _exc
                            _en_attempts = _en_attempt + 1
                            app.logger.error(
                                f"en-variant attempt {_en_attempt + 1}/3 failed for '{video_id}' ({chosen_lang}): {_exc}"
                            )
                            time.sleep(0.3)
                    if _en_last_exc is not None:
                        raise _en_last_exc
                    en_cached = False
                    english_meta = {"attempts": _en_attempts, "retries": max(0, _en_attempts - 1), "language": chosen_lang}

                subtitles["en"] = en_content
                languages_retrieved.append("en")
                english_source_lang = chosen_lang
                _en_download_ok = True
                if not en_cached:
                    was_cached = False  # Mark as not cached if we downloaded
                
                # Color-coded logging
                if en_cached:
                    app.logger.info(f"{Colors.GREEN}English subtitles ({chosen_lang}) CACHED for video '{video_id}'{Colors.RESET}")
                else:
                    app.logger.info(f"{Colors.YELLOW}English subtitles ({chosen_lang}) DOWNLOADED for video '{video_id}'{Colors.RESET}")
            except Exception as e:
                app.logger.error(
                    f"{Colors.RED}Error retrieving subtitles for video '{video_id}' in '{chosen_lang}' after all retries: {e}{Colors.RESET}"
                )
                subtitles["en"] = None

            # If all download attempts failed, write the no_en marker so future
            # rewatches skip the proxy list() call entirely and save VPN bandwidth.
            if not _en_download_ok:
                app.logger.warning(
                    f"{Colors.YELLOW}Writing no_en marker for '{video_id}' - English listed but consistently undownloadable{Colors.RESET}"
                )
                try:
                    os.makedirs("subtitles", exist_ok=True)
                    with open(no_en_marker_path, "w", encoding="utf-8") as _f:
                        _f.write("fetch_failed")
                except Exception as _e:
                    app.logger.warning(f"Could not write no_en marker for '{video_id}': {_e}")
        else:
            app.logger.warning(f"{Colors.RED}No English transcripts available for video '{video_id}' - writing no_en marker{Colors.RESET}")
            subtitles["en"] = None
            # Write a marker so future requests skip the YouTube list() call entirely.
            try:
                os.makedirs("subtitles", exist_ok=True)
                with open(no_en_marker_path, "w", encoding="utf-8") as _f:
                    _f.write("unavailable")
            except Exception as _e:
                app.logger.warning(f"Could not write no_en marker for '{video_id}': {_e}")

    # Log the request to MongoDB (regardless of cache status)
    if subtitle_quota_manager:
        total_attempts = int(primary_meta.get("attempts", 0)) + int(english_meta.get("attempts", 0))
        total_retries = int(primary_meta.get("retries", 0)) + int(english_meta.get("retries", 0))
        requested_languages = [target_language, "en"]
        thumbnail_url = f"https://img.youtube.com/vi/{video_id}/hqdefault.jpg"
        subtitle_quota_manager.log_download(
            user_id=user_id,
            video_id=video_id,
            video_url=video_url,
            cached=was_cached,
            languages=languages_retrieved,
            user_email=user_email,
            metadata={
                "targetLanguage": target_language,
                "requestedLanguages": requested_languages,
                "englishSourceLanguage": english_source_lang,
                "thumbnailUrl": thumbnail_url,
                "primaryAttempts": int(primary_meta.get("attempts", 0)),
                "primaryRetries": int(primary_meta.get("retries", 0)),
                "englishAttempts": int(english_meta.get("attempts", 0)),
                "englishRetries": int(english_meta.get("retries", 0)),
                "totalAttempts": total_attempts,
                "retryCount": total_retries,
                # Number of proxy list() calls made to check English availability.
                # Each call routes through the residential proxy and consumes bandwidth
                # even when no subtitle is ultimately downloaded (cached=True requests).
                "proxyListCalls": proxy_list_calls,
            },
        )
    
    # Final summary with color
    user_display = f"{user_email or user_id}"
    if was_cached:
        app.logger.info(
            f"{Colors.CYAN}CACHED REQUEST - Returning subtitles for video '{video_id}' "
            f"to user {user_display} (languages={languages_retrieved}){Colors.RESET}"
        )
    else:
        app.logger.info(
            f"{Colors.YELLOW}NEW DOWNLOAD - Returning subtitles for video '{video_id}' "
            f"to user {user_display} (languages={languages_retrieved}){Colors.RESET}"
        )
    return jsonify({
        "videoId": video_id,
        "subtitles": subtitles,
        "subtitleMeta": {
            target_language: read_subtitle_meta(video_id, target_language),
            "en": read_subtitle_meta(video_id, "en"),
        },
    })


# ---------------------------------- Subtitle Quota Statistics Endpoints --------------------------------- #

@app.route("/f-api/v1/subtitle-stats/user", methods=["GET"])
@token_required
def get_user_subtitle_stats():
    """
    Get subtitle download statistics for the authenticated user.
    Query params: days (default: 30)
    """
    if not subtitle_quota_manager:
        return jsonify({"error": "Quota manager not available"}), 503
    
    user_payload = g.get("user", {})
    user_id = user_payload.get("sub", "unknown")
    
    days = request.args.get("days", default=30, type=int)
    stats = subtitle_quota_manager.get_user_stats(user_id, days)
    
    return jsonify(stats)


@app.route("/f-api/v1/subtitle-segmentation-stats/user", methods=["GET"])
@token_required
def get_user_segmentation_stats():
    """
    Get AI subtitle segmentation usage statistics for the authenticated user.
    Query params: days (default: 30)
    """
    if not subtitle_segmentation_quota_manager:
        return jsonify({"error": "Segmentation quota manager not available"}), 503

    user_payload = g.get("user", {})
    user_id = user_payload.get("sub", "unknown")
    days = request.args.get("days", default=30, type=int)

    stats = subtitle_segmentation_quota_manager.get_user_stats(user_id, days)
    return jsonify(stats)


@app.route("/f-api/v1/subtitle-translation-stats/user", methods=["GET"])
@token_required
def get_user_translation_stats():
    """
    Get AI subtitle translation usage statistics for the authenticated user.
    Query params: days (default: 30)
    """
    if not subtitle_translation_quota_manager:
        return jsonify({"error": "Translation quota manager not available"}), 503

    user_payload = g.get("user", {})
    user_id = user_payload.get("sub", "unknown")
    days = request.args.get("days", default=30, type=int)

    stats = subtitle_translation_quota_manager.get_user_stats(user_id, days)
    return jsonify(stats)


@app.route("/f-api/v1/subtitle-stats/history", methods=["GET"])
@token_required
def get_user_subtitle_history():
    """
    Get detailed subtitle download history for the authenticated user with YouTube metadata.
    Query params: 
      - limit (default: 50, max: 200)
      - days (default: 30)
    
    Returns list of downloads with video metadata (title, channel, thumbnail).
    Fetches metadata from YouTube oEmbed API.
    """
    if not subtitle_quota_manager:
        return jsonify({"error": "Quota manager not available"}), 503
    
    user_payload = g.get("user", {})
    user_id = user_payload.get("sub", "unknown")
    
    limit = min(request.args.get("limit", default=50, type=int), 200)
    days = request.args.get("days", default=30, type=int)
    
    try:
        from datetime import datetime, timedelta
        import requests as req_lib
        
        cutoff_date = datetime.utcnow() - timedelta(days=days)
        
        # Fetch from MongoDB with metadata (including cached title/channel if available).
        # Rows the user cleared or deleted are still in the collection (see
        # clear_user_subtitle_history) and are only left out of this list.
        all_downloads = list(subtitle_quota_manager.collection.find(
            {
                "userId": user_id,
                "timestamp": {"$gte": cutoff_date},
                "hiddenFromHistory": {"$ne": True}
            },
            {
                "_id": 0,
                "videoId": 1,
                "videoUrl": 1,
                "cached": 1,
                "languages": 1,
                "timestamp": 1,
                "title": 1,
                "channel": 1
            }
        ).sort("timestamp", -1))
        
        # Deduplicate by videoId - keep only the most recent occurrence of each video
        seen_videos = {}
        for download in all_downloads:
            video_id = download.get("videoId")
            if video_id and video_id not in seen_videos:
                seen_videos[video_id] = download
        
        # Convert to list and limit results
        downloads = list(seen_videos.values())[:limit]
        
        # Enrich with YouTube metadata using concurrent requests for better performance
        from concurrent.futures import ThreadPoolExecutor, as_completed
        
        def fetch_video_metadata(download):
            """Fetch metadata for a single video"""
            video_id = download.get("videoId", "")
            video_url = download.get("videoUrl", "")
            
            # Add basic YouTube data
            download["thumbnail"] = f"https://img.youtube.com/vi/{video_id}/mqdefault.jpg"
            download["watchUrl"] = f"https://www.youtube.com/watch?v={video_id}"
            download["immersionUrl"] = f"/text-parser?type=youtube&url=https://www.youtube.com/watch?v={video_id}"
            
            # Format timestamp early to ensure consistent type for sorting
            if "timestamp" in download and hasattr(download["timestamp"], 'isoformat'):
                download["timestamp"] = download["timestamp"].isoformat()
            
            # Check if metadata is already cached in MongoDB
            if download.get("title") and download.get("channel"):
                # Already have cached metadata, no need to fetch
                return download
            
            # Fetch metadata from YouTube oEmbed API if not cached
            try:
                oembed_url = f"https://www.youtube.com/oembed?url={video_url}&format=json"
                response = req_lib.get(oembed_url, timeout=3)
                if response.status_code == 200:
                    metadata = response.json()
                    title = metadata.get("title", "Unknown Title")
                    channel = metadata.get("author_name", "Unknown Channel")
                    download["title"] = title
                    download["channel"] = channel
                    
                    # Cache metadata in MongoDB for future requests
                    try:
                        subtitle_quota_manager.collection.update_many(
                            {"userId": user_id, "videoId": video_id},
                            {"$set": {"title": title, "channel": channel}}
                        )
                    except Exception as cache_err:
                        app.logger.warning(f"Failed to cache metadata for {video_id}: {cache_err}")
                else:
                    download["title"] = "Unknown Title"
                    download["channel"] = "Unknown Channel"
            except Exception as e:
                app.logger.warning(f"Failed to fetch metadata for video {video_id}: {e}")
                download["title"] = "Unknown Title"
                download["channel"] = "Unknown Channel"
            
            return download
        
        # Fetch metadata concurrently with a max of 10 workers
        with ThreadPoolExecutor(max_workers=10) as executor:
            future_to_download = {executor.submit(fetch_video_metadata, download): download for download in downloads}
            enriched_downloads = []
            for future in as_completed(future_to_download):
                try:
                    enriched_downloads.append(future.result())
                except Exception as e:
                    app.logger.error(f"Error enriching download: {e}")
            
            # Sort by timestamp to maintain order
            enriched_downloads.sort(key=lambda x: x.get("timestamp", ""), reverse=True)
        
        return jsonify({
            "userId": user_id,
            "downloads": enriched_downloads,
            "count": len(enriched_downloads),
            "limit": limit,
            "days": days
        })
        
    except Exception as e:
        app.logger.error(f"Error fetching subtitle history for user {user_id}: {e}")
        return jsonify({"error": "Failed to fetch history"}), 500


@app.route("/f-api/v1/subtitle-stats/history", methods=["DELETE"])
@token_required
def clear_user_subtitle_history():
    """
    Clear all subtitle download history for the authenticated user.
    The records are hidden from the history list, not deleted: the usage
    statistics count the same documents. The 90-day TTL index expires them.
    
    Returns success message with count of hidden records (as deletedCount).
    """
    if not subtitle_quota_manager:
        return jsonify({"error": "Quota manager not available"}), 503
    
    user_payload = g.get("user", {})
    user_id = user_payload.get("sub", "unknown")
    
    try:
        # Hide all records for this user (already hidden ones are not recounted)
        result = subtitle_quota_manager.collection.update_many(
            {"userId": user_id, "hiddenFromHistory": {"$ne": True}},
            {"$set": {"hiddenFromHistory": True}}
        )
        deleted_count = result.modified_count
        
        app.logger.info(f"Cleared subtitle history for user {user_id}: {deleted_count} records hidden")
        
        return jsonify({
            "success": True,
            "userId": user_id,
            "deletedCount": deleted_count,
            "message": f"Successfully cleared {deleted_count} video records from history"
        })
        
    except Exception as e:
        app.logger.error(f"Error clearing subtitle history for user {user_id}: {e}")
        return jsonify({"error": "Failed to clear history"}), 500


@app.route("/f-api/v1/subtitle-stats/video/<video_id>", methods=["DELETE"])
@token_required
def delete_user_subtitle_video(video_id):
    """
    Delete all records for a specific video from the authenticated user's history.
    Like clear_user_subtitle_history this only hides them: they keep counting
    in the usage statistics.
    
    Args:
        video_id: YouTube video ID to delete
    
    Returns success message with count of hidden records (as deletedCount).
    """
    if not subtitle_quota_manager:
        return jsonify({"error": "Quota manager not available"}), 503
    
    user_payload = g.get("user", {})
    user_id = user_payload.get("sub", "unknown")
    
    if not video_id:
        return jsonify({"error": "Video ID is required"}), 400
    
    if not re.match(r'^[0-9A-Za-z_-]{1,20}$', video_id):
        return jsonify({"error": "Invalid video ID format"}), 400
    
    try:
        # Hide all records for this user and video
        result = subtitle_quota_manager.collection.update_many(
            {
                "userId": user_id,
                "videoId": video_id,
                "hiddenFromHistory": {"$ne": True}
            },
            {"$set": {"hiddenFromHistory": True}}
        )
        deleted_count = result.modified_count
        
        if deleted_count == 0:
            app.logger.warning(f"No records found for user {user_id} and video {video_id}")
            return jsonify({
                "success": False,
                "message": "Video not found in history"
            }), 404
        
        app.logger.info(f"Deleted video {video_id} from history for user {user_id}: {deleted_count} records hidden")
        
        return jsonify({
            "success": True,
            "userId": user_id,
            "videoId": video_id,
            "deletedCount": deleted_count,
            "message": "Successfully deleted video from history"
        })
        
    except Exception as e:
        app.logger.error(f"Error deleting video {video_id} for user {user_id}: {e}")
        return jsonify({"error": "Failed to delete video"}), 500


# ------------------------------------------------------------------------- #


# ---------------------------------- end of YouTube subtitles endpoint logic --------------------------------- #


# ---------------------------------- Subtitle upload endpoint --------------------------------- #
@app.route("/f-api/v1/upload-subtitles", methods=["OPTIONS", "POST"])
@token_required
def upload_subtitles_route():
    """
    Accepts JSON payload: { "videoUrl": str, "lang": "ja"|"en", "srtContent": str }
    Persists the provided SRT content on disk under subtitles/{videoId}_{lang}.srt.

    Returns 200 with { videoId, lang, saved: true } on success, or
    { saved: false, reason: "already_cached" } when the video already has
    subtitles in that language (uploads never replace the shared cache).
    """
    if request.method == "OPTIONS":
        # Preflight CORS
        return jsonify({"message": "Preflight OK"}), 200
    data = request.get_json(silent=True)
    if not data:
        return jsonify({"error": "Missing JSON body"}), 400

    video_url = data.get("videoUrl")
    lang = data.get("lang")
    srt_content = data.get("srtContent")

    if not video_url or not isinstance(video_url, str):
        return jsonify({"error": "Missing or invalid 'videoUrl'"}), 400
    if not lang or not isinstance(lang, str):
        return jsonify({"error": "Missing or invalid 'lang'"}), 400
    if lang not in SUBTITLE_LANGS + ("en",):
        return jsonify({"error": "Unsupported 'lang'. Only 'ja' and 'en' are allowed."}), 400
    if not srt_content or not isinstance(srt_content, str) or not srt_content.strip():
        return jsonify({"error": "Missing or empty 'srtContent'"}), 400

    # Optional: basic size guard (2 MiB)
    try:
        byte_size = len(srt_content.encode("utf-8"))
    except Exception:
        byte_size = len(srt_content)
    if byte_size > 2 * 1024 * 1024:
        return jsonify({"error": "Subtitle file too large (limit 2 MiB)"}), 413

    # Basic SRT safety/format validation
    # 1) Reject binary nulls
    if "\x00" in srt_content:
        return jsonify({"error": "Invalid content: binary null detected"}), 400

    # 2) Ensure at least one timecode line and cap total cues
    timecode_pattern = re.compile(r"^\d{2}:\d{2}:\d{2},\d{3}\s*-->\s*\d{2}:\d{2}:\d{2},\d{3}", re.MULTILINE)
    matches = timecode_pattern.findall(srt_content)
    if len(matches) == 0:
        return jsonify({"error": "Invalid SRT: no timecode lines found"}), 400
    if len(matches) > 10000:
        return jsonify({"error": "Invalid SRT: too many cues"}), 400

    # 3) Simple suspicious content guard (scripts, php). We store as text, but reject obvious script payloads.
    lowered = srt_content.lower()
    if "<script" in lowered or "<?php" in lowered or lowered.startswith("#!/bin"):
        return jsonify({"error": "Invalid SRT: suspicious content detected"}), 400

    try:
        video_id = extract_video_id(video_url)
    except ValueError:
        return jsonify({"error": "Invalid video URL"}), 400

    # Cue text is shown to every user who later opens this video, and parts of
    # it are rendered as furigana HTML - keep text only. SRT styling tags
    # (<i>, <font>) carry nothing a learner needs.
    srt_content = re.sub(r"<[^>]{0,300}>", "", srt_content)

    # This file is the SHARED cache every user is served (and word lists, the
    # corpus and Flow clips are built from), so an upload may only fill a gap,
    # never replace subtitles that are already there. The uploader keeps its
    # own copy in the browser either way.
    file_path = get_local_subtitle_path(video_id, lang)
    if os.path.exists(file_path):
        return jsonify({"videoId": video_id, "lang": lang, "saved": False, "reason": "already_cached"}), 200
    try:
        dir_name = os.path.dirname(file_path)
        tmp_fd, tmp_path = tempfile.mkstemp(dir=dir_name, suffix=".tmp")
        try:
            with os.fdopen(tmp_fd, "w", encoding="utf-8") as f:
                f.write(srt_content)
            # link() fails if the name exists, so two racing uploads cannot
            # replace each other (rename() would silently overwrite).
            os.link(tmp_path, file_path)
        except FileExistsError:
            return jsonify({"videoId": video_id, "lang": lang, "saved": False, "reason": "already_cached"}), 200
        finally:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass
        app.logger.info(
            f"Saved uploaded subtitles to '{file_path}' for video '{video_id}', lang '{lang}'."
        )
        if lang in SUBTITLE_LANGS:
            _ensure_video_word_list_async(video_id, lang)
        return jsonify({"videoId": video_id, "lang": lang, "saved": True}), 200
    except Exception as e:
        app.logger.error(
            f"Failed to save uploaded subtitles for video '{video_id}', lang '{lang}': {e}",
            exc_info=True,
        )
        return jsonify({"error": "Failed to save subtitles"}), 500


# ---------------------------------- AI Subtitle Translation Endpoints --------------------------------- #

# URL of the subtitle translation service (now unified in express-llm)
# In Docker: http://express-llm:5400
# In dev: http://localhost:5400
SUBTITLE_TRANSLATOR_URL = os.environ.get("SUBTITLE_TRANSLATOR_URL", "http://localhost:5400")
def _build_subtitle_translator_auth_headers(user_id, user_email=None):
    """Headers telling express-llm which user a subtitle translation is for."""
    headers = {}
    headers["X-Hanabira-User-Id"] = user_id or "unknown"
    if user_email:
        headers["X-Hanabira-User-Email"] = user_email
    return headers


@app.route("/f-api/v1/translate-subtitles", methods=["OPTIONS", "POST"])
@token_required
def translate_subtitles_route():
    """
    Initiates AI translation of cached subtitles for a video.
    
    Expects JSON: { "videoUrl": str, "sourceLang": "ja" }
    
    Reads the cached SRT file from disk, sends it to the translator microservice,
    and returns a jobId for the client to poll progress.
    """
    if request.method == "OPTIONS":
        return jsonify({"message": "Preflight OK"}), 200

    data = request.get_json(silent=True)
    if not data:
        return jsonify({"error": "Missing JSON body"}), 400

    video_url = data.get("videoUrl")
    source_lang = data.get("sourceLang", "ja")

    if not video_url or not isinstance(video_url, str):
        return jsonify({"error": "Missing or invalid 'videoUrl'"}), 400
    if source_lang not in SUBTITLE_LANGS:
        return jsonify({"error": "sourceLang must be 'ja'"}), 400

    user_payload = g.get("user", {})
    user_id = user_payload.get("sub", "unknown")
    user_email = user_payload.get("email", None)

    # Extract video ID
    try:
        video_id = extract_video_id(video_url)
    except ValueError:
        return jsonify({"error": "Invalid video URL"}), 400

    # Check if English translation already exists on disk
    en_path = get_local_subtitle_path(video_id, "en")
    if os.path.exists(en_path):
        with open(en_path, "r", encoding="utf-8") as f:
            en_content = f.read()
        if en_content and en_content.strip():
            app.logger.info(
                f"{Colors.GREEN}English translation already exists for video '{video_id}' - returning cached{Colors.RESET}"
            )
            if subtitle_translation_quota_manager:
                subtitle_translation_quota_manager.log_event(
                    user_id=user_id,
                    user_email=user_email,
                    video_id=video_id,
                    video_url=video_url,
                    source_lang=source_lang,
                    status="already_exists",
                    billable=False,
                    cached=True,
                )
            return jsonify({
                "status": "already_exists",
                "videoId": video_id,
                "srt": en_content,
            }), 200

    # Read source language SRT from disk
    source_path = get_local_subtitle_path(video_id, source_lang)
    if not os.path.exists(source_path):
        return jsonify({
            "error": f"No cached {source_lang} subtitles found for this video. Please load the video first."
        }), 404

    with open(source_path, "r", encoding="utf-8") as f:
        source_srt = f.read()

    if not source_srt or not source_srt.strip():
        return jsonify({"error": "Source subtitle file is empty"}), 400

    # Determine source language name for the translator
    from_lang = "Japanese"

    # Send to express-llm subtitle translation endpoint
    try:
        resp = requests.post(
            f"{SUBTITLE_TRANSLATOR_URL}/llm-api/v1/subtitle/translate",
            json={
                "srt": source_srt,
                "from": from_lang,
                "to": "English",
                "videoId": video_id,
            },
            headers=_build_subtitle_translator_auth_headers(user_id, user_email),
            timeout=10,
        )
        if resp.status_code == 429:
            if subtitle_translation_quota_manager:
                subtitle_translation_quota_manager.log_event(
                    user_id=user_id,
                    user_email=user_email,
                    video_id=video_id,
                    video_url=video_url,
                    source_lang=source_lang,
                    status="service_queue_full",
                    billable=False,
                    cached=False,
                    error="translator queue full",
                )
            return jsonify({"error": "Translation queue is full. Please try again later."}), 429
        if resp.status_code != 200:
            try:
                err_msg = resp.json().get("error", "Unknown error") if resp.headers.get("content-type", "").startswith("application/json") else resp.text
            except Exception:
                err_msg = resp.text or f"HTTP {resp.status_code}"
            app.logger.error(f"Translator service error: {resp.status_code} - {err_msg}")
            if subtitle_translation_quota_manager:
                subtitle_translation_quota_manager.log_event(
                    user_id=user_id,
                    user_email=user_email,
                    video_id=video_id,
                    video_url=video_url,
                    source_lang=source_lang,
                    status="service_error",
                    billable=False,
                    cached=False,
                    error=f"{resp.status_code}: {err_msg}",
                )
            return jsonify({"error": f"Translation service error: {err_msg}"}), 502

        result = resp.json()
        app.logger.info(
            f"{Colors.YELLOW}Translation job created for video '{video_id}': jobId={result.get('jobId')}{Colors.RESET}"
        )
        if subtitle_translation_quota_manager:
            subtitle_translation_quota_manager.log_event(
                user_id=user_id,
                user_email=user_email,
                video_id=video_id,
                video_url=video_url,
                source_lang=source_lang,
                status="queued",
                billable=True,
                cached=False,
                job_id=result.get("jobId"),
            )
        return jsonify({
            "status": "queued",
            "jobId": result["jobId"],
            "videoId": video_id,
        }), 202

    except requests.exceptions.ConnectionError:
        app.logger.error("Cannot connect to subtitle-translator microservice")
        if subtitle_translation_quota_manager:
            subtitle_translation_quota_manager.log_event(
                user_id=user_id,
                user_email=user_email,
                video_id=video_id,
                video_url=video_url,
                source_lang=source_lang,
                status="service_unavailable",
                billable=False,
                cached=False,
                error="connection_error",
            )
        return jsonify({"error": "Translation service is unavailable"}), 503
    except requests.exceptions.Timeout:
        app.logger.error("Subtitle-translator microservice timed out")
        if subtitle_translation_quota_manager:
            subtitle_translation_quota_manager.log_event(
                user_id=user_id,
                user_email=user_email,
                video_id=video_id,
                video_url=video_url,
                source_lang=source_lang,
                status="service_timeout",
                billable=False,
                cached=False,
                error="timeout",
            )
        return jsonify({"error": "Translation service timed out"}), 504
    except Exception as e:
        app.logger.error(f"Error calling translator service: {e}", exc_info=True)
        if subtitle_translation_quota_manager:
            subtitle_translation_quota_manager.log_event(
                user_id=user_id,
                user_email=user_email,
                video_id=video_id,
                video_url=video_url,
                source_lang=source_lang,
                status="route_exception",
                billable=False,
                cached=False,
                error=str(e),
            )
        return jsonify({"error": "Failed to initiate translation"}), 500


@app.route("/f-api/v1/translate-subtitles/status/<job_id>", methods=["GET"])
@token_required
def translate_subtitles_status_route(job_id):
    """
    Check translation job status and return result when done.
    Proxies to the translator microservice.
    
    If translation is completed, saves the English SRT to disk and returns it.
    """
    if not job_id or not isinstance(job_id, str):
        return jsonify({"error": "Invalid job ID"}), 400

    user_payload = g.get("user", {})
    user_id = user_payload.get("sub", "unknown")
    user_email = user_payload.get("email", None)

    try:
        resp = requests.get(
            f"{SUBTITLE_TRANSLATOR_URL}/llm-api/v1/subtitle/jobs/{job_id}",
            headers=_build_subtitle_translator_auth_headers(user_id, user_email),
            timeout=10,
        )
        if resp.status_code == 403:
            return jsonify({"error": "Forbidden"}), 403
        if resp.status_code == 404:
            return jsonify({"error": "Job not found"}), 404
        if resp.status_code != 200:
            return jsonify({"error": "Failed to check job status"}), 502

        result = resp.json()
        raw_lang = str(result.get("sourceLang") or "").lower()
        if "japanese" in raw_lang:
            status_source_lang = "ja"
        else:
            status_source_lang = "unknown"

        # If completed, save translated SRT to disk for caching
        if result.get("status") == "completed" and result.get("srt"):
            video_id = result.get("videoId")
            if video_id:
                en_path = get_local_subtitle_path(video_id, "en")
                try:
                    dir_name = os.path.dirname(en_path)
                    tmp_fd, tmp_path = tempfile.mkstemp(dir=dir_name, suffix=".tmp")
                    try:
                        with os.fdopen(tmp_fd, "w", encoding="utf-8") as f:
                            f.write(result["srt"])
                        os.rename(tmp_path, en_path)
                    except BaseException:
                        try:
                            os.unlink(tmp_path)
                        except OSError:
                            pass
                        raise
                    app.logger.info(
                        f"{Colors.GREEN}Saved AI-translated English subtitles for video '{video_id}'{Colors.RESET}"
                    )
                except Exception as e:
                    app.logger.error(f"Failed to cache translated subtitles: {e}")

            if subtitle_translation_quota_manager:
                subtitle_translation_quota_manager.log_event(
                    user_id=user_id,
                    user_email=user_email,
                    video_id=video_id or "unknown",
                    video_url="",
                    source_lang=status_source_lang,
                    status="completed",
                    billable=False,
                    cached=False,
                    job_id=job_id,
                )

        if result.get("status") == "failed" and subtitle_translation_quota_manager:
            subtitle_translation_quota_manager.log_event(
                user_id=user_id,
                user_email=user_email,
                video_id=result.get("videoId") or "unknown",
                video_url="",
                source_lang=status_source_lang,
                status="failed",
                billable=False,
                cached=False,
                job_id=job_id,
                error=result.get("error") or "unknown",
            )

        return jsonify(result), 200

    except requests.exceptions.ConnectionError:
        return jsonify({"error": "Translation service is unavailable"}), 503
    except requests.exceptions.Timeout:
        return jsonify({"error": "Translation service timed out"}), 504
    except Exception as e:
        app.logger.error(f"Error checking translation status: {e}", exc_info=True)
        return jsonify({"error": "Failed to check translation status"}), 500


# ───────────── AI Word Segmentation (via translator microservice) ─────
def _get_segmentation_cache_path(video_id, lang):
    """Return path for cached segmentation JSON."""
    directory = "subtitles"
    if not os.path.exists(directory):
        os.makedirs(directory)
    return os.path.join(directory, f"{video_id}_{lang}_segments.json")


@app.route("/f-api/v1/segment-subtitles", methods=["OPTIONS", "POST"])
@token_required
def segment_subtitles_route():
    """
    Initiates AI word segmentation of cached subtitles for a video.

    Expects JSON: { "videoUrl": str, "sourceLang": "ja" }

    Returns cached segmentation if available, otherwise queues a
    segmentation job on the translator microservice.
    """
    if request.method == "OPTIONS":
        return jsonify({"message": "Preflight OK"}), 200

    data = request.get_json(silent=True)
    if not data:
        return jsonify({"error": "Missing JSON body"}), 400

    video_url = data.get("videoUrl")
    source_lang = data.get("sourceLang", "ja")
    user_payload = g.get("user", {})
    user_id = user_payload.get("sub", "unknown")
    user_email = user_payload.get("email", None)

    if not video_url or not isinstance(video_url, str):
        return jsonify({"error": "Missing or invalid 'videoUrl'"}), 400
    if source_lang != "ja":
        return jsonify({"error": "sourceLang must be 'ja'"}), 400

    # Extract video ID
    try:
        video_id = extract_video_id(video_url)
    except ValueError:
        return jsonify({"error": "Invalid video URL"}), 400

    # Check if segmentation already cached on disk
    cache_path = _get_segmentation_cache_path(video_id, source_lang)
    if os.path.exists(cache_path):
        try:
            with open(cache_path, "r", encoding="utf-8") as f:
                cached = json.loads(f.read())
            if cached:
                app.logger.info(
                    f"{Colors.GREEN}Segmentation cache hit for video '{video_id}' ({source_lang}){Colors.RESET}"
                )
                if subtitle_segmentation_quota_manager:
                    subtitle_segmentation_quota_manager.log_event(
                        user_id=user_id,
                        user_email=user_email,
                        video_id=video_id,
                        video_url=video_url,
                        source_lang=source_lang,
                        status="already_exists",
                        billable=False,
                        cached=True,
                    )
                return jsonify({
                    "status": "already_exists",
                    "videoId": video_id,
                    "segments": cached,
                }), 200
        except Exception as e:
            app.logger.warning(f"Failed to read segmentation cache: {e}")

    # Read source language SRT from disk
    source_path = get_local_subtitle_path(video_id, source_lang)
    if not os.path.exists(source_path):
        return jsonify({
            "error": f"No cached {source_lang} subtitles found for this video. Please load the video first."
        }), 404

    with open(source_path, "r", encoding="utf-8") as f:
        source_srt = f.read()

    if not source_srt or not source_srt.strip():
        return jsonify({"error": "Source subtitle file is empty"}), 400

    from_lang = "Japanese"

    # Send to express-llm subtitle segmentation endpoint
    try:
        resp = requests.post(
            f"{SUBTITLE_TRANSLATOR_URL}/llm-api/v1/subtitle/segment",
            json={
                "srt": source_srt,
                "sourceLang": from_lang,
                "videoId": video_id,
            },
            headers=_build_subtitle_translator_auth_headers(user_id, user_email),
            timeout=10,
        )
        if resp.status_code == 429:
            if subtitle_segmentation_quota_manager:
                subtitle_segmentation_quota_manager.log_event(
                    user_id=user_id,
                    user_email=user_email,
                    video_id=video_id,
                    video_url=video_url,
                    source_lang=source_lang,
                    status="service_queue_full",
                    billable=False,
                    cached=False,
                    error="translator queue full",
                )
            return jsonify({"error": "Segmentation queue is full. Please try again later."}), 429
        if resp.status_code != 200:
            try:
                err_msg = resp.json().get("error", "Unknown error") if resp.headers.get("content-type", "").startswith("application/json") else resp.text
            except Exception:
                err_msg = resp.text or f"HTTP {resp.status_code}"
            app.logger.error(f"Segment service error: {resp.status_code} - {err_msg}")
            if subtitle_segmentation_quota_manager:
                subtitle_segmentation_quota_manager.log_event(
                    user_id=user_id,
                    user_email=user_email,
                    video_id=video_id,
                    video_url=video_url,
                    source_lang=source_lang,
                    status="service_error",
                    billable=False,
                    cached=False,
                    error=f"{resp.status_code}: {err_msg}",
                )
            return jsonify({"error": f"Segmentation service error: {err_msg}"}), 502

        result = resp.json()
        # Microservice found a disk-cached result - return immediately and also cache on Flask side
        if result.get("status") == "already_cached" and result.get("segments"):
            app.logger.info(
                f"{Colors.GREEN}Microservice cache hit for video '{video_id}' ({source_lang}){Colors.RESET}"
            )
            # Persist on Flask disk as well for next time
            try:
                dir_name = os.path.dirname(cache_path)
                tmp_fd, tmp_path = tempfile.mkstemp(dir=dir_name, suffix=".tmp")
                try:
                    with os.fdopen(tmp_fd, "w", encoding="utf-8") as f:
                        json.dump(result["segments"], f, ensure_ascii=False)
                    os.rename(tmp_path, cache_path)
                except BaseException:
                    try:
                        os.unlink(tmp_path)
                    except OSError:
                        pass
                    raise
            except Exception as e:
                app.logger.warning(f"Failed to write Flask cache from microservice cache: {e}")
            if subtitle_segmentation_quota_manager:
                subtitle_segmentation_quota_manager.log_event(
                    user_id=user_id,
                    user_email=user_email,
                    video_id=video_id,
                    video_url=video_url,
                    source_lang=source_lang,
                    status="already_exists",
                    billable=False,
                    cached=True,
                    job_id=result.get("jobId"),
                )
            return jsonify({
                "status": "already_exists",
                "videoId": video_id,
                "segments": result["segments"],
            }), 200

        app.logger.info(
            f"{Colors.YELLOW}Segment job created for video '{video_id}': jobId={result.get('jobId')}{Colors.RESET}"
        )
        if subtitle_segmentation_quota_manager:
            subtitle_segmentation_quota_manager.log_event(
                user_id=user_id,
                user_email=user_email,
                video_id=video_id,
                video_url=video_url,
                source_lang=source_lang,
                status="queued",
                billable=True,
                cached=False,
                job_id=result.get("jobId"),
            )
        return jsonify({
            "status": "queued",
            "jobId": result["jobId"],
            "videoId": video_id,
        }), 202

    except requests.exceptions.ConnectionError:
        app.logger.error("Cannot connect to subtitle-translator microservice")
        if subtitle_segmentation_quota_manager:
            subtitle_segmentation_quota_manager.log_event(
                user_id=user_id,
                user_email=user_email,
                video_id=video_id,
                video_url=video_url,
                source_lang=source_lang,
                status="service_unavailable",
                billable=False,
                cached=False,
                error="connection_error",
            )
        return jsonify({"error": "Segmentation service is unavailable"}), 503
    except requests.exceptions.Timeout:
        app.logger.error("Subtitle-translator microservice timed out")
        if subtitle_segmentation_quota_manager:
            subtitle_segmentation_quota_manager.log_event(
                user_id=user_id,
                user_email=user_email,
                video_id=video_id,
                video_url=video_url,
                source_lang=source_lang,
                status="service_timeout",
                billable=False,
                cached=False,
                error="timeout",
            )
        return jsonify({"error": "Segmentation service timed out"}), 504
    except Exception as e:
        app.logger.error(f"Error calling segment service: {e}", exc_info=True)
        if subtitle_segmentation_quota_manager:
            subtitle_segmentation_quota_manager.log_event(
                user_id=user_id,
                user_email=user_email,
                video_id=video_id,
                video_url=video_url,
                source_lang=source_lang,
                status="route_exception",
                billable=False,
                cached=False,
                error=str(e),
            )
        return jsonify({"error": "Failed to initiate segmentation"}), 500


@app.route("/f-api/v1/segment-subtitles/status/<job_id>", methods=["GET"])
@token_required
def segment_subtitles_status_route(job_id):
    """
    Check segmentation job status and return result when done.
    Caches completed segmentation as JSON on disk.
    """
    if not job_id or not isinstance(job_id, str):
        return jsonify({"error": "Invalid job ID"}), 400

    user_payload = g.get("user", {})
    user_id = user_payload.get("sub", "unknown")
    user_email = user_payload.get("email", None)

    try:
        resp = requests.get(
            f"{SUBTITLE_TRANSLATOR_URL}/llm-api/v1/subtitle/jobs/{job_id}",
            headers=_build_subtitle_translator_auth_headers(user_id, user_email),
            timeout=10,
        )
        if resp.status_code == 403:
            return jsonify({"error": "Forbidden"}), 403
        if resp.status_code == 404:
            return jsonify({"error": "Job not found"}), 404
        if resp.status_code != 200:
            return jsonify({"error": "Failed to check job status"}), 502

        result = resp.json()

        # If completed, cache segmentation to disk
        if result.get("status") == "completed" and result.get("segments"):
            src_lang = "ja"
            video_id = result.get("videoId")
            if video_id:
                cache_path = _get_segmentation_cache_path(video_id, src_lang)
                try:
                    dir_name = os.path.dirname(cache_path)
                    tmp_fd, tmp_path = tempfile.mkstemp(dir=dir_name, suffix=".tmp")
                    try:
                        with os.fdopen(tmp_fd, "w", encoding="utf-8") as f:
                            json.dump(result["segments"], f, ensure_ascii=False)
                        os.rename(tmp_path, cache_path)
                    except BaseException:
                        try:
                            os.unlink(tmp_path)
                        except OSError:
                            pass
                        raise
                    app.logger.info(
                        f"{Colors.GREEN}Cached AI segmentation for video '{video_id}'{Colors.RESET}"
                    )
                except Exception as e:
                    app.logger.error(f"Failed to cache segmentation: {e}")

            # Completed events are billable completions and useful for auditing
            if subtitle_segmentation_quota_manager:
                subtitle_segmentation_quota_manager.log_event(
                    user_id=user_id,
                    user_email=user_email,
                    video_id=video_id or "unknown",
                    video_url="",
                    source_lang=src_lang,
                    status="completed",
                    billable=False,
                    cached=False,
                    job_id=job_id,
                )

        if result.get("status") == "failed" and subtitle_segmentation_quota_manager:
            src_lang = "ja"
            subtitle_segmentation_quota_manager.log_event(
                user_id=user_id,
                user_email=user_email,
                video_id=result.get("videoId") or "unknown",
                video_url="",
                source_lang=src_lang,
                status="failed",
                billable=False,
                cached=False,
                job_id=job_id,
                error=result.get("error") or "unknown",
            )

        return jsonify(result), 200

    except requests.exceptions.ConnectionError:
        return jsonify({"error": "Segmentation service is unavailable"}), 503
    except requests.exceptions.Timeout:
        return jsonify({"error": "Segmentation service timed out"}), 504
    except Exception as e:
        app.logger.error(f"Error checking segmentation status: {e}", exc_info=True)
        return jsonify({"error": "Failed to check segmentation status"}), 500


# ---------------- Class imports ----------------- #

from modules.login_streak import LoginStreak

login_streak = LoginStreak()
login_streak.register_routes(app)

from modules.vocabulary_mining import MecabUserVocabulary

mecab_vocabulary = MecabUserVocabulary()
mecab_vocabulary.register_routes(app)

from modules.sentence_mining import SentenceMiningModule

sentence_mining_module = SentenceMiningModule()
sentence_mining_module.register_routes(app)

from modules.data_export import DataExport

data_export_module = DataExport()
data_export_module.register_routes(app)

# Account deletion (GDPR right to erasure). Registered next to the export module
# because the two are the same promise: take your data out, then take it away.
from modules import account_deletion

account_deletion.register_routes(app)

from modules.flashcards import FlashcardModule

flashcard_module = FlashcardModule()
flashcard_module.register_routes(app)

from modules.library import LibraryTexts

library_texts_module = LibraryTexts()
library_texts_module.register_routes(app)

from modules.video_progress import VideoProgress

video_progress_module = VideoProgress()
video_progress_module.register_routes(app)

from modules.quiz_progress import QuizProgress

quiz_progress_module = QuizProgress()
quiz_progress_module.register_routes(app)

from modules.manga_library import MangaLibrary

# The manga shelf on every device: records and page OCR, never page images.
manga_library_module = MangaLibrary()
manga_library_module.register_routes(app)

# Knowledge Graph Module
try:
    from modules.knowledge_graph import knowledge_graph_bp
    app.register_blueprint(knowledge_graph_bp)
    logger.info("Knowledge Graph module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Knowledge Graph module: {e}")

# Grammar Knowledge Graph Module
try:
    from modules.grammar_graph import grammar_graph_bp
    app.register_blueprint(grammar_graph_bp)
    logger.info("Grammar Graph module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Grammar Graph module: {e}")

# Vocabulary Activity Module
try:
    from modules.vocabulary_activity import vocabulary_activity_bp
    app.register_blueprint(vocabulary_activity_bp)
    logger.info("Vocabulary Activity module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Vocabulary Activity module: {e}")

# Video Vocabulary Analysis Module
try:
    from modules.video_vocabulary_analysis import video_vocab_analysis_bp
    app.register_blueprint(video_vocab_analysis_bp)
    logger.info("Video Vocabulary Analysis module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Video Vocabulary Analysis module: {e}")

# Motivation Form Module (Learning Journey persistence)
try:
    from modules.motivation import motivation_bp
    app.register_blueprint(motivation_bp)
    logger.info("Motivation Form module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Motivation Form module: {e}")

# Dashboard Analytics Module
try:
    from modules.dashboard_analytics import dashboard_analytics_bp
    app.register_blueprint(dashboard_analytics_bp)
    logger.info("Dashboard Analytics module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Dashboard Analytics module: {e}")

# Grammar Status Module (Grammar ULP, audit §3.A)
try:
    from modules.grammar_status import grammar_status_bp
    app.register_blueprint(grammar_status_bp)
    logger.info("Grammar Status module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Grammar Status module: {e}")

# Grammar Encounters Module (grammar map - where the user met a pattern)
try:
    from modules.grammar_encounters import grammar_encounters_bp
    app.register_blueprint(grammar_encounters_bp)
    logger.info("Grammar Encounters module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Grammar Encounters module: {e}")

# Sentence Bank Module (comprehension engine §1 - i+1 sentence selection)
try:
    from modules.sentence_bank import sentence_bank_bp
    app.register_blueprint(sentence_bank_bp)
    logger.info("Sentence Bank module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Sentence Bank module: {e}")

# Known Words Module (coverage engine)
try:
    from modules.known_words import known_words_bp
    app.register_blueprint(known_words_bp)
    logger.info("Known Words module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Known Words module: {e}")

# Kanji queue: kanji pages, reading surfaces and mined words feed the kanji
# flashcards - one review queue (modules/kanji_queue.py).
try:
    from modules.kanji_queue import kanji_queue_bp
    app.register_blueprint(kanji_queue_bp)
    logger.info("Kanji queue module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Kanji queue module: {e}")

# Word Inventory Module (My Knowledge page: word management + Anki import)
try:
    from modules.word_inventory import word_inventory_bp
    app.register_blueprint(word_inventory_bp)
    logger.info("Word Inventory module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Word Inventory module: {e}")

# Anki Export Module (a learner's own decks as .apkg, with pictures + audio)
try:
    from modules.anki_export import anki_export_bp
    app.register_blueprint(anki_export_bp)
    logger.info("Anki Export module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Anki Export module: {e}")

# Journey Stats Module (read-only numbers behind the dashboard's Journey charts)
try:
    from modules.journey_stats import journey_stats_bp
    app.register_blueprint(journey_stats_bp)
    logger.info("Journey Stats module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Journey Stats module: {e}")

# Learner Insights Module (comprehension engine §2/§4 - debt, decay, maintenance)
try:
    from modules.learner_insights import learner_insights_bp
    app.register_blueprint(learner_insights_bp)
    logger.info("Learner Insights module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Learner Insights module: {e}")

# Video Word Lists Module (per-video comprehensibility, audit §3.E/§2.3)
try:
    from modules.video_word_lists import video_word_lists_bp
    app.register_blueprint(video_word_lists_bp)
    logger.info("Video Word Lists module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Video Word Lists module: {e}")

# Film and episode readiness from derived Japanese subtitle analysis.
try:
    from modules.subtitle_library import subtitle_library_bp
    app.register_blueprint(subtitle_library_bp)
    logger.info("Subtitle Library module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Subtitle Library module: {e}")

# Lexeme Encounters Module (exposure log, blueprint §5.2)
try:
    from modules.lexeme_encounters import lexeme_encounters_bp
    app.register_blueprint(lexeme_encounters_bp)
    logger.info("Lexeme Encounters module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Lexeme Encounters module: {e}")

# Notifications Module (email + web push)
try:
    from modules.notifications import notifications_bp
    app.register_blueprint(notifications_bp)
    logger.info("Notifications module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Notifications module: {e}")

# Coverage History Module (weekly comprehension snapshots)
try:
    from modules.coverage_history import coverage_history_bp
    app.register_blueprint(coverage_history_bp)
    logger.info("Coverage History module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Coverage History module: {e}")

# Item Coverage Module (per-item comprehension deltas)
try:
    from modules.item_coverage import item_coverage_bp
    app.register_blueprint(item_coverage_bp)
    logger.info("Item Coverage module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Item Coverage module: {e}")

# Media Difficulty Module (account-free "words needed for 95%")
try:
    from modules.media_difficulty import media_difficulty_bp
    app.register_blueprint(media_difficulty_bp)
    logger.info("Media Difficulty module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Media Difficulty module: {e}")

# Manga Reading Progress Module (page-turn counter for /manga-reader)
try:
    from modules.manga_progress import manga_progress_bp
    app.register_blueprint(manga_progress_bp)
    logger.info("Manga Progress module registered successfully")
except Exception as e:
    logger.warning(f"Failed to register Manga Progress module: {e}")

# ── Mokuro OCR - full-page pipeline (comic-text-detector + manga-ocr) ──────────

_MOKURO_SERVICE_URL = os.environ.get("MOKURO_SERVICE_URL", "http://mokuro-service:5700")


# Pages per job.
_MAX_OCR_JOB_PAGES = {"mokuro": 200, "novel": 400}


def _count_ocr_pages(engine: str, user_sub: str, n: int, date: str = None):
    """Add n pages to the day's OCR count (a usage statistic, not a limit)."""
    coll = (mongo_flaskFlashcardDB.db.novel_ocr_usage if engine == "novel"
            else mongo_flaskFlashcardDB.db.mokuro_usage)
    today = date or _datetime.now(_timezone.utc).date().isoformat()
    try:
        coll.update_one({"user_sub": user_sub, "date": today}, {"$inc": {"count": n}}, upsert=True)
    except Exception as exc:
        logger.warning("%s usage counter failed: %s", engine, exc)


def _mokuro_call(endpoint: str, payload: dict, timeout: int):
    """Call the mokuro service. Returns (result_dict, None) or (None, (reason, http_status)).

    Deliberately free of Flask objects: the OCR queue worker calls this from a
    background thread with no app context, where building an error response
    with jsonify raised - and the page that failed was never recorded, so its
    job hung "processing" until it expired."""
    img_b64 = payload.get("image_b64") or ""
    n_images = len(payload.get("images", []))
    logger.info("mokuro proxy → %s%s  b64_bytes=%d  batch_pages=%d  timeout=%ds",
                _MOKURO_SERVICE_URL, endpoint, len(img_b64), n_images, timeout)
    t0 = time.time()
    try:
        resp = requests.post(f"{_MOKURO_SERVICE_URL}{endpoint}", json=payload, timeout=timeout)
        elapsed_ms = (time.time() - t0) * 1000
        resp.raise_for_status()
        result = resp.json()
        blocks = len(result.get("blocks", result.get("results", result.get("lines", []))))
        logger.info("mokuro proxy ← %s%s  status=%d  blocks=%s  %.0fms",
                    _MOKURO_SERVICE_URL, endpoint, resp.status_code, blocks, elapsed_ms)
        return result, None
    except requests.exceptions.ConnectionError as exc:
        logger.error("mokuro proxy  ConnectionError - service unreachable at %s  (%.0fms): %s",
                     _MOKURO_SERVICE_URL, (time.time() - t0) * 1000, exc)
        return None, ("Manga/novel OCR is not enabled. Enable it with: docker compose --profile ocr up -d", 503)
    except requests.exceptions.Timeout:
        logger.error("mokuro proxy  Timeout after %ds  endpoint=%s", timeout, endpoint)
        return None, ("Mokuro timed out", 504)
    except Exception as exc:
        logger.error("mokuro proxy  error: %s  endpoint=%s  elapsed=%.0fms",
                     exc, endpoint, (time.time() - t0) * 1000)
        return None, ("Mokuro service error", 500)


def _mokuro_proxy(endpoint: str, payload: dict, timeout: int):
    """Request-handler wrapper: (result_dict, None) or (None, flask_error_response)."""
    result, failure = _mokuro_call(endpoint, payload, timeout)
    if failure:
        reason, status = failure
        return None, (jsonify({"error": reason}), status)
    return result, None


@app.route("/f-api/v1/mokuro-ocr", methods=["OPTIONS", "POST"])
@token_required
def mokuro_ocr():
    if request.method == "OPTIONS":
        return jsonify({}), 200
    data = request.get_json(force=True, silent=True) or {}
    if not data.get("image_b64"):
        return jsonify({"error": "image_b64 is required"}), 400
    user_sub = g.get("user", {}).get("sub", "unknown")
    result, err = _mokuro_proxy("/v1/mokuro-ocr", data, timeout=120)
    if err:
        return err
    _count_ocr_pages("mokuro", user_sub, 1)
    logger.info("mokuro - blocks=%d", len(result.get("blocks", [])))
    return jsonify(result)


# ── Novel OCR (NDLOCR-Lite full-page, /light-novel-reader) - same service ───


@app.route("/f-api/v1/novel-ocr", methods=["OPTIONS", "POST"])
@token_required
def novel_ocr_single():
    """Single-page novel OCR proxy (NDLOCR-Lite on the mokuro service)."""
    if request.method == "OPTIONS":
        return jsonify({}), 200
    data = request.get_json(force=True, silent=True) or {}
    if not data.get("image_b64"):
        return jsonify({"error": "image_b64 is required"}), 400
    user_sub = g.get("user", {}).get("sub", "unknown")
    # generous timeout: first call after service start lazy-loads the engine
    result, err = _mokuro_proxy("/v1/novel-ocr", {"image_b64": data["image_b64"]}, timeout=120)
    if err:
        return err
    _count_ocr_pages("novel", user_sub, 1)
    logger.info("novel-ocr - chars=%d", len(result.get("text", "")))
    return jsonify(result)


# ── OCR queue - one worker for manga (mokuro) and novel (NDLOCR) pages ──────
# modules/ocr_queue.py holds the logic and its billing contract: a job reserves
# its pages up front and is refunded, once, for every page that did not come
# back as text - a cancel, a failed page, an abandoned upload or a restart.
# Pending pages are served one per user in turn, not first come first served.
from modules.ocr_queue import OcrQueue, JobGone, JobClosed, NotYourJob  # noqa: E402


def _ocr_process_page(engine: str, image_b64: str):
    """One page through the mokuro service: (result, None) or (None, reason).

    Engines: "mokuro" (Japanese manga), "novel" (NDLOCR)."""
    if engine == "novel":
        # longer timeout: first novel call lazy-loads the NDLOCR engine
        result, failure = _mokuro_call("/v1/novel-ocr", {"image_b64": image_b64}, timeout=180)
    else:
        result, failure = _mokuro_call("/v1/mokuro-ocr", {"image_b64": image_b64}, timeout=120)
    if failure:
        return None, failure[0]
    return result, None


def _ocr_adjust_usage(engine: str, user_sub: str, delta: int, date_iso: str):
    """Correct one day's OCR count (refunds are negative), never below zero."""
    coll = (mongo_flaskFlashcardDB.db.novel_ocr_usage if engine == "novel"
            else mongo_flaskFlashcardDB.db.mokuro_usage)
    date_iso = date_iso or _datetime.now(_timezone.utc).date().isoformat()
    doc = coll.find_one_and_update(
        {"user_sub": user_sub, "date": date_iso},
        {"$inc": {"count": int(delta)}},
        return_document=True,
    )
    if doc and doc.get("count", 0) < 0:
        coll.update_one({"_id": doc["_id"]}, {"$set": {"count": 0}})


_OCR_QUEUE = OcrQueue(
    _ocr_process_page,
    _ocr_adjust_usage,
    jobs_collection=mongo_flaskFlashcardDB.db.ocr_jobs,
)
try:
    mongo_flaskFlashcardDB.db.ocr_jobs.create_index("job_id", unique=True)
    mongo_flaskFlashcardDB.db.ocr_jobs.create_index([("state", 1)])
    mongo_flaskFlashcardDB.db.ocr_jobs.create_index([("user_sub", 1)])
except Exception as exc:
    logger.warning("ocr_jobs indexes not created: %s", exc)
_OCR_QUEUE.recover_lost_jobs()
_OCR_QUEUE.start()


# Scheduled jobs (coverage snapshots + word-list backfill, notification mail).
# They run inside this container rather than from a host crontab, so the
# schedule ships with the image, so no cron is needed.
try:
    from jobs.scheduler import start as _start_job_scheduler
    _start_job_scheduler()
except Exception as e:
    logger.warning(f"Job scheduler not started: {e}")


def _queue_user():
    return (g.get("user", {}) or {}).get("sub", "unknown")


def _queue_int(value, default):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _queue_add_page(engine: str):
    """Shared body of mokuro-queue/add-page and novel-queue/add-page.

    First call (no job_id, total=N): counts the N pages and opens the job.
    Later calls append pages to it - never more than N."""
    data = request.get_json(force=True, silent=True) or {}
    image_b64 = data.get("image_b64")
    if not image_b64:
        return jsonify({"error": "image_b64 required"}), 400
    job_id = data.get("job_id")
    page_index = _queue_int(data.get("page_index"), 0)
    user_sub = _queue_user()

    if not job_id:
        total = _queue_int(data.get("total"), 1)
        max_pages = _MAX_OCR_JOB_PAGES[engine]
        if total < 1 or total > max_pages:
            return jsonify({"error": f"A job takes 1 to {max_pages} pages"}), 400
        charge_date = _datetime.now(_timezone.utc).date().isoformat()
        _count_ocr_pages(engine, user_sub, total, charge_date)
        job_id = _OCR_QUEUE.create_job(user_sub, engine, total, charge_date)

    try:
        view = _OCR_QUEUE.add_page(job_id, user_sub, image_b64, page_index)
    except JobGone:
        return jsonify({"error": "job not found", "code": "job_gone"}), 404
    except NotYourJob:
        return jsonify({"error": "unauthorized"}), 403
    except JobClosed as exc:
        return jsonify({"error": "this job takes no more pages", "code": "job_closed", "reason": str(exc)}), 409
    return jsonify({
        "job_id": job_id,
        "queue_depth": view["global_queue_depth"],
        "queued": view["queued"],
        "total": view["total"],
    })


def _queue_status(job_id: str):
    """Counters plus results; `?since=N` returns only results N onwards (a cursor page)."""
    user_sub = _queue_user()
    since = request.args.get("since")
    try:
        view = _OCR_QUEUE.status(job_id, user_sub, since=None if since is None else _queue_int(since, 0))
    except JobGone:
        return jsonify({"error": "job not found", "code": "job_gone"}), 404
    except NotYourJob:
        return jsonify({"error": "unauthorized"}), 403
    return jsonify(view)


def _queue_cancel(job_id: str):
    """Stop a job: its queued pages are dropped and pages not read are not counted."""
    user_sub = _queue_user()
    try:
        view = _OCR_QUEUE.cancel(job_id, user_sub)
    except JobGone:
        return jsonify({"error": "job not found", "code": "job_gone"}), 404
    except NotYourJob:
        return jsonify({"error": "unauthorized"}), 403
    return jsonify(view)


@app.route("/f-api/v1/mokuro-queue/add-page", methods=["OPTIONS", "POST"])
@token_required
def mokuro_queue_add_page():
    """One page per call; the first call (total=N, no job_id) opens the job."""
    if request.method == "OPTIONS":
        return jsonify({}), 200
    return _queue_add_page("mokuro")


@app.route("/f-api/v1/mokuro-queue/status/<job_id>", methods=["OPTIONS", "GET"])
@token_required
def mokuro_queue_status(job_id):
    if request.method == "OPTIONS":
        return jsonify({}), 200
    return _queue_status(job_id)


@app.route("/f-api/v1/mokuro-queue/cancel/<job_id>", methods=["OPTIONS", "POST"])
@token_required
def mokuro_queue_cancel(job_id):
    if request.method == "OPTIONS":
        return jsonify({}), 200
    return _queue_cancel(job_id)


# ── Novel OCR queue - same worker and job store, engine="novel" ─────────────


@app.route("/f-api/v1/novel-queue/add-page", methods=["OPTIONS", "POST"])
@token_required
def novel_queue_add_page():
    """Whole-book novel OCR: one page per call, first call (total=N, no job_id)
    opens the job - same contract as mokuro-queue/add-page."""
    if request.method == "OPTIONS":
        return jsonify({}), 200
    return _queue_add_page("novel")


@app.route("/f-api/v1/novel-queue/status/<job_id>", methods=["OPTIONS", "GET"])
@token_required
def novel_queue_status(job_id):
    if request.method == "OPTIONS":
        return jsonify({}), 200
    return _queue_status(job_id)


@app.route("/f-api/v1/novel-queue/cancel/<job_id>", methods=["OPTIONS", "POST"])
@token_required
def novel_queue_cancel(job_id):
    if request.method == "OPTIONS":
        return jsonify({}), 200
    return _queue_cancel(job_id)


# --------------- End of Class imports ---------------- #


# ----------------------------
# 8. Error Handlers
# ----------------------------
@app.errorhandler(500)
def internal_error(e):
    logger.error(f"Internal server error: {e}")
    return jsonify({"error": "Internal server error"}), 500


@app.errorhandler(404)
def not_found_error(e):
    return jsonify({"error": "Resource not found"}), 404


# --- Run app --- #

if __name__ == "__main__":
    try:
        # Log all registered routes for debugging
        rules = []
        for rule in app.url_map.iter_rules():
            methods = ",".join(sorted(m for m in rule.methods if m not in {"HEAD", "OPTIONS"}))
            rules.append(f"{methods:10s} {rule.rule}")
        logging.info("Registered routes:\n" + "\n".join(sorted(rules)))
    except Exception as e:
        logging.warning(f"Failed to list routes: {e}")
    # Dev convenience: FLASK_DEV_RELOAD=1 python3 server.py → auto-restart on code
    # changes. Deliberately NOT debug=True: the Werkzeug debugger must never be
    # exposed on 0.0.0.0.
    dev_reload = os.environ.get("FLASK_DEV_RELOAD", "").lower() in ("1", "true", "yes")
    app.run(debug=False, host="0.0.0.0", port=flask_port, use_reloader=dev_reload)
