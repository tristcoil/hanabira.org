"""GET /f-api/v1/grammar-status - ULP state + raw SRS stage per grammar card.

Run: .venv/bin/python -m pytest tests/test_grammar_status.py -q  (from backend/flask)
"""
import sys
from pathlib import Path

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.grammar_status as gs  # noqa: E402

USER = "google-oauth2|test"
AUTH = {"Authorization": "Bearer fake.token.here"}


@pytest.fixture
def client(monkeypatch):
    mongo = mongomock.MongoClient()
    coll = mongo["flaskFlashcardDB"]["grammars"]
    activity = mongo["login_db"]["vocabulary_activity"]
    monkeypatch.setattr(gs, "user_grammar_collection", coll)
    monkeypatch.setattr(gs, "vocabulary_activity_collection", activity)
    monkeypatch.setattr(gs, "_static_totals_by_level", lambda: {"JLPT_N4": 124})
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": USER})
    app = Flask(__name__)
    app.register_blueprint(gs.grammar_status_bp)
    c = app.test_client()
    c.coll = coll
    c.activity = activity
    return c


def test_points_carry_state_and_raw_stage(client):
    client.coll.insert_many([
        {"userId": USER, "title": "ようになる", "p_tag": "JLPT_N4", "srs_stage": 6},
        {"userId": USER, "title": "ようにする", "p_tag": "JLPT_N4", "difficulty": "easy"},
        {"userId": USER, "title": "てから", "p_tag": "JLPT_N5", "srs_stage": 0},
        {"userId": "someone-else", "title": "ために", "srs_stage": 8},
    ])
    points = client.get("/f-api/v1/grammar-status", headers=AUTH).get_json()["points"]
    assert set(points) == {"ようになる", "ようにする", "てから"}
    assert (points["ようになる"]["s"], points["ようになる"]["stage"]) == (4, 6)
    assert (points["ようにする"]["s"], points["ようにする"]["stage"]) == (4, None)
    assert (points["てから"]["s"], points["てから"]["stage"]) == (1, 0)


def test_the_stronger_of_two_level_cards_wins(client):
    client.coll.insert_many([
        {"userId": USER, "title": "ところ", "p_tag": "JLPT_N4", "srs_stage": 2},
        {"userId": USER, "title": "ところ", "p_tag": "JLPT_N2", "srs_stage": 8},
    ])
    p = client.get("/f-api/v1/grammar-status", headers=AUTH).get_json()["points"]["ところ"]
    assert (p["s"], p["stage"]) == (5, 8)


# ---------------------------------------------------------------------------
# Knowledge Everywhere P4: Japanese scope, practice counts, byLevel totals
# ---------------------------------------------------------------------------

def _mixed_deck(client):
    client.coll.insert_many([
        {"userId": USER, "title": "てから", "p_tag": "JLPT_N5", "s_tag": "2", "srs_stage": 6},
        {"userId": USER, "title": "-고 싶다", "p_tag": "KOREAN_1", "s_tag": "1", "srs_stage": 5},
        {"userId": USER, "title": "-아/어요", "p_tag": "KOREAN_1", "srs_stage": 2},
        {"userId": USER, "title": "比", "p_tag": "HSK_1", "srs_stage": 6},
    ])


def test_foreign_cards_never_count(client):
    _mixed_deck(client)
    for query in ("?lang=ja", ""):
        body = client.get(f"/f-api/v1/grammar-status{query}", headers=AUTH).get_json()
        assert set(body["points"]) == {"てから"}
        assert body["counts"]["known"] == 1
        assert body["points"]["てから"]["s_tag"] == "2"
        assert body["counts"]["byLevel"]["N4"]["total"] == 124
        assert set(body["counts"]["byLevel"]) == {"N5", "N4", "N3", "N2", "N1"}


def test_other_langs_are_rejected(client):
    for lang in ("xx", "kr", "ko", "zh"):
        assert client.get(f"/f-api/v1/grammar-status?lang={lang}", headers=AUTH).status_code == 400


