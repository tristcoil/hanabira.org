"""
One-time migrations for user data written by earlier self-hosted releases.

Self-hosted users upgrade by pulling new images and keeping ./user_db. Their
data was written by the alpha (0eed895) or v0.3.6 / v0.3.8 and can hold
shapes the current code does not read (BACKWARD_COMPATIBILITY.md). This brings
it into line once, before the API starts (docker-entrypoint.sh runs
`python -m modules.compat_migrations`).

Rules:
- Every migration runs once and is recorded in login_db.compat_migrations.
  A failed one is not recorded and is retried on the next start; the API
  starts either way.
- Nothing is deleted outright. A document that is merged away is first copied
  to login_db.compat_migration_archive with where it came from.
- Results stay readable by v0.3.8 (the rollback target): keys and field
  names it reads are kept or become the names it already uses. That is why
  legacy "無くす_" word keys are NOT renamed here - the current code reads
  both forms (modules/word_norm.py) and v0.3.8's decks still use "_".
- sentenceMining.vocabulary is never de-duplicated: two mined entries for
  one word may hold different sentences and notes.
"""
import logging
import sys
from datetime import datetime, timezone

from pymongo import MongoClient
from pymongo.errors import PyMongoError

from modules.word_norm import normalize_word

logger = logging.getLogger(__name__)

# The single local user every request runs as (auth.STATIC_USER["sub"]).
# Kept as a literal so this module does not import Flask.
LOCAL_USER_ID = "testUserId"

STATE = ("login_db", "compat_migrations")
ARCHIVE = ("login_db", "compat_migration_archive")

# SRS decks and the natural key a card is matched to static content by.
SRS_KEYS = {
    "kanji": "kanji",
    "words": "vocabulary_original",
    "grammars": "title",
}

# Collections the old releases wrote with a userId (BACKWARD_COMPATIBILITY.md
# section 4.2), minus login_db.logins and mecab_words, which need merging.
ADOPT_PLAIN = [
    ("flaskFlashcardDB", "kanji"),
    ("flaskFlashcardDB", "words"),
    ("flaskFlashcardDB", "grammars"),
    ("sentenceMining", "vocabulary"),
    ("library", "texts"),
    ("library", "videos"),
]


def _now():
    return datetime.now(timezone.utc)


def _archive(client, migration, db, coll, doc):
    client[ARCHIVE[0]][ARCHIVE[1]].insert_one({
        "migration": migration,
        "source": f"{db}.{coll}",
        "archivedAt": _now(),
        "doc": doc,
    })


def _exists(client, db, coll):
    return coll in client[db].list_collection_names()


# ---------------------------------------------------------------------------
# 1. Alpha field names: vocabulary_japanese / sentence_japanese
# ---------------------------------------------------------------------------
def rename_alpha_fields(client):
    """vocabulary_japanese -> vocabulary_original (when the latter is missing)
    in mined words and word cards; sentences[].sentence_japanese ->
    sentence_original. v0.3.x showed these alpha entries blank."""
    renamed = sentences = 0
    for db, coll in (("sentenceMining", "vocabulary"), ("flaskFlashcardDB", "words")):
        col = client[db][coll]
        res = col.update_many(
            {"vocabulary_japanese": {"$exists": True}, "vocabulary_original": {"$exists": False}},
            {"$rename": {"vocabulary_japanese": "vocabulary_original"}},
        )
        renamed += res.modified_count
        for doc in col.find({"sentences.sentence_japanese": {"$exists": True}}, {"sentences": 1}):
            fixed = []
            for s in doc.get("sentences") or []:
                if isinstance(s, dict) and "sentence_japanese" in s:
                    s = dict(s)
                    value = s.pop("sentence_japanese")
                    s.setdefault("sentence_original", value)
                fixed.append(s)
            col.update_one({"_id": doc["_id"]}, {"$set": {"sentences": fixed}})
            sentences += 1
    return {"wordsRenamed": renamed, "sentenceListsRenamed": sentences}


