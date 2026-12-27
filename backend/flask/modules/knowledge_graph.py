"""
Knowledge Graph Module

Builds a personal knowledge map from user's vocabulary data.
Computes word-to-word edges based on:
  - Shared kanji characters (Tier 1 - free, instant)
  - Compound word containment (Tier 1 - free, instant)
  - Shared readings via JMDict (Tier 2 - dictionary lookup)
Serves assembled graph data (nodes + edges + coverage stats) to the frontend.

MongoDB collection used for caching edges: sentenceMining.word_graph
"""

import logging
import os
import unicodedata
import requests as http_requests
from collections import defaultdict, Counter
from datetime import datetime, timedelta

from bson import ObjectId
from flask import Blueprint, request, jsonify, g

from modules import jlpt_levels
from modules.word_norm import normalize_word
from pymongo import MongoClient, ASCENDING

from auth import token_required

logger = logging.getLogger(__name__)

knowledge_graph_bp = Blueprint("knowledge_graph", __name__)

# ---------------------------------------------------------------------------
# MongoDB connections
# ---------------------------------------------------------------------------
MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
client = MongoClient(MONGO_URI)

# User vocabulary (sentence mining)
sentence_mining_db = client["sentenceMining"]
vocabulary_collection = sentence_mining_db["vocabulary"]
word_graph_collection = sentence_mining_db["word_graph"]
# Per-user marker of the vocabulary state edges were last computed for
word_graph_meta_collection = sentence_mining_db["word_graph_meta"]

# MeCab word status (known/seen/unknown)
mecab_db = client["mecabWords"]
mecab_words_collection = mecab_db["mecab_words"]

# Flashcard progress
flashcard_db = client["flaskFlashcardDB"]

# JLPT reference data (Tanos)
# The Tanos JLPT lists live in express-db's mongod, which flask cannot reach;
# modules/jlpt_levels.py serves them over e-api instead.

# Ensure indexes
try:
    word_graph_collection.create_index(
        [("userId", ASCENDING), ("source", ASCENDING), ("target", ASCENDING)],
        unique=True,
        background=True,
    )
    word_graph_collection.create_index(
        [("userId", ASCENDING), ("relationType", ASCENDING)],
        background=True,
    )
except Exception as e:
    logger.warning(f"Failed to create word_graph indexes: {e}")


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _is_kanji(char: str) -> bool:
    """Check if a character is a CJK Unified Ideograph (kanji)."""
    try:
        return "CJK UNIFIED IDEOGRAPH" in unicodedata.name(char, "")
    except ValueError:
        return False


def _extract_kanji(word: str) -> list:
    """Extract all kanji characters from a word."""
    return [ch for ch in word if _is_kanji(ch)]


def _get_user_sub() -> str | None:
    """The request user's sub (set on g by token_required)."""
    payload = g.get("user", {})
    return payload.get("sub")


# JLPT level priority: lower N = harder = higher priority

# Sort priority for word knowledge status
_STATUS_ORDER = {"known": 0, "seen": 1, "unknown": 2}

# Relation types the map still renders. The edge cache also holds types from
# earlier versions (same_radical, hypernym, ...) that must be filtered out
# everywhere they are read.
_ACTIVE_EDGE_TYPES = frozenset(
    {"shared_kanji", "compound", "synonym", "antonym", "shared_reading"}
)


def _batch_jlpt_lookup(words: list[str]) -> dict[str, str]:
    """
    Look up JLPT levels for a batch of words from the Tanos lists.
    Returns {word: "N5", ...} - normalized without "JLPT_" prefix.
    When a word appears in multiple levels, the harder (lower N) is kept.
    """
    if not words:
        return {}
    return jlpt_levels.levels_for(words)


# Kanji that appear in too many common words to be a meaningful connection.
# Sharing only one of these doesn't imply the words are related.
_ULTRA_COMMON_KANJI = set(
    "日月火水木金土大小中上下人入出生年時間前後"
    "行来見手気合分会社学校先名本体力目口子女男"
    "円外内左右東西南北天地山川田町村花草雨雪風"
    "白百千万国立正字文"
)


def _compute_shared_kanji_edges(words: list[str]) -> list[dict]:
    """
    Tier 1: Find edges between words that share kanji characters.
    - Skips ultra-common kanji (日, 人, 大, …) when it's the only shared kanji.
    - Requires either 2+ shared kanji, or 1 non-common shared kanji.
    """
    kanji_to_words: dict[str, list[str]] = defaultdict(list)
    for word in words:
        for char in _extract_kanji(word):
            kanji_to_words[char].append(word)

    # Build a map of pair → set of shared kanji
    pair_shared: dict[tuple, set] = defaultdict(set)
    for kanji, word_list in kanji_to_words.items():
        unique_words = list(set(word_list))
        for i in range(len(unique_words)):
            for j in range(i + 1, len(unique_words)):
                pair_key = tuple(sorted([unique_words[i], unique_words[j]]))
                pair_shared[pair_key].add(kanji)

    edges = []
    for (w1, w2), shared in pair_shared.items():
        # Filter: require meaningful overlap
        non_common = shared - _ULTRA_COMMON_KANJI
        if len(shared) >= 2 or len(non_common) >= 1:
            # Strength scales with overlap count
            strength = min(0.5 + 0.15 * len(shared), 1.0)
            edges.append({
                "source": w1,
                "target": w2,
                "relationType": "shared_kanji",
                "strength": strength,
                "metadata": {"sharedKanji": ",".join(sorted(shared))},
            })
    return edges


def _compute_compound_edges(words: list[str]) -> list[dict]:
    """
    Tier 1: Find edges where one word is contained inside another (compound).
    Min length 2 chars to avoid particle-level false positives.
    """
    edges = []
    seen = set()
    sorted_words = sorted(words, key=len)

    for i, short in enumerate(sorted_words):
        if len(short) < 2:
            continue
        for long_word in sorted_words[i + 1 :]:
            if short != long_word and short in long_word:
                pair_key = (short, long_word)
                if pair_key not in seen:
                    seen.add(pair_key)
                    edges.append({
                        "source": short,
                        "target": long_word,
                        "relationType": "compound",
                        "strength": 0.6,
                        "metadata": {},
                    })
    return edges


