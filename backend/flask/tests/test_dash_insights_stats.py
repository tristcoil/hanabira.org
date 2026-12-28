"""Insights widgets on /user-dashboard: recent-activity.

Run: .venv/bin/python -m pytest tests/test_dash_insights_stats.py -q  (from backend/flask)

recent-activity merges four sources that store time four ways (a bare UTC
day, a naive datetime, a tz-aware ObjectId generation_time). Sorting naive
against aware raised TypeError, the except swallowed it and the card told
every learner who had ever set a word status "No activity yet". Each source
is now read on its own: one that fails, or holds a malformed row, drops out
alone, and only all four failing is an error (503).
"""
import logging
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import mongomock
import pytest
from bson import ObjectId
from flask import Flask
from pymongo.errors import ServerSelectionTimeoutError

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.dashboard_analytics as da  # noqa: E402

USER = "google-oauth2|learner"
AUTH = {"Authorization": "Bearer fake.token.here"}
UTC = timezone.utc


class _Down:
    """A database whose every collection is unreachable."""

    def __getattr__(self, name):
        raise ServerSelectionTimeoutError("localhost:27017: connection refused")

    def __getitem__(self, name):
        raise ServerSelectionTimeoutError("localhost:27017: connection refused")


@pytest.fixture
def client(monkeypatch):
    mc = mongomock.MongoClient()
    for attr in ("login_db", "flashcard_db", "sentence_mining_db", "mecab_db", "library_db"):
        monkeypatch.setattr(da, attr, mc[attr])
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": USER})

    app = Flask(__name__)
    app.register_blueprint(da.dashboard_analytics_bp)
    return app.test_client()


def today(offset=0):
    return (datetime.now(UTC) - timedelta(days=offset)).strftime("%Y-%m-%d")


# ---------------------------------------------------------------------------
# recent-activity
# ---------------------------------------------------------------------------

