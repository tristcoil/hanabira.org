"""A flashcards-page tile's Study session serves exactly the cards its "N due"
badge counts.

The bug (reported 2026-11-17): the JLPT N5 grammar tile said "39 due", but
Study opened combine-flashcard-data-grammars, which serves the first 30 cards
by legacy difficulty (never-rated first) and ignores next_review_at. Rating
them never touched the 39; it scheduled 30 new cards, so the badge stayed at
39 and grew by the next day. Tiles now open srs-review-queue scoped to the
tile (?deck=&p_tag=&s_tag=, + deck_lang= for mined decks), whose filters are
the ones the badge counts with.

The invariant every test leans on: rating every card a tile's session serves
takes that tile's due count to zero.

Run: .venv/bin/python -m pytest tests/test_srs_tile_scope.py -q  (from backend/flask)
"""
import sys
from datetime import datetime, timedelta
from pathlib import Path

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.dashboard_analytics as da  # noqa: E402
import modules.flashcards as fc  # noqa: E402
import modules.sentence_mining as sm  # noqa: E402

USER = "u1"
H = {"Authorization": f"Bearer {USER}"}
CLOCK = {"now": datetime(2026, 11, 17, 12, 0, 0)}


class Frozen(datetime):
    @classmethod
    def utcnow(cls):
        return CLOCK["now"]


class FakeResponse:
    def __init__(self, body):
        self.status_code = 200
        self._body = body

    def json(self):
        return self._body


def static_grammars(p_tag, sets):
    """{s_tag: n} -> static rows titled <p_tag>-<s_tag>-<i>."""
    return [
        {"title": f"{p_tag}-{s}-{i}", "p_tag": p_tag, "s_tag": s, "meaning": "m"}
        for s, n in sets.items()
        for i in range(n)
    ]


STATIC = {
    "grammars": static_grammars("JLPT_N5", {"1": 130, "2": 114}) + static_grammars("JLPT_N4", {"1": 40}),
    "words": [
        {"vocabulary_original": f"w{s}{i}", "p_tag": "JLPT_N5", "s_tag": s}
        for s in ("1", "2")
        for i in range(20)
    ],
}


def fake_e_api(url, timeout=None):
    from urllib.parse import parse_qs, urlsplit

    parts = urlsplit(url)
    route = parts.path.rsplit("/", 1)[-1]
    q = {k: v[0] for k, v in parse_qs(parts.query).items()}
    rows = [
        r for r in STATIC.get(route, [])
        if r["p_tag"] == q.get("p_tag") and ("s_tag" not in q or r["s_tag"] == q["s_tag"])
    ]
    return FakeResponse({route: rows})


@pytest.fixture
def app(monkeypatch):
    CLOCK["now"] = datetime(2026, 11, 17, 12, 0, 0)
    mongo = mongomock.MongoClient()

    class FakePyMongo:
        def __init__(self, app, uri=None):
            self.db = mongo["flaskFlashcardDB"]

    monkeypatch.setattr(fc, "PyMongo", FakePyMongo)
    monkeypatch.setattr(fc, "MongoClient", lambda *a, **k: mongo)
    monkeypatch.setattr(fc, "datetime", Frozen)
    monkeypatch.setattr(fc.requests, "get", fake_e_api)
    monkeypatch.setattr(sm, "MongoClient", lambda *a, **k: mongo)
    monkeypatch.setattr(da, "flashcard_db", mongo["flaskFlashcardDB"])
    monkeypatch.setattr(da, "sentence_mining_db", mongo["sentenceMining"])
    monkeypatch.setattr(da, "datetime", Frozen)
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": token})

    flask_app = Flask(__name__)
    fc.FlashcardModule().register_routes(flask_app)
    sm.SentenceMiningModule().register_routes(flask_app)
    flask_app.register_blueprint(da.dashboard_analytics_bp)
    return flask_app.test_client(), mongo


def grammar_card(title, p_tag, s_tag, state):
    now = CLOCK["now"]
    doc = {"userId": USER, "title": title, "p_tag": p_tag, "s_tag": s_tag}
    if state == "due":
        doc.update(difficulty="medium", srs_stage=2, next_review_at=now - timedelta(hours=3))
    elif state == "later":
        doc.update(difficulty="easy", srs_stage=4, next_review_at=now + timedelta(days=5))
    else:
        doc.update(difficulty="unknown")
    return doc


