"""Guards for the Hanabira level (IDENTITY_AND_COVERAGE plan A1-A3).

Run: .venv/bin/python -m pytest tests/ -q  (from backend/flask)

The level is the anti-XP position: it IS the proven-word count, so it can
never decouple from real progress. Three things protect that and each is
pinned here because breaking it would be silent:

  * the Python curve and the TypeScript curve (features/quest/level.ts) must
    agree exactly, or the popover and the forum disagree about your level;
  * bulk declarations (Anki import, "I understood this" harvests) must not
    count toward the PUBLIC level, or a 20k-word import is an instant L57;
  * the peak is a database ratchet, so a re-run or a device change can never
    lower it.
"""
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.coverage_history as ch  # noqa: E402

USER = "google-oauth2|test"
AUTH = {"Authorization": "Bearer fake.token.here"}


@pytest.fixture
def db(monkeypatch):
    mc = mongomock.MongoClient()
    monkeypatch.setattr(ch, "client", mc)
    monkeypatch.setattr(ch, "mecab_words_collection", mc["mecabWords"]["mecab_words"])
    monkeypatch.setattr(ch, "flashcard_db", mc["flaskFlashcardDB"])
    monkeypatch.setattr(ch, "vocabulary_blob_collection", mc["login_db"]["vocabulary"])
    monkeypatch.setattr(ch, "coverage_history_collection", mc["login_db"]["coverage_history"])
    monkeypatch.setattr(ch, "_INDEXES_READY", False)
    return mc


def declare(db, word, status="known", source="manage"):
    db["mecabWords"]["mecab_words"].insert_one({
        "userId": USER, "original": word, "dictionary": word,
        "status": status, "source": source,
    })


def mature_card(db, word, stage=5):
    db["flaskFlashcardDB"]["words"].insert_one({
        "userId": USER, "vocabulary_original": word, "srs_stage": stage,
    })


CORPUS = {"counts": {"場合": 10, "確か": 5, "猫": 5}, "totalTokens": 20}


# ------------------------------------------------------------------- curve

@pytest.mark.parametrize("words,level", [
    (0, 0), (5, 0), (6, 1), (23, 1), (24, 2),
    (600, 10), (3750, 25), (9600, 40), (21600, 60), (500000, 60),
])
def test_level_curve_matches_the_typescript_table(words, level):
    """The same table lives in features/quest/level.ts - keep them identical."""
    assert ch.level_for(words) == level


def test_words_to_next_level():
    assert ch.words_to_next_level(0) == 6        # L1 needs 6
    assert ch.words_to_next_level(600) == 126    # L11 needs 6*121=726, have 600
    assert ch.words_to_next_level(21600) is None # capped


# ---------------------------------------------------------------- honesty

def test_hand_declared_words_are_proven(db):
    declare(db, "場合")

    known, proven = ch._known_sets(USER)

    assert "場合" in known and "場合" in proven


@pytest.mark.parametrize("source", sorted(ch.BULK_DECLARATION_SOURCES))
def test_bulk_declarations_count_privately_but_not_publicly(db, source):
    declare(db, "場合", source=source)

    known, proven = ch._known_sets(USER)

    assert "場合" in known      # coverage of "this video" still counts it
    assert "場合" not in proven # the public level does not


def test_a_hand_proven_key_is_never_demoted_by_a_bulk_doc(db):
    """食べた (parser, by hand, dict=食べる) and 食べる (Anki) share one key."""
    db["mecabWords"]["mecab_words"].insert_one({
        "userId": USER, "original": "食べた", "dictionary": "食べる",
        "status": "known", "source": "manage",
    })
    declare(db, "食べる", source="anki_import")

    known, proven = ch._known_sets(USER)

    assert "食べる" in proven


def test_a_bulk_word_becomes_proven_once_a_card_matures(db):
    """Real review work on Hanabira overrides where the word came from."""
    declare(db, "場合", source="anki_import")
    mature_card(db, "場合")

    _, proven = ch._known_sets(USER)

    assert "場合" in proven


def test_mature_srs_card_beats_a_declared_unknown(db):
    # OD9 (owner, 2026-12-08): one tier rule everywhere - a mature SRS card is
    # proven knowledge and outranks a stray "unknown" declaration.
    declare(db, "場合", status="unknown")
    mature_card(db, "場合")

    known, proven = ch._known_sets(USER)

    assert "場合" in known and "場合" in proven


def test_declared_unknown_without_a_card_stays_unknown(db):
    declare(db, "場合", status="unknown")

    known, proven = ch._known_sets(USER)

    assert "場合" not in known and "場合" not in proven


def test_known_word_set_keeps_its_old_contract(db):
    """Every existing caller still gets a plain set of the private bar."""
    declare(db, "場合", source="anki_import")

    assert ch.known_word_set(USER) == {"場合"}
    assert ch.proven_word_set(USER) == set()


# --------------------------------------------------------------- snapshot

def test_snapshot_writes_level_from_proven_words(db):
    for i in range(30):
        declare(db, f"語{i}")                       # 30 proven -> L2
    for i in range(1000):
        declare(db, f"輸入{i}", source="anki_import")  # 1000 bulk -> ignored

    ch.write_snapshot(USER, CORPUS, "2026-09-10")

    doc = db["login_db"]["coverage_history"].find_one({"userId": USER})
    assert doc["knownWords"] == 1030
    assert doc["provenWords"] == 30
    assert doc["level"] == 2
    assert doc["peakLevel"] == 2


