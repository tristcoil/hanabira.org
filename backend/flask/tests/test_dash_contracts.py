"""Contracts the redesigned /user-dashboard reads from flask (WP7).

Run: .venv/bin/python -m pytest tests/test_dash_contracts.py -q  (from backend/flask)

- srs-due-cards used to answer any failure with 200 and a zero payload, which
  useSrsDue accepted as "no decks, nothing due" and mirrored for 5 minutes.
  It now answers 503 {error}. Every consumer was checked first: useSrsDue,
  the grammar quiz badge, the flashcards page (through useSrsDue) and the
  Chrome extension popup, including the build already in the store - each
  treats a non-2xx as "unknown" and keeps what it had.
- vocabulary-activity/stats?lifetime=1 adds summary.lifetimeFlips, one
  account-wide number for the rank and the practice milestones: the larger
  of the activity log's all-time sum and the Quick Vocab blobs' flipCount
  sum over every language. The old rank read the Japanese blob alone.
"""
import logging
import os
import sys
from datetime import datetime, timedelta
from pathlib import Path

import mongomock
import pytest
from flask import Flask
from pymongo.errors import ServerSelectionTimeoutError

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

# vocabulary_activity builds its indexes at import time. Should this file be
# the first to import it, point it at a port nothing listens on: the import
# fails fast instead of waiting out server selection, and never reaches a
# local mongod. Restored right after, for the modules other files import.
_saved_mongo_uri = os.environ.get("MONGO_URI")
os.environ["MONGO_URI"] = "mongodb://127.0.0.1:1/?serverSelectionTimeoutMS=200&connectTimeoutMS=200"
import auth  # noqa: E402
import modules.dashboard_analytics as da  # noqa: E402
import modules.vocabulary_activity as va  # noqa: E402
from modules.subtitle_quota import SubtitleQuotaManager  # noqa: E402
if _saved_mongo_uri is None:
    os.environ.pop("MONGO_URI", None)
else:
    os.environ["MONGO_URI"] = _saved_mongo_uri

USER = "google-oauth2|learner"
OTHER = "google-oauth2|someone-else"
AUTH = {"Authorization": "Bearer fake.token.here"}


class _Down:
    """A database whose every collection is unreachable."""

    def __getattr__(self, name):
        raise ServerSelectionTimeoutError("localhost:27017: connection refused")

    def __getitem__(self, name):
        raise ServerSelectionTimeoutError("localhost:27017: connection refused")


@pytest.fixture
def mc():
    return mongomock.MongoClient()


@pytest.fixture
def client(monkeypatch, mc):
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": USER})
    for attr, name in (("login_db", "login_db"), ("flashcard_db", "flaskFlashcardDB"),
                       ("sentence_mining_db", "sentenceMining"), ("mecab_db", "mecabWords"),
                       ("library_db", "library")):
        monkeypatch.setattr(da, attr, mc[name])
    monkeypatch.setattr(va, "vocabulary_activity_collection", mc["login_db"]["vocabulary_activity"])
    monkeypatch.setattr(va, "vocabulary_blob_collection", mc["login_db"]["vocabulary"])

    app = Flask(__name__)
    app.register_blueprint(da.dashboard_analytics_bp)
    app.register_blueprint(va.vocabulary_activity_bp)
    return app.test_client()


def today_str(offset=0):
    return (datetime.utcnow() - timedelta(days=offset)).strftime("%Y-%m-%d")


# ---------------------------------------------------------------------------
# GET /f-api/v1/srs-due-cards
# ---------------------------------------------------------------------------

class TestSrsDueCards:
    def test_counts_are_served_as_before(self, client, mc):
        now = datetime.utcnow()
        mc["flaskFlashcardDB"]["words"].insert_many([
            {"userId": USER, "p_tag": "JLPT_N5", "s_tag": "verbs-1", "difficulty": "unknown"},
            {"userId": USER, "p_tag": "JLPT_N5", "s_tag": "verbs-1", "difficulty": "hard",
             "srs_stage": 2, "next_review_at": now - timedelta(hours=1)},
            {"userId": USER, "p_tag": "JLPT_N5", "s_tag": "verbs-1", "difficulty": "easy",
             "srs_stage": 5, "next_review_at": now + timedelta(days=3)},
            {"userId": OTHER, "p_tag": "JLPT_N5", "s_tag": "verbs-1", "difficulty": "unknown"},
        ])

        res = client.get("/f-api/v1/srs-due-cards", headers=AUTH)

        assert res.status_code == 200
        body = res.get_json()
        assert "error" not in body
        assert (body["total"], body["due"], body["newCards"]) == (3, 1, 1)
        assert body["byDeck"]["words"]["total"] == 3 and body["byDeck"]["kanji"]["total"] == 0
        assert body["forecast"] == {"next24h": 0, "next7d": 1}

    def test_a_failure_is_a_503_never_a_200_of_zeros(self, client, monkeypatch, caplog):
        monkeypatch.setattr(da, "flashcard_db", _Down())

        with caplog.at_level(logging.ERROR, logger=da.logger.name):
            res = client.get("/f-api/v1/srs-due-cards", headers=AUTH)

        assert res.status_code == 503
        body = res.get_json()
        assert body["error"]
        # useSrsDue accepts a body as counts when `total` is a number and
        # `byDeck` is set: the error body must never pass that check, even
        # for a reader that ignores the status.
        for count in ("total", "due", "byDeck", "byDifficulty", "newCards"):
            assert count not in body
        assert any(r.exc_info for r in caplog.records if "srs-due-cards" in r.getMessage())

    def test_a_learner_with_no_cards_still_gets_zeros_with_a_200(self, client):
        """Nothing to review is an answer, not an error: only a failure is."""
        res = client.get("/f-api/v1/srs-due-cards", headers=AUTH)
        assert res.status_code == 200
        body = res.get_json()
        assert (body["total"], body["due"]) == (0, 0)
        assert set(body["byDeck"]) == {"kanji", "words", "grammars", "mining"}