class TestRecentActivity:
    def _seed_every_source(self):
        da.login_db.logins.insert_many([
            {"userId": USER, "date": "2026-10-20", "count": 1},
            {"userId": USER, "date": "2026-10-22", "count": 3},
        ])
        da.login_db.vocabulary_activity.insert_one({
            "userId": USER, "date": "2026-10-21", "totalFlips": 12,
            "newKnownWords": 0, "wordsInteracted": ["猫", "犬"],
        })
        # Word statuses carry no timestamp of their own - only the ObjectId's
        # generation_time, which is tz-aware.
        da.mecab_db.mecab_words.insert_one({
            "_id": ObjectId.from_datetime(datetime(2026, 10, 22, 9, 30, tzinfo=UTC)),
            "userId": USER, "original": "勉強", "status": "known",
        })
        # Subtitle downloads store naive UTC datetimes.
        da.library_db.subtitle_downloads.insert_one({
            "userId": USER, "videoId": "abc", "title": "NHK Easy",
            "timestamp": datetime(2026, 10, 22, 7, 15, 30, 123456), "cached": False,
        })

    def test_mixed_sources_sort_into_one_timeline(self, client):
        self._seed_every_source()

        res = client.get("/f-api/v1/recent-activity", headers=AUTH)

        assert res.status_code == 200
        got = [(a["type"], a["timestamp"]) for a in res.get_json()["activities"]]
        assert got == [
            ("mined_word", "2026-10-22T09:30:00+00:00"),
            ("subtitle_download", "2026-10-22T07:15:30+00:00"),
            ("login", "2026-10-22T00:00:00+00:00"),
            ("card_flip", "2026-10-21T00:00:00+00:00"),
            ("login", "2026-10-20T00:00:00+00:00"),
        ]

    def test_every_timestamp_carries_an_offset(self, client):
        """A naive ISO string is local time to the browser's Date parser."""
        self._seed_every_source()
        for a in client.get("/f-api/v1/recent-activity", headers=AUTH).get_json()["activities"]:
            assert datetime.fromisoformat(a["timestamp"]).utcoffset() == timedelta(0)

    def test_limit_keeps_the_newest(self, client):
        self._seed_every_source()
        res = client.get("/f-api/v1/recent-activity?limit=2", headers=AUTH)
        assert [a["type"] for a in res.get_json()["activities"]] == ["mined_word", "subtitle_download"]

    def test_undated_rows_sort_last_with_an_empty_timestamp(self, client):
        da.login_db.logins.insert_many([
            {"userId": USER, "count": 1},  # no date at all
            {"userId": USER, "date": "2026-10-22", "count": 1},
        ])
        da.mecab_db.mecab_words.insert_one({
            "_id": ObjectId.from_datetime(datetime(2026, 10, 21, 8, 0, tzinfo=UTC)),
            "userId": USER, "original": "猫", "status": "seen",
        })
        acts = client.get("/f-api/v1/recent-activity", headers=AUTH).get_json()["activities"]
        assert [a["timestamp"] for a in acts] == [
            "2026-10-22T00:00:00+00:00", "2026-10-21T08:00:00+00:00", ""]

    def test_other_learners_are_not_shown(self, client):
        da.login_db.logins.insert_one({"userId": "someone-else", "date": "2026-10-22", "count": 1})
        res = client.get("/f-api/v1/recent-activity", headers=AUTH)
        assert res.status_code == 200
        assert res.get_json()["activities"] == []

    def test_one_unreadable_source_costs_only_that_source(self, client, monkeypatch, caplog):
        self._seed_every_source()
        monkeypatch.setattr(da, "mecab_db", _Down())

        with caplog.at_level(logging.ERROR, logger=da.logger.name):
            res = client.get("/f-api/v1/recent-activity", headers=AUTH)

        assert res.status_code == 200
        assert [a["type"] for a in res.get_json()["activities"]] == [
            "subtitle_download", "login", "card_flip", "login"]
        logged = [r for r in caplog.records if "recent-activity" in r.getMessage()]
        assert len(logged) == 1 and "word statuses" in logged[0].getMessage()
        assert logged[0].exc_info, "the exception must be logged with its traceback"

    def test_a_malformed_row_costs_only_its_own_source(self, client):
        """A day doc with a null counter, or a download with a null title,
        used to take the whole timeline down with it."""
        self._seed_every_source()
        da.login_db.vocabulary_activity.insert_one({"userId": USER, "date": "2026-10-19", "totalFlips": None})
        da.library_db.subtitle_downloads.insert_one(
            {"userId": USER, "videoId": "x", "title": None, "timestamp": datetime(2026, 10, 18)})

        res = client.get("/f-api/v1/recent-activity", headers=AUTH)

        assert res.status_code == 200
        assert [a["type"] for a in res.get_json()["activities"]] == ["mined_word", "login", "login"]

    def test_every_source_failing_is_an_error_not_an_empty_timeline(self, client, monkeypatch, caplog):
        for attr in ("login_db", "mecab_db", "library_db"):
            monkeypatch.setattr(da, attr, _Down())

        with caplog.at_level(logging.ERROR, logger=da.logger.name):
            res = client.get("/f-api/v1/recent-activity", headers=AUTH)

        assert res.status_code == 503
        body = res.get_json()
        assert body["error"] and body["activities"] == []
        logged = [r for r in caplog.records if "recent-activity" in r.getMessage()]
        assert len(logged) == 4 and all(r.exc_info for r in logged)


class TestAsUtc:
    def test_every_stored_shape_becomes_aware_utc(self):
        want = datetime(2026, 10, 22, 0, 0, tzinfo=UTC)
        assert da._as_utc("2026-10-22") == want
        assert da._as_utc(datetime(2026, 10, 22)) == want
        assert da._as_utc("2026-10-22T09:00:00+09:00") == want
        assert da._as_utc("2026-10-22T00:00:00Z") == want
        assert da._as_utc(ObjectId.from_datetime(want).generation_time) == want

    def test_missing_or_unreadable_is_none(self):
        assert da._as_utc("") is None
        assert da._as_utc(None) is None
        assert da._as_utc("yesterday-ish") is None
