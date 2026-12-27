"""Guards for the payoff push (IDENTITY_AND_COVERAGE plan D3).

Run: .venv/bin/python -m pytest tests/ -q  (from backend/flask)

"You can watch <title> now. 71% -> 91%." is the one notification in this
product that is a delivery rather than a nag. Two rules make it safe to send
and both are silent if broken:

  * it REPLACES the day's due reminder, never joins it - two pushes in one
    day is one too many, and a payoff beats an obligation;
  * a plan is announced once, ever. Stamping happens even when zero devices
    accept the push, because retrying a celebration daily against a dead
    subscription would be worse than missing it.
"""
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import mongomock
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import modules.notifications as n  # noqa: E402
import modules.item_coverage as ic  # noqa: E402

USER = "user|learner"


@pytest.fixture
def world(monkeypatch):
    """One candidate user with push on, reviews due, and a completed plan."""
    db = mongomock.MongoClient()["test"]
    monkeypatch.setattr(ic, "coverage_plans_collection", db["coverage_plans"])
    monkeypatch.setattr(ic, "_PLAN_INDEXES_READY", False)

    pushes = []
    claims = set()
    monkeypatch.setattr(n, "_candidate_user_ids", lambda: [USER])
    monkeypatch.setattr(n, "get_prefs", lambda uid: {"dailyDue": True, "push": True, "email": None})
    monkeypatch.setattr(n, "on_vacation", lambda uid: False)
    monkeypatch.setattr(n, "last_login_date", lambda uid: datetime.utcnow().date() - timedelta(days=2))
    monkeypatch.setattr(n, "due_breakdown", lambda uid: {"total": 40, "kanji": 0, "cards": 40})
    monkeypatch.setattr(n, "current_streak", lambda uid: 5)
    monkeypatch.setattr(n, "send_push", lambda uid, title, body, url: (pushes.append((title, body, url)), 1)[1])

    def claim(uid, kind, key):
        k = (uid, kind, key)
        if k in claims:
            return False
        claims.add(k)
        return True

    monkeypatch.setattr(n, "_claim_send", claim)
    monkeypatch.setattr(n, "_release_send", lambda *a: None)
    return db, pushes


def plan(db, **over):
    doc = {
        "userId": USER, "contentType": "video", "contentId": "yt:dQw4w9WgXcQ",
        "label": "Totoro trailer", "words": ["場合"], "pctAtPlan": 71.0,
        "projectedPct": 88.0, "pctAtCompletion": 91.0, "status": "complete",
        "createdAt": datetime.now(timezone.utc), "completedAt": datetime.now(timezone.utc),
        "notifiedAt": None, "seenAt": None,
    }
    doc.update(over)
    db["coverage_plans"].insert_one(doc)


# ---------------------------------------------------------------- ordering

def test_payoff_replaces_the_due_reminder(world):
    db, pushes = world
    plan(db)

    stats = n.run_daily_due_job()

    assert stats["planPushed"] == 1
    assert len(pushes) == 1
    assert pushes[0][0] == "You can watch Totoro trailer now"
    assert "40 reviews" not in " ".join(t for t, _, _ in pushes)


def test_daily_push_needs_only_the_device_switch(world, monkeypatch):
    """dailyDue is the EMAIL switch. A push-only user (the default after
    turning push on) must still get the reminder the settings page promises."""
    db, pushes = world
    monkeypatch.setattr(n, "get_prefs", lambda uid: {"dailyDue": False, "push": True, "email": None})

    stats = n.run_daily_due_job()

    assert len(pushes) == 1 and pushes[0][0] == "40 reviews ready"
    assert stats["pushed"] == 1


def test_daily_email_still_needs_dailyDue(world, monkeypatch):
    db, pushes = world
    sent = []
    monkeypatch.setattr(n, "send_email", lambda *a, **k: (sent.append(a), True)[1])
    monkeypatch.setattr(n, "get_prefs", lambda uid: {"dailyDue": False, "push": False, "email": "x@y.z"})

    stats = n.run_daily_due_job()

    assert sent == [] and pushes == []
    assert stats["skipped"] >= 1