DICTIONARY_SERVICE_URL = os.environ.get("DICTIONARY_SERVICE_URL", "http://localhost:5200")


def _compute_shared_reading_edges(words: list[str], reading_map: dict[str, str]) -> list[dict]:
    """
    Tier 2: Find edges between words that share the same reading via JMDict.
    reading_map: {word: hiragana_reading} built from node data.
    Calls the dictionary service /d-api/v1/batch-shared-readings to find
    JMDict entries sharing readings, then creates edges between user words
    that share a reading.
    """
    if not reading_map:
        return []

    # Collect unique readings from user's words
    reading_to_words: dict[str, list[str]] = defaultdict(list)
    for word, reading in reading_map.items():
        if reading:
            reading_to_words[reading].append(word)

    # Only readings that already have 2+ user words are guaranteed edges,
    # but we also check JMDict for additional shared-reading pairs
    unique_readings = list(reading_to_words.keys())
    if not unique_readings:
        return []

    # Also check JMDict for words sharing readings with user's words
    # but limit the batch to prevent overload
    batch_readings = unique_readings[:300]

    try:
        resp = http_requests.post(
            f"{DICTIONARY_SERVICE_URL}/d-api/v1/batch-shared-readings",
            json={"readings": batch_readings},
            timeout=10,
        )
        if resp.status_code != 200:
            logger.warning(f"Shared reading lookup returned {resp.status_code}")
            jmdict_groups = {}
        else:
            jmdict_groups = resp.json()
    except Exception as e:
        logger.warning(f"Shared reading lookup failed: {e}")
        jmdict_groups = {}

    # Build edges between user words that share a reading
    edges = []
    seen = set()

    # First: direct reading matches from user's own words
    for reading, word_list in reading_to_words.items():
        unique_words = list(set(word_list))
        if len(unique_words) < 2:
            continue
        for i in range(len(unique_words)):
            for j in range(i + 1, len(unique_words)):
                w1, w2 = unique_words[i], unique_words[j]
                pair_key = tuple(sorted([w1, w2]))
                if pair_key not in seen:
                    seen.add(pair_key)
                    edges.append({
                        "source": w1,
                        "target": w2,
                        "relationType": "shared_reading",
                        "strength": 0.5,
                        "metadata": {"sharedReading": reading},
                    })

    # Second: JMDict-confirmed shared readings
    # For each reading group from JMDict, find pairs among user's words
    for reading, jmdict_entries in jmdict_groups.items():
        jmdict_expressions = set(e.get("expression", "") for e in jmdict_entries)
        # Find user words that appear in this JMDict group
        user_in_group = [w for w in words if w in jmdict_expressions]
        for i in range(len(user_in_group)):
            for j in range(i + 1, len(user_in_group)):
                w1, w2 = user_in_group[i], user_in_group[j]
                pair_key = tuple(sorted([w1, w2]))
                if pair_key not in seen:
                    seen.add(pair_key)
                    edges.append({
                        "source": w1,
                        "target": w2,
                        "relationType": "shared_reading",
                        "strength": 0.5,
                        "metadata": {"sharedReading": reading},
                    })

    return edges


# Path to pre-generated LLM relation files
_VOCAB_JSON_DIR = os.path.join(
    os.path.dirname(os.path.dirname(__file__)),  # flask/ directory
    "..", "content_processing", "word_relations", "vocab_json"
)

# Map filename suffix → edge relation type
# Only synonym + antonym are used (hypernym/hyponym/collocation removed as too noisy)
_PRE_GEN_RELATION_MAP = {
    "antonyms": "antonym",
    "synonyms": "synonym",
}

# Blacklist of meta-linguistic / overly abstract terms from LLM pre-gen data.
# These are categories or grammatical labels, not meaningful semantic neighbours.
_PRE_GEN_BLACKLIST = frozenset([
    "日本語", "動詞", "名詞", "形容詞", "形容動詞", "副詞", "助詞", "助動詞",
    "他動詞", "自動詞", "文法", "文法カテゴリー", "品詞",
    "行為", "意図的行為", "社会的行為", "経済的行為を表す動詞",
    "取得", "状態", "感情", "動作", "性質", "概念",
    "言葉", "表現", "言語", "漢字", "ひらがな", "カタカナ",
])


