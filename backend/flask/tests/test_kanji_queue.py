"""One kanji queue (modules/kanji_queue.py).

What a learner reads and saves feeds their kanji flashcards: a queued kanji is
a new card stamped queued_at (cloned from its static deck when the learner has
no card for it), and the review queue serves queued kanji ahead of every other
new card, oldest first. Studied kanji are never touched.

Run: .venv/bin/python -m pytest tests/test_kanji_queue.py -q  (from backend/flask)
"""
import sys
from datetime import datetime, timedelta
from pathlib import Path

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.flashcards as fc  # noqa: E402
import modules.kanji_queue as kq  # noqa: E402
import modules.known_words as kw  # noqa: E402
import modules.sentence_mining as sm  # noqa: E402

USER = "user|reader"
OTHER = "user|other"
AUTH = {"Authorization": f"Bearer {USER}"}

# The static decks: 号 is taught in N4 and again in N3 (a learner meets it in N4).
ROWS = [
    ("日", "JLPT_N5", "part_1"), ("本", "JLPT_N5", "part_1"), ("語", "JLPT_N5", "part_1"),
    ("号", "JLPT_N3", "part_1"), ("号", "JLPT_N4", "part_2"),
    ("勉", "JLPT_N4", "part_1"), ("強", "JLPT_N4", "part_1"), ("乗る", "JLPT_N5", "part_1"),
]


@pytest.fixture
def db(monkeypatch):
    mongo = mongomock.MongoClient()
    monkeypatch.setattr(kq, "flashcard_db", mongo["flaskFlashcardDB"])
    monkeypatch.setattr(kq, "static_rows", lambda: ROWS)
    return mongo


def cards(mongo, user=USER):
    return {d["kanji"]: d for d in mongo["flaskFlashcardDB"]["kanji"].find({"userId": user})}


def statuses(results):
    return {r["character"]: r["status"] for r in results}


# ---------------------------------------------------------------- queue_kanji

def test_new_owned_card_is_stamped_once(db):
    db["flaskFlashcardDB"]["kanji"].insert_one(
        {"userId": USER, "kanji": "語", "p_tag": "JLPT_N5", "s_tag": "part_1", "difficulty": "unknown"})
    assert statuses(kq.queue_kanji(USER, "語", word="日本語")) == {"語": "queued"}
    first = cards(db)["語"]
    assert first["queued_word"] == "日本語" and first["queued_at"]

    # Asking again keeps its place in the queue (and the word that brought it).
    assert statuses(kq.queue_kanji(USER, ["語"], word="物語")) == {"語": "queued"}
    again = cards(db)["語"]
    assert again["queued_at"] == first["queued_at"] and again["queued_word"] == "日本語"


def test_a_kanji_two_decks_teach_is_queued_once(db):
    coll = db["flaskFlashcardDB"]["kanji"]
    coll.insert_many([
        {"userId": USER, "kanji": "号", "p_tag": "JLPT_N3", "s_tag": "part_1", "difficulty": "unknown"},
        {"userId": USER, "kanji": "号", "p_tag": "JLPT_N4", "s_tag": "part_2", "difficulty": "unknown"},
    ])
    kq.queue_kanji(USER, "号")
    stamped = [d["p_tag"] for d in coll.find({"userId": USER, "kanji": "号", "queued_at": {"$exists": True}})]
    assert stamped == ["JLPT_N4"]


def test_studied_cards_are_left_alone(db):
    coll = db["flaskFlashcardDB"]["kanji"]
    coll.insert_many([
        {"userId": USER, "kanji": "日", "p_tag": "JLPT_N5", "s_tag": "part_1", "difficulty": "medium",
         "srs_stage": 2, "next_review_at": datetime(2026, 11, 23)},
        {"userId": USER, "kanji": "本", "p_tag": "JLPT_N5", "s_tag": "part_1", "difficulty": "easy",
         "srs_stage": 6, "next_review_at": datetime(2026, 12, 20)},
    ])
    assert statuses(kq.queue_kanji(USER, "日本")) == {"日": "studying", "本": "known"}
    assert not any("queued_at" in d for d in cards(db).values())


def test_missing_card_is_cloned_from_its_easiest_deck(db):
    assert statuses(kq.queue_kanji(USER, "号語", word="番号")) == {"号": "queued", "語": "queued"}
    owned = cards(db)
    assert (owned["号"]["p_tag"], owned["号"]["s_tag"]) == ("JLPT_N4", "part_2")
    assert owned["号"]["difficulty"] == "unknown" and owned["号"]["queued_word"] == "番号"
    assert owned["号"].get("next_review_at") is None
    # Queueing twice never duplicates the card.
    kq.queue_kanji(USER, "号")
    assert db["flaskFlashcardDB"]["kanji"].count_documents({"userId": USER, "kanji": "号"}) == 1


