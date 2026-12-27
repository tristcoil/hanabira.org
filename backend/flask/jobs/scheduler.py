"""
In-container job scheduler.

The schedule lives here and ships inside the flask image, so no crontab is
needed. One daemon
thread wakes every TICK_SECONDS, works out which jobs are overdue, and runs
them - same job functions the CLI runs, so `python3 -m jobs.send_notifications
<job>` stays a valid manual override.

Two things make this safe to run from a web process:

  * **Mongo claims the run, not the process.** Every attempt inserts a
    (job, occurrence) row behind a unique index, exactly the way
    notifications._claim_send caps sends per (user, type, period). A second
    gunicorn worker, two overlapping containers or a restart loop therefore cannot
    double-run a job - whoever loses the insert simply skips.
  * **A catch-up window, not a wall clock.** A container that boots at 19:00
    still runs the 17:00 job for that day, because "due" means the most recent
    scheduled occurrence is unclaimed and less than `catchup` old. Miss the
    window entirely and the occurrence is skipped rather than fired late,
    which matters for the jobs that send mail.

Nothing here sends anything the CLI would not: run_* functions carry their own
idempotency, and the mail jobs are skipped outright while SMTP is unconfigured.
"""

import logging
import os
import threading
from datetime import datetime, timedelta, timezone

from pymongo import ASCENDING, MongoClient

logger = logging.getLogger(__name__)

MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
_client = MongoClient(MONGO_URI)
runs_collection = _client["login_db"]["scheduled_job_runs"]

#: How often the thread looks for work. Well below the tightest catch-up
#: window, so a job cannot be missed between two ticks.
TICK_SECONDS = 300

#: Jobs that only write data. They must still run when SMTP is unconfigured -
#: coverage history and the word-list backfill are product features in their
#: own right, not just email fuel. Mirrors send_notifications.NON_SENDING_JOBS.
NON_SENDING_JOBS = ("coverage", "coverage_plans", "subtitle_library_seed")

#: How long a claim may sit unfinished before another process may take it over.
#: Only reached when a process died mid-job, so it needs to be comfortably
#: longer than the slowest job (the coverage pass over a large subtitle cache).
LEASE_TIMEOUT = timedelta(hours=3)


