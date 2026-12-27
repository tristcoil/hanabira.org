#!/usr/bin/env python3
"""
Notification job runner (BEST_ON_MARKET_INSIGHTS §1).

**These jobs run on their own, inside the container** - jobs/scheduler.py holds
the schedule and starts with the app, so no crontab is needed. This module
is the manual override: use it to force a job now, or to check what one would
do, from backend/flask:

    python3 -m jobs.send_notifications daily
    python3 -m jobs.send_notifications weekly
    python3 -m jobs.send_notifications coverage   # snapshot only, sends nothing
    python3 -m jobs.send_notifications all --dry-run

Running a job here does not consume the scheduler's claim for the day, and the
scheduler running one does not block this - both are safe because the work
itself is idempotent: each (user, type, period) can only be claimed once, so a
retry, a manual run or an overlapping scheduled run cannot double-send.
"""

import argparse
import logging
import sys

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s : %(message)s",
)
logger = logging.getLogger("jobs.send_notifications")

JOBS = ("coverage", "coverage_plans", "subtitle_library_seed", "daily", "weekly")

#: Jobs that only write data. They must still run when SMTP is unconfigured -
#: coverage history and plan completion are product features in their own
#: right, not just email fuel. Plan completion in particular drives an in-app
#: celebration that must work with every notification channel switched off.
NON_SENDING_JOBS = ("coverage", "coverage_plans", "subtitle_library_seed")


def main() -> int:
    parser = argparse.ArgumentParser(description="Send Hanabira notification emails")
    parser.add_argument("job", choices=(*JOBS, "all"))
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Count who would be mailed without sending or claiming",
    )
    args = parser.parse_args()

    from modules.notifications import (
        run_daily_due_job,
        run_weekly_digest_job,
    )
    from modules.coverage_history import run_coverage_snapshot_job
    from modules.item_coverage import run_coverage_plans_job
    from modules.mailer import is_configured
    from scripts.seed_subtitle_library import seed_missing

    runners = {
        "coverage": run_coverage_snapshot_job,
        "coverage_plans": run_coverage_plans_job,
        "subtitle_library_seed": seed_missing,
        "daily": run_daily_due_job,
        "weekly": run_weekly_digest_job,
    }
    selected = JOBS if args.job == "all" else (args.job,)

    if not is_configured() and not args.dry_run:
        sending = [j for j in selected if j not in NON_SENDING_JOBS]
        if sending:
            logger.error(
                "SMTP is not configured (need SMTP_HOST and MAIL_FROM). "
                "See docs/NOTIFICATIONS_SETUP.md. Skipping: %s",
                ", ".join(sending),
            )
            selected = tuple(j for j in selected if j in NON_SENDING_JOBS)
            if not selected:
                return 2

    failed = False
    for name in selected:
        try:
            stats = runners[name](dry_run=args.dry_run)
            logger.info("%s%s -> %s", name, " (dry run)" if args.dry_run else "", stats)
        except Exception as e:
            logger.exception("%s job failed: %s", name, e)
            failed = True

    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
