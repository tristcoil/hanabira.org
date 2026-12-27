"""Derived Japanese film/episode subtitle analysis; no subtitle text is stored.

Import with ``python -m modules.subtitle_library --help`` from the Flask app
directory. The public catalog contains only aggregate counts and metadata.
"""

import argparse
import hashlib
import html
import logging
import os
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urljoin, urlparse

import requests
from flask import Blueprint, g, jsonify, request
from pymongo import MongoClient

from auth import token_required
from modules.coverage_history import known_word_set, warming_word_set
from modules.grammar_status import _grammar_doc_state, user_grammar_collection
from modules.video_word_lists import (
    DICTIONARY_SERVICE_URL, JP_TOKEN_RE, _chunk_lines, tagger,
)
from modules.word_norm import normalize_word

logger = logging.getLogger(__name__)
subtitle_library_bp = Blueprint("subtitle_library", __name__)
collection = MongoClient(os.environ.get("MONGO_URI", "mongodb://localhost:27017/"))["library"]["subtitle_analyses"]
MAX_IMPORT_BYTES = 3_000_000
GRAMMAR_CHUNK = 60_000
CONTENT_TAG = re.compile(r"<[^>]+>|\{\\[^}]+\}")
TMDB_ID = re.compile(r"^(movie|tv):(\d+)$")
JAPANESE_WORD = re.compile(r"[ぁ-ゖァ-ヺー々〆㐀-䶿一-鿿]+\Z")
# These are grammatical glue, pronouns, or very general helper verbs. They
# still occur in the subtitle track but are not useful study recommendations.
VOCABULARY_SKIP = {
    "は", "が", "を", "に", "で", "と", "も", "の", "か", "ね", "よ", "や", "へ",
    "から", "まで", "より", "など", "って", "だけ", "しか", "でも", "では", "なら",
    "です", "ます", "だ", "た", "て", "ない", "ぬ", "ん", "れる", "られる",
    "ある", "いる", "する", "なる", "くる", "いく", "できる", "しまう",
    "この", "その", "あの", "どの", "これ", "それ", "あれ", "どれ",
    "ここ", "そこ", "あそこ", "どう", "そう", "こう", "よう", "こと", "もの",
}
# Legacy pilot analyses predate part-of-speech storage. These verified names
# prevent the most repeated character names from masquerading as study words.
LEGACY_NAME_SKIP = {
    "jimaku-movie-2132": {"金田", "鉄雄", "アキラ", "ケイ", "山形", "甲斐"},
    "jimaku-movie-440": {"三葉", "瀧", "宮水", "四葉", "奥寺", "勅使河原", "早耶香", "糸守", "テッシー", "サヤちん"},
    "jimaku-movie-1903": {"将也", "硝子", "結絃", "直花", "永束", "智也", "真柴"},
    "jimaku-movie-1487": {"帆高", "陽菜", "凪", "須賀", "夏美"},
    "jimaku-movie-2158": {"鈴芽", "草太", "ダイジン", "サダイジン", "芹澤", "環"},
    "jimaku-movie-1731": {"ポニョ", "宗介", "リサ", "フジモト", "グランマンマーレ"},
    "jimaku-movie-1301": {"ハウル", "ソフィー", "カルシファー", "マルクル", "サリマン", "ヒン"},
    "jimaku-movie-764": {"トトロ", "サツキ", "メイ", "カンタ", "タツオ", "ヤスコ"},
    "jimaku-movie-1073": {"千尋", "ハク", "湯婆婆", "銭婆", "カオナシ", "リン", "釜爺"},
    "jimaku-movie-1369": {"キキ", "ジジ", "トンボ", "ウルスラ", "おソノ", "オキノ", "コキリ"},
}


