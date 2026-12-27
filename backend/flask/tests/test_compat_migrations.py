"""
Data written by earlier self-hosted releases (alpha 0eed895, v0.3.6, v0.3.8)
is migrated once at startup by modules.compat_migrations, and the result is
what the current code reads.

Run: TEST_MONGO_URI=mongodb://127.0.0.1:27017/ .venv/bin/python -m pytest tests/test_compat_migrations.py -q
"""
import os
import sys

import pytest
from bson import ObjectId
from pymongo import MongoClient

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from modules import compat_migrations as cm  # noqa: E402

URI = os.environ.get("TEST_MONGO_URI", "mongodb://127.0.0.1:27017/")
PREFIX = "compat_test_"
DBS = ["flaskFlashcardDB", "sentenceMining", "mecabWords", "library", "login_db", "email_db"]


class PrefixedClient:
    """client[db] -> real client[PREFIX + db], so the test never touches the
    databases other tests use."""

    def __init__(self, real):
        self.real = real

    def __getitem__(self, name):
        return self.real[PREFIX + name]


@pytest.fixture
def client():
    real = MongoClient(URI, serverSelectionTimeoutMS=3000)
    try:
        real.admin.command("ping")
    except Exception:
        pytest.skip("no MongoDB at TEST_MONGO_URI")
    for db in DBS:
        real.drop_database(PREFIX + db)
    yield PrefixedClient(real)
    for db in DBS:
        real.drop_database(PREFIX + db)


def _old_install(c):
    """A v0.3.8 data dir that has also been through the alpha."""
    f = c["flaskFlashcardDB"]
    f["words"].insert_many([
        # v0.3.x clone with the legacy "_" key, rated
        {"userId": "testUserId", "vocabulary_original": "食べる_", "p_tag": "essential_600_verbs",
         "s_tag": "verbs-1", "difficulty": "easy"},
        # the same card cloned twice by the parallel clone requests
        {"userId": "testUserId", "vocabulary_original": "食べる_", "p_tag": "essential_600_verbs",
         "s_tag": "verbs-1", "difficulty": "unknown"},
        # alpha card: alpha field name, alpha cookie-less user id
        {"userId": "dummyuserId", "vocabulary_japanese": "飲む", "p_tag": "JLPT_N5",
         "s_tag": "verbs-1", "difficulty": "hard"},
    ])
    f["kanji"].insert_many([
        {"userId": "testUserId", "kanji": "日", "p_tag": "JLPT_N5", "s_tag": "part_1", "difficulty": "medium"},
        {"userId": "dummyuserId", "kanji": "日", "p_tag": "JLPT_N5", "s_tag": "part_1", "difficulty": "easy"},
        {"userId": "testUserId", "kanji": "月", "p_tag": "JLPT_N5", "s_tag": "part_1"},
    ])
    f["grammars"].insert_one({"userId": "testUserId", "title": "〜てもいい", "p_tag": "JLPT_N4",
                              "s_tag": "25", "difficulty": None, "collectionName": "grammars"})
    f["logins"].insert_one({"username": "testUser", "date": "2024-05-01", "count": 3})

    c["sentenceMining"]["vocabulary"].insert_many([
        {"userId": "testUserId", "vocabulary_japanese": "猫", "vocabulary_english": "cat",
         "p_tag": "sentence_mining", "s_tag": "verbs-1", "difficulty": "unknown",
         "sentences": [{"key": "k1", "sentence_japanese": "猫が好き", "sentence_english": "I like cats"}]},
        # mined twice on purpose: different notes - must both survive
        {"userId": "testUserId", "vocabulary_original": "走る", "notes": "a", "lang": "jp",
         "p_tag": "sentence_mining", "s_tag": "verbs-1", "difficulty": "easy", "sentences": []},
        {"userId": "testUserId", "vocabulary_original": "走る", "notes": "b", "lang": "jp",
         "p_tag": "sentence_mining", "s_tag": "verbs-1", "difficulty": "easy", "sentences": []},
    ])
    c["mecabWords"]["mecab_words"].insert_many([
        {"userId": "testUserId", "original": "猫", "dictionary": "猫", "furigana": "ねこ", "status": "known"},
        {"userId": "testUser", "original": "猫", "dictionary": "猫", "furigana": "ねこ", "status": "seen"},
        {"userId": "testUser", "original": "犬", "dictionary": "犬", "furigana": "いぬ", "status": "seen"},
    ])
    c["mecabWords"]["alice"].insert_many([  # alpha per-user collection
        {"original": "鳥", "dictionary": "鳥", "furigana": "とり", "status": "known"},
        {"original": "猫", "dictionary": "猫", "furigana": "ねこ", "status": "seen"},
    ])
    c["library"]["texts"].insert_one({"userId": "typed-in-custom-text", "topic": "t",
                                      "sourceLanguage": "Japanese", "actualText": "猫が好き"})
    c["library"]["videos"].insert_one({"userId": "testUserId", "customTitle": "v",
                                       "url": "https://www.youtube.com/watch?v=x"})
    c["login_db"]["logins"].insert_many([
        {"userId": "testUserId", "date": "2024-05-01", "count": 2},
        {"userId": "testUserId", "date": "2025-01-02", "count": 1},
        {"userId": "testUser", "date": "2025-01-02", "count": 4},
    ])