def test_rerunning_the_day_never_lowers_the_peak(db):
    for i in range(30):
        declare(db, f"語{i}")
    ch.write_snapshot(USER, CORPUS, "2026-09-10")
    # The learner honestly declares most of them unknown before the re-run.
    db["mecabWords"]["mecab_words"].update_many(
        {"userId": USER, "original": {"$regex": "^語[0-9]$"}}, {"$set": {"status": "unknown"}}
    )

    ch.write_snapshot(USER, CORPUS, "2026-09-10")

    doc = db["login_db"]["coverage_history"].find_one({"userId": USER})
    assert doc["level"] == 1      # today's truth
    assert doc["peakLevel"] == 2  # the ratchet


# ----------------------------------------------------------------- route

@pytest.fixture
def client(db, monkeypatch):
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": USER})
    app = Flask(__name__)
    app.register_blueprint(ch.coverage_history_bp)
    return app.test_client()


def days_ago(n):
    return (datetime.now(timezone.utc) - timedelta(days=n)).strftime("%Y-%m-%d")


def test_history_route_exposes_the_level(client, db):
    for i in range(30):
        declare(db, f"語{i}")
    ch.write_snapshot(USER, CORPUS, days_ago(2))
    for i in range(30, 60):
        declare(db, f"語{i}")
    ch.write_snapshot(USER, CORPUS, days_ago(1))

    body = client.get("/f-api/v1/coverage-history?days=30", headers=AUTH).get_json()

    assert body["level"] == 3
    assert body["peakLevel"] == 3
    assert body["provenWords"] == 60
    assert body["toNextLevel"] == 6 * 16 - 60
    assert [r["level"] for r in body["snapshots"]] == [2, 3]


def test_peak_survives_across_days(client, db):
    """Day 1 at L2, day 2 honestly lower: the public peak still reads 2."""
    for i in range(30):
        declare(db, f"語{i}")
    ch.write_snapshot(USER, CORPUS, "2026-09-09")
    db["mecabWords"]["mecab_words"].update_many(
        {"userId": USER, "original": {"$regex": "^語[0-9]$"}}, {"$set": {"status": "unknown"}}
    )
    ch.write_snapshot(USER, CORPUS, "2026-09-10")

    body = client.get("/f-api/v1/coverage-history", headers=AUTH).get_json()

    assert body["level"] == 1
    assert body["peakLevel"] == 2


def test_history_route_with_no_snapshots_returns_nulls_not_zeros(client):
    body = client.get("/f-api/v1/coverage-history", headers=AUTH).get_json()

    assert body["level"] is None
    assert body["toNextLevel"] is None


# =========================================================== E2 aggregate

def snapshot_at(db, user, days_ago, pct):
    from datetime import timedelta
    date = (datetime.utcnow() - timedelta(days=days_ago)).strftime("%Y-%m-%d")
    db["login_db"]["coverage_history"].insert_one({"userId": user, "date": date, "pct": pct})


def test_aggregate_says_nothing_below_the_cohort(client, db, monkeypatch):
    monkeypatch.setattr(ch, "AGGREGATE_MIN_COHORT", 3)
    monkeypatch.setattr(ch, "_aggregate_cache", {"value": None, "expires_at": 0.0})
    for u in ("a", "b"):
        snapshot_at(db, u, 80, 40.0)
        snapshot_at(db, u, 1, 60.0)

    body = client.get("/f-api/v1/coverage-history/aggregate").get_json()

    assert body == {"available": False}


def test_aggregate_is_a_median_over_real_spans(client, db, monkeypatch):
    monkeypatch.setattr(ch, "AGGREGATE_MIN_COHORT", 3)
    monkeypatch.setattr(ch, "_aggregate_cache", {"value": None, "expires_at": 0.0})
    for u, gain in (("a", 10.0), ("b", 20.0), ("c", 50.0)):
        snapshot_at(db, u, 80, 40.0)
        snapshot_at(db, u, 1, 40.0 + gain)
    # A two-day "learner" with a huge jump must not count.
    snapshot_at(db, "flash", 2, 10.0)
    snapshot_at(db, "flash", 1, 90.0)

    body = client.get("/f-api/v1/coverage-history/aggregate").get_json()

    assert body["available"] is True
    assert body["medianDelta"] == 20.0      # median, so the 50 does not drag it
    assert body["cohort"] == 3              # "flash" excluded by span
    assert "medianStart" not in body and "users" not in body  # aggregate only


def test_aggregate_is_public_and_leaks_nothing_per_user(client, db, monkeypatch):
    monkeypatch.setattr(ch, "AGGREGATE_MIN_COHORT", 1)
    monkeypatch.setattr(ch, "_aggregate_cache", {"value": None, "expires_at": 0.0})
    snapshot_at(db, "someone", 80, 40.0)
    snapshot_at(db, "someone", 1, 62.0)

    res = client.get("/f-api/v1/coverage-history/aggregate")  # no auth header

    assert res.status_code == 200
    assert set(res.get_json()) == {"available", "medianDelta", "cohort", "windowDays"}


def test_every_row_carries_the_running_peak(db):
    """The newest row alone must answer "highest ever" - readers take it at face value."""
    for i in range(30):
        declare(db, f"語{i}")
    ch.write_snapshot(USER, CORPUS, "2026-09-09")            # L2
    db["mecabWords"]["mecab_words"].update_many(
        {"userId": USER, "original": {"$regex": "^語[0-9]$"}}, {"$set": {"status": "unknown"}}
    )
    ch.write_snapshot(USER, CORPUS, "2026-09-10")            # L1 today

    newest = db["login_db"]["coverage_history"].find_one({"userId": USER, "date": "2026-09-10"})
    assert newest["level"] == 1
    assert newest["peakLevel"] == 2