def recommendable_word(word: str, pos: str = "", subtype: str = "", *, excluded=frozenset()) -> bool:
    """Keep standalone, reusable vocabulary; exclude grammar and proper names."""
    if not isinstance(word, str) or not JAPANESE_WORD.fullmatch(word):
        return False
    if word in VOCABULARY_SKIP or word in excluded:
        return False
    if len(word) == 1 and not re.search(r"[㐀-䶿一-鿿]", word):
        return False
    if pos:
        if "固有名詞" in subtype or subtype in ("非自立", "代名詞", "数", "接尾"):
            return False
        return pos in ("名詞", "動詞", "形容詞", "形容動詞", "副詞", "連体詞")
    return True


def tokenize_subtitle_words(lines: list[str]) -> tuple[Counter, Counter]:
    """Count all Japanese tokens and the useful vocabulary subset in one pass."""
    all_words, vocabulary = Counter(), Counter()

    def add(surface, base, pos, subtype):
        word = base if isinstance(base, str) and base != "*" else surface
        if not isinstance(word, str) or not JP_TOKEN_RE.search(word):
            return
        all_words[word] += 1
        if recommendable_word(word, str(pos or ""), str(subtype or "")):
            vocabulary[word] += 1

    if tagger is not None:
        for row in tagger.parse("\n".join(lines)).splitlines():
            parts = row.split("\t")
            if len(parts) < 2:
                continue
            features = parts[1].split(",")
            add(parts[0], features[6] if len(features) > 6 else None,
                features[0] if features else "", features[1] if len(features) > 1 else "")
    else:
        for chunk in _chunk_lines(lines):
            response = requests.post(
                f"{DICTIONARY_SERVICE_URL}/d-api/v1/parse-json",
                json={"text": chunk}, timeout=15,
            )
            response.raise_for_status()
            rows = response.json()
            if not isinstance(rows, list):
                raise ValueError("Japanese tokenizer returned an invalid response")
            for row in rows:
                if isinstance(row, list) and len(row) > 1:
                    add(row[0], row[7] if len(row) > 7 else None,
                        row[1], row[2] if len(row) > 2 else "")
    return all_words, vocabulary


def tmdb_metadata(tmdb_id: str) -> dict:
    """Optional exact-ID enrichment. Never guess a title from a subtitle name."""
    match = TMDB_ID.fullmatch(tmdb_id or "")
    if not match:
        return {}
    token = os.environ.get("TMDB_READ_TOKEN")
    api_key = os.environ.get("TMDB_API_KEY")
    if not (token or api_key):
        return {}
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    params = {"language": "en-US"}
    if not token:
        params["api_key"] = api_key
    try:
        response = requests.get(
            f"https://api.themoviedb.org/3/{match.group(1)}/{match.group(2)}",
            headers=headers, params=params, timeout=15,
        )
        response.raise_for_status()
        data = response.json()
    except (requests.RequestException, ValueError, AttributeError) as exc:
        logger.warning("TMDB metadata unavailable for %s: %s", tmdb_id, exc)
        return {}
    def image_url(path, size):
        return f"https://image.tmdb.org/t/p/{size}{path}" if isinstance(path, str) and path.startswith("/") else None
    release = data.get("release_date") or data.get("first_air_date") or ""
    return {
        "posterUrl": image_url(data.get("poster_path"), "w500"),
        "backdropUrl": image_url(data.get("backdrop_path"), "w780"),
        "overview": (data.get("overview") or "")[:1200],
        "runtimeMinutes": data.get("runtime") or (data.get("episode_run_time") or [None])[0],
        "genres": [genre.get("name") for genre in data.get("genres", []) if genre.get("name")][:4],
        "year": int(release[:4]) if release[:4].isdigit() else None,
        "metadataSource": "TMDB",
        "metadataUrl": f"https://www.themoviedb.org/{match.group(1)}/{match.group(2)}",
    }


