"""The same word gets the same tier from /known-words, /lexeme-status and
/word-inventory (docs/KNOWLEDGE_EVERYWHERE_PLAN.md, PB1 -
one knowledge_tier rule).

One fixture user carries every kind of evidence, including the shapes that used to split the endpoints: a fresh clone, a
mature mined card, a declared "seen", a declared
"unknown" over a mature card, quick-vocab isKnown, and Korean/Chinese cards
left in a shared database that must stay out of Japanese.

Run: .venv/bin/python -m pytest tests/test_knowledge_consistency.py -q
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import mongomock  # noqa: E402
import pytest  # noqa: E402
from flask import Flask  # noqa: E402

import auth  # noqa: E402
import modules.known_words as kw  # noqa: E402
import modules.word_inventory as wi  # noqa: E402

H = {"Authorization": "Bearer t"}
U = "u1"


@pytest.fixture
def client(monkeypatch):
    mongo = mongomock.MongoClient()
    handles = {
        "mecab_words_collection": mongo["mecabWords"]["mecab_words"],
        "vocabulary_collection": mongo["sentenceMining"]["vocabulary"],
        "flashcard_db": mongo["flaskFlashcardDB"],
    }
    for name, handle in handles.items():
        monkeypatch.setattr(kw, name, handle)
        monkeypatch.setattr(wi, name, handle)
    monkeypatch.setattr(kw, "vocabulary_blob_collection", mongo["login_db"]["vocabulary"])
    monkeypatch.setattr(wi, "vocabulary_blob_collection", mongo["login_db"]["vocabulary"])
    monkeypatch.setattr(kw, "vocabulary_activity_collection", mongo["login_db"]["vocabulary_activity"])
    monkeypatch.setattr(kw, "lexeme_encounters_collection", mongo["login_db"]["lexeme_encounters"])
    for mod in (kw.jlpt_levels, wi.jlpt_levels):
        monkeypatch.setattr(mod, "known_by_level", lambda known: {})
        monkeypatch.setattr(mod, "levels_for", lambda words: {})
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": U})

    mongo["mecabWords"]["mecab_words"].insert_many([
        {"userId": U, "dictionary": "学校", "status": "known"},
        {"userId": U, "dictionary": "机", "status": "seen"},
        {"userId": U, "dictionary": "車", "status": "unknown"},
        {"userId": U, "dictionary": "水", "status": "unknown"},
    ])
    mongo["koreanWords"]["korean_vocab_status"].insert_many([
        {"userId": U, "word": "김치", "baseForm": "김치", "status": "known"},
        {"userId": U, "word": "학교", "baseForm": "학교", "status": "seen"},
    ])
    mongo["chineseWords"]["chinese_vocab_status"].insert_one({"userId": U, "word": "学习", "status": "known"})
    mongo["flaskFlashcardDB"]["words"].insert_many([
        {"userId": U, "vocabulary_original": "猫", "difficulty": "unknown", "p_tag": "JLPT_N5"},
        {"userId": U, "vocabulary_original": "車", "srs_stage": 7, "p_tag": "JLPT_N5"},
        {"userId": U, "vocabulary_original": "雨", "srs_stage": 2, "p_tag": "JLPT_N5"},
        {"userId": U, "vocabulary_original": "無くす_", "srs_stage": 5, "p_tag": "essential_600_verbs"},
        {"userId": U, "vocabulary_original": "생활", "srs_stage": 6, "p_tag": "KOREAN_1"},
        {"userId": U, "vocabulary_original": "学生", "srs_stage": 6, "p_tag": "HSK_1", "lang": "zh"},
        {"userId": U, "vocabulary_original": "生活", "srs_stage": 3, "lang": "zh", "p_tag": "HSK_2"},
    ])
    mongo["sentenceMining"]["vocabulary"].insert_many([
        {"userId": U, "p_tag": "sentence_mining", "vocabulary_original": "天気", "lang": "jp", "srs_stage": 8},
        {"userId": U, "p_tag": "sentence_mining", "vocabulary_original": "窓"},
        {"userId": U, "p_tag": "sentence_mining", "vocabulary_original": "바다", "lang": "ko"},
        {"userId": U, "p_tag": "sentence_mining", "vocabulary_original": "银行", "lang": "zh", "srs_stage": 5},
        {"userId": U, "p_tag": "sentence_mining", "vocabulary_original": "xxx", "lang": "jp"},
    ])
    mongo["login_db"]["vocabulary"].insert_many([
        {"userId": U, "vocabularyData": {"水": {"isKnown": True}, "花": {"isKnown": True}}},
        {"userId": U, "lang": "ko", "vocabularyData": {"사과": {"isKnown": True}}},
        {"userId": U, "lang": "zh", "vocabularyData": {"中文": {"isKnown": True}}},
    ])

    app = Flask(__name__)
    app.register_blueprint(kw.known_words_bp)
    app.register_blueprint(wi.word_inventory_bp)
    return app.test_client()


EXPECTED = {
    "jp": {
        "known": {"学校", "車", "無くす", "天気", "花"},
        "learning": {"机", "雨", "窓"},
    },
}


@pytest.mark.parametrize("lang", ["jp"])
def test_three_endpoints_agree(client, lang):
    body = client.get(f"/f-api/v1/known-words?lang={lang}", headers=H).get_json()
    assert set(body["known"]) == EXPECTED[lang]["known"]
    assert set(body["learning"]) == EXPECTED[lang]["learning"]

    inv = client.get(f"/f-api/v1/word-inventory?lang={lang}&pageSize=200", headers=H).get_json()
    inv_status = {r["word"]: r["status"] for r in inv["rows"]}
    assert inv["stats"]["known"] == body["counts"]["known"]
    assert inv["stats"]["learning"] == body["counts"]["learning"]

    words = sorted(set(inv_status) | set(body["known"]) | set(body["learning"]))
    st = client.post("/f-api/v1/lexeme-status", json={"words": words, "lang": lang}, headers=H).get_json()["states"]
    for w in words:
        s = st[w]["s"]
        bucket = "known" if s >= 4 else "learning" if s == 3 else None
        assert (w in body["known"]) == (bucket == "known"), w
        assert (w in body["learning"]) == (bucket == "learning"), w
        if bucket:
            assert inv_status.get(w) == bucket, w


def test_no_cross_language_leak(client):
    jp = client.get("/f-api/v1/known-words?lang=jp", headers=H).get_json()
    every = set(jp["known"]) | set(jp["learning"])
    assert not every & {"생활", "学生", "生活", "银行", "学习", "中文", "xxx"}


def test_inventory_rows_carry_due_and_leech(client):
    inv = client.get("/f-api/v1/word-inventory?lang=jp&pageSize=200", headers=H).get_json()
    row = next(r for r in inv["rows"] if r["word"] == "雨")
    assert row["due"] is False and row["leech"] is False