def _load_pregenerated_relations(words: list[str]) -> list[dict]:
    """
    Tier 3: Load pre-generated LLM relation files from vocab_json/.
    Files are named like: 食べる_antonyms.json, 食べる_hypernyms.json, etc.
    Each file contains a nested tree {word, meaning, readings, children[...]}.
    We flatten depth-1 children only to create edges between user's words.
    Depth-2 grandchildren are excluded (too semantically distant / noisy).
    Meta-linguistic terms (grammar labels, abstract categories) are blacklisted.
    """
    import json

    MAX_EDGES_TOTAL = 300  # cap to prevent graph explosion

    if not os.path.isdir(_VOCAB_JSON_DIR):
        logger.info(f"Pre-gen vocab_json dir not found: {_VOCAB_JSON_DIR}")
        return []

    word_set = set(words)
    edges = []
    seen = set()

    for word in words:
        for suffix, rel_type in _PRE_GEN_RELATION_MAP.items():
            filepath = os.path.join(_VOCAB_JSON_DIR, f"{word}_{suffix}.json")
            if not os.path.isfile(filepath):
                continue
            try:
                with open(filepath, "r", encoding="utf-8") as f:
                    raw = json.load(f)

                # Parse the OpenAI completion wrapper
                content_str = ""
                if isinstance(raw, dict) and "choices" in raw:
                    content_str = raw["choices"][0].get("message", {}).get("content", "")
                elif isinstance(raw, dict) and "word" in raw:
                    # Already parsed content
                    content_str = json.dumps(raw)
                else:
                    continue

                if not content_str:
                    continue

                tree = json.loads(content_str) if isinstance(content_str, str) else content_str
                children = tree.get("children", [])

                # Flatten depth-1 children only: connect source word → each child
                for child in children:
                    child_word = child.get("word", "").strip()
                    if not child_word or child_word == word:
                        continue
                    # Skip meta-linguistic / abstract blacklisted terms
                    if child_word in _PRE_GEN_BLACKLIST:
                        continue
                    # Only create edge if the child word is ALSO in user's vocabulary
                    if child_word not in word_set:
                        continue
                    pair_key = tuple(sorted([word, child_word]))
                    if pair_key in seen:
                        continue
                    seen.add(pair_key)
                    edges.append({
                        "source": word,
                        "target": child_word,
                        "relationType": rel_type,
                        "strength": 0.6,
                        "metadata": {"fromPreGen": True},
                    })

                    # NOTE: depth-2 grandchildren intentionally excluded -
                    # they are too semantically distant and produce noisy edges.

                    if len(edges) >= MAX_EDGES_TOTAL:
                        return edges
            except Exception as e:
                logger.debug(f"Failed parsing pre-gen file {filepath}: {e}")
                continue

    return edges


def _build_nodes(user_sub: str, lang: str = "jp", jlpt_level: str = None,
                 status_filter: str = None, source_filter: str = None,
                 max_nodes: int | None = 500, offset: int = 0) -> tuple[list[dict], int]:
    """
    Assemble graph nodes from:
      1. sentenceMining.vocabulary (user's mined words)
      2. mecabWords.mecab_words (word knowledge status)
    Pass max_nodes=None to skip pagination (the atlas and district views need
    the whole vocabulary before they can decide what to show).
    Returns (nodes_list, total_count).
    """

    # --- Fetch mined vocabulary ---
    mine_query = {"userId": user_sub, "p_tag": "sentence_mining"}
    if lang:
        mine_query["lang"] = lang

    if source_filter:
        mine_query["s_tag"] = source_filter

    mined_docs = list(vocabulary_collection.find(mine_query))

    # --- Fetch word statuses from mecab_words ---
    status_query = {"userId": user_sub}
    mecab_docs = list(mecab_words_collection.find(status_query))
    status_map = {}
    for doc in mecab_docs:
        key = doc.get("dictionary") or doc.get("original", "")
        if key:
            status_map[key] = doc.get("status", "unknown")

    # --- Fetch flashcard difficulties ---
    difficulty_map = {}
    for coll_name in ["words", "kanji"]:
        try:
            fc_docs = flashcard_db[coll_name].find({"userId": user_sub})
            for doc in fc_docs:
                # Bare form - graph nodes are keyed by bare parser/mined words.
                key = normalize_word(doc.get("vocabulary_original")) or doc.get("kanji", "")
                if key:
                    difficulty_map[key] = doc.get("difficulty", "unknown")
        except Exception:
            pass

    # --- Merge into unique word set ---
    word_data: dict[str, dict] = {}

    for doc in mined_docs:
        word = doc.get("vocabulary_original", "")
        if not word:
            continue
        if word not in word_data:
            word_data[word] = {
                "id": word,
                "word": word,
                "reading": doc.get("vocabulary_simplified", ""),
                "meaning": doc.get("vocabulary_english", ""),
                "status": status_map.get(word, "unknown"),
                "difficulty": difficulty_map.get(word, None),
                "source": set(),
                "videoSources": [],
                "sentenceCount": 0,
                "firstEncountered": None,
                "kanji": _extract_kanji(word),
                "jlptLevel": None,
            }
        entry = word_data[word]
        s_tag = doc.get("s_tag", "")
        if s_tag:
            entry["source"].add(s_tag)

        sentences = doc.get("sentences", [])
        entry["sentenceCount"] += len(sentences)

        # Extract video source info from sentences + notes
        notes = doc.get("notes", "")
        seen_urls = {v["videoUrl"] for v in entry["videoSources"]}
        for sent in sentences:
            vid_url = sent.get("videoUrl", "")
            if vid_url and vid_url not in seen_urls:
                seen_urls.add(vid_url)
                # Parse title from notes field (format: "Mined from X | Video: TITLE | Channel: ...")
                vid_title = ""
                if notes:
                    # Try to extract video title from notes
                    if "Video:" in notes:
                        parts = notes.split("Video:", 1)
                        if len(parts) > 1:
                            title_part = parts[1].split("|")[0].strip()
                            vid_title = title_part
                    elif notes and not notes.startswith("Mined"):
                        vid_title = notes
                if not vid_title:
                    vid_title = s_tag or "Unknown source"
                entry["videoSources"].append({
                    "videoUrl": vid_url,
                    "videoTitle": vid_title,
                })

        # Track first encountered via ObjectId timestamp
        try:
            doc_time = doc["_id"].generation_time.isoformat()
            if entry["firstEncountered"] is None or doc_time < entry["firstEncountered"]:
                entry["firstEncountered"] = doc_time
        except Exception:
            pass

    # Also add words that are only in mecab (encountered via subtitles, not mined)
    for doc in mecab_docs:
        word = doc.get("dictionary") or doc.get("original", "")
        if not word or word in word_data:
            continue
        word_data[word] = {
            "id": word,
            "word": word,
            "reading": doc.get("furigana", ""),
            "meaning": "",
            "status": doc.get("status", "unknown"),
            "difficulty": difficulty_map.get(word, None),
            "source": {"subtitle"},
            "videoSources": [],
            "sentenceCount": 0,
            "firstEncountered": None,
            "kanji": _extract_kanji(word),
            "jlptLevel": None,
        }

    # --- Apply filters ---
    nodes = list(word_data.values())

    if status_filter:
        nodes = [n for n in nodes if n["status"] == status_filter]

    total = len(nodes)

    # --- Enrich with JLPT levels (needed by the JLPT filter and the atlas) ---
    jlpt_map = _batch_jlpt_lookup([n["word"] for n in nodes])
    for n in nodes:
        n["jlptLevel"] = jlpt_map.get(n["word"])

    # Apply JLPT filter (after enrichment)
    if jlpt_level:
        nodes = [n for n in nodes if n["jlptLevel"] == jlpt_level]
        total = len(nodes)

    # Sort by status priority (known first, then seen, then unknown) then alphabetically
    nodes.sort(key=lambda n: (_STATUS_ORDER.get(n["status"], 3), n["word"]))

    # Paginate (max_nodes=None keeps the whole set - see docstring)
    if max_nodes is not None:
        nodes = nodes[offset : offset + max_nodes]

    # Convert sets to lists for JSON serialization
    for n in nodes:
        n["source"] = list(n["source"])

    return nodes, total


