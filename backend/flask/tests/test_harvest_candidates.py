"""End-to-end guard for the /f-api/v1/harvest-candidates feed.

Run: .venv/bin/python -m pytest tests/ -q  (from backend/flask)

The unit tests in test_word_filters.py pin the filter itself; this pins that
the endpoint actually applies it, including the part that is easy to get
wrong: the exclusion has to happen inside the aggregation. Glue outranks real
vocabulary so heavily that filtering after $limit consumes the whole page and
returns an empty feed - which looks like "no suggestions" rather than a bug.
"""
import sys
from pathlib import Path

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.known_words as kw  # noqa: E402
import modules.learner_insights as li  # noqa: E402
import modules.lexeme_encounters as le  # noqa: E402

USER = "google-oauth2|test"
AUTH = {"Authorization": "Bearer fake.token.here"}


@pytest.fixture
def client(monkeypatch):
    db = mongomock.MongoClient()["test"]
    monkeypatch.setattr(le, "lexeme_encounters_collection", db["lexeme_encounters"])
    # harvest excludes through learner_insights.studied_subset: its two
    # handles plus the jp known-words union it reads
    monkeypatch.setattr(li, "flashcard_words_collection", db["words"])
    monkeypatch.setattr(li, "mecab_words_collection", db["mecab_words"])
    monkeypatch.setattr(kw, "vocabulary_collection", db["mined"])
    monkeypatch.setattr(kw, "vocabulary_blob_collection", db["vocabulary"])
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": USER})

    app = Flask(__name__)
    app.register_blueprint(le.lexeme_encounters_bp)
    app.test_db = db
    return app.test_client()


def log(db, word, count, content="c1", lang="jp"):
    db["lexeme_encounters"].insert_one({
        "userId": USER, "word": word, "lang": lang, "source": "video",
        "contentId": content, "contentTitle": "Some video", "count": count,
    })


def words_of(res):
    return [w["word"] for w in res.get_json()["words"]]


class TestGlueIsNotOffered:
    def test_the_reported_feed_returns_vocabulary_not_particles(self, client, monkeypatch):
        db = client.application.test_db
        # The exact distribution from the bug report: glue dwarfs everything.
        for w, n in [("の", 5977), ("に", 4786), ("が", 4633), ("は", 4473), ("と", 4387)]:
            log(db, w, n)
        for w, n in [("勉強", 31), ("経験", 22), ("距離", 12)]:
            log(db, w, n)

        res = client.get("/f-api/v1/harvest-candidates?limit=5", headers=AUTH)
        assert res.status_code == 200
        assert words_of(res) == ["勉強", "経験", "距離"]

    def test_glue_does_not_starve_the_page(self, client):
        """The headroom trap: 100 high-count particles must not push the real
        words off the end and leave the feed empty."""
        db = client.application.test_db
        for i, w in enumerate(le.function_words("jp")[:100]):
            log(db, w, 9000 - i)
        log(db, "面白い", 15)

        res = client.get("/f-api/v1/harvest-candidates?limit=20", headers=AUTH)
        assert words_of(res) == ["面白い"]

    def test_tokenizer_residue_is_dropped(self, client):
        db = client.application.test_db
        for w in ("ます", "います", "でした", "まし", "ん", "た"):
            log(db, w, 500)
        log(db, "食べる", 20)
        assert words_of(client.get("/f-api/v1/harvest-candidates", headers=AUTH)) == ["食べる"]


class TestExistingBehaviourStillHolds:
    def test_below_threshold_words_are_not_offered(self, client):
        db = client.application.test_db
        log(db, "勉強", le.MIN_HARVEST_ENCOUNTERS - 1)
        assert words_of(client.get("/f-api/v1/harvest-candidates", headers=AUTH)) == []

    def test_words_with_a_flashcard_are_excluded(self, client):
        db = client.application.test_db
        log(db, "勉強", 40)
        log(db, "経験", 30)
        db["words"].insert_one({"userId": USER, "vocabulary_original": "勉強"})
        assert words_of(client.get("/f-api/v1/harvest-candidates", headers=AUTH)) == ["経験"]

    def test_declared_words_are_excluded(self, client):
        db = client.application.test_db
        log(db, "勉強", 40)
        db["mecab_words"].insert_one({"userId": USER, "dictionary": "勉強", "status": "seen"})
        assert words_of(client.get("/f-api/v1/harvest-candidates", headers=AUTH)) == []

    def test_another_users_log_is_not_read(self, client):
        db = client.application.test_db
        db["lexeme_encounters"].insert_one({
            "userId": "someone-else", "word": "勉強", "lang": "jp", "source": "video",
            "contentId": "c1", "contentTitle": "t", "count": 99,
        })
        assert words_of(client.get("/f-api/v1/harvest-candidates", headers=AUTH)) == []


class TestGlueIsNotEvenLogged:
    def test_batch_drops_glue_and_keeps_vocabulary(self, client, monkeypatch):
        """Asserted on the writes themselves: mongomock's bulk_write cannot
        take pymongo's newer UpdateOne(sort=...), so capture the ops instead
        of round-tripping them through the fake server."""
        captured = []

        class Result:
            upserted_ids = {}

        monkeypatch.setattr(
            client.application.test_db["lexeme_encounters"], "bulk_write",
            lambda ops, ordered=True: (captured.extend(ops), Result())[1],
        )
        res = client.post("/f-api/v1/lexeme-encounters/batch", headers=AUTH, json={
            "source": "video", "contentId": "yt:abc", "contentTitle": "T", "lang": "jp",
            "words": {"の": 300, "は": 250, "ます": 90, "勉強": 12, "経験": 7},
        })
        assert res.status_code == 200
        assert res.get_json()["words"] == 2
        written = {op._filter["word"] for op in captured}
        assert written == {"勉強", "経験"}

    def test_an_all_glue_batch_is_a_no_op_not_an_error(self, client):
        db = client.application.test_db
        res = client.post("/f-api/v1/lexeme-encounters/batch", headers=AUTH, json={
            "source": "video", "contentId": "yt:abc", "contentTitle": "T", "lang": "jp",
            "words": {"の": 300, "は": 250},
        })
        assert res.status_code == 200
        assert res.get_json()["skipped"] == 2
        assert db["lexeme_encounters"].count_documents({}) == 0