def anilist_metadata(anilist_id: int) -> dict:
    """Opt-in cover lookup for AniList-backed Jimaku entries."""
    if os.environ.get("ANILIST_METADATA_ENABLED") != "1" or not anilist_id:
        return {}
    query = "query ($id: Int) { Media(id: $id, type: ANIME) { coverImage { extraLarge large } bannerImage seasonYear siteUrl description(asHtml: false) genres duration } }"
    try:
        response = requests.post(
            "https://graphql.anilist.co", json={"query": query, "variables": {"id": int(anilist_id)}},
            headers={"User-Agent": "Hanabira-Subtitle-Analysis/1.0"}, timeout=15,
        )
        response.raise_for_status()
        media = response.json().get("data", {}).get("Media") or {}
    except (requests.RequestException, ValueError, AttributeError, TypeError) as exc:
        logger.warning("AniList metadata unavailable for %s: %s", anilist_id, exc)
        return {}
    cover = media.get("coverImage") or {}
    description = html.unescape(re.sub(r"<[^>]+>", "", media.get("description") or ""))
    return {
        "posterUrl": cover.get("extraLarge") or cover.get("large"),
        "backdropUrl": media.get("bannerImage"),
        "overview": description[:800],
        "runtimeMinutes": media.get("duration"),
        "genres": (media.get("genres") or [])[:4],
        "year": media.get("seasonYear"),
        "metadataSource": "AniList",
        "metadataUrl": media.get("siteUrl"),
    }


def subtitle_lines(raw: str) -> list[str]:
    """Read SRT, VTT and simple ASS dialogue without storing raw captions."""
    lines = []
    ass = "[Events]" in raw and "Dialogue:" in raw
    for line in raw.splitlines():
        line = line.strip()
        if ass:
            if not line.startswith("Dialogue:"):
                continue
            fields = line.split(",", 9)
            if len(fields) < 10:
                continue
            line = fields[9].replace(r"\N", " ").replace(r"\n", " ")
        elif not line or line.isdigit() or line == "WEBVTT" or "-->" in line or line.startswith("NOTE"):
            continue
        clean = html.unescape(CONTENT_TAG.sub("", line)).strip()
        if clean and JP_TOKEN_RE.search(clean):
            lines.append(clean)
    return lines


def analyze_grammar(lines: list[str]) -> tuple[list[dict], str]:
    """Use the app's existing pattern service; report unavailable if it fails."""
    endpoint = os.environ.get("EXPRESS_SERVICE_URL", "http://express-db:8000").rstrip("/")
    patterns: dict[str, dict] = {}
    chunk = ""

    def detect(text: str):
        if not text:
            return
        res = requests.post(
            f"{endpoint}/e-api/v1/grammar-patterns",
            json={"text": text, "maxResults": 100, "includeExamples": False},
            timeout=45,
        )
        res.raise_for_status()
        for item in res.json().get("patterns", []):
            title = item.get("title")
            if not title:
                continue
            row = patterns.setdefault(title, {
                "title": title, "level": item.get("jlpt_level") or "",
                "count": 0, "explanation": item.get("short_explanation") or "",
            })
            row["count"] += max(1, int(item.get("occurrences") or 0))

    try:
        for line in lines:
            if chunk and len(chunk) + len(line) + 1 > GRAMMAR_CHUNK:
                detect(chunk)
                chunk = ""
            chunk += line + "\n"
        detect(chunk)
    except (requests.RequestException, ValueError, TypeError, AttributeError) as exc:
        logger.warning("Subtitle grammar analysis unavailable: %s", exc)
        return [], "unavailable"
    return sorted(patterns.values(), key=lambda x: -x["count"]), "estimated"