def _attach_meanings(nodes: list[dict]) -> None:
    """
    Fill in missing meanings from tanoswords, in place.
    Runs on the page of nodes actually being returned, not the whole
    vocabulary - a full-vocabulary $in is thousands of terms wide.
    """
    words_needing_meaning = {n["word"] for n in nodes if not n.get("meaning")}
    if not words_needing_meaning:
        return

    meaning_map = jlpt_levels.meanings_for(words_needing_meaning)

    for n in nodes:
        if not n.get("meaning") and n["word"] in meaning_map:
            n["meaning"] = meaning_map[n["word"]]


# ---------------------------------------------------------------------------
# Atlas: districts
#
# Past a few hundred words a node-link view of the whole vocabulary stops
# being readable - shared_kanji turns every kanji into a clique, so edges grow
# ~n^1.9 and the separate islands percolate into one blob (measured: 35% of
# nodes in one component at 2k words, 63% at 5k). Pruning edges does not undo
# that, so above the threshold we hand back *districts* instead: bounded,
# named groups the user opens one at a time.
#
# The natural district for Japanese is the kanji family - every kanji shared
# by 2+ of the user's words. Words in no family (kana-only, or a kanji nobody
# else shares) fall back to a JLPT-level district so nothing is ever dropped.
# ---------------------------------------------------------------------------

_ATLAS_PREVIEW_WORDS = 4


def _batch_kanji_readings(kanji_list: list[str]) -> dict[str, str]:
    """Look up on'yomi readings for district labels. JLPT kanji only; the
    glyph stands alone for anything not in the reference set."""
    if not kanji_list:
        return {}
    return jlpt_levels.kanji_readings_for(kanji_list)


def _district_entry(district_id: str, dtype: str, label: str,
                    words: list[dict], reading: str = "") -> dict:
    counts = Counter(w["status"] for w in words)
    ordered = sorted(words, key=lambda w: (_STATUS_ORDER.get(w["status"], 3), w["word"]))
    return {
        "id": district_id,
        "type": dtype,
        "label": label,
        "reading": reading,
        "total": len(words),
        "known": counts.get("known", 0),
        "seen": counts.get("seen", 0),
        "unknown": counts.get("unknown", 0),
        "preview": [w["word"] for w in ordered[:_ATLAS_PREVIEW_WORDS]],
    }


def _family_kanji(nodes: list[dict]) -> dict[str, list[dict]]:
    """kanji -> the user's words containing it, for kanji shared by 2+ words."""
    kanji_to_words: dict[str, list[dict]] = defaultdict(list)
    for n in nodes:
        for ch in set(n["kanji"]):
            kanji_to_words[ch].append(n)
    return {k: ws for k, ws in kanji_to_words.items() if len(ws) >= 2}


def _district_rank(d: dict) -> tuple:
    """
    Order districts by what is worth acting on, not by size: a family where
    5 of 7 words are known is two words from being closed out, and that is
    the most useful thing the atlas can surface.
    """
    remaining = d["total"] - d["known"]
    if remaining == 0:
        return (2, -d["total"], 0)          # already finished
    if d["known"] == 0:
        return (1, -d["total"], 0)          # untouched, biggest first
    return (0, -(d["known"] / d["total"]), remaining)


def _build_districts(nodes: list[dict]) -> list[dict]:
    """Group the whole vocabulary into browsable districts, ranked by
    actionability. Every word lands in at least one district."""
    families = _family_kanji(nodes)
    reading_map = _batch_kanji_readings(list(families.keys()))

    districts: list[dict] = []
    claimed: set[str] = set()
    for kanji, words in families.items():
        for w in words:
            claimed.add(w["word"])
        districts.append(_district_entry(
            f"k:{kanji}", "kanji", kanji, words, reading=reading_map.get(kanji, "")
        ))

    # Words belonging to no kanji family - kana-only words, and words whose
    # kanji the user has seen in nothing else. Bucketed by JLPT level.
    leftovers: dict[str, list[dict]] = defaultdict(list)
    for n in nodes:
        if n["word"] not in claimed:
            leftovers[n["jlptLevel"] or "other"].append(n)
    for level, words in leftovers.items():
        districts.append(_district_entry(
            f"lvl:{level}", "level",
            level if level != "other" else "Ungraded", words,
        ))

    districts.sort(key=_district_rank)
    return districts


def _edge_says_more_than(edge: dict, kanji: str) -> bool:
    """
    Is this edge worth drawing inside district `kanji`?

    Every word in a kanji district contains that kanji, so a shared_kanji edge
    whose only shared character IS the district kanji restates the district
    header - and, because the rule is pairwise, turns the district into a
    K^2/2 clique (measured: 45 words -> 992 edges in 物, 43 -> 908 in 一).
    Dropping them leaves the edges that actually say something: compounds,
    synonyms, and words sharing a *second* kanji.

    Recomputed from the words rather than metadata["sharedKanji"], which is
    absent on edges cached by earlier versions.
    """
    if edge["relationType"] != "shared_kanji":
        return True
    shared = set(_extract_kanji(edge["source"])) & set(_extract_kanji(edge["target"]))
    return bool(shared - {kanji})


