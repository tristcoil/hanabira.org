"""Streaks, vacations, freezes and achievements behind /user-dashboard
(modules/login_streak.py).

Run: .venv/bin/python -m pytest tests/test_dash_streaks.py -q  (from backend/flask)

Every number pinned here is one a learner reads on the dashboard and can check
against their own calendar:

  * a vacation credits only days that have arrived and that it was planned
    for in advance - planning one must not lift Best Daily or the freeze
    allowance today, and a backdated one must not fill an old gap;
  * cancelling a running vacation ends it early and keeps the days taken;
  * the "gaps" offered for a freeze are real gaps, never days before the
    account existed (the same rule as StreakRepairBanner's deriveGap);
  * the "next freeze" countdown and the "freeze earned" toast follow the one
    milestone rule /user-data counts the allowance with;
  * vacation dates compare as dates, so an old unpadded 2026-9-5 credits its
    own days and lists, ends and refuses like any other;
  * every gap listed is one repair-streak accepts and that reconnects two
    runs - checked against a brute-force reading of the rule;
  * each vacation's `action` is exactly what DELETE then does.
"""
import random
import sys
from datetime import datetime, timedelta
from pathlib import Path

import mongomock
import pytest
from bson import ObjectId
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.login_streak as ls  # noqa: E402

USER = "google-oauth2|test"
AUTH = {"Authorization": "Bearer fake.token.here"}


def day(offset):
    """UTC day string `offset` days from today (negative = in the past)."""
    return (datetime.utcnow() + timedelta(days=offset)).strftime("%Y-%m-%d")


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


class _ClockMeta(type):
    # login_streak checks isinstance(createdAt, datetime): a plain datetime
    # read back from the database must still pass for the stopped class
    def __instancecheck__(cls, obj):
        return isinstance(obj, datetime)


@pytest.fixture
def clock(monkeypatch):
    """clock(now) stops login_streak's UTC clock at `now`, for the dates whose
    zero padding matters (2026-9-5 against 2026-10-23 as strings)."""
    def stop(now):
        class Stopped(datetime, metaclass=_ClockMeta):
            @classmethod
            def utcnow(cls):
                return now
        monkeypatch.setattr(ls, "datetime", Stopped)
    return stop


def logins(client, *offsets):
    client.db["logins"].insert_many(
        [{"userId": USER, "date": day(o), "count": 1} for o in offsets]
    )


def vacation(client, start, end, created=0, active=True, user=USER):
    """A stored vacation period; `created` is the day offset it was planned on."""
    return client.db["vacation_periods"].insert_one({
        "userId": user,
        "startDate": day(start),
        "endDate": day(end),
        "active": active,
        "createdAt": datetime.utcnow() + timedelta(days=created),
    }).inserted_id


def streak(client):
    res = client.get("/f-api/v1/streak-with-vacation/me", headers=AUTH)
    assert res.status_code == 200
    return res.get_json()


def user_data(client):
    res = client.get("/f-api/v1/user-data", headers=AUTH)
    assert res.status_code == 200
    return res.get_json()


def plan(client, start, end):
    return client.post(
        "/f-api/v1/vacation-mode",
        json={"startDate": day(start), "endDate": day(end)},
        headers=AUTH,
    )


def cancel(client, vacation_id):
    return client.delete(f"/f-api/v1/vacation-mode/{vacation_id}", headers=AUTH)


def eligibility(client):
    res = client.post("/f-api/v1/repair-streak/check-eligibility", json={}, headers=AUTH)
    assert res.status_code == 200
    return res.get_json()


def gaps(client):
    return [d["daysAgo"] for d in eligibility(client)["repairableDates"]]


def derive_gap(res):
    """Python port of deriveGap in src/components/StreakRepairBanner.tsx."""
    if not res.get("eligible"):
        return None
    by_day = {d["daysAgo"]: d["date"] for d in res["repairableDates"]}
    if 1 not in by_day:
        return None
    dates, k = [], 1
    while k in by_day:
        dates.append(by_day[k])
        k += 1
    if k > 7:
        return None
    return {"dates": dates, "length": k - 1}


def check_rewards(client):
    res = client.post("/f-api/v1/check-freeze-rewards", json={}, headers=AUTH)
    assert res.status_code == 200
    return res.get_json()