def analyze_subtitle(raw: str, *, grammar: bool = True) -> dict:
    if len(raw.encode("utf-8")) > MAX_IMPORT_BYTES:
        raise ValueError("Subtitle exceeds the 3 MB import limit")
    lines = subtitle_lines(raw)
    if len(lines) < 20:
        raise ValueError("Too few Japanese subtitle lines to score reliably")
    counts, vocabulary = tokenize_subtitle_words(lines)
    if not counts:
        raise ValueError("No Japanese vocabulary found")
    patterns, grammar_status = analyze_grammar(lines) if grammar else ([], "not_analyzed")
    return {
        "words": [[word, int(n)] for word, n in counts.most_common()],
        "lexicalWords": [[word, int(n)] for word, n in vocabulary.most_common()],
        "totalTokens": int(sum(counts.values())),
        "lexicalTokens": int(sum(vocabulary.values())),
        "subtitleLines": len(lines),
        "grammar": patterns,
        "grammarStatus": grammar_status,
        "sourceHash": hashlib.sha256(raw.encode("utf-8")).hexdigest(),
        "analyzedAt": datetime.now(timezone.utc).isoformat(),
        "version": 2,
    }


def score_analysis(doc: dict, known: set, warming: set, grammar_known: set) -> dict:
    words = doc.get("lexicalWords")
    if words is None:  # Analyses saved before part-of-speech data was stored.
        excluded = LEGACY_NAME_SKIP.get(doc.get("id"), set())
        words = [[word, frequency] for word, frequency in doc.get("words", [])
                 if recommendable_word(word, excluded=excluded)]
    total = max(1, sum(max(0, int(frequency)) for _, frequency in words))
    known_count = 0
    warming_count = 0
    gap_counts = Counter()
    for word, frequency in words:
        key = normalize_word(word) or word
        frequency = int(frequency)
        if key in known:
            known_count += frequency
        else:
            if key in warming:
                warming_count += frequency
            gap_counts[key] += frequency
    gaps = [
        {"word": word, "count": frequency, "gainPct": round(100 * frequency / total, 2), "warming": word in warming}
        for word, frequency in gap_counts.items()
    ]
    gaps.sort(key=lambda row: (-row["count"], row["word"]))
    target = 90
    needed = max(0, (target * total + 99) // 100 - known_count)
    selected = []
    for gap in gaps:
        if needed <= 0 or len(selected) >= 100:
            break
        selected.append(gap)
        needed -= gap["count"]
    grammar_gaps = [row for row in doc.get("grammar", []) if row["title"] not in grammar_known]
    grammar_gaps.sort(key=lambda row: -row["count"])
    return {
        "coveragePct": round(100 * known_count / total, 1),
        "warmingPct": round(100 * warming_count / total, 1),
        "vocabularyTokens": total,
        "unknownWords": len(gaps),
        "topWords": gaps[:20],
        "targetPct": target,
        "wordsToTarget": selected,
        "targetReachableWith100": needed <= 0,
        "grammarGaps": grammar_gaps[:12],
        "grammarKnown": len(doc.get("grammar", [])) - len(grammar_gaps),
    }


def public_fields(doc: dict) -> dict:
    return {key: doc.get(key) for key in (
        "id", "title", "year", "kind", "episode", "audioLanguage", "subtitleLanguage",
        "watchUrl", "posterUrl", "backdropUrl", "overview", "runtimeMinutes", "genres",
        "metadataSource", "metadataUrl", "source", "sourceUrl", "tmdbId", "subtitleLines",
        "totalTokens", "lexicalTokens", "grammarStatus", "analyzedAt",
    )}


@subtitle_library_bp.route("/f-api/v1/subtitle-library", methods=["GET"])
@token_required
def get_library():
    user_id = g.get("user", {}).get("sub")
    if not user_id:
        return jsonify({"error": "Invalid token payload"}), 400
    try:
        known = known_word_set(user_id)
        warming = warming_word_set(user_id) - known
        grammar_known = {
            d["title"] for d in user_grammar_collection.find(
                {"userId": user_id}, {"title": 1, "srs_stage": 1, "difficulty": 1}
            ) if d.get("title") and _grammar_doc_state(d) >= 4
        }
        kind = request.args.get("kind")
        query = {"kind": kind} if kind in ("movie", "episode") else {}
        docs = collection.find(query, {"_id": 0}).limit(500)
        items = [{**public_fields(doc), **score_analysis(doc, known, warming, grammar_known)} for doc in docs]
        items.sort(key=lambda item: (abs(item["coveragePct"] - 90), item.get("title") or ""))
        return jsonify({"items": items, "knownWords": len(known), "scanned": len(items)})
    except Exception:
        logger.exception("Subtitle library scoring failed")
        return jsonify({"error": "Could not score the subtitle library"}), 500


def import_file(args):
    anilist_id = getattr(args, "anilist_id", None)
    if args.jimaku_entry:
        key = os.environ.get("JIMAKU_API_KEY")
        if not key:
            raise ValueError("JIMAKU_API_KEY is required for Jimaku import")
        headers = {"Authorization": key, "User-Agent": "Hanabira-Subtitle-Analysis/1.0"}
        base = "https://jimaku.cc"
        response = requests.get(f"{base}/api/entries/{args.jimaku_entry}/files", headers=headers, timeout=20)
        response.raise_for_status()
        files = [file for file in response.json() if file.get("name", "").lower().endswith((".srt", ".ass", ".vtt"))]
        if not args.jimaku_file:
            print("Available subtitle files:")
            for file in files:
                print(file["name"])
            return
        entry_response = requests.get(f"{base}/api/entries/{args.jimaku_entry}", headers=headers, timeout=20)
        entry_response.raise_for_status()
        entry = entry_response.json()
        if not args.tmdb_id:
            args.tmdb_id = entry.get("tmdb_id")
        anilist_id = anilist_id or entry.get("anilist_id")
        matches = [file for file in files if file["name"] == args.jimaku_file]
        if len(matches) != 1:
            raise ValueError("Choose an exact --jimaku-file name from the listing")
        url = urljoin(base, matches[0]["url"])
        if urlparse(url).hostname not in ("jimaku.cc", "www.jimaku.cc") or not url.startswith("https://"):
            raise ValueError("Unexpected Jimaku file URL")
        response = requests.get(url, headers=headers, timeout=30, allow_redirects=False)
        response.raise_for_status()
        if len(response.content) > MAX_IMPORT_BYTES:
            raise ValueError("Subtitle exceeds the 3 MB import limit")
        raw = response.content.decode("utf-8-sig")
        args.source = "jimaku"
        args.source_url = f"{base}/entry/{args.jimaku_entry}"
    else:
        path = Path(args.file)
        if not path.is_file() or path.stat().st_size > MAX_IMPORT_BYTES:
            raise ValueError("Subtitle file missing or larger than 3 MB")
        raw = path.read_text(encoding="utf-8-sig")
    if args.tmdb_id and not TMDB_ID.fullmatch(args.tmdb_id):
        raise ValueError("--tmdb-id must look like movie:123 or tv:123")
    metadata = tmdb_metadata(args.tmdb_id) if args.tmdb_id else {}
    if not metadata.get("posterUrl") and anilist_id:
        metadata = {**metadata, **{key: value for key, value in anilist_metadata(anilist_id).items() if value}}
    result = analyze_subtitle(raw, grammar=not args.skip_grammar)
    item_id = args.id or hashlib.sha256(f"{args.title}:{args.year}:{args.episode}".encode()).hexdigest()[:16]
    for url in (args.watch_url, args.poster_url, args.backdrop_url, args.source_url):
        if url and urlparse(url).scheme not in ("http", "https"):
            raise ValueError("URLs must use HTTP or HTTPS")
    doc = {**result, "id": item_id, "title": args.title, "year": args.year,
           "kind": args.kind, "episode": args.episode, "audioLanguage": args.audio_language,
           "subtitleLanguage": "ja", "watchUrl": args.watch_url,
           "posterUrl": args.poster_url or metadata.get("posterUrl"),
           "backdropUrl": args.backdrop_url or metadata.get("backdropUrl"),
           "overview": metadata.get("overview"), "runtimeMinutes": metadata.get("runtimeMinutes"),
           "genres": metadata.get("genres") or [], "metadataSource": metadata.get("metadataSource") if not args.poster_url else "manual",
           "metadataUrl": metadata.get("metadataUrl"), "anilistId": anilist_id,
           "source": args.source, "sourceUrl": args.source_url, "tmdbId": args.tmdb_id}
    doc["year"] = args.year or metadata.get("year")
    collection.create_index("id", unique=True)
    collection.update_one({"id": item_id}, {"$set": doc}, upsert=True)
    print(f"Imported {args.title}: {result['totalTokens']} tokens, {len(result['grammar'])} likely grammar patterns")


def enrich_posters(limit: int = 100) -> dict:
    """Backfill artwork on existing analyses without reading subtitles again."""
    stats = {"checked": 0, "updated": 0, "unavailable": 0}
    query = {"$or": [{"posterUrl": None}, {"posterUrl": {"$exists": False}}]}
    for doc in collection.find(query, {"id": 1, "tmdbId": 1, "anilistId": 1, "year": 1}).limit(limit):
        stats["checked"] += 1
        metadata = tmdb_metadata(doc.get("tmdbId")) if doc.get("tmdbId") else {}
        if not metadata.get("posterUrl") and doc.get("anilistId"):
            metadata = {**metadata, **{key: value for key, value in anilist_metadata(doc["anilistId"]).items() if value}}
        if not metadata.get("posterUrl"):
            stats["unavailable"] += 1
            continue
        updates = {key: metadata.get(key) for key in (
            "posterUrl", "backdropUrl", "overview", "runtimeMinutes", "genres", "metadataSource", "metadataUrl"
        ) if metadata.get(key)}
        if not doc.get("year") and metadata.get("year"):
            updates["year"] = metadata["year"]
        collection.update_one({"_id": doc["_id"]}, {"$set": updates})
        stats["updated"] += 1
    return stats


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Import a Japanese SRT/VTT/ASS as derived analysis only")
    parser.add_argument("file", nargs="?", help="Local SRT, VTT or ASS file")
    parser.add_argument("--jimaku-entry", type=int, help="Jimaku entry ID; lists available files unless --jimaku-file is set")
    parser.add_argument("--jimaku-file", help="Exact file name from the Jimaku entry listing")
    parser.add_argument("--title")
    parser.add_argument("--id")
    parser.add_argument("--year", type=int)
    parser.add_argument("--kind", choices=("movie", "episode"), default="movie")
    parser.add_argument("--episode")
    parser.add_argument("--audio-language", choices=("ja", "other", "unknown"), default="unknown")
    parser.add_argument("--watch-url")
    parser.add_argument("--poster-url")
    parser.add_argument("--backdrop-url")
    parser.add_argument("--source", default="manual")
    parser.add_argument("--source-url")
    parser.add_argument("--tmdb-id")
    parser.add_argument("--anilist-id", type=int, help="Exact AniList anime ID for optional cover metadata")
    parser.add_argument("--skip-grammar", action="store_true")
    parser.add_argument("--enrich-posters", action="store_true", help="Backfill missing posters on existing analyses")
    parser.add_argument("--limit", type=int, default=100, help="Maximum titles to check during poster backfill")
    arguments = parser.parse_args()
    if arguments.enrich_posters:
        if arguments.file or arguments.jimaku_entry:
            parser.error("--enrich-posters does not take a subtitle file")
        print(enrich_posters(max(1, min(arguments.limit, 500))))
        raise SystemExit(0)
    if bool(arguments.file) == bool(arguments.jimaku_entry):
        parser.error("Provide either a local file or --jimaku-entry")
    if not arguments.title:
        parser.error("--title is required for subtitle import")
    import_file(arguments)