def _district_for_word(nodes: list[dict], word: str) -> str | None:
    """
    Which district to open so that `word` is on screen. Keeps ?focus= deep
    links (e.g. from /word-relations) working for vocabularies that land on
    the atlas instead of a whole-graph view.

    Prefers the smallest kanji family the word belongs to - the most specific
    neighbourhood - and falls back to the word's JLPT district.
    """
    node = next((n for n in nodes if n["word"] == word), None)
    if node is None:
        return None

    families = _family_kanji(nodes)
    candidates = [(len(families[ch]), ch) for ch in set(node["kanji"]) if ch in families]
    if candidates:
        return f"k:{min(candidates)[1]}"
    return f"lvl:{node['jlptLevel'] or 'other'}"


def _incident_edges(nodes: list[dict], word: str) -> list[dict]:
    """
    Every Tier-1 edge touching `word`, computed against the whole vocabulary
    in O(n) - no pairwise scan. Uses the same rules as the bulk computation
    so an ego view agrees with the map it was opened from.
    """
    target = next((n for n in nodes if n["word"] == word), None)
    if target is None:
        return []

    word_kanji = set(target["kanji"])
    edges: list[dict] = []

    for n in nodes:
        other = n["word"]
        if other == word:
            continue

        shared = word_kanji & set(n["kanji"])
        if shared and (len(shared) >= 2 or (shared - _ULTRA_COMMON_KANJI)):
            edges.append({
                "source": word, "target": other, "relationType": "shared_kanji",
                "strength": min(0.5 + 0.15 * len(shared), 1.0),
                "metadata": {"sharedKanji": ",".join(sorted(shared))},
            })
        elif (len(word) >= 2 and word in other) or (len(other) >= 2 and other in word):
            edges.append({
                "source": word, "target": other, "relationType": "compound",
                "strength": 0.6, "metadata": {},
            })

    return edges


def _ego_nodes(user_sub: str, nodes: list[dict], word: str,
               limit: int | None) -> tuple[list[dict], int]:
    """
    The word plus its strongest neighbours, drawn from the whole vocabulary
    rather than one district - this is the "full neighbourhood" a user asks
    for when a word's relatives live under several different kanji.

    Returns (nodes, total_neighbours) so the caller can say how many were
    held back. limit=None returns every neighbour.
    """
    by_word = {n["word"]: n for n in nodes}
    centre = by_word.get(word)
    if centre is None:
        return [], 0

    best: dict[str, float] = {}
    for e in _incident_edges(nodes, word):
        other = e["target"]
        best[other] = max(best.get(other, 0.0), e["strength"])

    # Relation types that only exist in the cache (synonym, antonym,
    # shared_reading) - a bulk recompute is far too costly for one word.
    try:
        for doc in word_graph_collection.find({
            "userId": user_sub,
            "$or": [{"source": word}, {"target": word}],
        }):
            if doc.get("relationType") not in _ACTIVE_EDGE_TYPES:
                continue
            other = doc["target"] if doc["source"] == word else doc["source"]
            if other in by_word:
                best[other] = max(best.get(other, 0.0), doc.get("strength", 0.5))
    except Exception as e:
        logger.debug(f"Ego cache lookup failed for {word}: {e}")

    ranked = sorted(best.items(), key=lambda kv: (-kv[1], kv[0]))
    total = len(ranked)
    if limit is not None:
        ranked = ranked[:limit]

    return [centre] + [by_word[w] for w, _ in ranked], total


def _filter_nodes_by_district(nodes: list[dict], district_id: str) -> list[dict]:
    """Narrow the vocabulary to one district. Mirrors _build_districts."""
    if district_id.startswith("k:"):
        kanji = district_id[2:]
        return [n for n in nodes if kanji in n["kanji"]]

    if district_id.startswith("lvl:"):
        level = district_id[4:]
        families = _family_kanji(nodes)
        return [
            n for n in nodes
            if (n["jlptLevel"] or "other") == level
            and not any(ch in families for ch in set(n["kanji"]))
        ]

    return nodes