def achievements(client):
    res = client.get("/f-api/v1/achievements", headers=AUTH)
    assert res.status_code == 200
    return {a["id"]: a for a in res.get_json()["achievements"]}


# ---------------------------------------------------------------------------
# Which days a vacation credits
# ---------------------------------------------------------------------------

class TestVacationCredit:
    def test_planned_days_do_not_lift_best_daily_or_the_freeze_allowance(self, client):
        logins(client, *range(-9, 1))  # a 10-day run through today
        vacation(client, 1, 30)        # planned today, from tomorrow
        s = streak(client)
        assert s["currentStreak"] == 10
        assert s["longestStreak"] == 10  # was 40
        assert s["vacationDays"] == 0
        assert s["freezesRemaining"] == 3  # was 4 (the 30-day milestone)
        u = user_data(client)
        assert u["longestStreak"] == 10
        assert u["maxFreezes"] == 3

    def test_planned_weeks_do_not_lift_the_weekly_best(self, client):
        logins(client, 0)
        assert streak(client)["longestWeeklyStreak"] == 1
        vacation(client, 1, 30)
        assert streak(client)["longestWeeklyStreak"] == 1

    def test_planned_days_cannot_buy_a_freeze(self, client):
        # 30 future vacation days used to unlock the 4th freeze immediately.
        logins(client, *range(-9, 1), -15)
        vacation(client, 1, 30)
        client.db["users"].insert_one({"userId": USER, "usedFreezes": 3})
        res = client.post("/f-api/v1/use-streak-freeze", json={"date": day(-12)}, headers=AUTH)
        assert res.status_code == 400
        assert res.get_json()["error"] == "No streak freezes available"

    def test_a_running_vacation_credits_the_days_so_far(self, client):
        logins(client, *range(-10, -3))       # -10..-4
        vacation(client, -3, 10, created=-4)  # planned the day before it began
        s = streak(client)
        assert s["currentStreak"] == 11  # -10..today
        assert s["longestStreak"] == 11  # not 21
        assert s["onVacationToday"] is True
        u = user_data(client)
        assert (u["currentStreak"], u["longestStreak"]) == (11, 11)

    def test_a_backdated_vacation_does_not_fill_an_old_gap(self, client):
        # A 60-day run that ended 11 days ago, and a vacation typed in today
        # to cover the 10 days since (the API used to accept that).
        logins(client, *range(-70, -10), 0)
        vacation(client, -10, -1, created=0)
        s = streak(client)
        assert s["currentStreak"] == 1  # was 71
        assert s["longestStreak"] == 60
        assert s["vacationDays"] == 0


# ---------------------------------------------------------------------------
# Planning a vacation (POST /vacation-mode)
# ---------------------------------------------------------------------------

class TestPlanVacation:
    def test_a_start_in_the_past_is_refused_and_today_is_allowed(self, client):
        res = plan(client, -10, -1)
        assert res.status_code == 400
        assert "past" in res.get_json()["error"]
        assert plan(client, -1, 3).status_code == 400
        assert client.db["vacation_periods"].count_documents({}) == 0
        assert plan(client, 0, 2).status_code == 200

    def test_one_period_is_still_capped_at_30_days(self, client):
        assert plan(client, 1, 31).status_code == 400
        assert plan(client, 1, 30).status_code == 200

    def test_back_to_back_periods_are_capped_per_rolling_year(self, client):
        assert plan(client, 1, 30).status_code == 200
        assert plan(client, 31, 60).status_code == 200  # 60 days: the cap
        res = plan(client, 61, 61)
        assert res.status_code == 400
        assert "60 days" in res.get_json()["error"]
        # once the window has rolled past them there is room again
        assert plan(client, 400, 429).status_code == 200

    def test_planning_out_of_order_cannot_beat_the_cap(self, client):
        assert plan(client, 200, 229).status_code == 200
        assert plan(client, 1, 30).status_code == 200
        # The 365 days from tomorrow would hold all three periods (90 days),
        # though each window ending on this one's last day holds only 60.
        assert plan(client, 100, 129).status_code == 400

    def test_dates_are_stored_zero_padded(self, client):
        today = datetime.utcnow()
        first = (today.replace(day=1) + timedelta(days=32)).replace(day=1)
        unpadded = f"{first.year}-{first.month}-1"
        res = client.post(
            "/f-api/v1/vacation-mode",
            json={"startDate": unpadded, "endDate": unpadded},
            headers=AUTH,
        )
        assert res.status_code == 200
        assert client.db["vacation_periods"].find_one()["startDate"] == first.strftime("%Y-%m-%d")


