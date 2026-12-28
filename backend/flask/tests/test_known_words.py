"""Knowledge truth backend (docs/KNOWLEDGE_EVERYWHERE_PLAN.md, PB1).

Pins the rules /known-words, /lexeme-status, /lexeme-profile, /weak-words
and /known-kanji share: every deck read is scoped to its study language, the
mining deck's SRS counts, foreign cards left in a shared database never
count, and one tier rule (knowledge_tier) decides the state.

Run: .venv/bin/python -m pytest tests/test_known_words.py -q
"""
import sys
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import mongomock  # noqa: E402
import pytest  # noqa: E402
from flask import Flask  # noqa: E402

import auth  # noqa: E402
import modules.known_words as kw  # noqa: E402

H = {"Authorization": "Bearer t"}
U = "u1"


@pytest.fixture
def env(monkeypatch):
    mongo = mongomock.MongoClient()
    monkeypatch.setattr(kw, "mecab_words_collection", mongo["mecabWords"]["mecab_words"])
    monkeypatch.setattr(kw, "vocabulary_collection", mongo["sentenceMining"]["vocabulary"])
    monkeypatch.setattr(kw, "vocabulary_blob_collection", mongo["login_db"]["vocabulary"])
    monkeypatch.setattr(kw, "vocabulary_activity_collection", mongo["login_db"]["vocabulary_activity"])
    monkeypatch.setattr(kw, "lexeme_encounters_collection", mongo["login_db"]["lexeme_encounters"])
    monkeypatch.setattr(kw, "flashcard_db", mongo["flaskFlashcardDB"])
    monkeypatch.setattr(kw.jlpt_levels, "known_by_level", lambda known: {})
    monkeypatch.setattr(kw.jlpt_levels, "level_of", lambda word: None)
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": U})
    app = Flask(__name__)
    app.register_blueprint(kw.known_words_bp)
    return app.test_client(), mongo, None


def known(c, lang="jp"):
    return c.get(f"/f-api/v1/known-words?lang={lang}", headers=H).get_json()


def states(c, words, lang="jp"):
    body = c.post("/f-api/v1/lexeme-status", json={"words": words, "lang": lang}, headers=H).get_json()
    return body["states"]


def card(word, stage, p_tag, **kw_):
    return {"userId": U, "vocabulary_original": word, "srs_stage": stage, "p_tag": p_tag, **kw_}


def mined(word, **kw_):
    return {"userId": U, "p_tag": "sentence_mining", "vocabulary_original": word, **kw_}


class TestLanguageScope:
    def test_korean_and_chinese_cards_never_count_as_japanese(self, env):
        c, mongo, _ = env
        before = known(c)["counts"]
        mongo["flaskFlashcardDB"]["words"].insert_many([
            card("먹다", 6, "KOREAN_1"),
            card("学生", 6, "HSK_1"),
        ])
        assert known(c)["counts"] == before
        assert states(c, ["学生"])["学生"]["s"] == 0

    def test_other_languages_are_rejected(self, env):
        c, _, _ = env
        for lang in ("kr", "ko", "zh"):
            res = c.get(f"/f-api/v1/known-words?lang={lang}", headers=H)
            assert res.status_code == 400
            res = c.post("/f-api/v1/lexeme-status", json={"words": ["학교"], "lang": lang}, headers=H)
            assert res.status_code == 400

    def test_legacy_lang_less_mined_card_is_japanese(self, env):
        c, mongo, _ = env
        mongo["sentenceMining"]["vocabulary"].insert_many([
            mined("勉強"),                 # predates the lang tag
            mined("공부", lang="ko"),
            mined("学习", lang="zh"),
        ])
        assert known(c)["learning"] == ["勉強"]

    def test_sentence_cards_and_placeholders_are_not_words(self, env):
        c, mongo, _ = env
        mongo["sentenceMining"]["vocabulary"].insert_many([
            mined("xxx", lang="jp"),
            mined("今日は雨が降っている", lang="jp", card_kind="sentence"),
            mined("雨", lang="jp", card_kind="word"),
        ])
        assert known(c)["learning"] == ["雨"]


class TestMiningSrs:
    def test_mature_mined_card_is_known_everywhere(self, env):
        c, mongo, _ = env
        mongo["sentenceMining"]["vocabulary"].insert_one(mined("天気", lang="jp", srs_stage=8))
        assert "天気" in known(c)["known"]
        assert states(c, ["天気"])["天気"]["s"] == 5
        profile = c.get("/f-api/v1/lexeme-profile/天気", headers=H).get_json()
        assert profile["state"] == 5 and profile["evidence"]["srs"]["deck"] == "Mining"

    def test_mined_leech_is_flagged_and_weak(self, env):
        c, mongo, _ = env
        mongo["sentenceMining"]["vocabulary"].insert_one(
            mined("難しい", lang="jp", srs_stage=3, lapse_count=6)
        )
        assert states(c, ["難しい"])["難しい"]["leech"] is True
        weak = c.get("/f-api/v1/weak-words", headers=H).get_json()["words"]
        assert weak[0] == {"word": "難しい", "reason": "leech", "score": 6}

    def test_mined_without_srs_is_learning(self, env):
        c, mongo, _ = env
        mongo["sentenceMining"]["vocabulary"].insert_one(mined("窓", lang="jp"))
        assert states(c, ["窓"])["窓"]["s"] == 3