def test_kanji_outside_the_decks_and_non_kanji(db):
    assert statuses(kq.queue_kanji(USER, "鬱々ひらがな")) == {"鬱": "not_in_deck"}
    assert cards(db) == {}


def test_other_learners_are_untouched(db):
    db["flaskFlashcardDB"]["kanji"].insert_one(
        {"userId": OTHER, "kanji": "語", "p_tag": "JLPT_N5", "s_tag": "part_1", "difficulty": "unknown"})
    kq.queue_kanji(USER, "語")
    assert "queued_at" not in cards(db, OTHER)["語"]
    assert "語" in cards(db)


# ---------------------------------------------------------- queue_word_kanji

def test_mined_word_queues_its_kanji_in_reading_order(db):
    kq.queue_word_kanji(USER, "勉強する", "jp")
    owned = cards(db)
    assert set(owned) == {"勉", "強"}
    assert owned["勉"]["queued_word"] == "勉強する"


@pytest.mark.parametrize("word,lang", [("学生", "zh"), ("학교", "ko"), ("학교", None), ("すごい", "jp")])
def test_chinese_korean_and_kana_words_queue_nothing(db, word, lang):
    assert kq.queue_word_kanji(USER, word, lang) == []
    assert cards(db) == {}


def test_a_failing_queue_never_breaks_the_save(monkeypatch):
    class Broken:
        def __getitem__(self, name):
            raise RuntimeError("mongo down")

    monkeypatch.setattr(kq, "flashcard_db", Broken())
    assert kq.queue_word_kanji(USER, "日本語", "jp") == []


# -------------------------------------------------------------- deck sync

def test_sync_tops_up_owned_parts_only(db):
    coll = db["flaskFlashcardDB"]["kanji"]
    coll.insert_one({"userId": USER, "kanji": "日", "p_tag": "JLPT_N5", "s_tag": "part_1",
                     "difficulty": "medium", "srs_stage": 1})
    assert kq.sync_owned_decks(USER) == 3  # 本, 語, 乗る - N4 parts were never cloned
    owned = cards(db)
    assert set(owned) == {"日", "本", "語", "乗る"}
    assert owned["日"]["srs_stage"] == 1  # progress kept
    assert kq.sync_owned_decks(USER) == 0


# ---------------------------------------------------------------- the route

@pytest.fixture
def client(db, monkeypatch):
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": token})
    app = Flask(__name__)
    app.register_blueprint(kq.kanji_queue_bp)
    return app.test_client()


def test_route_queues_and_counts(client, db):
    res = client.post("/f-api/v1/kanji-queue", json={"characters": ["語", "鬱"], "word": "日本語"}, headers=AUTH)
    assert res.status_code == 200
    body = res.get_json()
    assert body["queued"] == 1
    assert statuses(body["results"]) == {"語": "queued", "鬱": "not_in_deck"}


def test_route_rejects_text_without_kanji(client):
    res = client.post("/f-api/v1/kanji-queue", json={"characters": "かな"}, headers=AUTH)
    assert res.status_code == 400


def test_deck_sync_route_reports_unavailable_static(client, monkeypatch):
    monkeypatch.setattr(kq, "static_rows", lambda: None)
    assert client.post("/f-api/v1/kanji-deck-sync", headers=AUTH).status_code == 503


# ------------------------------------------------- saving a word queues kanji

@pytest.fixture
def miner(db, monkeypatch):
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": token})
    module = sm.SentenceMiningModule()
    module.vocabulary_collection = db["sentenceMining"]["vocabulary"]
    app = Flask(__name__)
    module.register_routes(app)
    return app.test_client()


def test_saving_a_word_queues_its_kanji(miner, db):
    res = miner.post("/f-api/v1/store-vocabulary-data", headers=AUTH, json={
        "vocabulary_original": "日本語", "lang": "jp", "p_tag": "sentence_mining", "s_tag": "youtube"})
    assert res.status_code == 201
    assert {c: d.get("queued_word") for c, d in cards(db).items()} == {"日": "日本語", "本": "日本語", "語": "日本語"}