def _compute_coverage_stats(user_sub: str, all_words: list[str],
                            status_map: dict, jlpt_map: dict | None = None) -> dict:
    """Compute JLPT and frequency coverage statistics."""
    total = len(all_words)
    known = sum(1 for w in all_words if status_map.get(w) == "known")
    seen = sum(1 for w in all_words if status_map.get(w) == "seen")

    # Real distinct-word counts from the Tanos lists. These used to be round
    # guesses (700/700/1900/1900/3500) because the lists were unreachable;
    # they now come from the same index every other JLPT surface reads, so the
    # map's percentages agree with /my-knowledge's coverage bars.
    jlpt_totals = jlpt_levels.level_totals() or {
        "N5": 0, "N4": 0, "N3": 0, "N2": 0, "N1": 0
    }

    # Look up JLPT levels for user's words (callers that already enriched
    # the nodes pass their map in rather than repeating a wide $in)
    if jlpt_map is None:
        jlpt_map = _batch_jlpt_lookup(all_words)

    # Count how many known/seen words the user has per JLPT level
    jlpt_known_counts: dict[str, int] = defaultdict(int)
    for w in all_words:
        level = jlpt_map.get(w)
        if level and status_map.get(w) in ("known", "seen"):
            jlpt_known_counts[level] += 1

    jlpt_coverage = {}
    for level, level_total in jlpt_totals.items():
        user_known = jlpt_known_counts.get(level, 0)
        jlpt_coverage[level] = {
            "known": user_known,
            "total": level_total,
            "percentage": round((user_known / level_total) * 100, 1) if level_total > 0 else 0.0,
        }

    # Recent growth
    now = datetime.utcnow()
    seven_days_ago = now - timedelta(days=7)
    thirty_days_ago = now - timedelta(days=30)

    recent_7d = 0
    recent_30d = 0
    try:
        boundary_7d = ObjectId.from_datetime(seven_days_ago)
        boundary_30d = ObjectId.from_datetime(thirty_days_ago)
        recent_7d = vocabulary_collection.count_documents({
            "userId": user_sub,
            "p_tag": "sentence_mining",
            "_id": {"$gte": boundary_7d},
        })
        recent_30d = vocabulary_collection.count_documents({
            "userId": user_sub,
            "p_tag": "sentence_mining",
            "_id": {"$gte": boundary_30d},
        })
    except Exception as e:
        logger.warning(f"Failed to compute recent growth: {e}")

    return {
        "totalWords": total,
        "knownWords": known,
        "seenWords": seen,
        "jlptCoverage": jlpt_coverage,
        "edgeCount": 0,  # Will be filled in by caller
        "recentGrowth": {
            "wordsLast7Days": recent_7d,
            "wordsLast30Days": recent_30d,
        },
    }


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@knowledge_graph_bp.route("/f-api/v1/knowledge-graph", methods=["GET"])
@token_required
def get_knowledge_graph():
    """
    Full knowledge graph: nodes + edges + stats.
    Query params: jlptLevel, status, source, maxNodes, offset, focusWord, lang,
                  atlasThreshold, district

    Returns one of two shapes, discriminated by "mode":
      - "graph": nodes + edges, as always.
      - "atlas": districts only, when the vocabulary is past atlasThreshold
        and a node-link view of all of it would be unreadable. Pass a
        district id back as ?district= to get a graph scoped to it.

    """
    user_sub = _get_user_sub()
    if not user_sub:
        return jsonify({"error": "Invalid token payload"}), 400

    # Parse query params
    jlpt_level = request.args.get("jlptLevel")
    status_filter = request.args.get("status")
    source_filter = request.args.get("source")
    relation_filter = request.args.get("relationType")
    max_nodes = min(int(request.args.get("maxNodes", 500)), 2000)
    offset = int(request.args.get("offset", 0))
    focus_word = request.args.get("focusWord")
    lang = request.args.get("lang", "jp")
    if lang not in ("jp", "ja"):
        return jsonify({"error": "lang must be jp"}), 400
    district = request.args.get("district")
    atlas_threshold = request.args.get("atlasThreshold", type=int)
    # Neighbours shown for an ego district; "all" lifts the limit.
    raw_ego_limit = request.args.get("egoLimit", "12")
    ego_limit = None if raw_ego_limit == "all" else max(1, int(raw_ego_limit))

    try:
        # Atlas routing and district scoping both need to see the whole
        # vocabulary before they can decide what to return.
        wants_all = bool(district) or atlas_threshold is not None

        nodes, total_nodes = _build_nodes(
            user_sub, lang=lang, jlpt_level=jlpt_level,
            status_filter=status_filter, source_filter=source_filter,
            max_nodes=None if wants_all else max_nodes, offset=offset,
        )

        if not nodes:
            return jsonify({
                "mode": "graph",
                "nodes": [],
                "edges": [],
                "stats": _compute_coverage_stats(user_sub, [], {}),
                "hasMore": False,
                "totalNodes": 0,
            })

        # _build_nodes already resolved every level, so hand the map down
        # rather than repeating a vocabulary-wide $in in the stats pass.
        jlpt_map = {n["word"]: n["jlptLevel"] for n in nodes if n["jlptLevel"]}

        if wants_all:
            # Too big to draw as one graph - return the atlas instead.
            if district is None and total_nodes > atlas_threshold:
                return jsonify({
                    "mode": "atlas",
                    "districts": _build_districts(nodes),
                    # Tells the client which district to open so a ?focus=
                    # deep link still lands on its word.
                    "focusDistrict": _district_for_word(nodes, focus_word) if focus_word else None,
                    "stats": _compute_coverage_stats(
                        user_sub, [n["word"] for n in nodes],
                        {n["word"]: n["status"] for n in nodes}, jlpt_map),
                    "totalNodes": total_nodes,
                    "nodes": [],
                    "edges": [],
                    "hasMore": False,
                })

            if district and district.startswith("ego:"):
                # "Full neighbourhood" of one word, across every district.
                # Limited by default so a hub word can't paste 100 nodes on
                # screen; egoLimit=all lifts the limit on request.
                nodes, ego_total = _ego_nodes(
                    user_sub, nodes, district[4:], ego_limit)
                total_nodes = ego_total + 1 if nodes else 0
            elif district:
                nodes = _filter_nodes_by_district(nodes, district)
                total_nodes = len(nodes)

            # Pagination was deferred above; apply it now.
            nodes = nodes[offset : offset + max_nodes]

        _attach_meanings(nodes)

        # Extract word list for edge computation
        word_list = [n["word"] for n in nodes]
        # For stats we use the filtered set
        all_words_for_stats = [n["word"] for n in nodes]

        # Build status map for stats
        status_map = {n["word"]: n["status"] for n in nodes}

        # --- Compute edges ---
        # First, check cache
        cached_edges = list(word_graph_collection.find({
            "userId": user_sub,
            "source": {"$in": word_list},
            "target": {"$in": word_list},
        }))

        cached_pairs = set()
        edges = []
        for doc in cached_edges:
            rel = doc["relationType"]
            # Skip stale edge types from earlier versions
            if rel not in _ACTIVE_EDGE_TYPES:
                continue
            pair = tuple(sorted([doc["source"], doc["target"]]))
            cached_pairs.add(pair)
            edge_data = {
                "source": doc["source"],
                "target": doc["target"],
                "relationType": rel,
                "strength": doc.get("strength", 0.5),
                "metadata": doc.get("metadata", {}),
            }
            if relation_filter and edge_data["relationType"] != relation_filter:
                continue
            edges.append(edge_data)

        # --- Vocabulary signature: skip the expensive recompute (pairwise
        # scans, d-api HTTP call, pre-gen file lookups) when the user's
        # vocabulary hasn't changed since edges were last computed.
        # Only applies to unfiltered full loads - filtered requests (and
        # truncated ones) see a subset of words, so a "fresh" marker from
        # them would wrongly suppress every later recompute.
        unfiltered = (
            not (jlpt_level or status_filter or source_filter or district)
            and offset == 0
            and len(nodes) == total_nodes
        )
        vocab_sig = None
        edges_fresh = False
        if unfiltered:
            mined_count = vocabulary_collection.count_documents(
                {"userId": user_sub, "p_tag": "sentence_mining"})
            mecab_count = mecab_words_collection.count_documents({"userId": user_sub})
            last_doc = vocabulary_collection.find_one(
                {"userId": user_sub, "p_tag": "sentence_mining"},
                {"_id": 1}, sort=[("_id", -1)])
            vocab_sig = f"{mined_count}:{mecab_count}:{last_doc['_id'] if last_doc else ''}"
            meta = word_graph_meta_collection.find_one({"userId": user_sub})
            edges_fresh = bool(meta and meta.get("vocabSig") == vocab_sig)

        new_edges_to_cache = []
        if not edges_fresh:
            # Compute new Tier 1 edges for uncached pairs
            new_kanji_edges = _compute_shared_kanji_edges(word_list)
            new_compound_edges = _compute_compound_edges(word_list)

            # Compute Tier 2 shared reading edges
            reading_map = {n["word"]: n.get("reading", "") for n in nodes}
            new_reading_edges = _compute_shared_reading_edges(word_list, reading_map)

            # Compute Tier 3 pre-generated LLM relations (synonym + antonym only)
            new_pregen_edges = _load_pregenerated_relations(word_list)

            all_new = (new_kanji_edges + new_compound_edges + new_reading_edges
                       + new_pregen_edges)
            for edge in all_new:
                pair = tuple(sorted([edge["source"], edge["target"]]))
                if pair not in cached_pairs:
                    cached_pairs.add(pair)
                    new_edges_to_cache.append(edge)
                    if relation_filter and edge["relationType"] != relation_filter:
                        continue
                    edges.append(edge)

        # --- Inside a kanji district, drop edges that only restate the
        # district itself. Runs before the per-node cap so the informative
        # edges can't be starved by clique noise competing for the same slots.
        # (Edges cached here keep the full set - this is a view filter.)
        if district and district.startswith("k:"):
            edges = [e for e in edges if _edge_says_more_than(e, district[2:])]

        # --- Per-node edge cap: keep at most MAX_EDGES_PER_NODE edges per word ---
        # Prevents "hub" nodes from creating visual spaghetti.
        MAX_EDGES_PER_NODE = 15
        node_edge_count: dict[str, int] = defaultdict(int)
        # Sort edges by strength descending so we keep the strongest ones
        edges.sort(key=lambda e: e.get("strength", 0), reverse=True)
        capped_edges = []
        for edge in edges:
            src, tgt = edge["source"], edge["target"]
            if node_edge_count[src] < MAX_EDGES_PER_NODE and node_edge_count[tgt] < MAX_EDGES_PER_NODE:
                capped_edges.append(edge)
                node_edge_count[src] += 1
                node_edge_count[tgt] += 1
        edges = capped_edges

        # Cache new edges in background (don't block response)
        if new_edges_to_cache:
            try:
                docs_to_insert = []
                for e in new_edges_to_cache:
                    docs_to_insert.append({
                        "userId": user_sub,
                        "source": e["source"],
                        "target": e["target"],
                        "relationType": e["relationType"],
                        "strength": e["strength"],
                        "metadata": e.get("metadata", {}),
                        "createdAt": datetime.utcnow(),
                        "updatedAt": datetime.utcnow(),
                    })
                word_graph_collection.insert_many(docs_to_insert, ordered=False)
            except Exception as e:
                # Duplicates are expected and fine
                logger.debug(f"Edge caching (some dupes expected): {e}")

        # Mark this vocabulary state as computed so identical future loads
        # can skip the recompute entirely
        if unfiltered and not edges_fresh and vocab_sig:
            try:
                word_graph_meta_collection.update_one(
                    {"userId": user_sub},
                    {"$set": {"vocabSig": vocab_sig, "updatedAt": datetime.utcnow()}},
                    upsert=True,
                )
            except Exception as e:
                logger.debug(f"Failed to update word_graph meta: {e}")

        # Add connection counts to nodes
        connection_count: dict[str, int] = defaultdict(int)
        for e in edges:
            connection_count[e["source"]] += 1
            connection_count[e["target"]] += 1
        for n in nodes:
            n["connectionCount"] = connection_count.get(n["word"], 0)

        # Compute stats
        stats = _compute_coverage_stats(user_sub, all_words_for_stats, status_map, jlpt_map)
        stats["edgeCount"] = len(edges)

        return jsonify({
            "mode": "graph",
            "nodes": nodes,
            "edges": edges,
            "stats": stats,
            "hasMore": (offset + max_nodes) < total_nodes,
            "totalNodes": total_nodes,
        })

    except Exception as e:
        logger.error(f"Failed to build knowledge graph: {e}", exc_info=True)
        return jsonify({"error": "Failed to build knowledge graph"}), 500