def seed_n5_learner(mongo, due=39):
    """The reporter's shape: 244 N5 patterns over two sets, `due` of them due
    (spread across both sets), 150 never rated, the rest scheduled later;
    plus an N4 level with its own due cards that the N5 tile must not serve."""
    docs = []
    for i, row in enumerate(static_grammars("JLPT_N5", {"1": 130, "2": 114})):
        state = "due" if i % 6 == 0 and sum(d.get("srs_stage") == 2 for d in docs) < due else None
        docs.append(grammar_card(row["title"], "JLPT_N5", row["s_tag"], state or "pending"))
    unrated = [d for d in docs if d["difficulty"] == "unknown"]
    for d in unrated[150:]:
        d.update(grammar_card(d["title"], "JLPT_N5", d["s_tag"], "later"))
    for row in static_grammars("JLPT_N4", {"1": 40})[:12]:
        docs.append(grammar_card(row["title"], "JLPT_N4", "1", "due"))
    mongo["flaskFlashcardDB"]["grammars"].insert_many(docs)


def tile_stats(client, collection, p_tag, s_tag=None):
    """The tile badge, summed the way page.tsx's sumTagStats does."""
    tags = client.get("/f-api/v1/srs-due-cards", headers=H).get_json()["tags"]
    rows = [
        t for t in tags
        if t["collection"] == collection and t["p_tag"] == p_tag and (s_tag is None or t["s_tag"] == s_tag)
    ]
    return {"due": sum(t["due"] for t in rows), "new": sum(t["new"] for t in rows)}


def tile_queue(client, query):
    resp = client.get(f"/f-api/v1/srs-review-queue?{query}", headers=H)
    assert resp.status_code == 200, resp.get_json()
    return resp.get_json()


def rate_all(client, items, rating="medium"):
    """Rate every served card the way useReviewSession does."""
    for item in items:
        card = item["card"]
        if item["collection"] == "vocabulary":
            resp = client.patch(f"/f-api/v1/text-parser-words/{card['id']}", headers=H, json={"difficulty": rating})
        else:
            ident = {"grammars": "title", "words": "vocabulary_original", "kanji": "kanji"}[item["collection"]]
            resp = client.post("/f-api/v1/flashcard", headers=H, json={
                "difficulty": rating, "collectionName": item["collection"],
                "p_tag": card["p_tag"], "s_tag": card["s_tag"], ident: card[ident],
            })
        assert resp.status_code in (200, 201), resp.get_json()


def is_due(mongo, item):
    doc = mongo["flaskFlashcardDB"][item["collection"]].find_one({"userId": USER, "title": item["card"]["title"]})
    return doc.get("next_review_at") is not None and doc["next_review_at"] <= CLOCK["now"]


N5_TILE = "deck=grammars&p_tag=JLPT_N5&s_tag=all&limit=50"


def test_the_reported_tile_serves_its_due_cards_and_clears_to_zero(app):
    client, mongo = app
    seed_n5_learner(mongo)
    assert tile_stats(client, "grammars", "JLPT_N5")["due"] == 39

    body = tile_queue(client, N5_TILE)
    served_due = [i for i in body["cards"] if is_due(mongo, i)]
    assert len(served_due) == 39
    # Every served card is the tile's own - no N4 card leaks in.
    assert {i["card"]["p_tag"] for i in body["cards"]} == {"JLPT_N5"}
    # New cards join at the hero's pace, never as a 30-card wall.
    assert len(body["cards"]) - len(served_due) == fc.NEW_FILL_PER_SESSION
    assert body["dueWaiting"] == 0

    rate_all(client, body["cards"])
    assert tile_stats(client, "grammars", "JLPT_N5")["due"] == 0
    # The N4 tile was not touched.
    assert tile_stats(client, "grammars", "JLPT_N4")["due"] == 12


def test_due_cards_come_before_new_ones_most_overdue_first(app):
    client, mongo = app
    seed_n5_learner(mongo)
    grammars = mongo["flaskFlashcardDB"]["grammars"]
    oldest = grammars.find_one({"userId": USER, "p_tag": "JLPT_N5", "srs_stage": 2})
    grammars.update_one({"_id": oldest["_id"]}, {"$set": {"next_review_at": CLOCK["now"] - timedelta(days=9)}})

    cards = tile_queue(client, N5_TILE)["cards"]
    flags = [is_due(mongo, i) for i in cards]
    assert flags == sorted(flags, reverse=True), "a new card was served before a due one"
    assert cards[0]["card"]["title"] == oldest["title"]


