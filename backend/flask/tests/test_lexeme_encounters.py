"""Lexeme encounters reads (Knowledge Everywhere P6): content ids on the
dossier rows, the reading-history summary, today's words, delete-own-rows,
the interview source and the Korean stem fold in harvest-candidates.

Run: .venv/bin/python -m pytest tests/test_lexeme_encounters.py -q  (from backend/flask)
"""
import sys
from datetime import datetime, timedelta
from pathlib import Path

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.learner_insights as li  # noqa: E402
import modules.lexeme_encounters as le  # noqa: E402

USER = "google-oauth2|test"
OTHER = "google-oauth2|other"
AUTH = {"Authorization": "Bearer fake.token.here"}


@pytest.fixture
def client(monkeypatch):
    coll = mongomock.MongoClient()["login_db"]["lexeme_encounters"]
    monkeypatch.setattr(le, "lexeme_encounters_collection", coll)
    # harvest's "already studied" check is covered elsewhere; nothing studied here
    monkeypatch.setattr(li, "studied_subset", lambda user, words, lang="jp", wide=None: set())
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": USER})
    app = Flask(__name__)
    app.register_blueprint(le.lexeme_encounters_bp)
    c = app.test_client()
    c.coll = coll
    return c


def row(word, count=1, lang="jp", source="video", content="yt:abcdefghijk", user=USER, last=None):
    return {
        "userId": user, "word": word, "lang": lang, "source": source,
        "contentId": content, "contentTitle": "Title " + content, "count": count,
        "lastAt": last or datetime.utcnow(),
    }


def test_dossier_rows_carry_their_content_id(client):
    client.coll.insert_many([row("勉強", 3), row("勉強", 1, source="reading", content="reading:momotaro")])
    rows = client.get("/f-api/v1/lexeme-encounters/勉強", headers=AUTH).get_json()["rows"]
    assert {r["contentId"] for r in rows} == {"yt:abcdefghijk", "reading:momotaro"}


def test_dossier_accepts_study_lang_spellings(client):
    client.coll.insert_one(row("勉強", 2, lang="jp"))
    rows = client.get("/f-api/v1/lexeme-encounters/勉強?lang=ja", headers=AUTH).get_json()["rows"]
    assert len(rows) == 1 and rows[0]["count"] == 2


def test_dossier_rows_match_the_profile_count(client):
    # The profile's "Met N×" folds both stored spellings; the places list
    # behind it must show the same rows (and never a foreign legacy row).
    client.coll.insert_many([
        row("勉強", 2, lang="jp"),
        row("勉強", 3, lang="ja", content="yt:bbbbbbbbbbb"),
        row("勉強", 1, lang="kr", content="yt:ccccccccccc"),
    ])
    rows = client.get("/f-api/v1/lexeme-encounters/勉強", headers=AUTH).get_json()["rows"]
    assert sorted(r["count"] for r in rows) == [2, 3]


def test_summary_counts_distinct_words_and_contents(client):
    client.coll.insert_many([
        row("勉強", content="a"), row("勉強", content="b"), row("経験", content="a"),
        row("공부", lang="kr", content="c"),
        row("秘密", user=OTHER, content="z"),
    ])
    body = client.get("/f-api/v1/lexeme-encounters/summary", headers=AUTH).get_json()
    assert (body["words"], body["contents"]) == (3, 3)
    ja = client.get("/f-api/v1/lexeme-encounters/summary?lang=ja", headers=AUTH).get_json()
    assert (ja["words"], ja["contents"]) == (2, 2)


def test_today_lists_words_met_since_the_utc_day_began(client):
    yesterday = datetime.utcnow() - timedelta(days=2)
    client.coll.insert_many([
        row("勉強", 5), row("経験", 2, source="reading", content="r"),
        row("距離", 9, last=yesterday),
        row("秘密", 4, user=OTHER),
    ])
    body = client.get("/f-api/v1/lexeme-encounters/today", headers=AUTH).get_json()
    assert body["words"] == ["勉強", "経験"] and body["count"] == 2
    assert body["sources"] == {"video": 1, "reading": 1}


def test_delete_removes_only_the_callers_rows(client):
    client.coll.insert_many([row("勉強"), row("공부", lang="kr"), row("秘密", user=OTHER)])
    res = client.delete("/f-api/v1/lexeme-encounters?lang=ja", headers=AUTH)
    assert res.get_json()["deleted"] == 1
    res = client.delete("/f-api/v1/lexeme-encounters", headers=AUTH)
    assert res.get_json()["deleted"] == 1
    assert [d["userId"] for d in client.coll.find()] == [OTHER]


def test_sources_and_lang_are_validated(client, monkeypatch):
    seen = []

    class Recorder:
        def bulk_write(self, ops, ordered=True):
            seen.extend(ops)

            class R:
                upserted_ids = {}
            return R()

    monkeypatch.setattr(le, "lexeme_encounters_collection", Recorder())
    body = {"contentId": "conversation:cafe", "contentTitle": "Cafe", "words": {"配列": 3}}
    assert client.post("/f-api/v1/lexeme-encounters/batch", headers=AUTH,
                       json={**body, "source": "conversation"}).status_code == 200
    assert seen
    for bad in ({"source": "nope"}, {"source": "interview"}, {"source": "video", "lang": "ko"}):
        assert client.post("/f-api/v1/lexeme-encounters/batch", headers=AUTH,
                           json={**body, **bad}).status_code == 400

