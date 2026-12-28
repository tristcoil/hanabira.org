"""known-words?levels=1: each word's hardest JLPT level, for views that place
single words by level (the dashboard's Worlds). Opt-in, because it makes the
body noticeably larger, and Japanese only: a Korean or Chinese word must never
get a JLPT level.

Run: .venv/bin/python -m pytest tests/test_known_words_levels.py -q
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import mongomock  # noqa: E402
import pytest  # noqa: E402
from flask import Flask  # noqa: E402

import auth  # noqa: E402
import modules.known_words as kw  # noqa: E402

H = {"Authorization": "Bearer t"}


@pytest.fixture
def client(monkeypatch):
    mongo = mongomock.MongoClient()
    mecab = mongo["mecabWords"]["mecab_words"]
    monkeypatch.setattr(kw, "mecab_words_collection", mecab)
    monkeypatch.setattr(kw, "vocabulary_collection", mongo["sentenceMining"]["vocabulary"])
    monkeypatch.setattr(kw, "vocabulary_blob_collection", mongo["login_db"]["vocabulary"])
    monkeypatch.setattr(kw, "flashcard_db", mongo["flaskFlashcardDB"])
    monkeypatch.setattr(kw.jlpt_levels, "known_by_level", lambda known: {})
    # the real lookup omits words on no list, so the fake must too
    listed = {"学校": "N5", "政治": "N3"}
    monkeypatch.setattr(kw.jlpt_levels, "levels_for", lambda words: {w: listed[w] for w in words if w in listed})
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": "u1"})
    app = Flask(__name__)
    app.register_blueprint(kw.known_words_bp)
    for word in ("学校", "政治", "推し"):
        mecab.insert_one({"userId": "u1", "dictionary": word, "status": "known"})
    return app.test_client()


def test_off_by_default(client):
    body = client.get("/f-api/v1/known-words?lang=jp", headers=H).get_json()
    assert "wordLevels" not in body
    assert set(body["known"]) == {"学校", "政治", "推し"}


def test_levels_for_listed_words_only(client):
    body = client.get("/f-api/v1/known-words?lang=jp&levels=1", headers=H).get_json()
    assert body["wordLevels"] == {"学校": "N5", "政治": "N3"}


@pytest.mark.parametrize("lang", ["kr", "zh"])
def test_never_for_other_languages(client, lang):
    body = client.get(f"/f-api/v1/known-words?lang={lang}&levels=1", headers=H).get_json()
    assert "wordLevels" not in body
