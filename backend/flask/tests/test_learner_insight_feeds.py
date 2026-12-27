"""Suggestion feeds in modules/learner_insights.py.

Run: .venv/bin/python -m pytest tests/ -q  (from backend/flask)

All three feeds recommend words to a learner, and all three could surface
grammar glue for the same reason the harvest card did (see
tests/test_word_filters.py). The two subtle ones:

- comprehension-debt ranks by encounters x sources, so particles win twice.
- maintenance-words draws from *declared-known* words, and a head-start
  top-N frequency commit marks particles known on purpose. It then sorts by
  codepoint - which orders hiragana before kanji - so the [:limit] slice
  took particles preferentially.
"""
import sys
from datetime import datetime, timedelta
from pathlib import Path

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.learner_insights as li  # noqa: E402
import modules.known_words as kw  # noqa: E402

USER = "google-oauth2|test"
AUTH = {"Authorization": "Bearer fake.token.here"}


@pytest.fixture
def client(monkeypatch):
    db = mongomock.MongoClient()["test"]
    monkeypatch.setattr(li, "vocabulary_activity_collection", db["vocabulary_activity"])
    monkeypatch.setattr(li, "lexeme_encounters_collection", db["lexeme_encounters"])
    monkeypatch.setattr(li, "flashcard_words_collection", db["words"])
    monkeypatch.setattr(li, "mecab_words_collection", db["mecab_words"])
    # comprehension-debt's studied_subset also reads the jp known-words union
    monkeypatch.setattr(kw, "vocabulary_collection", db["mined"])
    monkeypatch.setattr(kw, "vocabulary_blob_collection", db["vocabulary"])
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": USER})

    app = Flask(__name__)
    app.register_blueprint(li.learner_insights_bp)
    app.test_db = db
    return app.test_client()


def words_of(res):
    return [w["word"] for w in res.get_json()["words"]]


class TestComprehensionDebt:
    def test_glue_does_not_dominate_the_ranking(self, client):
        """debt = encounters x sources, so の wins on both factors."""
        db = client.application.test_db
        for w, n in [("の", 5977), ("に", 4786), ("は", 4473)]:
            for c in ("c1", "c2", "c3"):
                db["lexeme_encounters"].insert_one({
                    "userId": USER, "word": w, "lang": "jp", "source": "video",
                    "contentId": c, "contentTitle": "T", "count": n})
        db["lexeme_encounters"].insert_one({
            "userId": USER, "word": "勉強", "lang": "jp", "source": "video",
            "contentId": "c1", "contentTitle": "T", "count": 20})

        res = client.get("/f-api/v1/comprehension-debt", headers=AUTH)
        assert res.status_code == 200
        assert words_of(res) == ["勉強"]


class TestMaintenanceWords:
    def _declare_known(self, db, *words):
        for w in words:
            db["mecab_words"].insert_one({"userId": USER, "dictionary": w, "status": "known"})

    def test_particles_marked_known_by_head_start_are_not_suggested(self, client):
        db = client.application.test_db
        self._declare_known(db, "は", "の", "が", "を", "に", "勉強")
        res = client.get("/f-api/v1/maintenance-words", headers=AUTH)
        assert res.status_code == 200
        assert words_of(res) == ["勉強"]

    def test_the_codepoint_sort_no_longer_crowds_out_real_words(self, client):
        """hiragana sorts before kanji, so an unfiltered [:limit] slice of a
        mostly-glue set returned no vocabulary at all."""
        db = client.application.test_db
        self._declare_known(db, *list("はのがをにでともかもねよ"), "勉強", "経験")
        res = client.get("/f-api/v1/maintenance-words?limit=2", headers=AUTH)
        assert sorted(words_of(res)) == ["勉強", "経験"]

    def test_carded_words_are_still_excluded(self, client):
        db = client.application.test_db
        self._declare_known(db, "勉強", "経験")
        db["words"].insert_one({"userId": USER, "vocabulary_original": "勉強"})
        assert words_of(client.get("/f-api/v1/maintenance-words", headers=AUTH)) == ["経験"]

    def test_recently_encountered_words_are_still_excluded(self, client):
        db = client.application.test_db
        self._declare_known(db, "勉強", "経験")
        db["lexeme_encounters"].insert_one({
            "userId": USER, "word": "勉強", "lang": "jp", "source": "video",
            "contentId": "c1", "contentTitle": "T", "count": 1,
            "lastAt": datetime.utcnow()})
        assert words_of(client.get("/f-api/v1/maintenance-words", headers=AUTH)) == ["経験"]


class TestDecayedWords:
    def _lookups(self, db, mapping):
        db["vocabulary_activity"].insert_one({
            "userId": USER,
            "date": (datetime.utcnow() - timedelta(days=1)).strftime("%Y-%m-%d"),
            "lookupWords": mapping,
        })

    def test_glue_is_not_offered_as_a_decayed_word(self, client):
        db = client.application.test_db
        db["mecab_words"].insert_many([
            {"userId": USER, "dictionary": "は", "status": "known"},
            {"userId": USER, "dictionary": "勉強", "status": "known"},
        ])
        self._lookups(db, {"は": 9, "勉強": 5})
        assert words_of(client.get("/f-api/v1/decayed-words", headers=AUTH)) == ["勉強"]

    def test_below_the_lookup_floor_is_not_offered(self, client):
        db = client.application.test_db
        db["mecab_words"].insert_one({"userId": USER, "dictionary": "勉強", "status": "known"})
        self._lookups(db, {"勉強": li.DECAY_MIN_LOOKUPS - 1})
        assert words_of(client.get("/f-api/v1/decayed-words", headers=AUTH)) == []
