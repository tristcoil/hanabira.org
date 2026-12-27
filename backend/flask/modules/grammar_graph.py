"""
Grammar Knowledge Graph Module

Builds a grammar mind-map from the user's studied grammar data.
Groups grammar points by:
  - JLPT level
  - Semantic function (condition, contrast, cause, etc.)
  - Formation family (て-form, ます-stem, noun+, etc.)
Edges connect grammar points that:
  - Share formation building blocks
  - Belong to the same semantic category
  - Form prerequisite chains across JLPT levels

Data sources:
  - Express API /e-api/v1/grammars (static grammar data)
  - flaskFlashcardDB.grammars (user difficulty per grammar point)
"""

import logging
import os
import re
import threading
import time
from collections import defaultdict

import requests as http_requests
from flask import Blueprint, request, jsonify, g
from pymongo import MongoClient

from auth import token_required

logger = logging.getLogger(__name__)

grammar_graph_bp = Blueprint("grammar_graph", __name__)

# ---------------------------------------------------------------------------
# MongoDB / Express connections
# ---------------------------------------------------------------------------
MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
client = MongoClient(MONGO_URI)
flashcard_db = client["flaskFlashcardDB"]
grammar_flashcard_col = flashcard_db["grammars"]

_env = os.getenv("APP_ENV", "dev")
_express_host = "express-db" if _env == "prod" else "localhost"
EXPRESS_BASE = os.environ.get("EXPRESS_API_URL", f"http://{_express_host}:8000")

# ---------------------------------------------------------------------------
# Semantic categories - keyword → category label
#
# Keywords are matched with word boundaries (substring matching produced
# garbage: "can" hit "can be used to…" boilerplate and tagged 69% of all
# grammar as Ability; "and"/"not" hit random prose). Keywords ending in "~"
# are prefix stems (match "compar~" → comparison, comparative, comparing).
# Boilerplate phrases are stripped from the text before matching.
# ---------------------------------------------------------------------------
_BOILERPLATE = re.compile(
    r"can (?:be|also be) used|may (?:be|also be) used|used to (?:express|indicate|describe|show|state)"
    r"|it can|this (?:grammar|pattern|expression)",
    re.I,
)

_SEMANTIC_KEYWORDS: dict[str, list[str]] = {
    "Condition":  ["if", "conditional", "condition", "suppose", "assuming", "in case", "provided", "hypothetical"],
    "Contrast":   ["but", "however", "although", "even though", "though", "despite", "contrast", "nevertheless", "whereas"],
    "Cause":      ["because", "reason", "cause", "therefore", "due to", "as a result", "so that"],
    "Desire":     ["want", "wish", "desire", "hope", "would like"],
    "Ability":    ["be able", "ability", "capable", "potential", "can do", "possible to", "impossible"],
    "Obligation": ["must", "should", "have to", "need to", "obligat~", "necessary", "duty", "supposed to"],
    "Permission": ["permission", "allowed", "permit~", "forbidden", "prohibit~", "don't have to"],
    "Giving":     ["give", "receive", "favor", "benefit", "on behalf"],
    "Comparison": ["compar~", "more than", "less than", "as much as", "similar", "as if", "rather than", "superlative", "the most", "the best"],
    "Listing":    ["list~", "enumerat~", "such as", "and so on", "among others", "non-exhaustive"],
    "Time":       ["before", "after", "during", "while", "until", "whenever", "as soon as", "moment", "in the middle of"],
    "Degree":     ["degree", "extent", "extremely", "at least", "excessive", "too much"],
    "Negation":   ["negative", "negation", "without doing", "never", "cannot", "can't", "don't", "doesn't", "won't", "not yet", "no longer"],
    "Request":    ["please", "request", "command", "imperative", "order someone", "ask someone"],
    "Quotation":  ["quote", "quotation", "hearsay", "say that", "said that", "heard that", "reported", "think that", "i think"],
    "Change":     ["become", "change", "turn into", "start to", "begin to", "end up"],
    "Experience": ["experience", "have done", "ever done", "tried"],
    "Passive":    ["passive", "was done", "be done", "suffer"],
    "Causative":  ["causative", "make someone", "let someone", "force"],
    "Appearance": ["seem", "looks like", "look like", "appear", "apparently", "i heard"],
}

def _compile_keyword(kw: str) -> re.Pattern:
    if kw.endswith("~"):
        return re.compile(r"\b" + re.escape(kw[:-1]), re.I)
    return re.compile(r"\b" + re.escape(kw) + r"\b", re.I)

