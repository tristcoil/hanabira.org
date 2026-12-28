"""One learner, one number (docs/KNOWLEDGE_EVERYWHERE_PLAN.md, PB2).

/known-words counts.known, the word inventory's known tile, the coverage
history's knownWords (Level, coverage %, growth) and the nightly knowledge
snapshot all count the same Japanese words - and none of them counts a
Korean or Chinese card or mined word left in a shared database.

Run: .venv/bin/python -m pytest tests/test_known_set_parity.py -q
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import mongomock  # noqa: E402
import pytest  # noqa: E402
from flask import Flask  # noqa: E402

import auth  # noqa: E402
import modules.coverage_history as ch  # noqa: E402
import modules.known_words as kw  # noqa: E402
import modules.login_streak as ls  # noqa: E402
import modules.word_inventory as wi  # noqa: E402

H = {"Authorization": "Bearer t"}
U = "u1"


@pytest.fixture
def env(monkeypatch):
    mongo = mongomock.MongoClient()
    shared = {
        "mecab_words_collection": mongo["mecabWords"]["mecab_words"],
        "vocabulary_collection": mongo["sentenceMining"]["vocabulary"],
        "vocabulary_blob_collection": mongo["login_db"]["vocabulary"],
        "flashcard_db": mongo["flaskFlashcardDB"],
    }
    for mod in (kw, wi):
        for name, handle in shared.items():
            monkeypatch.setattr(mod, name, handle)
    monkeypatch.setattr(ch, "client", mongo)
    monkeypatch.setattr(ch, "mecab_words_collection", shared["mecab_words_collection"])
    monkeypatch.setattr(ch, "flashcard_db", shared["flashcard_db"])
    monkeypatch.setattr(ch, "vocabulary_blob_collection", shared["vocabulary_blob_collection"])
    monkeypatch.setattr(ls, "MongoClient", lambda *a, **k: mongo)
    for mod in (kw.jlpt_levels, wi.jlpt_levels, ls.jlpt_levels):
        monkeypatch.setattr(mod, "known_by_level", lambda known: {})
        monkeypatch.setattr(mod, "levels_for", lambda words: {})
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": U})

    mongo["mecabWords"]["mecab_words"].insert_many([
        {"userId": U, "dictionary": "学校", "status": "known"},
        {"userId": U, "dictionary": "場合", "status": "known", "source": "anki_import"},
        {"userId": U, "dictionary": "机", "status": "seen"},
        {"userId": U, "dictionary": "車", "status": "unknown"},
    ])
    mongo["flaskFlashcardDB"]["words"].insert_many([
        {"userId": U, "vocabulary_original": "車", "srs_stage": 6, "p_tag": "JLPT_N5"},
        {"userId": U, "vocabulary_original": "雨", "srs_stage": 8, "p_tag": "JLPT_N5"},
        {"userId": U, "vocabulary_original": "犬", "difficulty": "unknown", "p_tag": "JLPT_N5"},
        {"userId": U, "vocabulary_original": "생활", "srs_stage": 8, "p_tag": "KOREAN_1"},
        {"userId": U, "vocabulary_original": "学生", "srs_stage": 8, "p_tag": "HSK_1", "lang": "zh"},
    ])
    mongo["sentenceMining"]["vocabulary"].insert_many([
        {"userId": U, "p_tag": "sentence_mining", "vocabulary_original": "天気", "srs_stage": 5},
        {"userId": U, "p_tag": "sentence_mining", "vocabulary_original": "银行", "lang": "zh", "srs_stage": 8},
        {"userId": U, "p_tag": "sentence_mining", "vocabulary_original": "바다", "srs_stage": 8},
    ])
    mongo["login_db"]["vocabulary"].insert_many([
        {"userId": U, "vocabularyData": {"花": {"isKnown": True}, "空": {"flipCount": 3}}},
        {"userId": U, "lang": "ko", "vocabularyData": {"사과": {"isKnown": True}}},
    ])

    app = Flask(__name__)
    app.register_blueprint(kw.known_words_bp)
    app.register_blueprint(wi.word_inventory_bp)
    return app.test_client(), mongo


JA_KNOWN = {"学校", "場合", "車", "雨", "天気", "花"}


def test_every_mirror_counts_the_same_words(env):
    c, mongo = env
    body = c.get("/f-api/v1/known-words?lang=jp", headers=H).get_json()
    assert set(body["known"]) == JA_KNOWN

    inventory = c.get("/f-api/v1/word-inventory?lang=jp", headers=H).get_json()

    corpus = {"counts": {w: 1 for w in JA_KNOWN | {"山"}}, "totalTokens": len(JA_KNOWN) + 1}
    _pct, coverage_known, proven = ch.compute_coverage_pct(U, corpus)

    streak = ls.LoginStreak()
    streak._write_knowledge_snapshot_if_missing(U, "2026-12-01")
    snapshot = mongo["login_db"]["knowledge_snapshots"].find_one({"userId": U})

    assert body["counts"]["known"] == inventory["stats"]["known"] == coverage_known == snapshot["known"] == 6
    assert snapshot["learning"] == body["counts"]["learning"]
    assert snapshot["def"] == "v2"
    # 場合 was only ever bulk-imported: known, but not proven for the Level
    assert proven == 5
    assert snapshot["mastered"] == 1  # 雨


def test_snapshot_history(env):
    c, mongo = env
    streak = ls.LoginStreak()
    streak._write_knowledge_snapshot_if_missing(U, ls.datetime.utcnow().strftime("%Y-%m-%d"))
    app = Flask(__name__)
    streak.register_routes(app)
    client = app.test_client()
    jp = client.get("/f-api/v1/knowledge-snapshots?days=5", headers=H).get_json()["snapshots"]
    assert jp[0]["known"] == 6 and jp[0]["def"] == "v2"
