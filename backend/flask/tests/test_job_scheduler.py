"""Tests for the in-container job scheduler (jobs/scheduler.py).

Run: .venv/bin/python -m pytest tests/ -q  (from backend/flask)

No crontab is used, so this thread is the only thing that runs the
coverage snapshot, the word-list backfill and the notification mail. Two
failure modes matter and neither is visible from the outside: running a job
twice (double-sent mail), and silently never running it at all.
"""
import inspect
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import mongomock
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import jobs.scheduler as sched  # noqa: E402

MONDAY_18 = datetime(2026, 9, 7, 18, 0, tzinfo=timezone.utc)
SUNDAY_18 = datetime(2026, 9, 6, 18, 0, tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    """In-memory run claims, and no real jobs behind the runner.

    The teardown matters: a scheduler thread left running would outlive the
    monkeypatch that stubs _runner, and start firing the real jobs.
    """
    collection = mongomock.MongoClient()["login_db"]["scheduled_job_runs"]
    monkeypatch.setattr(sched, "runs_collection", collection)
    monkeypatch.setattr(sched, "_INDEX_READY", False)
    yield collection
    sched.stop()


@pytest.fixture
def spy(monkeypatch):
    """Record which jobs ran, without importing the real ones."""
    calls = []

    def fake_runner(name):
        def run():
            calls.append(name)
            return {"job": name}
        return run

    monkeypatch.setattr(sched, "_runner", fake_runner)
    return calls


@pytest.fixture
def smtp_on(monkeypatch):
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("MAIL_FROM", "hi@example.com")


# ------------------------------------------------------- occurrence maths

def test_daily_job_before_its_hour_looks_back_to_yesterday():
    """Otherwise a 02:00 tick would think today's 17:00 run already happened."""
    job = sched.Job("daily", hour=17)
    now = MONDAY_18.replace(hour=2)

    assert job.last_occurrence(now) == MONDAY_18.replace(day=6, hour=17)


def test_daily_job_after_its_hour_uses_today():
    job = sched.Job("daily", hour=17)

    assert job.last_occurrence(MONDAY_18) == MONDAY_18.replace(hour=17)


def test_weekly_job_walks_back_to_its_weekday():
    job = sched.Job("weekly", hour=16, weekday=6)  # Sunday

    assert job.last_occurrence(MONDAY_18) == SUNDAY_18.replace(hour=16)


def test_weekly_job_before_its_hour_goes_back_a_full_week():
    job = sched.Job("weekly", hour=16, weekday=6)
    now = SUNDAY_18.replace(hour=9)

    assert job.last_occurrence(now) == SUNDAY_18.replace(day=30, month=8, hour=16)


# ------------------------------------------------------------ catch-up

def test_a_job_is_due_inside_its_catchup_window(spy, smtp_on):
    """A container that boots at 19:00 still owes the day's 17:00 run."""
    sched.run_due(now=MONDAY_18.replace(hour=19))

    assert "daily" in spy


def test_a_missed_window_is_skipped_not_fired_late(spy, smtp_on):
    """17:00 + 6h catch-up: at 04:00 the next day, that run is gone for good."""
    sched.run_due(now=MONDAY_18.replace(day=8, hour=4))

    assert "daily" not in spy


def test_coverage_catches_up_all_day(spy):
    """It backfills the word lists /comprehensible ranks - never skip a day.

    Plan completion rides the same all-day window: it reads the knowledge
    signals the coverage pass refreshes, and a day without it is a day the
    "you closed the gap" moment silently does not arrive.
    """
    sched.run_due(now=MONDAY_18.replace(hour=23, minute=59))

    assert spy == ["coverage", "coverage_plans", "subtitle_library_seed"]


# --------------------------------------------------------------- claims

def test_the_same_occurrence_runs_once(spy, smtp_on):
    sched.run_due(now=MONDAY_18)
    sched.run_due(now=MONDAY_18.replace(minute=30))
    sched.run_due(now=MONDAY_18.replace(minute=59))

    assert spy.count("daily") == 1


def test_the_next_occurrence_runs_again(spy, smtp_on):
    sched.run_due(now=MONDAY_18)
    sched.run_due(now=MONDAY_18 + timedelta(days=1))

    assert spy.count("daily") == 2


def test_a_lost_claim_means_this_worker_skips(spy, smtp_on, fresh):
    """Whoever loses the unique-index insert must not run the job anyway."""
    occurrence = sched.Job("daily", hour=17).last_occurrence(MONDAY_18)
    assert sched.claim("daily", occurrence.isoformat(), now=MONDAY_18) is True

    sched.run_due(now=MONDAY_18)

    assert "daily" not in spy


def test_a_failing_job_keeps_its_claim(monkeypatch, smtp_on, fresh):
    """A job that throws must not be retried every five minutes."""
    attempts = []

    def boom(name):
        def run():
            attempts.append(name)
            raise RuntimeError("nope")
        return run

    monkeypatch.setattr(sched, "_runner", boom)
    sched.run_due(now=MONDAY_18)
    sched.run_due(now=MONDAY_18.replace(minute=30))

    assert attempts.count("daily") == 1
    # ...and it is closed out, so the lease cannot hand it to anyone later.
    row = fresh.find_one({"job": "daily"})
    assert row["completedAt"] is not None and row["outcome"]["ok"] is False


def test_a_finished_run_is_never_reclaimed(spy, smtp_on, fresh):
    """The lease must not resurrect a run that already completed."""
    sched.run_due(now=MONDAY_18)
    fresh.update_many({}, {"$set": {"claimedAt": MONDAY_18 - timedelta(days=2)}})

    sched.run_due(now=MONDAY_18.replace(minute=45))

    assert spy.count("daily") == 1


def test_a_run_killed_mid_job_is_picked_up_after_the_lease(spy, smtp_on, fresh):
    """A deploy landing on 03:00 must not cost the whole day's run."""
    occurrence = sched.Job("daily", hour=17).last_occurrence(MONDAY_18).isoformat()
    # What a process killed mid-run leaves behind: claimed, never completed.
    fresh.insert_one({
        "job": "daily",
        "occurrence": occurrence,
        "claimedAt": MONDAY_18 - sched.LEASE_TIMEOUT - timedelta(minutes=1),
        "completedAt": None,
    })

    sched.run_due(now=MONDAY_18)

    assert "daily" in spy


def test_a_run_in_progress_is_left_alone(spy, smtp_on, fresh):
    """Before the lease expires the holder is presumed alive."""
    occurrence = sched.Job("daily", hour=17).last_occurrence(MONDAY_18).isoformat()
    fresh.insert_one({
        "job": "daily",
        "occurrence": occurrence,
        "claimedAt": MONDAY_18 - timedelta(minutes=5),
        "completedAt": None,
    })

    sched.run_due(now=MONDAY_18)

    assert "daily" not in spy


def test_a_missing_unique_index_does_not_re_run_every_tick(spy, smtp_on, monkeypatch):
    """Mongo not ready at boot must not turn the scheduler into a hot loop."""
    monkeypatch.setattr(sched, "_ensure_index", lambda: None)  # index never created

    for minute in range(0, 60, 5):
        sched.run_due(now=MONDAY_18.replace(minute=minute))

    assert spy.count("daily") == 1


# ------------------------------------------------------------- gating

def test_mail_jobs_stay_silent_without_smtp(spy, monkeypatch):
    monkeypatch.delenv("SMTP_HOST", raising=False)
    monkeypatch.delenv("MAIL_FROM", raising=False)

    sched.run_due(now=MONDAY_18)

    # Only the data-writing jobs run; both are product features, not mail fuel.
    assert spy == ["coverage", "coverage_plans", "subtitle_library_seed"]


def test_an_unconfigured_mail_job_is_not_claimed_away(spy, monkeypatch, smtp_on):
    """Skipping for want of SMTP must leave the run available once it is set."""
    monkeypatch.delenv("SMTP_HOST", raising=False)
    sched.run_due(now=MONDAY_18)
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")

    sched.run_due(now=MONDAY_18.replace(minute=30))

    assert "daily" in spy


@pytest.mark.parametrize("env,expected", [
    ({"APP_ENV": "prod"}, True),
    ({"APP_ENV": "dev"}, False),
    ({}, False),
    ({"APP_ENV": "dev", "JOB_SCHEDULER_ENABLED": "1"}, True),
    ({"APP_ENV": "prod", "JOB_SCHEDULER_ENABLED": "0"}, False),
])
def test_is_enabled(monkeypatch, env, expected):
    monkeypatch.delenv("APP_ENV", raising=False)
    monkeypatch.delenv("JOB_SCHEDULER_ENABLED", raising=False)
    for k, v in env.items():
        monkeypatch.setenv(k, v)

    assert sched.is_enabled() is expected


def test_start_does_nothing_when_disabled(monkeypatch):
    monkeypatch.setenv("JOB_SCHEDULER_ENABLED", "0")

    assert sched.start() is None


def test_the_thread_actually_runs_a_tick(monkeypatch, spy):
    """End to end: start() -> thread -> a due job runs, without a cron in sight."""
    monkeypatch.setenv("JOB_SCHEDULER_ENABLED", "1")
    monkeypatch.setattr(sched, "TICK_SECONDS", 0.01)

    thread = sched.start()
    try:
        assert thread is not None and thread.daemon
        deadline = time.monotonic() + 5
        while "coverage" not in spy and time.monotonic() < deadline:
            time.sleep(0.01)
    finally:
        sched.stop()
        thread.join(timeout=5)

    assert "coverage" in spy
    assert not thread.is_alive()


def test_every_scheduled_job_is_callable_with_no_arguments():
    """Guards against a rename, or a required parameter, silently turning a
    scheduled job into a TypeError at 03:00 that nobody is watching for."""
    for job in sched.SCHEDULE:
        fn = sched._runner(job.name)
        assert callable(fn)
        inspect.signature(fn).bind()  # raises if any parameter is required