# ---------------------------------------------------------------------------
# Listing vacations (GET /vacation-mode)
# ---------------------------------------------------------------------------

class TestListVacations:
    def _three(self, client):
        vacation(client, -20, -15, created=-21)  # past
        vacation(client, -2, 3, created=-3)      # running
        vacation(client, 5, 9)                   # upcoming

    def test_the_default_is_still_a_list_and_carries_a_status(self, client):
        self._three(client)
        body = client.get("/f-api/v1/vacation-mode", headers=AUTH).get_json()
        assert isinstance(body, list)
        assert [v["status"] for v in body] == ["past", "active", "upcoming"]
        assert all({"_id", "startDate", "endDate", "createdAt"} <= set(v) for v in body)

    def test_the_allowance_is_opt_in(self, client):
        self._three(client)
        body = client.get("/f-api/v1/vacation-mode?include=allowance", headers=AUTH).get_json()
        assert len(body["periods"]) == 3
        assert body["allowance"] == {
            "maxDaysPerPeriod": 30,
            "maxDaysPerYear": 60,
            "windowDays": 365,
            "daysUsedLastYear": 9,  # 6 past + 3 of the running one
            "daysPlanned": 8,       # 3 still ahead in it + 5 upcoming
        }


# ---------------------------------------------------------------------------
# Cancelling a vacation (DELETE /vacation-mode/<id>)
# ---------------------------------------------------------------------------

class TestCancelVacation:
    def test_ending_a_running_vacation_keeps_the_days_already_taken(self, client):
        logins(client, *range(-10, -3))
        vid = vacation(client, -3, 6, created=-4)
        logins(client, 0)  # back today
        assert streak(client)["currentStreak"] == 11
        res = cancel(client, vid)
        assert res.status_code == 200
        body = res.get_json()
        assert body["outcome"] == "ended_early"
        assert body["endDate"] == day(-1)
        doc = client.db["vacation_periods"].find_one({"_id": vid})
        assert doc["active"] is True
        assert doc["endDate"] == day(-1)
        assert doc["plannedEndDate"] == day(6)
        assert streak(client)["currentStreak"] == 11  # was 1

    def test_a_vacation_that_is_over_cannot_be_cancelled(self, client):
        vid = vacation(client, -9, -5, created=-10)
        res = cancel(client, vid)
        assert res.status_code == 409
        assert res.get_json()["error"]
        doc = client.db["vacation_periods"].find_one({"_id": vid})
        assert doc["active"] is True and doc["endDate"] == day(-5)

    def test_the_409_is_true_for_any_past_vacation(self, client):
        # A backdated vacation never credited a day, so the old "its days stay
        # part of your streak" was false for it.
        logins(client, 0)
        vid = vacation(client, -9, -5, created=0)
        res = cancel(client, vid)
        assert res.status_code == 409
        assert res.get_json()["error"] == "This vacation is already over and can't be changed."

    def test_each_listed_action_is_what_delete_then_does(self, client):
        ids = {
            "past": vacation(client, -9, -5, created=-10),
            "running": vacation(client, -2, 3, created=-3),
            "starts today": vacation(client, 0, 4),
            "upcoming": vacation(client, 5, 9),
        }
        listed = {v["_id"]: (v["status"], v["action"])
                  for v in client.get("/f-api/v1/vacation-mode", headers=AUTH).get_json()}
        assert listed == {
            str(ids["past"]): ("past", None),
            str(ids["running"]): ("active", "end_early"),
            # running today, yet removed outright: the button follows action
            str(ids["starts today"]): ("active", "cancel"),
            str(ids["upcoming"]): ("upcoming", "cancel"),
        }
        outcome = {"end_early": (200, "ended_early"), "cancel": (200, "cancelled"), None: (409, None)}
        for name, vid in ids.items():
            res = cancel(client, vid)
            assert (res.status_code, res.get_json().get("outcome")) == outcome[listed[str(vid)][1]], name

    def test_the_allowance_view_lists_the_action_too(self, client):
        vacation(client, -2, 3, created=-3)
        body = client.get("/f-api/v1/vacation-mode?include=allowance", headers=AUTH).get_json()
        assert [(v["status"], v["action"]) for v in body["periods"]] == [("active", "end_early")]

    def test_an_upcoming_vacation_is_removed(self, client):
        vid = vacation(client, 3, 7)
        res = cancel(client, vid)
        assert res.status_code == 200
        assert res.get_json()["outcome"] == "cancelled"
        assert client.db["vacation_periods"].find_one({"_id": vid})["active"] is False
        assert client.get("/f-api/v1/vacation-mode", headers=AUTH).get_json() == []

    def test_a_vacation_starting_today_is_removed(self, client):
        vid = vacation(client, 0, 4)
        assert cancel(client, vid).get_json()["outcome"] == "cancelled"
        assert client.db["vacation_periods"].find_one({"_id": vid})["active"] is False

    def test_someone_elses_or_a_missing_vacation_is_not_found(self, client):
        theirs = vacation(client, 3, 7, user="someone-else")
        assert cancel(client, theirs).status_code == 404
        assert cancel(client, ObjectId()).status_code == 404
        assert client.db["vacation_periods"].find_one({"_id": theirs})["active"] is True