def test_old_install_is_migrated(client):
    _old_install(client)
    results = cm.run_all(client, log=lambda m: None)
    assert not any("error" in r for r in results.values() if isinstance(r, dict))
    f = client["flaskFlashcardDB"]

    # Every card belongs to the local user; legacy ids kept for audit.
    for coll in ("words", "kanji", "grammars"):
        assert set(f[coll].distinct("userId")) == {"testUserId"}
    nomu = f["words"].find_one({"vocabulary_original": "飲む"})
    assert nomu["legacyUserId"] == "dummyuserId" and nomu["difficulty"] == "hard"
    assert "vocabulary_japanese" not in nomu

    # Duplicate clones merged to the most learned card; "_" key kept (v0.3.8 rollback).
    taberu = list(f["words"].find({"vocabulary_original": {"$in": ["食べる", "食べる_"]}}))
    assert len(taberu) == 1 and taberu[0]["difficulty"] == "easy"
    assert taberu[0]["vocabulary_original"] == "食べる_"
    hi = list(f["kanji"].find({"kanji": "日"}))
    assert len(hi) == 1 and hi[0]["difficulty"] == "easy"

    # Unrated cards become "unknown" so the review queue picks them up.
    assert f["kanji"].find_one({"kanji": "月"})["difficulty"] == "unknown"
    assert f["grammars"].find_one({"title": "〜てもいい"})["difficulty"] == "unknown"

    # Mined words: alpha fields renamed, duplicates untouched.
    sm = client["sentenceMining"]["vocabulary"]
    neko = sm.find_one({"vocabulary_original": "猫"})
    assert neko["sentences"][0]["sentence_original"] == "猫が好き"
    assert "sentence_japanese" not in neko["sentences"][0]
    assert sm.count_documents({"vocabulary_original": "走る"}) == 2

    # Word statuses: the local user's own status wins, others adopted, alpha copied.
    mw = client["mecabWords"]["mecab_words"]
    assert set(mw.distinct("userId")) == {"testUserId"}
    assert mw.find_one({"original": "猫"})["status"] == "known"
    assert mw.count_documents({"original": "猫"}) == 1
    assert mw.find_one({"original": "犬"})["legacyUserId"] == "testUser"
    assert mw.find_one({"original": "鳥"})["status"] == "known"

    # Logins: alpha logins copied and same-day counts summed.
    lg = {d["date"]: d["count"] for d in client["login_db"]["logins"].find({})}
    assert lg == {"2024-05-01": 5, "2025-01-02": 5}

    # Texts typed under another id are now the local user's.
    assert client["library"]["texts"].find_one({})["userId"] == "testUserId"

    # Nothing merged away is lost.
    archived = client["login_db"]["compat_migration_archive"]
    assert archived.count_documents({"source": "flaskFlashcardDB.words"}) == 1
    assert archived.count_documents({"source": "flaskFlashcardDB.kanji"}) == 1
    assert archived.count_documents({"source": "mecabWords.mecab_words"}) == 1
    assert archived.count_documents({"source": "login_db.logins"}) == 1


def test_runs_once(client):
    _old_install(client)
    cm.run_all(client, log=lambda m: None)
    assert cm.run_all(client, log=lambda m: None) == {}
    # A later legacy write (e.g. after a rollback to v0.3.8 and back) is not
    # re-processed; current code reads it anyway.
    lg = {d["date"]: d["count"] for d in client["login_db"]["logins"].find({})}
    assert lg == {"2024-05-01": 5, "2025-01-02": 5}


def test_fresh_install_is_a_noop(client):
    results = cm.run_all(client, log=lambda m: None)
    assert len(results) == len(cm.MIGRATIONS)
    for db in ("flaskFlashcardDB", "sentenceMining", "mecabWords", "library"):
        for coll in client[db].list_collection_names():
            assert client[db][coll].count_documents({}) == 0


def test_srs_scheduled_card_beats_rated_card():
    old = {"_id": ObjectId(), "difficulty": "easy"}
    reviewed = {"_id": ObjectId(), "difficulty": "hard", "srs_stage": 3, "review_count": 4}
    assert cm._strength(reviewed) > cm._strength(old)
