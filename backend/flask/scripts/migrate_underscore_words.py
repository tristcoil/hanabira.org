"""
One-shot migration: retire the legacy trailing-underscore word namespace
(無くす_ → 無くす) in per-user data. Idempotent - safe to re-run.

Collections touched (see modules/word_norm.py for the why):
  1. flaskFlashcardDB.words       - SRS cards cloned from the essential-verbs
                                    decks. Rename in place; if a bare card
                                    with the same (userId, word, p_tag, s_tag)
                                    already exists, keep the doc with the
                                    stronger SRS evidence and drop the other.
  2. login_db.vocabulary_activity - wordsInteracted arrays + quizWords /
                                    productionWords / lookupWords maps +
                                    confusionPairs keys (merge counts on
                                    collision).
  3. mecabWords.mecab_words       - stray status docs minted from underscored
                                    inventory rows (original/dictionary ends
                                    with "_"). Rename; if a bare doc exists,
                                    keep the bare one (it is the parser's own
                                    row) and drop the stray.

knowledge_snapshots hold aggregate COUNTS only - historical skew is left
as-is and self-heals from the next snapshot on.

Usage:
  .venv/bin/python3 scripts/migrate_underscore_words.py           # dry run
  .venv/bin/python3 scripts/migrate_underscore_words.py --apply
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from pymongo import MongoClient

from modules.word_norm import normalize_word

MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")


def srs_strength(doc):
    """Orderable SRS evidence: higher = keep on merge."""
    stage = doc.get("srs_stage") or 0
    diff = {"easy": 3, "medium": 2, "hard": 1}.get(doc.get("difficulty"), 0)
    lapses = doc.get("lapse_count") or 0
    return (stage, diff, lapses)


def migrate_flashcards(db, apply):
    col = db["flaskFlashcardDB"]["words"]
    renamed = merged = 0
    for doc in list(col.find({"vocabulary_original": {"$regex": "_$"}})):
        bare = normalize_word(doc["vocabulary_original"])
        clash = col.find_one({
            "userId": doc.get("userId"),
            "vocabulary_original": bare,
            "p_tag": doc.get("p_tag"),
            "s_tag": doc.get("s_tag"),
        })
        if clash is None:
            if apply:
                col.update_one({"_id": doc["_id"]}, {"$set": {"vocabulary_original": bare}})
            renamed += 1
        else:
            # Duplicate pair (can only come from the 漏らす_ verbs dupe or a
            # partial earlier run) - keep the stronger card.
            loser = doc if srs_strength(doc) <= srs_strength(clash) else clash
            winner = clash if loser is doc else doc
            if apply:
                col.update_one({"_id": winner["_id"]}, {"$set": {"vocabulary_original": bare}})
                col.delete_one({"_id": loser["_id"]})
            merged += 1
    return f"flashcard words: {renamed} renamed, {merged} merged"


def _merge_map(counts_map):
    """Normalize keys of a {word: {...counts}} map, summing on collision."""
    out = {}
    changed = False
    for k, v in (counts_map or {}).items():
        nk = normalize_word(k)
        changed = changed or nk != k
        if nk in out and isinstance(v, dict) and isinstance(out[nk], dict):
            for ck, cv in v.items():
                if isinstance(cv, (int, float)):
                    out[nk][ck] = (out[nk].get(ck) or 0) + cv
        elif nk in out and isinstance(v, (int, float)) and isinstance(out[nk], (int, float)):
            out[nk] += v
        else:
            out[nk] = v
    return out, changed


def migrate_activity(db, apply):
    col = db["login_db"]["vocabulary_activity"]
    touched = 0
    for doc in list(col.find({})):
        sets = {}
        words = doc.get("uniqueWords") or doc.get("wordsInteracted")
        field = "uniqueWords" if "uniqueWords" in doc else "wordsInteracted"
        if isinstance(words, list) and any(isinstance(w, str) and w.endswith("_") for w in words):
            sets[field] = sorted({normalize_word(w) for w in words if w})
        for map_field in ("quizWords", "productionWords", "lookupWords", "confusionPairs"):
            m = doc.get(map_field)
            if isinstance(m, dict):
                if map_field == "confusionPairs":
                    nm = {}
                    changed = False
                    for k, v in m.items():
                        parts = k.split("→")
                        nk = "→".join(normalize_word(p) for p in parts)
                        changed = changed or nk != k
                        nm[nk] = (nm.get(nk) or 0) + v if isinstance(v, (int, float)) else v
                    if changed:
                        sets[map_field] = nm
                else:
                    nm, changed = _merge_map(m)
                    if changed:
                        sets[map_field] = nm
        if sets:
            touched += 1
            if apply:
                col.update_one({"_id": doc["_id"]}, {"$set": sets})
    return f"activity docs: {touched} updated"


def migrate_mecab_words(db, apply):
    col = db["mecabWords"]["mecab_words"]
    renamed = dropped = 0
    for doc in list(col.find({"original": {"$regex": "_$"}})):
        bare = normalize_word(doc["original"])
        clash = col.find_one({"userId": doc.get("userId"), "original": bare})
        if clash is None:
            if apply:
                col.update_one(
                    {"_id": doc["_id"]},
                    {"$set": {
                        "original": bare,
                        "dictionary": normalize_word(doc.get("dictionary")) or bare,
                    }},
                )
            renamed += 1
        else:
            # The bare doc is the parser's own row - the underscored one is a
            # stray minted from an old inventory write. Drop the stray.
            if apply:
                col.delete_one({"_id": doc["_id"]})
            dropped += 1
    return f"mecab words: {renamed} renamed, {dropped} strays dropped"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="write changes (default: dry run)")
    args = ap.parse_args()
    client = MongoClient(MONGO_URI)
    mode = "APPLY" if args.apply else "DRY RUN"
    print(f"[{mode}] migrating trailing-underscore words @ {MONGO_URI}")
    print(" ", migrate_flashcards(client, args.apply))
    print(" ", migrate_activity(client, args.apply))
    print(" ", migrate_mecab_words(client, args.apply))
    remaining = client["flaskFlashcardDB"]["words"].count_documents(
        {"vocabulary_original": {"$regex": "_$"}}
    )
    print(f"  verify: {remaining} underscored SRS cards remain")


if __name__ == "__main__":
    main()