_SEMANTIC_PATTERNS: dict[str, list[re.Pattern]] = {
    cat: [_compile_keyword(kw) for kw in kws] for cat, kws in _SEMANTIC_KEYWORDS.items()
}

# ---------------------------------------------------------------------------
# Curated classification - hand-labelled categories for every known grammar
# point (data/grammar_semantic_categories.json, primary category first).
# Takes precedence over keyword matching; keywords remain the fallback for
# titles added to the content after the curated file was generated.
# ---------------------------------------------------------------------------
_DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")

# Japanese grammar library (JLPT N5-N1). The node field "jlptLevel" carries
# the level label ("N3").
LANGS: dict[str, dict] = {
    "jp": {
        "levels": ["JLPT_N5", "JLPT_N4", "JLPT_N3", "JLPT_N2", "JLPT_N1"],
        "labels": ["N5", "N4", "N3", "N2", "N1"],
        "curated": os.path.join(_DATA_DIR, "grammar_semantic_categories.json"),
        "details": "/e-api/v1/grammar-details",
    },
}
# Rank of every level label: edges skip levels > 1 apart.
_LEVEL_RANK = {label: i for cfg in LANGS.values() for i, label in enumerate(cfg["labels"])}


def _lang(value: str | None) -> str | None:
    """Community Edition is Japanese-only: "jp" (default) or None."""
    return "jp" if value in (None, "", "jp", "ja") else None


def _level_label(p_tag: str) -> str | None:
    """JLPT_N3 -> N3."""
    if not p_tag:
        return None
    return p_tag.replace("JLPT_", "")


_curated_categories: dict[str, dict[str, list[str]]] = {}


def _get_curated_categories(lang: str = "jp") -> dict[str, list[str]]:
    if lang not in _curated_categories:
        try:
            import json
            with open(LANGS[lang]["curated"], encoding="utf-8") as f:
                _curated_categories[lang] = json.load(f).get("categories", {})
            logger.info(f"Loaded {len(_curated_categories[lang])} curated grammar classifications ({lang})")
        except Exception as e:
            logger.warning(f"Curated grammar classification unavailable ({lang}): {e}")
            _curated_categories[lang] = {}
    return _curated_categories[lang]

# ---------------------------------------------------------------------------
# Formation families - regex patterns extracted from `formation` field
# ---------------------------------------------------------------------------
_FORMATION_PATTERNS: list[tuple[str, re.Pattern]] = [
    ("て-form",    re.compile(r"て[\s-]*form|te[\s-]*form", re.I)),
    ("ない-form",  re.compile(r"ない[\s-]*form|nai[\s-]*form|negative", re.I)),
    ("ます-stem",  re.compile(r"ます[\s-]*stem|masu[\s-]*stem", re.I)),
    ("た-form",    re.compile(r"た[\s-]*form|ta[\s-]*form|past", re.I)),
    ("辞書-form",  re.compile(r"dictionary[\s-]*form|辞書[\s-]*form|plain[\s-]*form", re.I)),
    ("Verb",       re.compile(r"\bverb\b", re.I)),
    ("い-Adj",     re.compile(r"い[\s-]*adj|i[\s-]*adj", re.I)),
    ("な-Adj",     re.compile(r"な[\s-]*adj|na[\s-]*adj", re.I)),
    ("Noun+",      re.compile(r"\bnoun\b", re.I)),
]

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _fetch_all_grammar(lang: str = "jp") -> list[dict]:
    """Fetch all grammar from Express API across every level of the language."""
    all_grammar = []
    for level in LANGS[lang]["levels"]:
        try:
            resp = http_requests.get(
                f"{EXPRESS_BASE}/e-api/v1/grammars",
                params={"p_tag": level},
                timeout=10,
            )
            if resp.ok:
                data = resp.json()
                grammars = data.get("grammars", data if isinstance(data, list) else [])
                all_grammar.extend(grammars)
        except Exception as e:
            logger.warning(f"Failed to fetch grammar for {level}: {e}")
    return all_grammar


def _classify_semantic(explanation: str) -> list[str]:
    """
    Return semantic category labels for the explanation text, ordered by
    match count (strongest first) - index 0 is the primary category.
    Matches only the short explanation (long explanations are wordy prose
    that generates false positives), with boilerplate stripped.
    """
    text = _BOILERPLATE.sub(" ", explanation)
    scored: list[tuple[int, str]] = []
    for category, patterns in _SEMANTIC_PATTERNS.items():
        hits = sum(1 for p in patterns if p.search(text))
        if hits:
            scored.append((hits, category))
    scored.sort(key=lambda t: -t[0])
    return [cat for _, cat in scored]