def test_a_word_saved_as_known_queues_nothing(miner, db):
    miner.post("/f-api/v1/text-parser-words", headers=AUTH, json={
        "collectionName": "vocabulary", "vocabulary_original": "日本", "lang": "jp",
        "p_tag": "sentence_mining", "s_tag": "text-parser", "difficulty": "easy"})
    miner.post("/f-api/v1/store-vocabulary-data", headers=AUTH, json={
        "vocabulary_original": "本", "lang": "jp", "p_tag": "sentence_mining", "s_tag": "youtube",
        "difficulty": "easy"})
    assert cards(db) == {}


# -------------------------------------------------------- known-kanji plane

def test_known_kanji_reports_queued(db, client, monkeypatch):
    coll = db["flaskFlashcardDB"]["kanji"]
    coll.insert_many([
        {"userId": USER, "kanji": "日", "difficulty": "easy", "srs_stage": 6},
        {"userId": USER, "kanji": "本", "difficulty": "medium", "srs_stage": 2,
         "next_review_at": datetime(2026, 11, 23), "queued_at": datetime(2026, 11, 1)},
        {"userId": USER, "kanji": "語", "difficulty": "unknown", "queued_at": datetime(2026, 11, 20)},
        {"userId": USER, "kanji": "号", "difficulty": "unknown"},
    ])
    monkeypatch.setattr(kw, "flashcard_db", db["flaskFlashcardDB"])
    monkeypatch.setattr(kw, "mecab_words_collection", db["mecabWords"]["mecab_words"])
    app = Flask(__name__)
    app.register_blueprint(kw.known_words_bp)
    body = app.test_client().get("/f-api/v1/known-kanji", headers=AUTH).get_json()
    assert body["known"] == ["日"]
    assert body["learning"] == ["本"]  # once studied, a queued stamp no longer matters
    assert body["queued"] == ["語"]
    assert body["counts"]["queued"] == 1
    # studied flashcards on the 1-9 scale: stage 6 = master (7), stage 2 = apprentice (3);
    # new cards (queued or not) have no stage yet
    assert body["fcStages"] == {"日": 7, "本": 3}


# ------------------------------------------------------------ review order

NOW = datetime(2026, 11, 22, 12, 0, 0)


class Frozen(datetime):
    @classmethod
    def utcnow(cls):
        return NOW


class FakeResponse:
    def __init__(self, status_code, payload):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        return self._payload


def fake_e_api(url, timeout=None, **kwargs):
    from urllib.parse import parse_qs, urlsplit
    query = {k: v[0] for k, v in parse_qs(urlsplit(url).query).items()}
    rows = [{"kanji": k, "p_tag": p, "s_tag": s, "reading": "", "meanings": [k]}
            for k, p, s in ROWS if p == query.get("p_tag") and s == query.get("s_tag", s)]
    return FakeResponse(200, rows) if rows else FakeResponse(404, {"error": "not found"})


def test_review_queue_serves_queued_kanji_first(db, monkeypatch):
    class FakePyMongo:
        def __init__(self, app, uri=None):
            self.db = db["flaskFlashcardDB"]

    monkeypatch.setattr(fc, "PyMongo", FakePyMongo)
    monkeypatch.setattr(fc, "MongoClient", lambda *a, **k: db)
    monkeypatch.setattr(fc, "datetime", Frozen)
    monkeypatch.setattr(fc.requests, "get", fake_e_api)
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": token})

    kanji = db["flaskFlashcardDB"]["kanji"]
    kanji.insert_many([
        {"userId": USER, "kanji": "日", "p_tag": "JLPT_N5", "s_tag": "part_1", "difficulty": "unknown"},
        {"userId": USER, "kanji": "強", "p_tag": "JLPT_N4", "s_tag": "part_1", "difficulty": "unknown",
         "queued_at": NOW - timedelta(hours=1), "queued_word": "勉強"},
        {"userId": USER, "kanji": "語", "p_tag": "JLPT_N5", "s_tag": "part_1", "difficulty": "unknown",
         "queued_at": NOW - timedelta(days=2), "queued_word": "日本語"},
    ])
    db["sentenceMining"]["vocabulary"].insert_one({
        "userId": USER, "vocabulary_original": "日本語", "p_tag": "sentence_mining", "s_tag": "youtube",
        "difficulty": "unknown", "sentences": []})

    app = Flask(__name__)
    fc.FlashcardModule().register_routes(app)
    body = app.test_client().get("/f-api/v1/srs-review-queue?new=true&limit=10", headers=AUTH).get_json()
    heads = [i["card"].get("kanji") or i["card"].get("vocabulary_original") for i in body["cards"]]
    # queued kanji oldest first, then the mined word, then the N5 deck
    assert heads == ["語", "強", "日本語", "日"]
    first = body["cards"][0]["card"]
    assert first["queued_word"] == "日本語" and first["meanings"] == ["語"]