# ---------------------------------------------------------------------------
# Gaps offered for repair / freeze (POST /repair-streak/check-eligibility)
# ---------------------------------------------------------------------------

class TestRealGaps:
    def test_a_brand_new_account_has_no_gaps(self, client):
        logins(client, 0)
        res = eligibility(client)
        assert res["eligible"] is False
        assert res["repairableDates"] == []

    def test_days_before_the_first_login_are_not_gaps(self, client):
        logins(client, -3, 0)
        assert gaps(client) == [1, 2]

    def test_a_long_absence_has_nothing_to_reconnect(self, client):
        logins(client, *range(-40, -9), 0)
        assert gaps(client) == []

    def test_a_gap_filling_the_whole_window_is_listed_but_not_bannered(self, client):
        # Seven repairs reconnect today with the run that ends 8 days ago, so
        # the gap is real and listed. The banner keeps its own "k > 7" rule.
        logins(client, *range(-20, -7), 0)
        res = eligibility(client)
        assert [d["daysAgo"] for d in res["repairableDates"]] == [1, 2, 3, 4, 5, 6, 7]
        assert derive_gap(res) is None

    def test_a_gap_at_the_edge_of_the_window_is_listed(self, client):
        # The reviewer's probe: 1-4 and 8+ credited, 5-7 missed returned []
        # for the one day the gap's oldest missed day was 7 days back.
        logins(client, *range(-20, -7), -4, -3, -2, -1, 0)
        assert gaps(client) == [5, 6, 7]

    def test_any_credit_the_day_before_the_window_closes_the_gap(self, client):
        logins(client, *range(-20, -8), -3, -2, -1, 0)
        client.db["streak_freezes"].insert_one({"userId": USER, "date": day(-8)})
        assert gaps(client) == [4, 5, 6, 7]

    def test_a_run_still_open_past_the_window_is_not_a_gap(self, client):
        # day 8 is missed too, and can never be repaired (1-7 days only)
        logins(client, *range(-20, -8), -4, -3, -2, -1, 0)
        assert gaps(client) == []

    def test_no_gap_is_listed_behind_a_break(self, client):
        # The reviewer's probe: credited 0-1, day 2 inside a vacation range
        # that credits nothing, day 3 missed, 4+ credited gave [3] - and
        # freezing day 3 spent a freeze while the streak stayed at 2.
        logins(client, *range(-20, -3), -1, 0)
        vacation(client, -2, -2, created=0)
        assert gaps(client) == []
        assert streak(client)["currentStreak"] == 2

    def test_a_new_run_starts_at_the_next_credited_day_after_a_break(self, client):
        logins(client, *range(-20, -5), -4, -1, 0)
        vacation(client, -2, -2, created=0)
        # 3 sits behind the break; 5 joins day 4 to the run from day 6
        assert gaps(client) == [5]

    def test_an_older_gap_between_two_runs_is_listed(self, client):
        logins(client, *range(-20, -4), -2, -1, 0)
        assert gaps(client) == [3, 4]

    def test_a_fresh_break_reads_the_same_on_the_banner(self, client):
        logins(client, *range(-20, -2), 0)
        res = eligibility(client)
        assert [d["daysAgo"] for d in res["repairableDates"]] == [1, 2]
        assert derive_gap(res) == {"dates": [day(-1), day(-2)], "length": 2}

    def test_freeze_repair_and_vacation_days_are_credit(self, client):
        logins(client, *range(-20, -6), 0)
        client.db["streak_freezes"].insert_one({"userId": USER, "date": day(-6)})
        client.db["streak_repairs"].insert_one({"userId": USER, "date": day(-5)})
        vacation(client, -4, -3, created=-5)
        assert gaps(client) == [1, 2]

    def test_a_backdated_vacation_blocks_instead_of_reconnecting(self, client):
        # Days 3-4 are inside a vacation range (repair and freeze refuse
        # them) that credits nothing, so filling 1-2 reconnects nothing.
        logins(client, *range(-20, -4), 0)
        vacation(client, -4, -3, created=0)
        assert gaps(client) == []

    def test_a_freeze_before_the_first_login_is_refused(self, client):
        logins(client, -2, 0)
        res = client.post("/f-api/v1/use-streak-freeze", json={"date": day(-4)}, headers=AUTH)
        assert res.status_code == 400
        assert "first login" in res.get_json()["error"]
        res = client.post("/f-api/v1/use-streak-freeze", json={"date": day(-1)}, headers=AUTH)
        assert res.status_code == 200
        assert streak(client)["currentStreak"] == 3