def _classify_formation(formation: str) -> list[str]:
    """Return list of formation family labels matching the formation field."""
    families = []
    for label, pattern in _FORMATION_PATTERNS:
        if pattern.search(formation):
            families.append(label)
    return families


def _extract_japanese_pattern(title: str) -> str:
    """Extract the Japanese pattern from a title like '～から (kara)'."""
    # Remove romaji in parentheses
    cleaned = re.sub(r"\s*[\(（].*?[\)）]", "", title)
    # Remove leading/trailing whitespace and ～
    cleaned = cleaned.strip().strip("～").strip()
    return cleaned


def _build_nodes(
    all_grammar: list[dict],
    user_difficulty: dict[str, str],
    lang: str = "jp",
) -> list[dict]:
    """Build node list from grammar data + user progress."""
    nodes = []
    seen_titles: set[str] = set()
    for gp in all_grammar:
        title = gp.get("title", "")
        # Some titles appear at two JLPT levels - node id must be unique,
        # keep the first (easiest-level) occurrence
        if not title or title in seen_titles:
            continue
        seen_titles.add(title)
        jp_pattern = _extract_japanese_pattern(title)
        p_tag = gp.get("p_tag", "")
        jlpt = _level_label(p_tag)

        short_exp = gp.get("short_explanation", "")
        formation = gp.get("formation", "")

        # Curated classification first; keyword matching on the short
        # explanation as fallback for titles not in the curated file
        curated = _get_curated_categories(lang).get(title)
        semantic_cats = curated if curated is not None else _classify_semantic(short_exp)
        formation_fams = _classify_formation(formation)

        # User difficulty
        difficulty = user_difficulty.get(title, "unknown")

        nodes.append({
            "id": title,
            "title": title,
            "jpPattern": jp_pattern,
            "shortExplanation": short_exp,
            "formation": formation,
            "jlptLevel": jlpt,
            "pTag": p_tag,
            "sTag": gp.get("s_tag", ""),
            "difficulty": difficulty,
            "hasUserData": title in user_difficulty,
            "semanticCategories": semantic_cats,
            "formationFamilies": formation_fams,
            "exampleCount": len(gp.get("examples", [])),
        })
    return nodes


# Generic formation families shared by too many patterns to be evidence
_GENERIC_FAMILIES = {"Verb", "Noun+"}

# Mutual degree cap: a node keeps at most this many edges total
_MAX_EDGES_PER_NODE = 8
# Minimum evidence score for a pair to become an edge
_MIN_EDGE_SCORE = 1.6


