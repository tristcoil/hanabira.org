"""GET /f-api/v1/my-confusions - the personal Mix-ups feed.

Run: .venv/bin/python -m pytest tests/test_my_confusions.py -q  (from backend/flask)

confusionPairs are per-day "answer→picked" counters written by
vocabulary-activity/log; this endpoint sums them over a window. The
contract that matters to the frontend: repeats only (one slip is noise),
per-user, windowed, most frequent first.
"""
import sys
from datetime import datetime, timedelta
from pathlib import Path

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.vocabulary_activity as va  # noqa: E402

USER = "google-oauth2|test"
AUTH = {"Authorization": "Bearer fake.token.here"}


def day(offset):
    return (datetime.utcnow() - timedelta(days=offset)).strftime('%Y-%m-%d')


@pytest.fixture
def client(monkeypatch):
    db = mongomock.MongoClient()["test"]
    monkeypatch.setattr(va, "vocabulary_activity_collection", db["vocabulary_activity"])
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": USER})
    app = Flask(__name__)
    app.register_blueprint(va.vocabulary_activity_bp)
    app.test_db = db
    return app.test_client()


def seed(client, user, date, pairs):
    client.application.test_db["vocabulary_activity"].insert_one(
        {"userId": user, "date": date, "totalFlips": 0, "confusionPairs": pairs})


def test_sums_across_days_and_drops_single_slips(client):
    seed(client, USER, day(1), {"未→末": 1, "待→持": 1})
    seed(client, USER, day(3), {"未→末": 2})
    res = client.get("/f-api/v1/my-confusions", headers=AUTH)
    assert res.status_code == 200
    pairs = res.get_json()["pairs"]
    assert pairs == [{"word": "未", "picked": "末", "count": 3, "lastDate": day(1)}]


def test_min_parameter_keeps_single_slips(client):
    seed(client, USER, day(1), {"待→持": 1})
    pairs = client.get("/f-api/v1/my-confusions?min=1", headers=AUTH).get_json()["pairs"]
    assert [(p["word"], p["picked"]) for p in pairs] == [("待", "持")]


def test_window_and_other_users_are_excluded(client):
    seed(client, USER, day(400), {"問→間": 9})
    seed(client, "someone-else", day(1), {"問→聞": 9})
    seed(client, USER, day(2), {"人→入": 2})
    pairs = client.get("/f-api/v1/my-confusions", headers=AUTH).get_json()["pairs"]
    assert [(p["word"], p["picked"]) for p in pairs] == [("人", "入")]


def test_most_frequent_first_then_most_recent(client):
    seed(client, USER, day(10), {"土→士": 2, "午→牛": 5})
    seed(client, USER, day(1), {"日→目": 2})
    pairs = client.get("/f-api/v1/my-confusions", headers=AUTH).get_json()["pairs"]
    assert [p["word"] for p in pairs] == ["午", "日", "土"]


def test_ignores_malformed_counters(client):
    seed(client, USER, day(1), {"未→末": "x", "no-arrow": 4, "→末": 3, "未→未": 3, "大→太": 2})
    pairs = client.get("/f-api/v1/my-confusions", headers=AUTH).get_json()["pairs"]
    assert [(p["word"], p["picked"]) for p in pairs] == [("大", "太")]


def test_bad_params_are_rejected(client):
    assert client.get("/f-api/v1/my-confusions?days=abc", headers=AUTH).status_code == 400