def test_without_a_plan_the_due_reminder_goes_out_as_before(world):
    db, pushes = world

    stats = n.run_daily_due_job()

    assert stats["planPushed"] == 0
    assert len(pushes) == 1
    assert pushes[0][0] == "40 reviews ready"


# ------------------------------------------------------------- once, ever

def test_a_plan_is_announced_once(world):
    db, pushes = world
    plan(db)

    n.run_daily_due_job()
    n.run_daily_due_job()

    assert sum(1 for t, _, _ in pushes if t.startswith("You can watch")) == 1
    assert db["coverage_plans"].find_one({"userId": USER})["notifiedAt"] is not None


def test_stamped_even_when_no_device_accepts(world, monkeypatch):
    """A dead subscription must not turn a celebration into a daily retry."""
    db, pushes = world
    monkeypatch.setattr(n, "send_push", lambda *a: 0)
    plan(db)

    n.run_daily_due_job()

    assert db["coverage_plans"].find_one({"userId": USER})["notifiedAt"] is not None


# ------------------------------------------------------------------ gates

def test_no_push_pref_means_no_payoff_push(world, monkeypatch):
    db, pushes = world
    monkeypatch.setattr(n, "get_prefs", lambda uid: {"dailyDue": False, "push": False, "email": None})
    plan(db)

    n.run_daily_due_job()

    assert pushes == []
    assert db["coverage_plans"].find_one({"userId": USER})["notifiedAt"] is None


def test_vacation_holds_the_payoff(world, monkeypatch):
    db, pushes = world
    monkeypatch.setattr(n, "on_vacation", lambda uid: True)
    plan(db)

    n.run_daily_due_job()

    assert pushes == []


def test_dry_run_neither_sends_nor_stamps(world):
    db, pushes = world
    plan(db)

    stats = n.run_daily_due_job(dry_run=True)

    assert stats["planPushed"] == 1
    assert pushes == []
    assert db["coverage_plans"].find_one({"userId": USER})["notifiedAt"] is None


# ---------------------------------------------------------------- payload

def test_payload_quotes_the_measured_percent_and_deep_links(world):
    db, pushes = world
    plan(db)

    n.run_daily_due_job()

    title, body, url = pushes[0]
    assert body == "71% -> 91%. The words you studied closed the gap."   # 91 measured, not 88 projected
    # The id is client-supplied, so the link carries it URL-encoded, never raw.
    assert url.endswith("/text-parser?type=youtube&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DdQw4w9WgXcQ&lang=ja")


def test_payload_without_a_title_stays_grammatical(world):
    db, pushes = world
    plan(db, label="", contentType="book", contentId="book:abc", pctAtCompletion=None)

    n.run_daily_due_job()

    title, body, url = pushes[0]
    assert title == "You can read this now"
    assert body.startswith("71% -> 88%")   # projection when nothing was measured
    assert url.endswith("/epub-reader")


def test_a_streaming_episode_links_to_the_service_not_to_us(world):
    """A Netflix episode measured by the extension can only be watched on
    Netflix - prefixing our own origin would produce a dead link."""
    db, pushes = world
    plan(db, label="Harbour Lights S1E3", contentType="stream", contentId="netflix:81234567")

    n.run_daily_due_job()

    title, _, url = pushes[0]
    assert title == "You can watch Harbour Lights S1E3 now"
    assert url == "https://www.netflix.com/watch/81234567"


def test_a_checked_show_reopens_on_the_season_checker(world):
    db, pushes = world
    plan(db, label="Harbour Lights", contentType="subtitle", contentId="sub:show:abc")

    n.run_daily_due_job()

    title, _, url = pushes[0]
    assert title == "You can watch Harbour Lights now"
    assert url.endswith("/season-check?show=show%3Aabc")