# ---------------------------------------------------------------------------
# Freeze milestones: the countdown and the "freeze earned" toast
# ---------------------------------------------------------------------------

class TestFreezeMilestones:
    def test_the_countdown_runs_from_the_current_streak(self, client):
        logins(client, *range(-40, -15), -1, 0)  # best 25 long ago, now 2
        u = user_data(client)
        assert (u["longestStreak"], u["currentStreak"]) == (25, 2)
        assert u["nextMilestone"] == 30
        assert u["daysToNextMilestone"] == 28  # was 5

    def test_below_any_milestone_a_check_writes_nothing(self, client):
        logins(client, *range(-4, 1))
        res = check_rewards(client)
        assert res["rewardAwarded"] is False
        assert res["currentStreak"] == 5
        assert client.db["users"].count_documents({}) == 0

    def test_a_new_milestone_is_reported_once(self, client):
        logins(client, *range(-29, 1))
        first = check_rewards(client)
        assert first["rewardAwarded"] is True
        assert first["milestone"] == 30
        assert first["currentStreak"] == 30
        assert check_rewards(client)["rewardAwarded"] is False
        doc = client.db["users"].find_one({"userId": USER})
        assert doc["lastMilestone"] == 30
        assert "maxFreezes" not in doc  # the old dead counter
        # the freeze it announced is the one /user-data counts
        assert user_data(client)["maxFreezes"] == 4

    def test_vacation_days_count_toward_a_milestone(self, client):
        logins(client, *range(-29, -9), 0)    # 20 login days, then today
        vacation(client, -9, -1, created=-10)  # 9 vacation days between
        res = check_rewards(client)
        assert res["rewardAwarded"] is True
        assert res["milestone"] == 30
        assert res["currentStreak"] == 30

    def test_milestones_past_100_are_reported(self, client):
        client.db["users"].insert_one({"userId": USER, "lastMilestone": 100})
        logins(client, *range(-149, 1))
        res = check_rewards(client)
        assert res["rewardAwarded"] is True
        assert res["milestone"] == 150

    def test_an_older_runs_milestone_is_recorded_but_not_news(self, client):
        # Best 45 long ago, never announced; the current run is back at 30.
        logins(client, *range(-80, -35), *range(-29, 1))
        res = check_rewards(client)
        assert res["rewardAwarded"] is False
        assert res["currentStreak"] == 30
        assert client.db["users"].find_one({"userId": USER})["lastMilestone"] == 30


# ---------------------------------------------------------------------------
# Achievements
# ---------------------------------------------------------------------------

