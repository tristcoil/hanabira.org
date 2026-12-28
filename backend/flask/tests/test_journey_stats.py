"""The Journey charts' two reads: memory-depth and known-timeline. Both are per-user
aggregates over existing data, and neither may write.

Run: .venv/bin/python -m pytest tests/test_journey_stats.py -q
"""
import copy
import sys
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import mongomock  # noqa: E402
import pytest  # noqa: E402
from flask import Flask  # noqa: E402

import auth  # noqa: E402
import modules.journey_stats as js  # noqa: E402

H = {"Authorization": "Bearer t"}


def _dump(mongo):
    return {
        (db, coll): sorted(mongo[db][coll].find({}), key=lambda d: str(d["_id"]))
        for db in mongo.list_database_names()
        for coll in mongo[db].list_collection_names()
    }


@pytest.fixture
def mongo():
    return mongomock.MongoClient()


@pytest.fixture
def client(monkeypatch, mongo):
    monkeypatch.setattr(js, "flashcard_db", mongo["flaskFlashcardDB"])
    monkeypatch.setattr(js, "sentence_mining_db", mongo["sentenceMining"])
    monkeypatch.setattr(js, "vocabulary_activity_collection", mongo["login_db"]["vocabulary_activity"])
    listed = {"学校": "N5", "政治": "N3", "勉強": "N5"}
    monkeypatch.setattr(js.jlpt_levels, "levels_for", lambda words: {w: listed[w] for w in words if w in listed})
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": "u1"})
    app = Flask(__name__)
    app.register_blueprint(js.journey_stats_bp)
    return app.test_client()


def _card(user="u1", tag="JLPT_N5", stage=None, reviews=0, lapses=0, due=None, **extra):
    doc = {"userId": user, "p_tag": tag, "review_count": reviews, "lapse_count": lapses, **extra}
    if stage is not None:
        doc["srs_stage"] = stage
    if due is not None:
        doc["next_review_at"] = due
    return doc


def test_memory_counts_reviewed_cards_per_tag_and_stage(client, mongo):
    words = mongo["flaskFlashcardDB"]["words"]
    words.insert_many([
        _card(stage=8, reviews=9),
        _card(stage=8, reviews=7, lapses=1),
        _card(stage=2, reviews=1),
        _card(tag="JLPT_N3", stage=5, reviews=4),
    ])
    mongo["flaskFlashcardDB"]["kanji"].insert_one(_card(stage=8, reviews=3))
    body = client.get("/f-api/v1/memory-depth", headers=H).get_json()
    by_tag = {t["tag"]: t for t in body["tags"]}
    assert by_tag["JLPT_N5"]["stages"] == [0, 0, 1, 0, 0, 0, 0, 0, 3]
    assert by_tag["JLPT_N5"]["reviews"] == 20
    assert by_tag["JLPT_N5"]["lapses"] == 1
    assert by_tag["JLPT_N3"]["stages"][5] == 1
    assert body["intervalsHours"][-1] is None


def test_memory_leaves_out_never_reviewed_cards_and_other_users(client, mongo):
    words = mongo["flaskFlashcardDB"]["words"]
    words.insert_many([_card(), _card(stage=None), _card(user="u2", stage=8)])
    body = client.get("/f-api/v1/memory-depth", headers=H).get_json()
    assert body["tags"] == []
    assert body["due"] == 0


def test_memory_counts_due_cards_only_among_reviewed(client, mongo):
    now = datetime.utcnow()
    words = mongo["flaskFlashcardDB"]["words"]
    words.insert_many([
        _card(stage=3, due=now - timedelta(hours=1)),
        _card(stage=3, due=now + timedelta(days=2)),
        _card(user="u2", stage=3, due=now - timedelta(hours=1)),
    ])
    assert client.get("/f-api/v1/memory-depth", headers=H).get_json()["due"] == 1


def test_memory_counts_japanese_cards_only(client, mongo):
    words = mongo["flaskFlashcardDB"]["words"]
    words.insert_many([_card(stage=4), _card(tag="KOREAN_1", stage=6), _card(tag="HSK_1", stage=2)])
    mongo["flaskFlashcardDB"]["kanji"].insert_one(_card(stage=5))
    tags = lambda lang: {t["tag"] for t in client.get(f"/f-api/v1/memory-depth?lang={lang}", headers=H).get_json()["tags"]}
    assert tags("jp") == {"JLPT_N5"}


def test_memory_refuses_other_languages(client):
    for lang in ("xx", "kr", "zh"):
        assert client.get(f"/f-api/v1/memory-depth?lang={lang}", headers=H).status_code == 400


def test_timeline_counts_each_word_once_on_its_first_day(client, mongo):
    activity = mongo["login_db"]["vocabulary_activity"]
    activity.insert_many([
        {"userId": "u1", "date": "2026-03-02", "knownWords": ["学校", "政治"]},
        {"userId": "u1", "date": "2026-03-03", "knownWords": ["学校"]},
        {"userId": "u1", "date": "2026-03-04", "knownWords": ["学校", "勉強", "推し"]},
    ])
    body = client.get("/f-api/v1/known-timeline", headers=H).get_json()
    assert body["days"] == [
        {"date": "2026-03-02", "count": 2, "levels": {"N5": 1, "N3": 1}},
        {"date": "2026-03-04", "count": 2, "levels": {"N5": 1}},
    ]


def test_timeline_keeps_other_users_and_empty_days_out(client, mongo):
    activity = mongo["login_db"]["vocabulary_activity"]
    activity.insert_many([
        {"userId": "u2", "date": "2026-03-02", "knownWords": ["学校"]},
        {"userId": "u1", "date": "2026-03-02", "knownWords": []},
        {"userId": "u1", "date": "2026-03-03"},
    ])
    assert client.get("/f-api/v1/known-timeline", headers=H).get_json()["days"] == []


def test_timeline_skips_hangul_left_in_a_shared_database(client, mongo):
    mongo["login_db"]["vocabulary_activity"].insert_one({"userId": "u1", "date": "2026-03-02", "knownWords": ["학교", "学校"]})
    assert client.get("/f-api/v1/known-timeline?lang=jp", headers=H).get_json()["days"] == [{"date": "2026-03-02", "count": 1, "levels": {"N5": 1}}]
    assert client.get("/f-api/v1/known-timeline?lang=kr", headers=H).status_code == 400


def test_neither_read_writes_anything(client, mongo):
    mongo["flaskFlashcardDB"]["words"].insert_one(_card(stage=4, reviews=2))
    mongo["login_db"]["vocabulary_activity"].insert_one({"userId": "u1", "date": "2026-03-02", "knownWords": ["学校"]})
    before = copy.deepcopy(_dump(mongo))
    assert client.get("/f-api/v1/memory-depth", headers=H).status_code == 200
    assert client.get("/f-api/v1/known-timeline", headers=H).status_code == 200
    assert _dump(mongo) == before