def _build_edges(nodes: list[dict]) -> list[dict]:
    """
    Score every candidate pair on shared evidence, then keep only the
    strongest edges under a mutual per-node cap.

    Evidence:
      +1.2 first shared semantic category, +0.6 each additional (max 2 extra)
      +1.0 both nodes have the same PRIMARY category
      +0.8 each shared specific formation family (max 2)
      +0.2 shared generic family (Verb / Noun+) - never sufficient alone
      +0.4 same JLPT level (adjacent levels allowed, further apart skipped)
    """
    JLPT_RANK = _LEVEL_RANK
    node_by_id = {n["id"]: n for n in nodes}

    # Collect candidate pairs from shared categories / families
    by_semantic: dict[str, list[str]] = defaultdict(list)
    by_formation: dict[str, list[str]] = defaultdict(list)
    for n in nodes:
        for cat in n["semanticCategories"]:
            by_semantic[cat].append(n["id"])
        for fam in n["formationFamilies"]:
            by_formation[fam].append(n["id"])

    pair_cats: dict[tuple, list[str]] = defaultdict(list)
    pair_fams: dict[tuple, list[str]] = defaultdict(list)

    def _pairs(ids: list[str]):
        uniq = sorted(set(ids))
        for i in range(len(uniq)):
            for j in range(i + 1, len(uniq)):
                yield (uniq[i], uniq[j])

    for cat, ids in by_semantic.items():
        if len(ids) < 2:
            continue
        for pair in _pairs(ids):
            pair_cats[pair].append(cat)
    for fam, ids in by_formation.items():
        if len(ids) < 2:
            continue
        for pair in _pairs(ids):
            pair_fams[pair].append(fam)

    # Score each candidate pair
    scored: list[tuple[float, tuple, str, str]] = []  # (score, pair, relType, label)
    for pair in set(pair_cats) | set(pair_fams):
        a, b = node_by_id[pair[0]], node_by_id[pair[1]]
        a_rank = JLPT_RANK.get(a["jlptLevel"], 99)
        b_rank = JLPT_RANK.get(b["jlptLevel"], 99)
        if abs(a_rank - b_rank) > 1:
            continue

        cats = pair_cats.get(pair, [])
        fams = pair_fams.get(pair, [])
        specific_fams = [f for f in fams if f not in _GENERIC_FAMILIES]
        generic_fams = [f for f in fams if f in _GENERIC_FAMILIES]

        cat_score = 0.0
        if cats:
            cat_score = 1.2 + 0.6 * min(len(cats) - 1, 2)
        a_primary = a["semanticCategories"][0] if a["semanticCategories"] else None
        if a_primary and a_primary == (b["semanticCategories"][0] if b["semanticCategories"] else None):
            cat_score += 1.0

        fam_score = 0.8 * min(len(specific_fams), 2)
        if generic_fams:
            fam_score += 0.2

        score = cat_score + fam_score + (0.4 if a_rank == b_rank else 0.0)

        # A generic family alone (or with nothing else) is not a relationship
        if not cats and not specific_fams:
            continue
        if score < _MIN_EDGE_SCORE:
            continue

        if cat_score >= fam_score:
            rel_type, label = "same_function", cats[0] if cats else ""
        else:
            rel_type, label = "same_formation", specific_fams[0] if specific_fams else fams[0]
        scored.append((score, pair, rel_type, label))

    # Mutual top-k: strongest edges first, both endpoints must be under cap
    scored.sort(key=lambda t: -t[0])
    degree: dict[str, int] = defaultdict(int)
    edges = []
    for score, pair, rel_type, label in scored:
        if degree[pair[0]] >= _MAX_EDGES_PER_NODE or degree[pair[1]] >= _MAX_EDGES_PER_NODE:
            continue
        degree[pair[0]] += 1
        degree[pair[1]] += 1
        edges.append({
            "source": pair[0],
            "target": pair[1],
            "relationType": rel_type,
            "label": label,
            "strength": round(min(1.0, score / 4.0), 2),
        })
    return edges


def _compute_stats(nodes: list[dict], lang: str = "jp") -> dict:
    """Compute coverage stats by level."""
    by_level: dict[str, dict] = {}
    for node in nodes:
        level = node["jlptLevel"] or "Other"
        if level not in by_level:
            by_level[level] = {"total": 0, "easy": 0, "medium": 0, "hard": 0, "unknown": 0}
        by_level[level]["total"] += 1
        diff = node["difficulty"]
        if diff in by_level[level]:
            by_level[level][diff] += 1

    stats = {}
    for level in LANGS[lang]["labels"]:
        if level in by_level:
            d = by_level[level]
            studied = d["easy"] + d["medium"] + d["hard"]
            stats[level] = {
                "total": d["total"],
                "studied": studied,
                "easy": d["easy"],
                "medium": d["medium"],
                "hard": d["hard"],
                "unknown": d["unknown"],
                "percentage": round(studied / d["total"] * 100, 1) if d["total"] > 0 else 0,
            }
    return stats


# ---------------------------------------------------------------------------
# Static graph cache - grammar content and edges are identical for every
# user; only the difficulty overlay is personal. Building the graph costs
# 5 upstream e-api calls + classification, so do it at most once per TTL.
# ---------------------------------------------------------------------------
_graph_cache: dict[str, dict] = {lang: {"data": None, "ts": 0.0} for lang in LANGS}
_graph_lock = threading.Lock()
_GRAPH_CACHE_TTL = 6 * 3600  # seconds