@knowledge_graph_bp.route("/f-api/v1/knowledge-graph/stats", methods=["GET"])
@token_required
def get_knowledge_graph_stats():
    """Lightweight coverage statistics only (for dashboard widget)."""
    user_sub = _get_user_sub()
    if not user_sub:
        return jsonify({"error": "Invalid token payload"}), 400

    lang = request.args.get("lang", "jp")
    if lang not in ("jp", "ja"):
        return jsonify({"error": "lang must be jp"}), 400

    try:
        mine_query = {"userId": user_sub, "p_tag": "sentence_mining"}
        if lang:
            mine_query["lang"] = lang

        # Get distinct words
        mined_words = vocabulary_collection.distinct("vocabulary_original", mine_query)

        # Get statuses
        mecab_docs = mecab_words_collection.find({"userId": user_sub})
        status_map = {}
        all_vocab_words = set(mined_words)
        for doc in mecab_docs:
            key = doc.get("dictionary") or doc.get("original", "")
            if key:
                status_map[key] = doc.get("status", "unknown")
                all_vocab_words.add(key)

        all_words = list(all_vocab_words)
        stats = _compute_coverage_stats(user_sub, all_words, status_map)

        # Edge count - only active edge types (cache may hold stale types
        # like same_radical/hypernym from earlier versions)
        edge_count = word_graph_collection.count_documents({
            "userId": user_sub,
            "relationType": {"$in": list(_ACTIVE_EDGE_TYPES)},
        })
        stats["edgeCount"] = edge_count

        return jsonify(stats)

    except Exception as e:
        logger.error(f"Failed to get knowledge graph stats: {e}", exc_info=True)
        return jsonify({"error": "Failed to compute stats"}), 500


