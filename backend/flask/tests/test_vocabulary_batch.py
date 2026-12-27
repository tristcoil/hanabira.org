"""A word deck as flashcards in one request (/f-api/v1/store-vocabulary-batch).

Run: .venv/bin/python -m pytest tests/test_vocabulary_batch.py -q  (from backend/flask)

The coding round's glossary (~130 words) is saved in one call instead of one
call per word. The cards are the ones store-vocabulary-data makes, a card the
learner already has is left untouched, and a deck is capped.
"""
import sys
from pathlib import Path

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.sentence_mining as sm  # noqa: E402

USER = "google-oauth2|decker"
AUTH = {"Authorization": "Bearer fake.token.here"}


@pytest.fixture
def env(monkeypatch):
    queued = []
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": USER})
    monkeypatch.setattr(sm, "queue_word_kanji", lambda *a, **k: queued.append(a) or [])
    module = sm.SentenceMiningModule()
    module.vocabulary_collection = mongomock.MongoClient()["t"]["vocabulary"]
    app = Flask(__name__)
    module.register_routes(app)
    client = app.test_client()
    client.coll = module.vocabulary_collection
    client.queued = queued
    return client


def deck(words, **extra):
    body = {"lang": "jp", "p_tag": "sentence_mining", "s_tag": "interview", "notes": "Interview Dojo · Coding round", "words": words}
    body.update(extra)
    return body


def test_saves_cards_like_the_single_save(env):
    res = env.post("/f-api/v1/store-vocabulary-batch", json=deck([
        {"vocabulary_original": "配列", "vocabulary_simplified": "はいれつ", "vocabulary_english": "array"},
        {"vocabulary_original": "計算量", "vocabulary_simplified": "けいさんりょう", "vocabulary_english": "complexity"},
    ]), headers=AUTH)
    assert res.status_code == 200 and res.get_json() == {"added": 2, "kept": 0}
    doc = env.coll.find_one({"vocabulary_original": "配列"})
    assert doc["userId"] == USER and doc["p_tag"] == "sentence_mining" and doc["s_tag"] == "interview"
    assert doc["lang"] == "jp" and doc["vocabulary_simplified"] == "はいれつ" and doc["sentences"] == []
    assert len(env.queued) == 2


def test_an_existing_card_is_left_alone(env):
    env.coll.insert_one({"userId": USER, "vocabulary_original": "配列", "p_tag": "sentence_mining", "s_tag": "interview",
                         "lang": "jp", "notes": "my own note", "vocabulary_english": "array"})
    res = env.post("/f-api/v1/store-vocabulary-batch", json=deck([{"vocabulary_original": "配列", "vocabulary_english": "x"}]), headers=AUTH)
    assert res.get_json() == {"added": 0, "kept": 1}
    assert env.coll.find_one({"vocabulary_original": "配列"})["notes"] == "my own note"


def test_bad_words_are_skipped_and_decks_capped(env):
    res = env.post("/f-api/v1/store-vocabulary-batch", json=deck([{"vocabulary_original": ""}, "配列", {"vocabulary_original": "x" * 101}]), headers=AUTH)
    assert res.get_json() == {"added": 0, "kept": 0}
    too_many = [{"vocabulary_original": f"w{i}"} for i in range(sm.MAX_VOCABULARY_BATCH + 1)]
    assert env.post("/f-api/v1/store-vocabulary-batch", json=deck(too_many), headers=AUTH).status_code == 400
    assert env.post("/f-api/v1/store-vocabulary-batch", json=deck([{"vocabulary_original": "字"}], lang="zh"), headers=AUTH).status_code == 400
    assert env.post("/f-api/v1/store-vocabulary-batch", json=deck([{"vocabulary_original": "字"}], s_tag=""), headers=AUTH).status_code == 400
