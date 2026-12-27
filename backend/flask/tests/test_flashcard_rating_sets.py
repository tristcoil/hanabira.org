"""Rating a grammar card from a whole-level deck (s_tag "all" - the Korean
and Chinese grammar decks) must update the learner's real card, never mint a
second copy under s_tag "all" (that left the real card new forever and
doubled the due counts).

Run: .venv/bin/python -m pytest tests/test_flashcard_rating_sets.py -q
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import mongomock  # noqa: E402
import pytest  # noqa: E402
from flask import Flask  # noqa: E402

import auth  # noqa: E402
import modules.flashcards as fc  # noqa: E402

H = {"Authorization": "Bearer t"}
TITLE = "比 (Comparisons: A 比 B)"


@pytest.fixture
def client(monkeypatch):
    mongo = mongomock.MongoClient()

    class FakePyMongo:
        def __init__(self, app, uri=None):
            self.db = mongo["flaskFlashcardDB"]

    monkeypatch.setattr(fc, "PyMongo", FakePyMongo)
    monkeypatch.setattr(fc, "MongoClient", lambda *a, **k: mongo)
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": "u1"})
    app = Flask(__name__)
    fc.FlashcardModule().register_routes(app)
    return app.test_client(), mongo["flaskFlashcardDB"]["grammars"]


def rate(c, s_tag, difficulty="easy"):
    return c.post(
        "/f-api/v1/flashcard",
        json={"userId": "u1", "difficulty": difficulty, "collectionName": "grammars", "p_tag": "HSK_1", "s_tag": s_tag, "title": TITLE},
        headers=H,
    )


def test_whole_level_rating_updates_the_real_card(client):
    c, cards = client
    cards.insert_one({"userId": "u1", "title": TITLE, "p_tag": "HSK_1", "s_tag": "2", "difficulty": "unknown"})
    assert rate(c, "all").status_code == 200
    docs = list(cards.find({"userId": "u1"}))
    assert len(docs) == 1
    assert docs[0]["s_tag"] == "2" and docs[0]["difficulty"] == "easy" and docs[0]["srs_stage"] == 2


def test_set_rating_still_matches_its_set(client):
    c, cards = client
    cards.insert_one({"userId": "u1", "title": TITLE, "p_tag": "HSK_1", "s_tag": "2", "difficulty": "unknown"})
    assert rate(c, "2", "medium").status_code == 200
    assert cards.count_documents({"userId": "u1"}) == 1
    assert cards.find_one({"userId": "u1"})["difficulty"] == "medium"