class Job:
    """One scheduled job: when it runs, and how late it may still start.

    `weekday` is a Python weekday (Monday=0) for weekly jobs, or None daily.
    `catchup` is how long after the scheduled moment the run is still wanted.
    """

    def __init__(self, name, hour=None, minute=0, weekday=None, catchup_hours=6, interval_minutes=None):
        self.name = name
        self.hour = hour
        self.minute = minute
        self.weekday = weekday
        self.interval = timedelta(minutes=interval_minutes) if interval_minutes else None
        # An interval job's catch-up is one interval: each occurrence is
        # claimed once and a missed one is simply superseded by the next.
        self.catchup = self.interval if self.interval else timedelta(hours=catchup_hours)

    def last_occurrence(self, now):
        """The most recent moment this job was scheduled to run, at or before now."""
        if self.interval:
            minutes = int(self.interval.total_seconds() // 60)
            floored = (now.hour * 60 + now.minute) // minutes * minutes
            return now.replace(hour=floored // 60, minute=floored % 60, second=0, microsecond=0)
        at = now.replace(
            hour=self.hour, minute=self.minute, second=0, microsecond=0
        )
        if self.weekday is None:
            return at if at <= now else at - timedelta(days=1)
        # Walk back to the most recent matching weekday that has already passed.
        back = (at.weekday() - self.weekday) % 7
        occurrence = at - timedelta(days=back)
        return occurrence if occurrence <= now else occurrence - timedelta(days=7)


#: The schedule the send_notifications docstring used to hand to crontab, in
#: UTC. Coverage runs first and gets a full day of catch-up: it backfills the
#: word lists /comprehensible ranks, so a container that was down at 03:00
#: should still do the day's pass rather than leave the library unranked.
SCHEDULE = (
    Job("coverage", hour=3, catchup_hours=24),
    # Runs after "coverage": that job has already refreshed the knowledge
    # signals plan completion reads, so this only has to compare.
    Job("coverage_plans", hour=4, catchup_hours=24),
    Job("weekly", hour=16, weekday=6, catchup_hours=6),   # Sunday
    Job("daily", hour=17, catchup_hours=6),
    # Movie Library catalog: imports missing films, so a fresh database fills
    # itself on boot. A no-op once complete. Last, because a first import takes
    # a while and the other jobs should not queue behind it.
    Job("subtitle_library_seed", interval_minutes=60),
)

_INDEX_READY = False


def _ensure_index():
    global _INDEX_READY
    if _INDEX_READY:
        return
    try:
        runs_collection.create_index(
            [("job", ASCENDING), ("occurrence", ASCENDING)], unique=True
        )
        _INDEX_READY = True
    except Exception as e:
        logger.warning("[SCHEDULER] index creation skipped: %s", e)


def claim(job_name, occurrence, now=None):
    """
    Claim the right to run (job, occurrence). False when somebody already has it.

    An upsert rather than a plain insert, deliberately: if the unique index is
    missing (Mongo not up yet at boot, a create_index that failed), a plain
    insert would succeed on every tick and re-run the job every five minutes.
    Only the caller whose upsert *inserted* the row owns the run.

    A claim is also a lease. `finish` stamps completedAt whether the job
    succeeded or raised, so an unstamped claim can only mean the process died
    mid-run - a deploy landing on 03:00, say - and after LEASE_TIMEOUT the run
    is handed to whoever asks next. Re-running is safe for every job here:
    the work is idempotent and the mail jobs claim per (user, kind, period)
    of their own, so nobody is mailed twice.
    """
    _ensure_index()
    now = now or datetime.now(timezone.utc)
    try:
        res = runs_collection.update_one(
            {"job": job_name, "occurrence": occurrence},
            {"$setOnInsert": {
                "job": job_name,
                "occurrence": occurrence,
                "claimedAt": now,
                "completedAt": None,
            }},
            upsert=True,
        )
        if res.upserted_id is not None:
            return True
        # Somebody else holds it - take it over only if they died holding it.
        stale = runs_collection.update_one(
            {
                "job": job_name,
                "occurrence": occurrence,
                "completedAt": None,
                "claimedAt": {"$lt": now - LEASE_TIMEOUT},
            },
            {"$set": {"claimedAt": now}},
        )
        return stale.modified_count == 1
    except Exception:
        return False


def finish(job_name, occurrence, outcome, now=None):
    """
    Close out a claim so it is never re-run.

    Called for a raised job too: a job that throws will throw again, and a
    bounded "never" beats retrying it every tick. Only a killed process leaves
    a claim open, which is exactly what the lease is for.
    """
    try:
        runs_collection.update_one(
            {"job": job_name, "occurrence": occurrence},
            {"$set": {
                "completedAt": now or datetime.now(timezone.utc),
                "outcome": outcome,
            }},
        )
    except Exception as e:
        logger.warning("[SCHEDULER] could not record %s outcome: %s", job_name, e)


def due_jobs(now=None):
    """Jobs whose most recent occurrence is inside its catch-up window."""
    now = now or datetime.now(timezone.utc)
    out = []
    for job in SCHEDULE:
        occurrence = job.last_occurrence(now)
        if now - occurrence <= job.catchup:
            out.append((job, occurrence))
    return out


def run_due(now=None) -> dict:
    """
    Run every due job that this process can claim. Returns what it ran.

    `now` is threaded through claim and finish rather than each of them reading
    the wall clock, so one pass reasons about a single instant - and so the
    lease is testable at all.
    """
    from modules.mailer import is_configured

    now = now or datetime.now(timezone.utc)
    ran = {}
    for job, occurrence in due_jobs(now):
        if job.name not in NON_SENDING_JOBS and not is_configured():
            continue  # SMTP unset - same skip the CLI applies
        key = occurrence.isoformat()
        if not claim(job.name, key, now=now):
            continue  # already claimed by another worker, tick or process
        try:
            stats = _runner(job.name)()
            ran[job.name] = stats
            finish(job.name, key, {"ok": True, "stats": _brief(stats)}, now=now)
            logger.info("[SCHEDULER] %s @ %s -> %s", job.name, occurrence, stats)
        except Exception as e:
            ran[job.name] = {"error": str(e)}
            finish(job.name, key, {"ok": False, "error": str(e)[:500]}, now=now)
            logger.exception("[SCHEDULER] %s failed: %s", job.name, e)
    return ran


def _brief(stats):
    """Job stats are small dicts of counters; anything else is not worth storing."""
    return stats if isinstance(stats, dict) else {"result": str(stats)[:200]}


def _runner(name):
    """Late import so a broken optional module cannot stop the app booting."""
    if name == "coverage":
        from modules.coverage_history import run_coverage_snapshot_job
        return run_coverage_snapshot_job
    if name == "coverage_plans":
        from modules.item_coverage import run_coverage_plans_job
        return run_coverage_plans_job
    if name == "subtitle_library_seed":
        from scripts.seed_subtitle_library import seed_missing
        return seed_missing
    from modules import notifications
    return {
        "daily": notifications.run_daily_due_job,
        "weekly": notifications.run_weekly_digest_job,
    }[name]


#: Set to unwind the loop. The thread is a daemon so production never needs
#: this, but a scheduler you cannot stop is one that keeps firing real jobs
#: after a test finishes with it.
_stop_event = threading.Event()


def _loop():
    while not _stop_event.is_set():
        try:
            run_due()
        except Exception as e:
            # Never let the scheduler thread die - it does not come back.
            logger.exception("[SCHEDULER] tick failed (continuing): %s", e)
        # wait(), not sleep(): a stop is honoured at once instead of up to a
        # full tick later.
        _stop_event.wait(TICK_SECONDS)


def stop():
    """Ask the scheduler thread to finish its tick and exit."""
    _stop_event.set()


def is_enabled() -> bool:
    """
    On in prod, off elsewhere, and JOB_SCHEDULER_ENABLED overrides either way.

    A dev machine should not quietly start tokenizing the subtitle cache or
    mailing users because somebody ran the container.
    """
    override = os.environ.get("JOB_SCHEDULER_ENABLED")
    if override is not None:
        return override.strip().lower() in ("1", "true", "yes", "on")
    return os.environ.get("APP_ENV", "").lower() == "prod"


def start():
    """Start the scheduler thread. Safe to call once at import time."""
    if not is_enabled():
        logger.info("[SCHEDULER] disabled (APP_ENV=%s)", os.environ.get("APP_ENV"))
        return None
    _stop_event.clear()
    thread = threading.Thread(target=_loop, daemon=True, name="job-scheduler")
    thread.start()
    logger.info(
        "[SCHEDULER] started - %s", ", ".join(
            (f"{j.name}@every{int(j.interval.total_seconds() // 60)}m" if j.interval
             else f"{j.name}@{j.hour:02d}:{j.minute:02d}Z") for j in SCHEDULE
        )
    )
    return thread