def test_practice_counts_weak_flag_and_practice_only_points(client):
    client.coll.insert_one({"userId": USER, "title": "てから", "p_tag": "JLPT_N5", "srs_stage": 2})
    client.activity.insert_many([
        {"userId": USER, "date": "2026-12-01",
         "grammarQuiz": {"てから": {"correct": 1, "wrong": 2}, "ために": {"correct": 3, "wrong": 0}}},
        {"userId": USER, "date": "2026-12-02",
         "grammarQuiz": {"てから": {"correct": 0, "wrong": 1}, "のに": {"correct": 1}},
         "ko": {"grammarQuiz": {"-고 싶다": {"correct": 5, "wrong": 0}}}},
        {"userId": "someone-else", "grammarQuiz": {"ために": {"correct": 0, "wrong": 9}}},
    ])
    body = client.get("/f-api/v1/grammar-status?lang=ja", headers=AUTH).get_json()
    p = body["points"]
    assert p["てから"]["practiced"] == {"attempts": 4, "accuracy": 0.25}
    assert p["てから"]["weak"] is True and p["てから"]["s"] == 3
    # practiced in quizzes 3 times, never carded -> s 2
    assert p["ために"]["s"] == 2 and p["ために"]["practiced"]["attempts"] == 3
    assert p["ために"]["weak"] is False
    # one answer is not practice yet; Korean practice stays out of Japanese
    assert "のに" not in p and "-고 싶다" not in p
    assert body["counts"]["practiced"] == 1 and body["counts"]["learning"] == 1


def test_legacy_read_never_invents_practice_only_points(client):
    client.activity.insert_one({"userId": USER, "grammarQuiz": {"ために": {"correct": 3}}})
    assert client.get("/f-api/v1/grammar-status", headers=AUTH).get_json()["points"] == {}


def test_due_counts_per_level(client):
    from datetime import datetime, timedelta
    client.coll.insert_many([
        {"userId": USER, "title": "a", "p_tag": "JLPT_N4", "srs_stage": 3,
         "next_review_at": datetime.utcnow() - timedelta(hours=1)},
        {"userId": USER, "title": "b", "p_tag": "JLPT_N4", "srs_stage": 3,
         "next_review_at": datetime.utcnow() + timedelta(hours=1)},
    ])
    body = client.get("/f-api/v1/grammar-status?lang=ja", headers=AUTH).get_json()
    assert body["counts"]["byLevel"]["N4"] == {"known": 0, "learning": 2, "due": 1, "cards": 2, "total": 124}
    assert body["counts"]["due"] == 1


# ---------------------------------------------------------------------------
# POST /f-api/v1/flashcard grammars addOnly ("Add to review" never re-rates)
# ---------------------------------------------------------------------------

@pytest.fixture
def fc_client(monkeypatch):
    import modules.flashcards as fc

    mongo = mongomock.MongoClient()

    class FakePyMongo:
        def __init__(self, app, uri=None):
            self.db = mongo["flaskFlashcardDB"]

    monkeypatch.setattr(fc, "PyMongo", FakePyMongo)
    monkeypatch.setattr(fc, "MongoClient", lambda *a, **k: mongo)
    monkeypatch.setattr(fc, "_grammar_s_tag", lambda host, port, title, p_tag: "7")
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": USER})
    app = Flask(__name__)
    fc.FlashcardModule().register_routes(app)
    return app.test_client(), mongo["flaskFlashcardDB"]["grammars"]


def _add(c, **extra):
    body = {"collectionName": "grammars", "title": "てから", "p_tag": "JLPT_N5", "addOnly": True}
    body.update(extra)
    return c.post("/f-api/v1/flashcard", json=body, headers=AUTH)


def test_add_only_inserts_an_unrated_card_with_its_set(fc_client):
    c, cards = fc_client
    res = _add(c)
    assert res.status_code == 201 and res.get_json()["added"] is True
    doc = cards.find_one({"userId": USER})
    assert doc["difficulty"] == "unknown" and doc["s_tag"] == "7"
    assert "srs_stage" not in doc and "next_review_at" not in doc


def test_add_only_never_rerates_an_existing_card_in_any_set(fc_client):
    c, cards = fc_client
    cards.insert_one({"userId": USER, "title": "てから", "p_tag": "JLPT_N5", "s_tag": "3",
                      "difficulty": "easy", "srs_stage": 6})
    res = _add(c, s_tag="9", difficulty="hard")
    assert res.status_code == 200 and res.get_json()["added"] is False
    docs = list(cards.find({"userId": USER}))
    assert len(docs) == 1 and docs[0]["srs_stage"] == 6 and docs[0]["difficulty"] == "easy"


def test_add_only_keeps_a_given_set(fc_client):
    c, cards = fc_client
    assert _add(c, s_tag="2").status_code == 201
    assert cards.find_one({"userId": USER})["s_tag"] == "2"


def test_empty_s_tag_rating_matches_like_all(fc_client):
    c, cards = fc_client
    cards.insert_one({"userId": USER, "title": "てから", "p_tag": "JLPT_N5", "s_tag": "3", "difficulty": "unknown"})
    res = c.post("/f-api/v1/flashcard", json={"collectionName": "grammars", "title": "てから",
                                               "p_tag": "JLPT_N5", "s_tag": "", "difficulty": "easy"}, headers=AUTH)
    assert res.status_code == 200
    assert cards.count_documents({"userId": USER}) == 1
    assert cards.find_one({"userId": USER})["difficulty"] == "easy"