class TestAchievementRules:
    def test_planning_a_vacation_does_not_unlock_vacation_scholar(self, client):
        logins(client, 0)
        assert plan(client, 0, 5).status_code == 200
        assert achievements(client)["vacation_scholar"]["unlocked"] is False

    def test_studying_on_a_later_vacation_day_unlocks_it(self, client):
        vacation(client, -2, 3, created=-3)
        logins(client, -1)
        assert achievements(client)["vacation_scholar"]["unlocked"] is True

    def test_a_cancelled_vacation_does_not_count(self, client):
        vacation(client, -2, 3, created=-3, active=False)
        logins(client, -1)
        assert achievements(client)["vacation_scholar"]["unlocked"] is False

    def test_dedicated_reader_counts_reading_days(self, client):
        reading = client.db["activity_tracking"]
        reading.insert_many(
            [{"userId": USER, "activityType": "reading", "date": day(-i), "duration": 5}
             for i in range(119)]
            # a second reader crediting the same day counts once, and a game
            # event without reading time is not a reading day
            + [{"userId": USER, "activityType": "reading", "date": day(0), "duration": 6},
               {"userId": USER, "activityType": "reading", "date": day(-200), "count": 1}]
        )
        got = achievements(client)
        assert got["first_reading"]["unlocked"] is True
        assert got["dedicated_reader_600"]["unlocked"] is False
        assert got["dedicated_reader_600"]["description"] == "Read for 5+ minutes on 120 different days"
        reading.insert_one({"userId": USER, "activityType": "reading", "date": day(-150), "duration": 5})
        assert achievements(client)["dedicated_reader_600"]["unlocked"] is True


# ---------------------------------------------------------------------------
# Old unpadded vacation docs: before POST /vacation-mode zero-padded its
# dates, a direct API call could store "2026-9-5", which sorts after every
# October day as a string
# ---------------------------------------------------------------------------

def login_days(client, *dates):
    client.db["logins"].insert_many([{"userId": USER, "date": d, "count": 1} for d in dates])


def old_vacation(client, start, end, created):
    """A vacation stored with its dates exactly as they were typed."""
    return client.db["vacation_periods"].insert_one({
        "userId": USER, "startDate": start, "endDate": end, "active": True, "createdAt": created,
    }).inserted_id


SEPT_TO_OCT_5 = [f"2026-09-{d:02d}" for d in range(20, 31)] + [f"2026-10-{d:02d}" for d in range(1, 6)]