# ---------------------------------------------------------------------------
# 2. Alpha logins: flaskFlashcardDB.logins {username, date, count}
# ---------------------------------------------------------------------------
def copy_alpha_logins(client):
    """Copy into login_db.logins as the local user, summing counts per date.
    The alpha collection is left in place (nothing reads it)."""
    if not _exists(client, "flaskFlashcardDB", "logins"):
        return {"copied": 0}
    target = client["login_db"]["logins"]
    copied = 0
    for doc in client["flaskFlashcardDB"]["logins"].find({}):
        date = doc.get("date")
        if not date:
            continue
        count = doc.get("count") if isinstance(doc.get("count"), (int, float)) else 1
        target.update_one(
            {"userId": LOCAL_USER_ID, "date": date},
            {"$inc": {"count": count}},
            upsert=True,
        )
        copied += 1
    return {"copied": copied}


# ---------------------------------------------------------------------------
# 3. Alpha per-user word status collections: mecabWords.<username>
# ---------------------------------------------------------------------------
def copy_alpha_mecab_collections(client):
    """Copy {original, dictionary, furigana, status} docs into mecab_words as
    the local user. A word that already has a status there keeps it."""
    target = client["mecabWords"]["mecab_words"]
    copied = skipped = 0
    for name in client["mecabWords"].list_collection_names():
        if name == "mecab_words" or name.startswith("system."):
            continue
        for doc in client["mecabWords"][name].find({}):
            original = doc.get("original")
            if not original:
                continue
            if target.find_one({"userId": LOCAL_USER_ID, "original": original}, {"_id": 1}):
                skipped += 1
                continue
            new = {k: v for k, v in doc.items() if k != "_id"}
            new["userId"] = LOCAL_USER_ID
            new["legacySource"] = f"mecabWords.{name}"
            target.insert_one(new)
            copied += 1
    return {"copied": copied, "alreadyKnown": skipped}


# ---------------------------------------------------------------------------
# 4. Identity adoption: every legacy userId becomes the local user
# ---------------------------------------------------------------------------
def adopt_legacy_user_ids(client):
    """The old releases had no accounts: data sits under "testUserId" and,
    from older pages, "dummyuserId", "testUser", "" or whatever was typed into
    the custom-text form. It all belongs to the one person running this
    install, so it moves to the local user. The old value stays in
    legacyUserId. Same-key collisions are resolved by later migrations
    (SRS) or here (logins, word statuses)."""
    other = {"userId": {"$exists": True, "$ne": LOCAL_USER_ID, "$type": "string"}}
    out = {}
    for db, coll in ADOPT_PLAIN:
        col = client[db][coll]
        moved = 0
        for doc in col.find(other, {"userId": 1}):
            col.update_one(
                {"_id": doc["_id"]},
                {"$set": {"userId": LOCAL_USER_ID, "legacyUserId": doc["userId"]}},
            )
            moved += 1
        if moved:
            out[f"{db}.{coll}"] = moved

    # login_db.logins {userId, date, count}: one doc per user and date.
    col = client["login_db"]["logins"]
    moved = 0
    for doc in list(col.find(other)):
        mine = col.find_one({"userId": LOCAL_USER_ID, "date": doc.get("date")})
        if mine is None:
            col.update_one({"_id": doc["_id"]},
                           {"$set": {"userId": LOCAL_USER_ID, "legacyUserId": doc["userId"]}})
        else:
            count = doc.get("count") if isinstance(doc.get("count"), (int, float)) else 0
            col.update_one({"_id": mine["_id"]}, {"$inc": {"count": count}})
            _archive(client, "adopt_legacy_user_ids", "login_db", "logins", doc)
            col.delete_one({"_id": doc["_id"]})
        moved += 1
    if moved:
        out["login_db.logins"] = moved

    # mecab_words {userId, original, ...}: the local user's own status wins.
    col = client["mecabWords"]["mecab_words"]
    moved = 0
    for doc in list(col.find(other)):
        if col.find_one({"userId": LOCAL_USER_ID, "original": doc.get("original")}, {"_id": 1}):
            _archive(client, "adopt_legacy_user_ids", "mecabWords", "mecab_words", doc)
            col.delete_one({"_id": doc["_id"]})
        else:
            col.update_one({"_id": doc["_id"]},
                           {"$set": {"userId": LOCAL_USER_ID, "legacyUserId": doc["userId"]}})
        moved += 1
    if moved:
        out["mecabWords.mecab_words"] = moved
    return out