def _get_static_graph(lang: str = "jp") -> dict | None:
    """Return {"nodes": [...], "edges": [...]} built without user data."""
    now = time.time()
    entry = _graph_cache[lang]
    with _graph_lock:
        cached = entry["data"]
        if cached and now - entry["ts"] < _GRAPH_CACHE_TTL:
            return cached

    all_grammar = _fetch_all_grammar(lang)
    if not all_grammar:
        # Express unavailable - serve stale cache rather than nothing
        return entry["data"]

    nodes = _build_nodes(all_grammar, {}, lang)
    edges = _build_edges(nodes)
    data = {"nodes": nodes, "edges": edges}
    with _graph_lock:
        entry["data"] = data
        entry["ts"] = now
    return data


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@grammar_graph_bp.route("/f-api/v1/grammar-graph", methods=["GET"])
@token_required
def get_grammar_graph():
    """
    Return the grammar knowledge graph for the current user.
    Query params:
      - lang: "jp" (default; the only supported language)
      - jlpt: filter by level label (e.g. "N3", "K3")
      - difficulty: filter by difficulty ("easy", "medium", "hard", "unknown")
      - scope: "all" (default) or "user" (only grammar the user has cloned)
      - statsOnly: "1" to return coverage stats + counts without the graph
        (used by the dashboard widget - avoids shipping the full payload)
    """
    user_id = g.get("user", {}).get("sub", "")
    lang = _lang(request.args.get("lang"))
    if lang is None:
        return jsonify({"error": "lang must be jp"}), 400

    static_graph = _get_static_graph(lang)
    if not static_graph:
        return jsonify({"nodes": [], "edges": [], "stats": {}}), 200

    # Fetch user's flashcard difficulty data
    user_docs = list(grammar_flashcard_col.find(
        {"userId": user_id},
        {"_id": 0, "title": 1, "difficulty": 1}
    ))
    user_difficulty = {d["title"]: d.get("difficulty", "unknown") for d in user_docs}

    # Overlay per-user difficulty onto the shared static nodes
    nodes = [
        {**n, "difficulty": user_difficulty.get(n["id"], "unknown"), "hasUserData": n["id"] in user_difficulty}
        for n in static_graph["nodes"]
    ]
    edges = static_graph["edges"]

    # Scope filter: if "user", only include grammar the user has cloned
    scope = request.args.get("scope", "all")
    if scope == "user":
        nodes = [n for n in nodes if n["hasUserData"]]
        if not nodes:
            return jsonify({"nodes": [], "edges": [], "stats": {}}), 200
        visible = {n["id"] for n in nodes}
        edges = [e for e in edges if e["source"] in visible and e["target"] in visible]

    stats = _compute_stats(nodes, lang)

    # Lightweight variant for dashboard widgets
    if request.args.get("statsOnly") == "1":
        return jsonify({
            "stats": stats,
            "totalNodes": len(nodes),
            "totalEdges": len(edges),
        }), 200

    # Apply filters
    jlpt_filter = request.args.get("jlpt")
    diff_filter = request.args.get("difficulty")

    if jlpt_filter:
        nodes = [n for n in nodes if n["jlptLevel"] == jlpt_filter]
    if diff_filter:
        nodes = [n for n in nodes if n["difficulty"] == diff_filter]

    # If filtered, prune edges to only include visible nodes
    if jlpt_filter or diff_filter:
        visible_ids = {n["id"] for n in nodes}
        edges = [e for e in edges if e["source"] in visible_ids and e["target"] in visible_ids]

    return jsonify({
        "nodes": nodes,
        "edges": edges,
        "stats": stats,
    }), 200


@grammar_graph_bp.route("/f-api/v1/grammar-graph/node/<path:title>", methods=["GET"])
@token_required
def get_grammar_node_detail(title: str):
    """Return detailed info for a single grammar point."""
    user_id = g.get("user", {}).get("sub", "")
    lang = _lang(request.args.get("lang"))
    if lang is None:
        return jsonify({"error": "lang must be jp"}), 400

    # Fetch grammar detail from Express
    try:
        resp = http_requests.post(
            f"{EXPRESS_BASE}{LANGS[lang]['details']}",
            json={"title": title},
            timeout=10,
        )
        if not resp.ok:
            return jsonify({"error": "Grammar point not found"}), 404
        data = resp.json()
        grammar = data.get("grammar", data) if isinstance(data, dict) else data
    except Exception as e:
        logger.error(f"Failed to fetch grammar detail: {e}")
        return jsonify({"error": "Failed to fetch grammar data"}), 500

    # Get user's difficulty
    user_doc = grammar_flashcard_col.find_one(
        {"userId": user_id, "title": title},
        {"_id": 0, "difficulty": 1}
    )
    difficulty = user_doc.get("difficulty", "unknown") if user_doc else "unknown"

    return jsonify({
        "title": grammar.get("title", title),
        "shortExplanation": grammar.get("short_explanation", ""),
        "longExplanation": grammar.get("long_explanation", ""),
        "formation": grammar.get("formation", ""),
        "examples": grammar.get("examples", []),
        "pTag": grammar.get("p_tag", ""),
        "jlptLevel": _level_label(grammar.get("p_tag", "")),
        "difficulty": difficulty,
    }), 200