class TestUnpaddedDates:
    def test_credit_days_compare_as_dates(self):
        # As strings, max/min picked 2026-9-5 .. 2026-10-23: 49 days
        assert ls.vacation_credit_days({"startDate": "2026-9-5", "endDate": "2026-9-9"}, until="2026-10-23") == [
            "2026-09-05", "2026-09-06", "2026-09-07", "2026-09-08", "2026-09-09"]
        # the planned-day cut compares as a date too ("2026-9-5" > "2026-09-07")
        planned = {"startDate": "2026-9-5", "endDate": "2026-9-9", "createdAt": datetime(2026, 9, 7, 15)}
        assert ls.vacation_credit_days(planned, until="2026-10-23") == ["2026-09-07", "2026-09-08", "2026-09-09"]
        # and so does the cut at today ("2026-10-9" > "2026-10-23")
        assert ls.vacation_credit_days({"startDate": "2026-10-7", "endDate": "2026-10-9"}, until="2026-10-23") == [
            "2026-10-07", "2026-10-08", "2026-10-09"]
        assert ls.vacation_credit_days({"startDate": "2026-10-20", "endDate": "2026-10-30"}, until="2026-10-23") == [
            "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23"]

    def test_an_old_unpadded_vacation_credits_only_its_own_days(self, client, clock):
        clock(datetime(2026, 10, 23, 12))
        login_days(client, "2026-09-01", "2026-09-02", "2026-09-03", "2026-09-04", "2026-10-23")
        old_vacation(client, "2026-9-5", "2026-9-9", created=datetime(2026, 9, 1, 8))
        s = streak(client)
        assert s["currentStreak"] == 1  # was 53: every day from 9-5 through today
        assert s["longestStreak"] == 9  # four login days, then the five vacation days
        assert s["vacationDays"] == 5
        u = user_data(client)
        assert (u["currentStreak"], u["longestStreak"]) == (1, 9)

    def test_old_unpadded_vacations_list_end_and_refuse_as_dates(self, client, clock):
        clock(datetime(2026, 10, 23, 12))
        past = old_vacation(client, "2026-9-5", "2026-9-9", created=datetime(2026, 9, 1))
        running = old_vacation(client, "2026-10-9", "2026-11-2", created=datetime(2026, 10, 1))
        upcoming = old_vacation(client, "2026-11-5", "2026-11-9", created=datetime(2026, 10, 1))
        listed = {v["_id"]: (v["status"], v["action"])
                  for v in client.get("/f-api/v1/vacation-mode", headers=AUTH).get_json()}
        # As strings the first two read "upcoming", and DELETE removed both -
        # the running one's 14 days with it.
        assert listed == {str(past): ("past", None), str(running): ("active", "end_early"),
                          str(upcoming): ("upcoming", "cancel")}
        assert cancel(client, past).status_code == 409
        assert client.db["vacation_periods"].find_one({"_id": past})["active"] is True
        assert cancel(client, running).get_json()["outcome"] == "ended_early"
        assert client.db["vacation_periods"].find_one({"_id": running})["endDate"] == "2026-10-22"
        assert cancel(client, upcoming).get_json()["outcome"] == "cancelled"

    def test_a_day_inside_an_old_unpadded_vacation_is_a_break_everywhere(self, client, clock):
        # Typed in on 10-10 for 10-6..10-9, it credits nothing: those days are
        # breaks, and repair and freeze refuse them by the same parsed test.
        # As strings the range query missed the doc and 10-6..10-11 were all
        # listed - and repairable, and freezable.
        clock(datetime(2026, 10, 12, 12))
        login_days(client, *SEPT_TO_OCT_5, "2026-10-12")
        old_vacation(client, "2026-10-6", "2026-10-9", created=datetime(2026, 10, 10, 9))
        assert gaps(client) == []
        res = client.post("/f-api/v1/repair-streak", json={"date": "2026-10-08"}, headers=AUTH)
        assert res.status_code == 400
        assert res.get_json()["details"] == [{"date": "2026-10-08", "error": "Covered by vacation"}]
        res = client.post("/f-api/v1/use-streak-freeze", json={"date": "2026-10-08"}, headers=AUTH)
        assert res.status_code == 400
        assert res.get_json()["error"] == "Date covered by vacation"

    def test_an_old_unpadded_vacation_that_credits_closes_the_gap_at_its_end(self, client, clock):
        clock(datetime(2026, 10, 12, 12))
        login_days(client, *SEPT_TO_OCT_5, "2026-10-12")
        old_vacation(client, "2026-10-6", "2026-10-9", created=datetime(2026, 10, 1, 9))
        assert gaps(client) == [1, 2]  # 10-11 and 10-10: the vacation covers 10-6..10-9
        res = client.post("/f-api/v1/repair-streak", json={"dates": ["2026-10-11", "2026-10-10"]}, headers=AUTH)
        assert res.status_code == 200 and res.get_json()["errors"] == []
        assert streak(client)["currentStreak"] == 23  # 09-20 through 10-12


# ---------------------------------------------------------------------------
# POST /repair-streak
# ---------------------------------------------------------------------------

class TestRepairStreak:
    def test_a_day_before_the_first_login_is_refused(self, client):
        logins(client, -2, 0)
        res = client.post("/f-api/v1/repair-streak", json={"dates": [day(-4), day(-1)]}, headers=AUTH)
        assert res.status_code == 200
        body = res.get_json()
        assert body["repairedDates"] == [day(-1)]
        assert body["errors"] == [{"date": day(-4), "error": "Before your first login"}]
        assert client.db["streak_repairs"].count_documents({"date": day(-4)}) == 0

    def test_an_account_with_no_login_repairs_nothing(self, client):
        res = client.post("/f-api/v1/repair-streak", json={"date": day(-1)}, headers=AUTH)
        assert res.status_code == 400
        assert res.get_json()["details"] == [{"date": day(-1), "error": "Before your first login"}]

    def test_an_unpadded_date_is_stored_padded(self, client, clock):
        clock(datetime(2026, 10, 8, 12))
        login_days(client, "2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04",
                   "2026-10-06", "2026-10-07", "2026-10-08")
        assert gaps(client) == [3]
        res = client.post("/f-api/v1/repair-streak", json={"date": "2026-10-5"}, headers=AUTH)
        assert res.status_code == 200
        assert res.get_json()["repairedDates"] == ["2026-10-05"]
        assert client.db["streak_repairs"].find_one()["date"] == "2026-10-05"
        # Stored as typed, the current streak skipped it and stayed at 3.
        assert streak(client)["currentStreak"] == 8
        assert gaps(client) == []
        again = client.post("/f-api/v1/repair-streak", json={"dates": ["2026-10-05", "2026-10-5"]}, headers=AUTH)
        assert again.status_code == 400
        assert [e["error"] for e in again.get_json()["details"]] == ["Already repaired", "Already repaired"]


