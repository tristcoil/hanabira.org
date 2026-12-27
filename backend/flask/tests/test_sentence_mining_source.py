"""Where a mined card came from (store-vocabulary-data `source`).

Run: .venv/bin/python -m pytest tests/test_sentence_mining_source.py -q  (from backend/flask)

A manga card remembers every series/volume it was mined in, so the shelf can
offer a series' own words back before the next volume. Anything that is not a
known source kind is ignored, and cards saved without one are unchanged.
"""
import sys
from pathlib import Path

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.sentence_mining as sm  # noqa: E402

USER = "google-oauth2|miner"
AUTH = {"Authorization": "Bearer fake.token.here"}


@pytest.fixture
def env(monkeypatch):
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": USER})
    # Saving a word queues its kanji in the flashcards DB - never a real one here.
    monkeypatch.setattr(sm, "queue_word_kanji", lambda *a, **k: [])
    module = sm.SentenceMiningModule()
    module.vocabulary_collection = mongomock.MongoClient()["t"]["vocabulary"]
    app = Flask(__name__)
    module.register_routes(app)
    client = app.test_client()
    client.coll = module.vocabulary_collection
    return client


def save(c, **extra):
    body = {"vocabulary_original": "守る", "vocabulary_english": "to protect", "lang": "jp",
            "p_tag": "sentence_mining", "s_tag": "manga",
            "sentences": [{"sentence_original": "うちが守らなあかん。", "sentence_english": ""}]}
    body.update(extra)
    res = c.post("/f-api/v1/store-vocabulary-data", json=body, headers=AUTH)
    assert res.status_code in (200, 201), res.get_json()


def test_card_remembers_every_volume_it_was_mined_in(env):
    save(env, source={"kind": "manga", "series": "Hanabira", "volume": "Vol 1", "page": 0})
    save(env, source={"kind": "manga", "series": "Hanabira", "volume": "Vol 3", "page": 12})
    save(env, source={"kind": "manga", "series": "Hanabira", "volume": "Vol 3", "page": 12})
    doc = env.coll.find_one({"userId": USER})
    assert [s["volume"] for s in doc["sources"]] == ["Vol 1", "Vol 3"]


def test_unknown_sources_are_ignored(env):
    save(env, source={"kind": "evil", "series": "x"})
    save(env, vocabulary_original="稼ぐ", source="not-a-dict")
    for doc in env.coll.find({"userId": USER}):
        assert "sources" not in doc


def test_source_fields_are_trimmed(env):
    save(env, source={"kind": "manga", "series": "S" * 500, "page": -4, "extra": {"$gt": 1}})
    source = env.coll.find_one({"userId": USER})["sources"][0]
    assert source == {"kind": "manga", "series": "S" * 120}


def test_other_languages_are_refused(env):
    for lang in ("zh", "ko", "kr"):
        body = {"vocabulary_original": "大学", "vocabulary_english": "university", "lang": lang,
                "p_tag": "sentence_mining", "s_tag": "youtube", "sentences": []}
        assert env.post("/f-api/v1/store-vocabulary-data", json=body, headers=AUTH).status_code == 400
        body = {"userId": USER, "collectionName": "vocabulary", "vocabulary_original": "大学",
                "p_tag": "sentence_mining", "s_tag": "reader_web", "lang": lang, "sentences": []}
        assert env.post("/f-api/v1/text-parser-words", json=body, headers=AUTH).status_code == 400
    assert env.coll.count_documents({}) == 0


def test_views_never_show_foreign_cards(env):
    save(env, vocabulary_original="大学", s_tag="youtube", lang="jp")
    save(env, vocabulary_original="守る", s_tag="youtube", lang=None)
    # a Chinese card left in a shared database (大学 is in both languages)
    env.coll.insert_one({"userId": USER, "vocabulary_original": "大学", "lang": "zh",
                         "p_tag": "sentence_mining", "s_tag": "youtube", "sentences": []})

    def fetch(**extra):
        params = {"userId": USER, "collectionName": "vocabulary", "p_tag": "sentence_mining", "s_tag": "youtube", **extra}
        res = env.get("/f-api/v1/text-parser-words", query_string=params, headers=AUTH)
        assert res.status_code == 200, res.get_json()
        body = res.get_json()
        rows = body if isinstance(body, list) else body.get("words") or body.get("data") or body.get("items") or []
        return sorted(r["vocabulary_original"] for r in rows)

    assert fetch() == ["大学", "守る"]
    assert fetch(lang="jp") == ["大学", "守る"]