@knowledge_graph_bp.route("/f-api/v1/knowledge-graph/node/<path:word>", methods=["GET"])
@token_required
def get_knowledge_graph_node(word: str):
    """Detailed data for a single node including all its connections."""
    user_sub = _get_user_sub()
    if not user_sub:
        return jsonify({"error": "Invalid token payload"}), 400

    if request.args.get("lang", "jp") not in ("jp", "ja"):
        return jsonify({"error": "lang must be jp"}), 400

    try:
        # Find ALL mined vocabulary docs for this word (may have multiple
        # entries from different videos / mining sessions)
        mined_docs = list(vocabulary_collection.find({
            "userId": user_sub,
            "vocabulary_original": word,
            "p_tag": "sentence_mining",
        }))

        # Get mecab status
        mecab_doc = mecab_words_collection.find_one({
            "userId": user_sub,
            "$or": [{"dictionary": word}, {"original": word}],
        })

        if not mined_docs and not mecab_doc:
            return jsonify({"error": "Word not found"}), 404

        # Build node data
        status = "unknown"
        if mecab_doc:
            status = mecab_doc.get("status", "unknown")

        reading = ""
        meaning = ""
        sources: list[str] = []

        # Aggregate sentences from ALL mined docs, grouped by video source
        all_sentences: list[dict] = []
        video_sources: list[dict] = []  # {videoUrl, videoTitle, sentenceCount}
        seen_video_urls: set = set()

        for doc in mined_docs:
            if not reading:
                reading = doc.get("vocabulary_simplified", "")
            if not meaning:
                meaning = doc.get("vocabulary_english", "")

            s_tag = doc.get("s_tag", "")
            if s_tag:
                sources.append(s_tag)

            for sent in doc.get("sentences", []):
                # Normalise sentence dict for the frontend
                s_entry = {
                    "sentence_original": sent.get("sentence_original", ""),
                    "sentence_english": sent.get("sentence_english", ""),
                    "videoUrl": sent.get("videoUrl", ""),
                    "startTime": sent.get("startTime"),
                    "endTime": sent.get("endTime"),
                }
                all_sentences.append(s_entry)

                # Track unique video sources
                vid_url = sent.get("videoUrl", "")
                if vid_url and vid_url not in seen_video_urls:
                    seen_video_urls.add(vid_url)
                    # Extract video title from notes or s_tag
                    vid_title = doc.get("notes", "") or s_tag
                    video_sources.append({
                        "videoUrl": vid_url,
                        "videoTitle": vid_title,
                        "sentenceCount": 0,
                    })
                # Count sentences per video
                if vid_url:
                    for vs in video_sources:
                        if vs["videoUrl"] == vid_url:
                            vs["sentenceCount"] += 1
                            break

        # Fallback: look up meaning from tanoswords if empty
        if not meaning:
            meaning = jlpt_levels.meaning_of(word) or ""

        node = {
            "word": word,
            "reading": reading,
            "meaning": meaning,
            "status": status,
            "kanji": _extract_kanji(word),
            "sentences": all_sentences[:20],  # Cap at 20 sentences
            "videoSources": video_sources,
            "source": list(set(sources)),
            "sentenceCount": len(all_sentences),
            "isMined": len(mined_docs) > 0,
        }

        # Get all connections for this word
        edge_docs = list(word_graph_collection.find({
            "userId": user_sub,
            "$or": [{"source": word}, {"target": word}],
        }))

        # Batch-fetch statuses of all connected words in one query
        # (hub words can have hundreds of edges - no per-edge lookups)
        other_words = set()
        for edge in edge_docs:
            other_words.add(edge["target"] if edge["source"] == word else edge["source"])
        other_status_map = {}
        if other_words:
            other_list = list(other_words)
            for doc in mecab_words_collection.find({
                "userId": user_sub,
                "$or": [
                    {"dictionary": {"$in": other_list}},
                    {"original": {"$in": other_list}},
                ],
            }):
                key = doc.get("dictionary") or doc.get("original", "")
                if key:
                    other_status_map[key] = doc.get("status", "unknown")

        connections: dict[str, list] = defaultdict(list)
        for edge in edge_docs:
            rel_type = edge.get("relationType", "unknown")
            # Skip stale edge types from earlier versions
            if rel_type not in _ACTIVE_EDGE_TYPES:
                continue
            other = edge["target"] if edge["source"] == word else edge["source"]

            connections[rel_type].append({
                "word": other,
                "status": other_status_map.get(other, "unknown"),
                "metadata": edge.get("metadata", {}),
            })

        node["connections"] = connections

        return jsonify(node)

    except Exception as e:
        logger.error(f"Failed to get node data for '{word}': {e}", exc_info=True)
        return jsonify({"error": "Failed to get node data"}), 500