# ---------------------------------------------------------------------------
# The gap rule, against a brute-force reading of it
# ---------------------------------------------------------------------------

class TestGapRule:
    NOW = datetime(2026, 10, 23, 12)

    def ago(self, k):
        return (self.NOW - timedelta(days=k)).strftime("%Y-%m-%d")

    def test_listed_gaps_are_exactly_the_real_ones_and_all_fillable(self, client, clock):
        """Over random calendars (logins, repairs, freezes, credited and
        backdated vacations): a missed day 1-7 days back is listed exactly
        when the missed days around it reach a credited day on the older side
        (8 days back at most) and a credited day or yesterday on the newer
        side, with no day nobody may fill in between. Every listed day is then
        taken by use-streak-freeze or repair-streak, and once all are filled
        none is left."""
        clock(self.NOW)
        rng = random.Random(20261023)
        for case in range(300):
            for name in ("logins", "streak_repairs", "streak_freezes", "vacation_periods", "users"):
                client.db[name].delete_many({})
            first = None if rng.random() < 0.05 else rng.randint(0, 14)
            logged = set() if first is None else {first} | {k for k in range(first) if rng.random() < 0.5}
            extra = [k for k in range(1, 12) if rng.random() < 0.1]
            repaired, frozen = set(extra[::2]), set(extra[1::2])
            vacations = []  # (start, end, created) in days ago
            for _ in range(rng.randint(0, 2)):
                start = rng.randint(1, 12)
                vacations.append((start, rng.randint(-3, start), rng.randint(0, start + 3)))

            for k in logged:
                client.db["logins"].insert_one({"userId": USER, "date": self.ago(k), "count": 1})
            for k in repaired:
                client.db["streak_repairs"].insert_one({"userId": USER, "date": self.ago(k)})
            for k in frozen:
                client.db["streak_freezes"].insert_one({"userId": USER, "date": self.ago(k)})
            for start, end, created in vacations:
                client.db["vacation_periods"].insert_one({
                    "userId": USER, "startDate": self.ago(start), "endDate": self.ago(end),
                    "active": True, "createdAt": self.NOW - timedelta(days=created)})

            def credited(k):
                return (k in logged or k in repaired or k in frozen
                        or any(max(e, 0) <= k <= min(s, c) for s, e, c in vacations))

            def unfillable(k):
                return first is None or k > first or any(e <= k <= s for s, e, _c in vacations)

            expected = []
            for d in range(1, 8):
                if credited(d) or unfillable(d):
                    continue
                newer = next((j for j in range(d - 1, 0, -1) if credited(j) or unfillable(j)), None)
                older = next(j for j in range(d + 1, 9) if credited(j) or unfillable(j) or j == 8)
                if (newer is None or credited(newer)) and credited(older):
                    expected.append(d)

            seed = (case, first, sorted(logged), sorted(repaired), sorted(frozen), vacations)
            res = eligibility(client)
            assert [r["daysAgo"] for r in res["repairableDates"]] == expected, seed
            assert [r["date"] for r in res["repairableDates"]] == [self.ago(k) for k in expected], seed
            assert res["eligible"] is bool(expected), seed
            if not expected:
                continue
            dates = [self.ago(k) for k in expected]
            res = client.post("/f-api/v1/use-streak-freeze", json={"date": dates[0]}, headers=AUTH)
            assert res.status_code == 200, (seed, res.get_json())
            if dates[1:]:
                res = client.post("/f-api/v1/repair-streak", json={"dates": dates[1:]}, headers=AUTH)
                assert res.status_code == 200 and res.get_json()["errors"] == [], (seed, res.get_json())
            assert eligibility(client)["repairableDates"] == [], seed