class TestTierRule:
    def test_declared_seen_is_learning(self, env):
        c, mongo, _ = env
        mongo["mecabWords"]["mecab_words"].insert_one({"userId": U, "dictionary": "机", "status": "seen"})
        assert states(c, ["机"])["机"]["s"] == 3
        assert known(c)["learning"] == ["机"]

    def test_declared_unknown(self, env):
        """Owner decision 9: a mature card beats it; the blob does not."""
        c, mongo, _ = env
        mongo["mecabWords"]["mecab_words"].insert_many([
            {"userId": U, "dictionary": w, "status": "unknown"} for w in ("本", "車", "水")
        ])
        mongo["flaskFlashcardDB"]["words"].insert_one(card("車", 7, "JLPT_N5"))
        mongo["login_db"]["vocabulary"].insert_one({"userId": U, "vocabularyData": {"水": {"isKnown": True}}})
        body = known(c)
        assert body["known"] == ["車"]
        assert body["flagged"] == sorted(["本", "車", "水"])
        st = states(c, ["本", "車", "水"])
        assert (st["本"]["s"], st["車"]["s"], st["水"]["s"]) == (0, 4, 0)

    def test_encounters_alone_read_familiar_on_word_surfaces_only(self, env):
        c, mongo, _ = env
        mongo["login_db"]["lexeme_encounters"].insert_many([
            {"userId": U, "word": "空", "lang": "jp", "count": 5, "contentId": "yt:a"},
            {"userId": U, "word": "空", "lang": "jp", "count": 4, "contentId": "yt:b"},
        ])
        assert states(c, ["空"])["空"]["s"] == 2
        assert "空" not in known(c)["seen"]

    def test_tier_function(self):
        t = kw.knowledge_tier
        assert t() == 0
        assert t(srs_state=1) == 1
        assert t(srs_state=1, mined=True) == 3
        assert t(declared="known", srs_state=5) == 5
        assert t(declared="unknown", mined=True) == 3
        assert t(declared="unknown", encounters=20, flip_count=50) == 0
        assert t(flip_count=12) == 2 and t(flip_count=2) == 1
        assert t(encounters=8) == 2 and t(srs_state=1, encounters=8) == 1


class TestForeignLegacyData:
    def test_weak_words_skip_hangul_keys(self, env):
        c, mongo, _ = env
        bad = {"correct": 0, "wrong": 3}
        mongo["login_db"]["vocabulary_activity"].insert_many([
            {"userId": U, "date": "2026-11-01", "quizWords": {"학교": bad, "学校": bad}},
            {"userId": U, "date": "2026-11-02", "ko": {"quizWords": {"바다": bad}}},
        ])
        jp = {r["word"] for r in c.get("/f-api/v1/weak-words", headers=H).get_json()["words"]}
        assert jp == {"学校"}


class TestProfileEvidence:
    def test_quiz_and_lookups(self, env):
        c, mongo, _ = env
        mongo["login_db"]["vocabulary_activity"].insert_many([
            {"userId": U, "date": "2026-11-01", "quizWords": {"駅": {"correct": 2, "wrong": 1}},
             "lookupWords": {"駅": 3}},
            {"userId": U, "date": "2026-11-02", "quizWords": {"駅": {"correct": 1}}, "lookupWords": {"駅": 1}},
        ])
        ev = c.get("/f-api/v1/lexeme-profile/駅", headers=H).get_json()["evidence"]
        assert ev["quiz"] == {"correct": 3, "wrong": 1} and ev["lookups"] == 4
        assert ev["production"] is None


class TestKnownKanji:
    def test_due_leech_and_weak(self, env):
        c, mongo, _ = env
        past = datetime.utcnow() - timedelta(days=1)
        mongo["flaskFlashcardDB"]["kanji"].insert_many([
            {"userId": U, "kanji": "日", "srs_stage": 6, "next_review_at": past},
            {"userId": U, "kanji": "月", "srs_stage": 3, "lapse_count": 5},
        ])
        mongo["login_db"]["vocabulary_activity"].insert_one(
            {"userId": U, "date": "2026-11-01", "kanjiWords": {"火": {"correct": 1, "wrong": 3}}}
        )
        body = c.get("/f-api/v1/known-kanji", headers=H).get_json()
        assert body["due"] == ["日"] and body["leech"] == ["月"] and body["weak"] == ["火"]
        assert kw.known_kanji_planes(U) == {"known": {"日"}, "learning": {"月"}, "queued": set()}
