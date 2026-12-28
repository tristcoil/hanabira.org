"""Evidence ingest (docs/KNOWLEDGE_EVERYWHERE_PLAN.md, P5): every activity
event carries lang, subject and source.

- Japanese fills the top-level per-word maps; Korean and Chinese events
  (lang, or an old client's HSK_* / KOREAN_* deck tag) are dropped.
- subject "kanji" writes kanjiWords.<c> instead of the word maps.
- game:* and lesson answers fill the per-word maps but never the quiz /
  production leaderboard counters (owner decisions 3/4).
- grammar_quiz events aggregate into grammarQuiz.<title>.
- a wrong quiz answer is not familiarity evidence (wordsInteracted).

Run: .venv/bin/python -m pytest tests/test_vocabulary_activity.py -q
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import mongomock  # noqa: E402
import pytest  # noqa: E402
from flask import Flask  # noqa: E402

import auth  # noqa: E402
import modules.vocabulary_activity as va  # noqa: E402

TS = "2026-12-01T10:00:00Z"


@pytest.fixture
def post(monkeypatch):
    coll = mongomock.MongoClient()["login_db"]["vocabulary_activity"]
    monkeypatch.setattr(va, "vocabulary_activity_collection", coll)
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": "u1"})
    app = Flask(__name__)
    app.register_blueprint(va.vocabulary_activity_bp)
    client = app.test_client()

    def send(*events):
        res = client.post(
            "/f-api/v1/vocabulary-activity/log",
            json={"activities": [{"timestamp": TS, "jlptLevel": "", **e} for e in events]},
            headers={"Authorization": "Bearer t"},
        )
        assert res.status_code == 200
        return coll.find_one({"userId": "u1", "date": "2026-12-01"})

    return send


def test_chinese_and_korean_events_are_dropped(post):
    doc = post(
        {"type": "quiz_correct", "word": "学生", "lang": "zh"},
        {"type": "card_flip", "word": "학교", "lang": "ko"},
        {"type": "quiz_correct", "word": "学生"},
        {"type": "lookup", "word": "银行", "jlptLevel": "HSK_1"},
        {"type": "marked_known", "word": "사과", "jlptLevel": "KOREAN_1"},
    )
    assert doc["wordsInteracted"] == ["学生"]
    assert doc["quizWords"] == {"学生": {"correct": 1}}
    assert "lookupWords" not in doc and "zh" not in doc and "ko" not in doc
    assert doc["quizCorrect"] == 1
    assert "totalFlips" not in doc or doc["totalFlips"] == 0
    assert not doc.get("knownWords")


def test_kanji_drills_write_the_kanji_plane(post):
    doc = post(
        {"type": "quiz_correct", "word": "日", "subject": "kanji", "mode": "production"},
        {"type": "quiz_wrong", "word": "日", "subject": "kanji"},
        {"type": "card_flip", "word": "月", "subject": "kanji"},
        {"type": "quiz_correct", "word": "日本", "lang": "ja"},
    )
    assert doc["kanjiWords"] == {
        "日": {"correct": 1, "wrong": 1, "production": 1},
        "月": {"flips": 1},
    }
    assert doc["quizWords"] == {"日本": {"correct": 1}}
    assert doc["wordsInteracted"] == ["日本"]
    assert doc["quizCorrect"] == 2 and doc["quizWrong"] == 1


def test_games_and_lessons_stay_off_the_leaderboard_counters(post):
    doc = post(
        {"type": "quiz_correct", "word": "猫", "source": "game:kotodama", "mode": "production"},
        {"type": "quiz_wrong", "word": "犬", "source": "lesson"},
        {"type": "quiz_correct", "word": "鳥"},
    )
    assert doc["quizCorrect"] == 1 and "quizWrong" not in doc
    assert "productionCorrect" not in doc
    assert doc["quizWords"] == {"猫": {"correct": 1}, "犬": {"wrong": 1}, "鳥": {"correct": 1}}
    assert doc["productionWords"] == {"猫": {"correct": 1}}


def test_wrong_answers_are_not_familiarity_evidence(post):
    doc = post({"type": "quiz_wrong", "word": "机"})
    assert doc["wordsInteracted"] == []
    assert doc["quizWords"] == {"机": {"wrong": 1}}


def test_grammar_practice(post):
    doc = post(
        {"type": "grammar_quiz", "word": "～たら", "correct": True},
        {"type": "grammar_quiz", "word": "～たら", "correct": False},
        {"type": "grammar_quiz", "word": "Vる.こと", "correct": True},
        {"type": "grammar_quiz", "word": "-(으)면", "correct": True, "lang": "ko"},
    )
    assert doc["grammarQuiz"] == {
        "～たら": {"correct": 1, "wrong": 1},
        va.grammar_quiz_key("Vる.こと"): {"correct": 1},
    }
    assert "ko" not in doc
    assert "quizCorrect" not in doc  # grammar practice is not a word quiz


def test_unsafe_keys_never_break_the_batch(post):
    doc = post(
        {"type": "quiz_correct", "word": "$where"},
        {"type": "quiz_correct", "word": "a.b", "subject": "kanji"},
        {"type": "quiz_correct", "word": "水"},
    )
    assert doc["quizWords"] == {"水": {"correct": 1}}
    assert "kanjiWords" not in doc


def test_grammar_quiz_key():
    assert va.grammar_quiz_key("～ば～ほど") == "～ば～ほど"
    assert "." not in va.grammar_quiz_key("a.b") and not va.grammar_quiz_key("$x").startswith("$")
    assert va.grammar_quiz_key("   ") is None and va.grammar_quiz_key(None) is None


def test_practice_stays_off_the_leaderboard():
    from modules.vocabulary_activity import counts_for_leaderboard
    assert not counts_for_leaderboard({'source': 'lesson'})
    assert not counts_for_leaderboard({'source': 'game:kotodama'})
    assert counts_for_leaderboard({'source': 'vocab-quiz'})
    assert counts_for_leaderboard({})