def test_a_set_tile_serves_only_its_set(app):
    client, mongo = app
    seed_n5_learner(mongo)
    set_due = tile_stats(client, "grammars", "JLPT_N5", "2")["due"]
    assert 0 < set_due < 39

    body = tile_queue(client, "deck=grammars&p_tag=JLPT_N5&s_tag=2&limit=50")
    assert {i["card"]["s_tag"] for i in body["cards"]} == {"2"}
    rate_all(client, body["cards"])
    assert tile_stats(client, "grammars", "JLPT_N5", "2")["due"] == 0
    assert tile_stats(client, "grammars", "JLPT_N5", "1")["due"] == 39 - set_due


def test_a_tile_with_more_due_than_the_session_reports_the_rest(app):
    client, mongo = app
    seed_n5_learner(mongo, due=39)
    body = tile_queue(client, "deck=grammars&p_tag=JLPT_N5&s_tag=all&limit=25")
    assert len(body["cards"]) == 25
    assert all(is_due(mongo, i) for i in body["cards"])  # no new card while reviews wait
    assert body["dueWaiting"] == 14

    rate_all(client, body["cards"])
    body = tile_queue(client, "deck=grammars&p_tag=JLPT_N5&s_tag=all&limit=25")
    assert body["dueWaiting"] == 0
    rate_all(client, [i for i in body["cards"] if is_due(mongo, i)])
    assert tile_stats(client, "grammars", "JLPT_N5")["due"] == 0


def test_a_caught_up_tile_with_no_new_cards_serves_nothing(app):
    client, mongo = app
    rows = static_grammars("JLPT_N4", {"1": 40})
    mongo["flaskFlashcardDB"]["grammars"].insert_many(
        [grammar_card(r["title"], "JLPT_N4", "1", "later") for r in rows]
    )
    body = tile_queue(client, "deck=grammars&p_tag=JLPT_N4&s_tag=all")
    assert body["cards"] == [] and body["dueWaiting"] == 0


def test_a_vocab_tile_matches_its_badge(app):
    client, mongo = app
    now = CLOCK["now"]
    mongo["flaskFlashcardDB"]["words"].insert_many([
        {"userId": USER, "vocabulary_original": f"w{s}{i}", "p_tag": "JLPT_N5", "s_tag": s,
         "difficulty": "hard", "srs_stage": 0, "next_review_at": now - timedelta(hours=1)}
        for s in ("1", "2") for i in range(7)
    ])
    assert tile_stats(client, "words", "JLPT_N5", "1")["due"] == 7
    body = tile_queue(client, "deck=words&p_tag=JLPT_N5&s_tag=1")
    assert len(body["cards"]) == 7
    rate_all(client, body["cards"])
    assert tile_stats(client, "words", "JLPT_N5", "1")["due"] == 0
    assert tile_stats(client, "words", "JLPT_N5", "2")["due"] == 7


def test_a_mined_tile_serves_exactly_what_its_summary_counts(app):
    client, mongo = app
    now = CLOCK["now"]
    base = {"userId": USER, "p_tag": "sentence_mining", "s_tag": "youtube", "sentences": [],
            "difficulty": "medium", "srs_stage": 1, "next_review_at": now - timedelta(hours=1)}
    # jp's tile also holds legacy cards saved with no lang or lang "" - and a
    # Hangul headword without lang, which ?lang=ja would have routed to ko.
    langs = [{"lang": "jp"}, {}, {"lang": ""}, {"lang": "ko"}, {"lang": "zh"}]
    docs = [{**base, "vocabulary_original": f"w{i}", **lang} for i, lang in enumerate(langs)]
    docs.append({**base, "vocabulary_original": "사과"})
    mongo["sentenceMining"]["vocabulary"].insert_many(docs)

    summary = client.get("/f-api/v1/mining-deck-summary?lang=jp", headers=H).get_json()
    due = summary["decks"]["youtube"]["due"]
    body = tile_queue(client, "deck=mining&p_tag=sentence_mining&s_tag=youtube&deck_lang=jp")
    assert len(body["cards"]) == due == 4  # jp, no lang, "", the lang-less Hangul card
    rate_all(client, body["cards"])
    summary = client.get("/f-api/v1/mining-deck-summary?lang=jp", headers=H).get_json()
    assert summary["decks"]["youtube"]["due"] == 0


def test_p_tag_needs_a_deck(app):
    client, _ = app
    assert client.get("/f-api/v1/srs-review-queue?p_tag=JLPT_N5", headers=H).status_code == 400
    assert client.get("/f-api/v1/srs-review-queue?deck=grammars&p_tag=JLPT_N5&leeches=true", headers=H).status_code == 400


def test_the_unscoped_queue_answer_is_unchanged(app):
    client, mongo = app
    seed_n5_learner(mongo)
    body = tile_queue(client, "limit=50")
    assert set(body) == {"due", "cards"}
