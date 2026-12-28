"""GET /f-api/v1/achievements - achievement unlock dates.

Run: .venv/bin/python -m pytest tests/test_achievement_dates.py -q  (from backend/flask)

A newly unlocked achievement records the day it unlocked; later calls keep
that day; achievements unlocked before dates were recorded report none.
"""
import sys
from datetime import datetime
from pathlib import Path

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.login_streak as ls  # noqa: E402

USER = "google-oauth2|test"
AUTH = {"Authorization": "Bearer fake.token.here"}


@pytest.fixture
def client(monkeypatch):
    shared = mongomock.MongoClient()
    monkeypatch.setattr(ls, "MongoClient", lambda *a, **k: shared)
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": USER})
    module = ls.LoginStreak()
    app = Flask(__name__)
    module.register_routes(app)
    c = app.test_client()
    c.db = shared["login_db"]
    return c


def by_id(res):
    return {a["id"]: a for a in res.get_json()["achievements"]}


def test_a_new_unlock_records_today_and_keeps_it(client):
    client.db["streak_repairs"].insert_one({"userId": USER})
    first = client.get("/f-api/v1/achievements", headers=AUTH)
    assert first.status_code == 200
    today = datetime.utcnow().strftime("%Y-%m-%d")
    assert "comeback_king" in first.get_json()["newUnlocked"]
    assert by_id(first)["comeback_king"]["unlockedAt"] == today
    # the stored date survives later calls (it is not "now" every time)
    client.db["achievements"].update_one({"userId": USER}, {"$set": {"unlockedAt.comeback_king": "2026-01-02"}})
    again = by_id(client.get("/f-api/v1/achievements", headers=AUTH))
    assert again["comeback_king"]["unlockedAt"] == "2026-01-02"


def test_locked_and_legacy_unlocks_have_no_date(client):
    client.db["achievements"].insert_one({"userId": USER, "unlocked": ["first_reading"]})
    got = by_id(client.get("/f-api/v1/achievements", headers=AUTH))
    assert got["first_reading"]["unlocked"] is True and got["first_reading"]["unlockedAt"] is None
    assert got["weekend_warrior"]["unlocked"] is False and got["weekend_warrior"]["unlockedAt"] is None