# ---------------------------------------------------------------------------
# GET /f-api/v1/vocabulary-activity/stats?lifetime=1
# ---------------------------------------------------------------------------

def activity(mc, flips, date=None, user=USER):
    mc["login_db"]["vocabulary_activity"].insert_one(
        {"userId": user, "date": date or today_str(), "totalFlips": flips, "newKnownWords": 0})


def blob(mc, cards, lang=None, user=USER):
    """A Quick Vocab blob as save-vocabulary stores it: the Japanese one has
    no lang field, every other language has its own doc."""
    doc = {"userId": user, "vocabularyData": cards}
    if lang:
        doc["lang"] = lang
    mc["login_db"]["vocabulary"].insert_one(doc)


def stats(client, query=""):
    res = client.get(f"/f-api/v1/vocabulary-activity/stats{query}", headers=AUTH)
    assert res.status_code == 200, res.get_json()
    return res.get_json()


class TestLifetimeFlips:
    def test_only_on_request(self, client, mc):
        activity(mc, 5)
        assert "lifetimeFlips" not in stats(client)["summary"]
        assert "lifetimeFlips" not in stats(client, "?lifetime=0")["summary"]
        assert stats(client, "?lifetime=1")["summary"]["lifetimeFlips"] == 5
        assert stats(client, "?lifetime=true")["summary"]["lifetimeFlips"] == 5

    def test_the_rest_of_the_response_is_unchanged(self, client, mc):
        activity(mc, 5)
        plain, lifetime = stats(client), stats(client, "?lifetime=1")
        lifetime["summary"].pop("lifetimeFlips")
        assert lifetime == plain

    def test_every_day_ever_counts_not_only_the_window(self, client, mc):
        activity(mc, 300, date="2024-01-15")  # far outside the 365-day cap
        activity(mc, 20)
        activity(mc, 999, user=OTHER)
        summary = stats(client, "?days=7&lifetime=1")["summary"]
        assert summary["totalFlips"] == 20
        assert summary["lifetimeFlips"] == 320

    def test_an_srs_only_learner_is_not_at_zero(self, client, mc):
        """The finding's learner: months of /japanese/flashcards reviews and
        no Quick Vocab blob, ranked 0 flashcard reviews."""
        for day in range(30):
            activity(mc, 40, date=today_str(day))
        assert stats(client, "?lifetime=1")["summary"]["lifetimeFlips"] == 1200

    def test_history_from_before_the_log_comes_from_every_language(self, client, mc):
        """3,000 Japanese and 2,000 Korean Quick Vocab flips made before the
        activity log existed: the old rank saw only the Japanese 3,000."""
        blob(mc, {"猫": {"flipCount": 1800}, "犬": {"flipCount": 1200, "isKnown": True}})
        blob(mc, {"고양이": {"flipCount": 2000}}, lang="ko")
        blob(mc, {"学生": {"flipCount": 50}}, lang="zh")
        blob(mc, {"猫": {"flipCount": 9999}}, user=OTHER)
        activity(mc, 40)
        assert stats(client, "?lifetime=1")["summary"]["lifetimeFlips"] == 5050

    def test_the_larger_source_wins_never_their_sum(self, client, mc):
        # A Quick Vocab flip is logged AND counted in the blob.
        blob(mc, {"猫": {"flipCount": 30}})
        activity(mc, 42)  # those 30 plus 12 SRS reveals
        assert stats(client, "?lifetime=1")["summary"]["lifetimeFlips"] == 42

    def test_a_malformed_blob_counts_what_it_can(self, client, mc):
        blob(mc, {
            "a": {"flipCount": "7"}, "b": {"flipCount": None}, "c": "not-a-card",
            "d": {"isKnown": True}, "e": {"flipCount": 6},
        })
        blob(mc, None, lang="ko")
        blob(mc, ["not", "an", "object"], lang="zh")
        assert stats(client, "?lifetime=1")["summary"]["lifetimeFlips"] == 6

    def test_a_new_learner_has_zero(self, client):
        assert stats(client, "?lifetime=1")["summary"]["lifetimeFlips"] == 0


# ---------------------------------------------------------------------------
# GET /f-api/v1/subtitle-stats/user
# (the route itself lives in server.py; tests/test_dash_youtube_history.py
# reads it through the real route)
# ---------------------------------------------------------------------------

def downloads(manager, n, cached=False, user=USER):
    start = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    manager.collection.insert_many([
        {"userId": user, "videoId": f"v{i}-{cached}", "cached": cached, "timestamp": start + timedelta(seconds=i)}
        for i in range(n)])


class TestSubtitleUsageStats:
    def test_the_stats_count_todays_new_downloads_and_report_no_limit(self, mc):
        manager = SubtitleQuotaManager(mc, db_name="library")
        downloads(manager, 4)
        downloads(manager, 2, cached=True)  # cached hits are not new downloads
        downloads(manager, 9, user=OTHER)

        stats = manager.get_user_stats(USER)

        assert stats["today_downloads"] == 4