# ---------------------------------------------------------------------------
# 5. Missing difficulty
# ---------------------------------------------------------------------------
def normalize_missing_difficulty(client):
    """Old cards created without a rating carry difficulty null or none at
    all; the review queue selects by difficulty, so they never came up.
    "unknown" is what a fresh clone writes. Cards with an SRS schedule are
    left alone."""
    out = {}
    targets = [("flaskFlashcardDB", c) for c in SRS_KEYS] + [("sentenceMining", "vocabulary")]
    for db, coll in targets:
        res = client[db][coll].update_many(
            {"difficulty": None, "srs_stage": {"$exists": False}},
            {"$set": {"difficulty": "unknown"}},
        )
        if res.modified_count:
            out[f"{db}.{coll}"] = res.modified_count
    return out


# ---------------------------------------------------------------------------
# 6. Duplicate SRS cards
# ---------------------------------------------------------------------------
_DIFFICULTY_RANK = {"easy": 3, "medium": 2, "hard": 1}


def _strength(doc):
    """Higher keeps on merge: SRS stage, then most learned difficulty, then
    review history, then newest."""
    return (
        int(doc.get("srs_stage") or 0),
        _DIFFICULTY_RANK.get(doc.get("difficulty"), 0),
        int(doc.get("review_count") or 0) + int(doc.get("lapse_count") or 0),
        doc["_id"].generation_time.timestamp() if hasattr(doc["_id"], "generation_time") else 0.0,
    )


def dedupe_srs_cards(client):
    """Old clone endpoints checked-then-inserted while the frontend fired ~17
    clone requests at once, and identity adoption can bring two copies of a
    card together. Keep the strongest card per (userId, key, p_tag, s_tag);
    word keys compare without the legacy trailing "_"."""
    out = {}
    for coll, key in SRS_KEYS.items():
        col = client["flaskFlashcardDB"][coll]
        groups = {}
        for doc in col.find({}):
            k = doc.get(key)
            if coll == "words":
                k = normalize_word(k)
            if not k:
                continue
            groups.setdefault((doc.get("userId"), k, doc.get("p_tag"), doc.get("s_tag")), []).append(doc)
        removed = 0
        for docs in groups.values():
            if len(docs) < 2:
                continue
            docs.sort(key=_strength, reverse=True)
            for loser in docs[1:]:
                _archive(client, "dedupe_srs_cards", "flaskFlashcardDB", coll, loser)
                col.delete_one({"_id": loser["_id"]})
                removed += 1
        if removed:
            out[f"flaskFlashcardDB.{coll}"] = removed
    return out


# Order matters: field names and identity first, so de-duplication sees the
# final keys and owners.
MIGRATIONS = [
    ("2026-12-14_rename_alpha_fields", rename_alpha_fields),
    ("2026-12-14_copy_alpha_logins", copy_alpha_logins),
    ("2026-12-14_copy_alpha_mecab_collections", copy_alpha_mecab_collections),
    ("2026-12-14_adopt_legacy_user_ids", adopt_legacy_user_ids),
    ("2026-12-14_normalize_missing_difficulty", normalize_missing_difficulty),
    ("2026-12-14_dedupe_srs_cards", dedupe_srs_cards),
]


def run_all(client, log=print):
    """Apply every migration not yet recorded. Returns {id: result|error}."""
    state = client[STATE[0]][STATE[1]]
    done = {d["_id"] for d in state.find({}, {"_id": 1})}
    results = {}
    for mid, fn in MIGRATIONS:
        if mid in done:
            continue
        try:
            result = fn(client)
        except PyMongoError as e:
            results[mid] = {"error": str(e)}
            log(f"[compat] {mid} failed (will retry on next start): {e}")
            continue
        state.insert_one({"_id": mid, "appliedAt": _now(), "result": result})
        results[mid] = result
        log(f"[compat] {mid}: {result}")
    return results


def main(uri="mongodb://127.0.0.1:27017/"):
    try:
        client = MongoClient(uri, serverSelectionTimeoutMS=10000)
        run_all(client, log=lambda m: print(m, flush=True))
    except PyMongoError as e:
        print(f"[compat] migrations skipped (will retry on next start): {e}", flush=True)
    return 0  # never block the API from starting


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
