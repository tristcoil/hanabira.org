from flask import request, jsonify
from pymongo import MongoClient
#from bson.objectid import ObjectId
from bson import ObjectId
from bisect import bisect_left, bisect_right
from datetime import datetime, timedelta
import logging
import os

from auth import token_required  # Import the decorator from auth.py
from flask import g

from modules import jlpt_levels
# modules/known_words is imported inside the snapshot writer, never at module
# level: an import-time failure there must not take down login (server.py
# imports this module unguarded at startup).

logger = logging.getLogger(__name__)


# Vacation days are streak credit, so every streak number served here must
# agree on which days a vacation covers. A planned day is not credit until it
# has arrived (leaderboard._streak_credit_dates clips at today the same way),
# and a vacation never covers a day before it was planned - otherwise planning
# ahead inflates Best Daily and the freeze allowance today, and a backdated
# period fills an old gap.
VACATION_MAX_DAYS = 30        # one period
VACATION_DAYS_PER_YEAR = 60   # in any rolling VACATION_WINDOW_DAYS window
VACATION_WINDOW_DAYS = 365


def _created_day(vacation):
    created = vacation.get("createdAt")
    return created.strftime("%Y-%m-%d") if isinstance(created, datetime) else None


def _day(day_str):
    """A YYYY-MM-DD day string as a date; zero padding optional."""
    return datetime.strptime(day_str, "%Y-%m-%d").date()


def _vacation_span(vacation):
    """A vacation's first and last day, as dates. Compared as strings, an old
    unpadded "2026-9-5" sorts after every October day."""
    return _day(vacation["startDate"]), _day(vacation["endDate"])


def vacation_credit_days(vacation, until=None):
    """Day strings a vacation period credits: from startDate (or the day it was
    created, when that is later) through endDate, cut at `until` when given.
    Compared as dates, so an unpadded 2026-9-5..2026-9-9 credits those five
    days, not every day from 2026-9-5 through today."""
    first, last = _vacation_span(vacation)
    created = _created_day(vacation)
    if created:
        first = max(first, _day(created))
    if until:
        last = min(last, _day(until))
    days = []
    cur = first
    while cur <= last:
        days.append(cur.strftime("%Y-%m-%d"))
        cur += timedelta(days=1)
    return days


def _cancel_action(vacation, today):
    """What DELETE /vacation-mode/<id> does to a vacation on `today` (a date):
    "end_early" once it began before today, "cancel" while it is upcoming or
    starts today, None once it is over (409). GET lists it as `action`."""
    first, last = _vacation_span(vacation)
    if last < today:
        return None
    return "end_early" if first < today else "cancel"


def _busiest_vacation_window(days, new_days):
    """Most vacation days inside any VACATION_WINDOW_DAYS-long window that
    contains a day of `new_days` (both are sets of day strings)."""
    ordinals = sorted(datetime.strptime(d, "%Y-%m-%d").toordinal() for d in days | new_days)
    new_ordinals = [datetime.strptime(d, "%Y-%m-%d").toordinal() for d in new_days]
    busiest = 0
    for first in range(min(new_ordinals) - VACATION_WINDOW_DAYS + 1, max(new_ordinals) + 1):
        last = first + VACATION_WINDOW_DAYS - 1
        busiest = max(busiest, bisect_right(ordinals, last) - bisect_left(ordinals, first))
    return busiest


class LoginStreak:
    def __init__(self):
        # Set up MongoDB connection for logins
        self.client_l = MongoClient("mongodb://localhost:27017/")
        self.db_l = self.client_l["login_db"]
        self.logins_collection = self.db_l["logins"]
        # Flashcard progress (SRS stages) for achievement checks - same
        # standalone-client pattern as modules/known_words.py
        self.flashcard_client = MongoClient(os.environ.get("MONGO_URI", "mongodb://localhost:27017/"))
        self.flashcard_db = self.flashcard_client["flaskFlashcardDB"]
        # P2.4 §5.4 - daily knowledge snapshots (one per user per UTC day)
        self.snapshots_collection = self.db_l["knowledge_snapshots"]
        try:
            self.snapshots_collection.create_index(
                [("userId", 1), ("date", 1)], unique=True
            )
        except Exception as e:
            logger.warning(f"[KNOWLEDGE-SNAPSHOT] index creation skipped: {e}")
        # One row per user per day: every login upsert and streak read looks a
        # user's days up, and the admin activity views scan by date.
        try:
            self.logins_collection.create_index([("userId", 1), ("date", 1)])
            self.logins_collection.create_index([("date", 1)])
        except Exception as e:
            logger.warning(f"[LOGIN-STREAK] logins index creation skipped: {e}")

    # ------------------------------------------------------------------
    # P2.4 §5.4 - daily knowledge snapshot (growth-chart data point).
    # Definition v2 (docs/KNOWLEDGE_EVERYWHERE_PLAN.md, PB2): the counts are
    # modules/known_words.known_tiers - the union /known-words reports, one
    # knowledge_tier rule, every deck read scoped to its study language. v1
    # rows counted foreign cards and mined words as Japanese and filed
    # parser "seen" / mined words under seen; v2 files them under learning.
    # Rows carry "def": "v2" so the growth chart can mark the step.
    #   - known includes mastered so the growth line never dips when a word
    #     graduates; mastered is the tier-5 subset (burned card).
    #   - familiar / seen are quick-vocab flip exposure only.
    # ------------------------------------------------------------------
    SNAPSHOT_DEF = "v2"

    def _snapshot_handles(self, lang):
        return {
            "status": self.flashcard_client["mecabWords"]["mecab_words"],
            "words": self.flashcard_db["words"],
            "mining": self.flashcard_client["sentenceMining"]["vocabulary"],
            "blob": self.db_l["vocabulary"],
        }

    def _write_knowledge_snapshot_if_missing(self, user_sub, date_str):
        if self.snapshots_collection.find_one(
            {"userId": user_sub, "date": date_str}, {"_id": 1}
        ):
            return

        from modules.known_words import known_tiers

        tiers = known_tiers(user_sub, "jp", self._snapshot_handles("jp"))
        known = tiers["known"]

        # byJlpt from the static Tanos lists. These live in express-db's
        # mongod, not flask's, so the scan this used to do read an empty
        # collection and snapshotted {"known": 0, "total": 0} for every level,
        # every day. modules/jlpt_levels.py serves them over e-api and is the
        # same source /my-knowledge's coverage bars read, so the daily history
        # and the live page can no longer disagree.
        # None (express unreachable) is snapshotted as None, not as zeros:
        # a zeroed row is indistinguishable from "this learner knows nothing"
        # and would bake the very defect this replaced back into the history.
        by_jlpt = jlpt_levels.known_by_level(known)

        self.snapshots_collection.insert_one({
            "userId": user_sub,
            "date": date_str,
            "known": len(known),
            "learning": len(tiers["learning"]),
            "familiar": len(tiers["familiar"]),
            "seen": len(tiers["seen"]),
            "mastered": len(tiers["mastered"]),
            "byJlpt": by_jlpt,
            "def": self.SNAPSHOT_DEF,
            "createdAt": datetime.utcnow(),
        })

    def register_routes(self, app):

        #  curl -X POST http://localhost:5100/f-api/v1/notify-login \
        #  -H "Content-Type: application/json" \
        #  -d '{
        #        "userId": "example_user"
        #      }'
        @app.route("/f-api/v1/notify-login", methods=["POST"])
        @token_required
        def notify_login():


            # ---
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            # Access user information from the g object
            payload = g.get("user", {})
            user_sub = payload.get("sub")

            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400
            # ---

            userId = user_sub

            if userId:
                login_date = datetime.utcnow().strftime("%Y-%m-%d")
                result = self.logins_collection.find_one_and_update(
                    {"userId": userId, "date": login_date},
                    {"$inc": {"count": 1}},
                    upsert=True,
                    return_document=True,
                )
                logging.info(
                    f"Login recorded for userId: {userId} on date: {login_date}. Count updated successfully."
                )

                # P2.4 §5.4 - first login of the day also captures a knowledge
                # snapshot; must never break the login itself.
                try:
                    self._write_knowledge_snapshot_if_missing(userId, login_date)
                except Exception as snap_err:
                    logger.warning(
                        f"[KNOWLEDGE-SNAPSHOT] skipped for {userId}: {snap_err}"
                    )

                return (
                    jsonify(
                        {
                            "message": f"Login for {userId} on {login_date} recorded successfully.",
                            "newCount": result["count"] if result else 1,
                        }
                    ),
                    200,
                )
            else:
                logging.error("Login attempt without a userId in the request.")
                return jsonify({"error": "userId not provided"}), 400

        # curl -X GET http://localhost:5100/f-api/v1/get-logins/example_user
        @app.route("/f-api/v1/get-logins/<userId>", methods=["GET"])
        @token_required
        def get_logins(userId):

            # ---
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            # Access user information from the g object
            payload = g.get("user", {})
            user_sub = payload.get("sub")

            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400
            # ---

            userId = user_sub

            if not userId:
                return jsonify({"error": "userId is required"}), 400
            try:
                # Retrieve login records for the specified userId
                logins = list(
                    self.logins_collection.find(
                        {"userId": userId}, {"_id": 0, "date": 1, "count": 1}
                    ).sort("date", 1)
                )
                
                # Fetch repaired streak dates
                repairs_collection = self.db_l["streak_repairs"]
                repairs = list(repairs_collection.find({"userId": userId}, {"_id": 0, "date": 1}))
                repaired_dates = [repair["date"] for repair in repairs]
                
                # Fetch streak freeze dates
                freezes_collection = self.db_l["streak_freezes"]
                freezes = list(freezes_collection.find({"userId": userId}, {"_id": 0, "date": 1}))
                freeze_dates = [freeze["date"] for freeze in freezes]
                
                return jsonify({
                    "logins": logins,
                    "repairedDates": repaired_dates,
                    "freezeDates": freeze_dates
                }), 200
            except Exception as e:
                logging.error(f"Error fetching login history for {userId}: {str(e)}")
                return (
                    jsonify(
                        {"error": "An error occurred while fetching login history"}
                    ),
                    500,
                )

        # curl -X GET http://localhost:5100/f-api/v1/streak/example_user
        @app.route("/f-api/v1/streak/<userId>", methods=["GET"])
        @token_required
        def longest_streak(userId):

            # ---
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            # Access user information from the g object
            payload = g.get("user", {})
            user_sub = payload.get("sub")

            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400

            userId = user_sub
            # ---


            # Fetch all login docs for the given userId, sorted by date
            logins = list(
                self.logins_collection.find({"userId": userId}).sort("date", 1)
            )

            if not logins:
                return (
                    jsonify({"error": "No login records found for the specified user"}),
                    404,
                )

            longest_streak = 0
            current_streak = 1
            previous_date = datetime.strptime(logins[0]["date"], "%Y-%m-%d")

            for login in logins[1:]:
                login_date = datetime.strptime(login["date"], "%Y-%m-%d")
                # Check if the login date is consecutive (yesterday + 1 day = today)
                if login_date - timedelta(days=1) == previous_date:
                    current_streak += 1
                else:
                    longest_streak = max(longest_streak, current_streak)
                    current_streak = 1
                previous_date = login_date

            longest_streak = max(longest_streak, current_streak)

            return jsonify({"longest_streak": longest_streak}), 200





        # --- Freeze milestone calculation (infinite scaling) ---
        # Base: 3 freezes for everyone
        # +1 at day 30, +1 at day 60, +1 at day 100
        # Then +1 every 50 days after 100 (150, 200, 250, ...)
        def _calculate_freeze_milestones(longest_streak, current_streak):
            """Calculate total earned freezes and next milestone based on longest streak.

            The next milestone lies above the best streak, so only the current
            run can still reach it: the countdown runs from the current streak
            (best 25, current 2 is 28 days to the 30 milestone, not 5)."""
            milestones = [30, 60, 100]  # fixed early milestones
            # Generate milestones beyond 100 every 50 days (capped at 10000 days)
            capped_streak = min(longest_streak, 10000)
            next_val = 150
            while next_val <= capped_streak + 50:
                milestones.append(next_val)
                next_val += 50
            
            base_freezes = 3
            earned_bonus = sum(1 for m in milestones if longest_streak >= m)
            total_freezes = base_freezes + earned_bonus
            
            # Find next milestone the user hasn't reached yet
            next_milestone = None
            for m in milestones:
                if longest_streak < m:
                    next_milestone = m
                    break
            # If user passed all generated milestones, calculate the next one
            if next_milestone is None:
                next_milestone = milestones[-1] + 50 if milestones else 30
            
            days_to_next = max(0, next_milestone - current_streak)
            
            return {
                "totalEarned": total_freezes,
                "earnedBonus": earned_bonus,
                "nextMilestone": next_milestone,
                "daysToNextMilestone": days_to_next,
                "milestones": [m for m in milestones if m <= next_milestone]
            }

        def _get_streaks_for_user(user_sub):
            """(current, longest, best_before_current) streak with
            vacation/repair/freeze credit - the day set streak-with-vacation
            counts. best_before_current is the longest run the current one has
            to beat (the longest itself when no run is current)."""
            logins = list(self.logins_collection.find({"userId": user_sub}).sort("date", 1))
            
            if not logins:
                return 0, 0, 0
            
            today = datetime.utcnow().date()
            today_str = today.strftime("%Y-%m-%d")
            vacation_collection = self.db_l["vacation_periods"]
            vacations = list(vacation_collection.find({"userId": user_sub, "active": True}))
            repairs_collection = self.db_l["streak_repairs"]
            repairs = list(repairs_collection.find({"userId": user_sub}))
            freezes_collection = self.db_l["streak_freezes"]
            freezes = list(freezes_collection.find({"userId": user_sub}))
            
            vacation_dates = set()
            for v in vacations:
                vacation_dates.update(vacation_credit_days(v, until=today_str))
            
            login_dates = set(l["date"] for l in logins)
            repaired_dates = set(r["date"] for r in repairs)
            freeze_dates = set(f["date"] for f in freezes)
            
            all_valid = login_dates.union(vacation_dates).union(repaired_dates).union(freeze_dates)
            if not all_valid:
                return 0, 0, 0
            
            sorted_dates = sorted([datetime.strptime(d, "%Y-%m-%d") for d in all_valid])
            longest = 1
            current = 1
            earlier_best = 0  # longest run before the latest one
            for i in range(1, len(sorted_dates)):
                if (sorted_dates[i] - sorted_dates[i-1]).days == 1:
                    current += 1
                    longest = max(longest, current)
                else:
                    earlier_best = max(earlier_best, current)
                    current = 1

            # Current run: back from today, or from yesterday while today has
            # no credit yet (same grace as streak-with-vacation).
            current_streak = 0
            check = today if today_str in all_valid else today - timedelta(days=1)
            while check.strftime("%Y-%m-%d") in all_valid:
                current_streak += 1
                check -= timedelta(days=1)
            return current_streak, longest, (earlier_best if current_streak else longest)

        def _in_vacation_range(user_sub, day):
            """Whether `day` (a date) lies inside one of the user's active
            vacation ranges, credited or not. repair-streak and
            use-streak-freeze refuse such a day, and check-eligibility treats
            it as a break - all three by the same parsed-date test."""
            return any(
                first <= day <= last
                for first, last in map(_vacation_span, self.db_l["vacation_periods"].find(
                    {"userId": user_sub, "active": True}, {"startDate": 1, "endDate": 1}))
            )

        # Add streak freeze functionality
        @app.route("/f-api/v1/user-data", methods=["GET"])
        @token_required
        def get_user_data():
            """Get user data including streak freezes (dynamically computed from longest streak)"""
            payload = g.get("user", {})
            user_sub = payload.get("sub")
            
            if not user_sub:
                return jsonify({"error": "Invalid token payload"}), 400
            
            try:
                user_collection = self.db_l["users"]
                user_data = user_collection.find_one({"userId": user_sub})
                
                if not user_data:
                    user_data = {"userId": user_sub, "usedFreezes": 0}
                    user_collection.insert_one(user_data)
                
                used_freezes = user_data.get("usedFreezes", 0)
                
                # Compute max freezes dynamically from longest streak
                current_streak, longest_streak, _ = _get_streaks_for_user(user_sub)
                milestone_info = _calculate_freeze_milestones(longest_streak, current_streak)
                max_freezes = milestone_info["totalEarned"]
                remaining = max(0, max_freezes - used_freezes)
                
                return jsonify({
                    "streakFreezes": used_freezes,
                    "maxFreezes": max_freezes,
                    "remainingFreezes": remaining,
                    "longestStreak": longest_streak,
                    "currentStreak": current_streak,
                    "nextMilestone": milestone_info["nextMilestone"],
                    "daysToNextMilestone": milestone_info["daysToNextMilestone"],
                    "earnedBonus": milestone_info["earnedBonus"],
                    "milestones": milestone_info["milestones"]
                }), 200
            except Exception as e:
                logging.error(f"Error fetching user data: {str(e)}")
                return jsonify({"error": "Failed to fetch user data"}), 500

        @app.route("/f-api/v1/use-streak-freeze", methods=["POST"])
        @token_required
        def use_streak_freeze():
            payload = g.get("user", {})
            user_sub = payload.get("sub")
            
            if not user_sub:
                return jsonify({"error": "Invalid token payload"}), 400
            
            data = request.json
            freeze_date = data.get("date", datetime.utcnow().strftime("%Y-%m-%d"))
            
            # Validate date (cannot freeze future dates)
            try:
                freeze_dt = datetime.strptime(freeze_date, "%Y-%m-%d")
                today_dt = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
                if freeze_dt > today_dt:
                    return jsonify({"error": "Cannot freeze a future date"}), 400
            except ValueError:
                return jsonify({"error": "Invalid date format"}), 400
            freeze_date = freeze_dt.strftime("%Y-%m-%d")

            # A day before the account's first login was never part of a
            # streak, so a freeze there only spends a non-renewable allowance.
            first_login = self.logins_collection.find_one({"userId": user_sub}, sort=[("date", 1)])
            if not first_login or freeze_date < first_login["date"]:
                return jsonify({"error": "Cannot freeze a day before your first login"}), 400

            # Check if date is already covered
            # 1. Login
            if self.logins_collection.find_one({"userId": user_sub, "date": freeze_date}):
                return jsonify({"error": "Date already has login activity"}), 400
            
            # 2. Repair
            if self.db_l["streak_repairs"].find_one({"userId": user_sub, "date": freeze_date}):
                return jsonify({"error": "Date already repaired"}), 400
                
            # 3. Vacation
            if _in_vacation_range(user_sub, freeze_dt.date()):
                return jsonify({"error": "Date covered by vacation"}), 400
                
            # 4. Existing Freeze
            if self.db_l["streak_freezes"].find_one({"userId": user_sub, "date": freeze_date}):
                return jsonify({"error": "Date already frozen"}), 400
            
            # Check if user has streak freezes available
            user_collection = self.db_l["users"]
            user_data = user_collection.find_one({"userId": user_sub})
            
            if not user_data:
                user_data = {"userId": user_sub, "usedFreezes": 0}
                user_collection.insert_one(user_data)
            
            used_freezes = user_data.get("usedFreezes", 0)
            # Compute max freezes dynamically from longest streak
            current_streak, longest_streak, _ = _get_streaks_for_user(user_sub)
            max_freezes = _calculate_freeze_milestones(longest_streak, current_streak)["totalEarned"]
            
            if used_freezes >= max_freezes:
                return jsonify({"error": "No streak freezes available"}), 400
            
            # Use a streak freeze
            freeze_collection = self.db_l["streak_freezes"]
            freeze_collection.insert_one({
                "userId": user_sub,
                "date": freeze_date,
                "type": "manual_freeze",
                "createdAt": datetime.utcnow()
            })
            
            # Increase used freezes
            user_collection.update_one(
                {"userId": user_sub},
                {
                    "$inc": {"usedFreezes": 1},
                    # Signal for the frontend "a freeze was spent" toast (W3.3)
                    "$set": {"lastFreezeUsedAt": datetime.utcnow().isoformat()},
                }
            )
            
            return jsonify({"message": "Streak freeze used successfully"}), 200


        @app.route("/f-api/v1/repair-streak", methods=["POST"])
        @token_required
        def repair_streak():
            """
            Repair a broken streak for a missed date.
            Accepts a single date or multiple dates to repair at once.
            """
            payload = g.get("user", {})
            user_sub = payload.get("sub")
            
            if not user_sub:
                return jsonify({"error": "Invalid token payload"}), 400
            
            data = request.json
            # Support single date or array of dates
            repair_dates = data.get("dates", [])
            single_date = data.get("date")
            if single_date and not repair_dates:
                repair_dates = [single_date]
            
            if not repair_dates:
                return jsonify({"error": "Missing required field: date or dates"}), 400

            try:
                today = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
                repairs_collection = self.db_l["streak_repairs"]
                freezes_collection = self.db_l["streak_freezes"]
                first_login = self.logins_collection.find_one({"userId": user_sub}, sort=[("date", 1)])
                
                repaired = []
                errors = []
                
                for repair_date in repair_dates:
                    try:
                        repair_date_obj = datetime.strptime(repair_date, "%Y-%m-%d")
                    except ValueError:
                        errors.append({"date": repair_date, "error": "Invalid date format"})
                        continue
                    # Zero-padded, like every stored day: the streak and the
                    # duplicate checks below match day strings exactly
                    repair_date = repair_date_obj.strftime("%Y-%m-%d")
                    
                    # Can only repair dates within the last 7 days
                    days_ago = (today - repair_date_obj).days
                    if days_ago < 1 or days_ago > 7:
                        errors.append({"date": repair_date, "error": "Can only repair streaks from 1-7 days ago"})
                        continue
                    
                    # A day before the account's first login was never part
                    # of a streak (use-streak-freeze refuses it too)
                    if not first_login or repair_date < first_login["date"]:
                        errors.append({"date": repair_date, "error": "Before your first login"})
                        continue
                    
                    # Check if date already has a login
                    login_exists = self.logins_collection.find_one({
                        "userId": user_sub,
                        "date": repair_date
                    })
                    
                    if login_exists:
                        errors.append({"date": repair_date, "error": "Already has login activity"})
                        continue
                    
                    # Check if date is already repaired
                    already_repaired = repairs_collection.find_one({
                        "userId": user_sub,
                        "date": repair_date
                    })
                    
                    if already_repaired:
                        errors.append({"date": repair_date, "error": "Already repaired"})
                        continue
                    
                    # Check if date is covered by vacation
                    if _in_vacation_range(user_sub, repair_date_obj.date()):
                        errors.append({"date": repair_date, "error": "Covered by vacation"})
                        continue
                    
                    # Check if date is covered by freeze
                    is_frozen = freezes_collection.find_one({
                        "userId": user_sub,
                        "date": repair_date
                    })
                    
                    if is_frozen:
                        errors.append({"date": repair_date, "error": "Covered by streak freeze"})
                        continue
                    
                    # Create streak repair record
                    repairs_collection.insert_one({
                        "userId": user_sub,
                        "date": repair_date,
                        "activityType": "manual_repair",
                        "activityCount": 0,
                        "repairedAt": datetime.utcnow()
                    })
                    repaired.append(repair_date)
                
                if repaired:
                    return jsonify({
                        "message": f"Successfully repaired {len(repaired)} date(s)",
                        "repairedDates": repaired,
                        "errors": errors
                    }), 200
                else:
                    return jsonify({
                        "error": "No dates could be repaired",
                        "details": errors
                    }), 400
                
            except Exception as e:
                logging.error(f"Error repairing streak: {str(e)}")
                return jsonify({"error": "Failed to repair streak"}), 500


        @app.route("/f-api/v1/repair-streak/check-eligibility", methods=["POST"])
        @token_required
        def check_repair_eligibility():
            """
            Check if user is eligible to repair a streak and what dates are repairable
            """
            payload = g.get("user", {})
            user_sub = payload.get("sub")
            
            if not user_sub:
                return jsonify({"error": "Invalid token payload"}), 400
            
            try:
                today = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
                today_str = today.strftime("%Y-%m-%d")
                window = [(k, (today - timedelta(days=k)).strftime("%Y-%m-%d")) for k in range(1, 8)]
                # The day before the window: never repairable itself, but its
                # credit closes a gap whose oldest missed day is 7 days ago
                edge = (today - timedelta(days=8)).strftime("%Y-%m-%d")
                in_reach = {"userId": user_sub, "date": {"$gte": edge, "$lte": window[0][1]}}
                
                credited = set()
                for name in ("logins", "streak_repairs", "streak_freezes"):
                    credited.update(d["date"] for d in self.db_l[name].find(in_reach, {"date": 1}))
                # A day inside an active vacation range is never repairable
                # (repair-streak and use-streak-freeze refuse it), even when the
                # vacation does not credit it (planned after that day). All of
                # the user's vacations, read as dates: a string range query
                # skips an old unpadded one.
                ranges = []
                for v in self.db_l["vacation_periods"].find({"userId": user_sub, "active": True}):
                    credited.update(vacation_credit_days(v, until=today_str))
                    ranges.append(_vacation_span(v))
                first_login = self.logins_collection.find_one({"userId": user_sub}, sort=[("date", 1)])

                def breaks(day):
                    """A missed day nobody may fill: before the first login, or
                    inside a vacation range that gives it no credit."""
                    return (not first_login or day < first_login["date"]
                            or any(first <= _day(day) <= last for first, last in ranges))

                # Only real gaps - the client rule of StreakRepairBanner's
                # deriveGap: missed days whose run reaches back to a credited
                # day, so filling them reconnects two runs. Never today. A
                # break cuts the run, and the missed days behind it are skipped
                # (run is None) up to the next credited day: filling them
                # could never reach the newer run.
                repairable_dates = []
                run = []
                for days_ago, day in window:  # yesterday first, walking back
                    if day in credited:
                        if run:
                            repairable_dates.extend(run)
                        run = []
                    elif run is None:
                        continue
                    elif breaks(day):
                        run = None
                    else:
                        run.append({"date": day, "daysAgo": days_ago})
                # A run still open 7 days back is a real gap when the day before
                # the window has credit on or after the first login: filling
                # the run joins it to that day's streak
                if run and edge in credited and edge >= first_login["date"]:
                    repairable_dates.extend(run)
                
                return jsonify({
                    "eligible": len(repairable_dates) > 0,
                    "repairableDates": repairable_dates,
                    "requirements": {
                        "vocabulary": "Flip 50 vocabulary cards",
                        "video": "Watch 1 complete YouTube video"
                    }
                }), 200
                
            except Exception as e:
                logging.error(f"Error checking repair eligibility: {str(e)}")
                return jsonify({"error": "Failed to check eligibility"}), 500


        @app.route("/f-api/v1/vacation-mode", methods=["POST"])
        @token_required  
        def activate_vacation_mode():
            payload = g.get("user", {})
            user_sub = payload.get("sub")
            
            if not user_sub:
                return jsonify({"error": "Invalid token payload"}), 400
            
            data = request.json
            start_date_str = data.get("startDate")
            end_date_str = data.get("endDate")
            
            if not start_date_str or not end_date_str:
                return jsonify({"error": "Start and end dates required"}), 400
            
            try:
                # Parse and validate dates
                start_date = datetime.strptime(start_date_str, "%Y-%m-%d")
                end_date = datetime.strptime(end_date_str, "%Y-%m-%d")
                # Stored zero-padded: every range check compares the strings
                start_date_str = start_date.strftime("%Y-%m-%d")
                end_date_str = end_date.strftime("%Y-%m-%d")
                
                # Validate date range
                if end_date < start_date:
                    return jsonify({"error": "End date must be after start date"}), 400
                
                # A vacation is planned ahead, never backdated over a gap that
                # already happened (today, UTC, is the earliest start).
                if start_date_str < datetime.utcnow().strftime("%Y-%m-%d"):
                    return jsonify({"error": "Vacation cannot start in the past"}), 400

                # Check max vacation duration (30 days)
                duration = (end_date - start_date).days + 1
                if duration > VACATION_MAX_DAYS:
                    return jsonify({"error": f"Vacation period cannot exceed {VACATION_MAX_DAYS} days"}), 400
                
                # Check for overlapping vacation periods
                vacation_collection = self.db_l["vacation_periods"]
                overlap_count = vacation_collection.count_documents({
                    "userId": user_sub,
                    "active": True,
                    "$or": [
                        {"startDate": {"$lte": end_date_str}, "endDate": {"$gte": start_date_str}}
                    ]
                })
                
                if overlap_count > 0:
                    return jsonify({"error": "Vacation period overlaps with existing vacation"}), 400

                # Back-to-back periods must not cover a whole year: at most
                # VACATION_DAYS_PER_YEAR days in any rolling 365-day window,
                # counting past, running and planned periods alike.
                taken = set()
                for v in vacation_collection.find({"userId": user_sub, "active": True}):
                    taken.update(vacation_credit_days(v))
                busiest = _busiest_vacation_window(
                    taken, set(vacation_credit_days({"startDate": start_date_str, "endDate": end_date_str}))
                )
                if busiest > VACATION_DAYS_PER_YEAR:
                    return jsonify({
                        "error": f"Vacations are limited to {VACATION_DAYS_PER_YEAR} days in any "
                                 f"{VACATION_WINDOW_DAYS} days - this one would make it {busiest}"
                    }), 400
                
                # Insert vacation period
                vacation_collection.insert_one({
                    "userId": user_sub,
                    "startDate": start_date_str,
                    "endDate": end_date_str,
                    "active": True,
                    "createdAt": datetime.utcnow()
                })
                
                logging.info(f"Vacation mode activated for user {user_sub} from {start_date_str} to {end_date_str}")
                return jsonify({
                    "message": "Vacation mode activated",
                    "startDate": start_date_str,
                    "endDate": end_date_str,
                    "duration": duration
                }), 200
                
            except ValueError:
                return jsonify({"error": "Invalid date format. Use YYYY-MM-DD"}), 400
            except Exception as e:
                logging.error(f"Error activating vacation mode: {str(e)}")
                return jsonify({"error": "Failed to activate vacation mode"}), 500


        @app.route("/f-api/v1/vacation-mode", methods=["GET"])
        @token_required
        def get_vacation_periods():
            payload = g.get("user", {})
            user_sub = payload.get("sub")
            
            if not user_sub:
                return jsonify({"error": "Invalid token payload"}), 400
            
            try:
                vacation_collection = self.db_l["vacation_periods"]
                vacations = list(vacation_collection.find(
                    {"userId": user_sub, "active": True},
                    {"_id": 1, "startDate": 1, "endDate": 1, "createdAt": 1}
                ).sort("startDate", 1))
                
                today = datetime.utcnow()
                today_str = today.strftime("%Y-%m-%d")
                # The default stays a bare list (today's clients read an
                # array); ?include=allowance wraps it with the vacation limits,
                # counted here before createdAt is serialized below.
                allowance = None
                if request.args.get("include") == "allowance":
                    year_start = (today - timedelta(days=VACATION_WINDOW_DAYS - 1)).strftime("%Y-%m-%d")
                    used_days = planned_days = 0
                    for vacation in vacations:
                        for day in vacation_credit_days(vacation):
                            if day > today_str:
                                planned_days += 1
                            elif day >= year_start:
                                used_days += 1
                    allowance = {
                        "maxDaysPerPeriod": VACATION_MAX_DAYS,
                        "maxDaysPerYear": VACATION_DAYS_PER_YEAR,
                        "windowDays": VACATION_WINDOW_DAYS,
                        "daysUsedLastYear": used_days,
                        "daysPlanned": planned_days,
                    }

                # Convert ObjectId to string for JSON serialization
                for vacation in vacations:
                    vacation["_id"] = str(vacation["_id"])
                    if isinstance(vacation.get("createdAt"), datetime):
                        vacation["createdAt"] = vacation["createdAt"].isoformat()
                    # The same UTC day DELETE acts on. A vacation starting
                    # today is "active" yet removed outright, so the button
                    # reads `action` - DELETE's own decision - not the status.
                    first, last = _vacation_span(vacation)
                    if first > today.date():
                        vacation["status"] = "upcoming"
                    elif last < today.date():
                        vacation["status"] = "past"
                    else:
                        vacation["status"] = "active"
                    vacation["action"] = _cancel_action(vacation, today.date())
                
                if allowance is not None:
                    return jsonify({"periods": vacations, "allowance": allowance}), 200
                return jsonify(vacations), 200
            except Exception as e:
                logging.error(f"Error fetching vacation periods: {str(e)}")
                return jsonify({"error": "Failed to fetch vacation periods"}), 500


        @app.route("/f-api/v1/vacation-mode/<vacation_id>", methods=["DELETE"])
        @token_required
        def cancel_vacation(vacation_id):
            payload = g.get("user", {})
            user_sub = payload.get("sub")
            
            if not user_sub:
                return jsonify({"error": "Invalid token payload"}), 400
            
            try:
                vacation_collection = self.db_l["vacation_periods"]
                
                # Verify the vacation belongs to the user before deleting
                vacation = vacation_collection.find_one(
                    {"_id": ObjectId(vacation_id), "userId": user_sub, "active": True}
                )
                
                if not vacation:
                    return jsonify({"error": "Vacation period not found"}), 404
                
                today = datetime.utcnow().date()
                action = _cancel_action(vacation, today)
                if action is None:
                    # Over: the days it credited are streak history now. No
                    # claim about the streak - days before it was planned
                    # never counted.
                    return jsonify({"error": "This vacation is already over and can't be changed."}), 409

                if action == "end_early":
                    # Running: end it yesterday, so the days already taken stay
                    # credited and today counts through real activity again.
                    yesterday_str = (today - timedelta(days=1)).strftime("%Y-%m-%d")
                    vacation_collection.update_one(
                        {"_id": vacation["_id"]},
                        {"$set": {
                            "endDate": yesterday_str,
                            "plannedEndDate": vacation["endDate"],
                            "endedEarlyAt": datetime.utcnow(),
                        }}
                    )
                    logging.info(f"Vacation {vacation_id} ended early for user {user_sub}")
                    return jsonify({
                        "message": "Vacation ended early - the days you already took still count",
                        "outcome": "ended_early",
                        "endDate": yesterday_str,
                    }), 200

                # Upcoming (or starting today): nothing used yet, remove it
                vacation_collection.update_one(
                    {"_id": vacation["_id"]},
                    {"$set": {"active": False}}
                )
                logging.info(f"Vacation {vacation_id} cancelled for user {user_sub}")
                return jsonify({"message": "Vacation period cancelled successfully", "outcome": "cancelled"}), 200
                
            except Exception as e:
                logging.error(f"Error cancelling vacation: {str(e)}")
                return jsonify({"error": "Failed to cancel vacation period"}), 500


        @app.route("/f-api/v1/streak-with-vacation/<userId>", methods=["GET"])
        @token_required
        def streak_with_vacation(userId):
            payload = g.get("user", {})
            user_sub = payload.get("sub")
            
            if not user_sub:
                return jsonify({"error": "Invalid token payload"}), 400
            
            userId = user_sub
            
            try:
                # Fetch all login dates
                logins = list(
                    self.logins_collection.find({"userId": userId}).sort("date", 1)
                )
                
                if not logins:
                    return jsonify({
                        "currentStreak": 0,
                        "longestStreak": 0,
                        "totalLogins": 0
                    }), 200
                
                # Fetch all active vacation periods
                vacation_collection = self.db_l["vacation_periods"]
                vacations = list(vacation_collection.find(
                    {"userId": userId, "active": True}
                ))
                
                # Fetch all repaired streak dates
                repairs_collection = self.db_l["streak_repairs"]
                repairs = list(repairs_collection.find({"userId": userId}))
                
                # Fetch all streak freeze dates
                freezes_collection = self.db_l["streak_freezes"]
                freezes = list(freezes_collection.find({"userId": userId}))
                
                # Build set of all vacation dates - only the days that have
                # arrived: planned days must not lift Best Daily, the weekly
                # streak or the freeze allowance before they happen
                today = datetime.utcnow().date()
                vacation_dates = set()
                for vacation in vacations:
                    vacation_dates.update(vacation_credit_days(vacation, until=today.strftime("%Y-%m-%d")))
                
                # Build set of repaired dates
                repaired_dates = set(repair["date"] for repair in repairs)
                
                # Build set of freeze dates
                freeze_dates = set(freeze["date"] for freeze in freezes)
                
                # Build set of login dates
                login_dates = set(login["date"] for login in logins)
                
                # Combine login, vacation, repaired, and freeze dates for streak calculation
                all_valid_dates = login_dates.union(vacation_dates).union(repaired_dates).union(freeze_dates)
                
                if not all_valid_dates:
                    return jsonify({
                        "currentStreak": 0,
                        "longestStreak": 0,
                        "totalLogins": len(login_dates)
                    }), 200
                
                # Sort all dates
                sorted_dates = sorted([datetime.strptime(d, "%Y-%m-%d") for d in all_valid_dates])
                
                # Calculate longest streak
                longest_streak = 1
                current_streak = 1
                
                for i in range(1, len(sorted_dates)):
                    if (sorted_dates[i] - sorted_dates[i-1]).days == 1:
                        current_streak += 1
                        longest_streak = max(longest_streak, current_streak)
                    else:
                        current_streak = 1
                
                # Calculate current streak (from today backwards)
                yesterday = today - timedelta(days=1)
                
                # Check if streak is still active (today or yesterday must have activity)
                today_str = today.strftime("%Y-%m-%d")
                yesterday_str = yesterday.strftime("%Y-%m-%d")
                
                streak_is_active = today_str in all_valid_dates or yesterday_str in all_valid_dates
                
                if not streak_is_active:
                    # Streak is broken
                    current_streak = 0
                else:
                    # Calculate current streak by going backwards from today
                    current_streak = 0
                    check_date = today
                    
                    # If today is not present, start from yesterday (since we know streak is active)
                    if today_str not in all_valid_dates:
                        check_date = yesterday
                    
                    while True:
                        date_str = check_date.strftime("%Y-%m-%d")
                        if date_str in all_valid_dates:
                            current_streak += 1
                            check_date -= timedelta(days=1)
                        else:
                            break
                
                # --- Weekly streak calculation ---
                # A week counts as "active" if there's at least one valid date in it (Mon-Sun).
                # Weekly streak = consecutive calendar weeks with activity, counted backwards from current week.
                def _get_iso_week(d):
                    """Return (iso_year, iso_week) tuple for a date."""
                    iso = d.isocalendar()
                    return (iso[0], iso[1])

                active_weeks = set()
                for d_str in all_valid_dates:
                    d = datetime.strptime(d_str, "%Y-%m-%d")
                    active_weeks.add(_get_iso_week(d))

                # Current weekly streak (backwards from this week)
                current_weekly_streak = 0
                check_week_date = today
                this_week = _get_iso_week(today)

                if this_week in active_weeks:
                    current_weekly_streak = 1
                    # Go to previous week
                    check_week_date = today - timedelta(days=7)
                    while _get_iso_week(check_week_date) in active_weeks:
                        current_weekly_streak += 1
                        check_week_date -= timedelta(days=7)
                else:
                    # Check last week (grace: current week may just have started)
                    last_week_date = today - timedelta(days=7)
                    last_week = _get_iso_week(last_week_date)
                    if last_week in active_weeks:
                        current_weekly_streak = 1
                        check_week_date = last_week_date - timedelta(days=7)
                        while _get_iso_week(check_week_date) in active_weeks:
                            current_weekly_streak += 1
                            check_week_date -= timedelta(days=7)

                # Longest weekly streak
                if active_weeks:
                    sorted_weeks = sorted(active_weeks)
                    longest_weekly_streak = 1
                    run = 1
                    for i in range(1, len(sorted_weeks)):
                        prev_year, prev_wk = sorted_weeks[i - 1]
                        cur_year, cur_wk = sorted_weeks[i]
                        # Check if consecutive ISO week
                        prev_monday = datetime.strptime(f"{prev_year}-W{prev_wk:02d}-1", "%G-W%V-%u").date()
                        cur_monday = datetime.strptime(f"{cur_year}-W{cur_wk:02d}-1", "%G-W%V-%u").date()
                        if (cur_monday - prev_monday).days == 7:
                            run += 1
                            longest_weekly_streak = max(longest_weekly_streak, run)
                        else:
                            run = 1
                else:
                    longest_weekly_streak = 0

                # Additive signals for the global streak chip / forgiveness UX (W3.1/W3.3)
                user_doc = self.db_l["users"].find_one({"userId": userId}) or {}
                max_freezes = _calculate_freeze_milestones(longest_streak, current_streak)["totalEarned"]
                freezes_remaining = max(0, max_freezes - user_doc.get("usedFreezes", 0))

                return jsonify({
                    "currentStreak": current_streak,
                    "longestStreak": longest_streak,
                    "currentWeeklyStreak": current_weekly_streak,
                    "longestWeeklyStreak": longest_weekly_streak,
                    "totalLogins": len(login_dates),
                    "vacationDays": len(vacation_dates),
                    "repairedDays": len(repaired_dates),
                    "freezeDays": len(freeze_dates),
                    "todayCredited": today_str in all_valid_dates,
                    "onVacationToday": today_str in vacation_dates,
                    "freezesRemaining": freezes_remaining,
                    "lastFreezeUsedAt": user_doc.get("lastFreezeUsedAt")
                }), 200
                
            except Exception as e:
                logging.error(f"Error calculating streak with vacation: {str(e)}")
                return jsonify({"error": "Failed to calculate streak"}), 500















        #######################################################
        # QUICK JLPT VOCAB DATA from frontend local storage
        #######################################################

        @app.route("/f-api/v1/save-vocabulary", methods=["POST"])
        @token_required
        def save_vocabulary():
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            payload = g.get("user", {})
            user_sub = payload.get("sub")
            if not user_sub:
                logging.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400

            data = request.json
            incoming_vocabulary_data = data.get("vocabularyData")
            if incoming_vocabulary_data is None:
                return jsonify({"error": "Missing vocabularyData"}), 400

            vocab_collection = self.db_l["vocabulary"]

            # The Japanese blob is the legacy doc keyed {userId} with NO lang
            # field. The $exists guard keeps the query from ever matching a
            # lang-tagged doc a shared database may still hold.
            lang = data.get("lang")
            if lang and lang not in ("ja", "jp"):
                return jsonify({"error": "lang must be ja"}), 400
            blob_query = {"userId": user_sub, "lang": {"$exists": False}}

            # Get existing vocabulary data if it exists
            existing_record = vocab_collection.find_one(blob_query)
            existing_vocab_data = existing_record.get("vocabularyData", {}) if existing_record else {}
            
            # Merge existing data with incoming data, keeping higher flip counts
            merged_vocab_data = {}
            
            # First, copy all existing data
            for kanji, card_data in existing_vocab_data.items():
                merged_vocab_data[kanji] = card_data
            
            # Then merge incoming cards FIELD-WISE. The old code replaced the
            # whole card when the incoming flipCount was higher, which silently
            # dropped isKnown/jlptLevel/sTag/achievements whenever a client
            # (e.g. an immersion surface that only tracks flips) pushed a card
            # missing those fields - permanent data loss on the server copy.
            for kanji, incoming_card_data in incoming_vocabulary_data.items():
                if kanji not in merged_vocab_data:
                    # New card, just add it
                    merged_vocab_data[kanji] = incoming_card_data
                    continue

                existing = merged_vocab_data[kanji]
                merged = dict(existing)

                # Counters take the max (mirrors vocabStore.mergeServerData)
                if incoming_card_data.get('flipCount', 0) > merged.get('flipCount', 0):
                    merged['flipCount'] = incoming_card_data['flipCount']
                if incoming_card_data.get('streak', 0) > merged.get('streak', 0):
                    merged['streak'] = incoming_card_data['streak']
                    if incoming_card_data.get('lastFlipDate') is not None:
                        merged['lastFlipDate'] = incoming_card_data.get('lastFlipDate')

                # Always respect the latest explicit isKnown (true or false) so
                # status can be toggled; cards that omit it keep the stored value.
                incoming_is_known = incoming_card_data.get('isKnown', None)
                if incoming_is_known is not None:
                    merged['isKnown'] = incoming_is_known

                # Level/set metadata: fill from incoming when present (a card
                # without them - e.g. flipped only in immersion - never wipes
                # the stored level).
                for field in ('jlptLevel', 'sTag'):
                    if incoming_card_data.get(field) is not None:
                        merged[field] = incoming_card_data[field]

                # Achievements union (the old code unioned after the replace,
                # which was a no-op against the incoming object itself)
                incoming_achievements = set(incoming_card_data.get('achievements', []))
                existing_achievements = set(existing.get('achievements', []))
                merged_achievements = list(existing_achievements.union(incoming_achievements))
                if merged_achievements:
                    merged['achievements'] = merged_achievements

                # Newest client timestamp wins for the merge bookkeeping
                if incoming_card_data.get('lastModified', 0) > merged.get('lastModified', 0):
                    merged['lastModified'] = incoming_card_data['lastModified']

                merged_vocab_data[kanji] = merged
            # Update database with merged data
            set_fields = {"vocabularyData": merged_vocab_data, "updatedAt": datetime.utcnow()}
            result = vocab_collection.update_one(
                blob_query,
                {"$set": set_fields},
                upsert=True
            )
            
            return jsonify({
                "message": "Vocabulary data saved successfully",
                "updated": result.modified_count > 0,
                "cardsProcessed": len(incoming_vocabulary_data)
            }), 200




        @app.route("/f-api/v1/get-vocabulary", methods=["GET"])
        @token_required
        def get_quick_vocabulary():
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            payload = g.get("user", {})
            user_sub = payload.get("sub")
            if not user_sub:
                logging.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400

            vocab_collection = self.db_l["vocabulary"]
            lang = request.args.get("lang")
            if lang and lang not in ("ja", "jp"):
                return jsonify({"error": "lang must be ja"}), 400
            record = vocab_collection.find_one(
                {"userId": user_sub, "lang": {"$exists": False}}
            )
            if record and "vocabularyData" in record:
                # Calculate total flip count from all cards
                vocabulary_data = record["vocabularyData"]
                total_flip_count = 0
                
                # Initialize known word counts for each JLPT level
                known_word_counts = {
                    "JLPT_N5": 0,
                    "JLPT_N4": 0,
                    "JLPT_N3": 0,
                    "JLPT_N2": 0, 
                    "JLPT_N1": 0
                }
                
                # For words with missing JLPT levels
                unknown_jlpt_count = 0
                
                # Sum up flip counts and calculate known words per level
                for kanji, card_data in vocabulary_data.items():
                    # Add to total flip count
                    total_flip_count += card_data.get("flipCount", 0)
                    
                    # Count known words by JLPT level
                    if card_data.get("isKnown", False):
                        jlpt_level = card_data.get("jlptLevel")
                        if jlpt_level in known_word_counts:
                            known_word_counts[jlpt_level] += 1
                        else:
                            # Count words with missing or invalid JLPT levels
                            # For debugging purposes
                            unknown_jlpt_count += 1
                            # Default to N5 if jlptLevel is missing
                            known_word_counts["JLPT_N5"] += 1
                
                # Log any words with missing levels for debugging
                if unknown_jlpt_count > 0:
                    logging.warning(f"Found {unknown_jlpt_count} known words with missing or invalid JLPT levels")
                
                return jsonify({
                    "vocabularyData": vocabulary_data,
                    "updatedAt": record.get("updatedAt"),
                    "totalFlipCount": total_flip_count,
                    "knownWordCounts": known_word_counts
                }), 200
            else:
                return jsonify({
                    "message": "No vocabulary data found", 
                    "totalFlipCount": 0,
                    "knownWordCounts": {
                        "JLPT_N5": 0,
                        "JLPT_N4": 0,
                        "JLPT_N3": 0,
                        "JLPT_N2": 0,
                        "JLPT_N1": 0
                    }
                }), 404


        #######################################################
        # ENHANCEMENT FEATURE 2: ACHIEVEMENTS SYSTEM
        #######################################################
        @app.route("/f-api/v1/achievements", methods=["GET"])
        @token_required
        def get_achievements():
            """Check and unlock achievements for the user"""
            payload = g.get("user", {})
            user_sub = payload.get("sub")
            
            if not user_sub:
                return jsonify({"error": "Invalid token payload"}), 400
            
            try:
                achievements_collection = self.db_l["achievements"]
                user_achievements = achievements_collection.find_one({"userId": user_sub})
                
                if not user_achievements:
                    user_achievements = {
                        "userId": user_sub,
                        "unlocked": [],
                        "createdAt": datetime.utcnow()
                    }
                    achievements_collection.insert_one(user_achievements)
                
                new_achievements = []
                unlocked = set(user_achievements.get("unlocked", []))
                
                # Achievement 1: Comeback King - Repaired a streak
                if "comeback_king" not in unlocked:
                    repairs_collection = self.db_l["streak_repairs"]
                    repair_count = repairs_collection.count_documents({"userId": user_sub})
                    if repair_count > 0:
                        new_achievements.append("comeback_king")
                        unlocked.add("comeback_king")
                
                # Achievement 2: Weekend Warrior - Studied every weekend for a month
                if "weekend_warrior" not in unlocked:
                    logins = list(self.logins_collection.find({"userId": user_sub}).sort("date", -1))
                    if len(logins) > 0:
                        today = datetime.utcnow().date()
                        weekend_count = 0
                        for i in range(4):
                            days_since_saturday = (today.weekday() + 2) % 7
                            saturday = today - timedelta(days=days_since_saturday + (i * 7))
                            sunday = saturday + timedelta(days=1)
                            
                            saturday_str = saturday.strftime("%Y-%m-%d")
                            sunday_str = sunday.strftime("%Y-%m-%d")
                            
                            weekend_login = any(
                                login["date"] in [saturday_str, sunday_str] for login in logins
                            )
                            if weekend_login:
                                weekend_count += 1
                        
                        if weekend_count >= 4:
                            new_achievements.append("weekend_warrior")
                            unlocked.add("weekend_warrior")
                
                # Achievement 3: Vacation Scholar - Logged in during vacation
                # (a live vacation, on a later day than it was planned: the
                # login that opens the planning page must not unlock it)
                if "vacation_scholar" not in unlocked:
                    vacation_collection = self.db_l["vacation_periods"]
                    vacations = list(vacation_collection.find({"userId": user_sub, "active": True}))
                    logins = list(self.logins_collection.find({"userId": user_sub}))
                    
                    login_dates = set(login["date"] for login in logins)
                    
                    for vacation in vacations:
                        planned = _created_day(vacation) or vacation["startDate"]
                        if any(day > planned and day in login_dates for day in vacation_credit_days(vacation)):
                            new_achievements.append("vacation_scholar")
                            unlocked.add("vacation_scholar")
                            break

                # Achievements 4-6: Kanji Collector tiers - kanji cards mastered
                # in SRS (stage >= 5 or legacy difficulty "easy", the same bar
                # modules/known_words.py uses for "known").
                kanji_tiers = [
                    ("kanji_collector_100", 100),
                    ("kanji_collector_500", 500),
                    ("kanji_collector_1000", 1000),
                ]
                if any(aid not in unlocked for aid, _ in kanji_tiers):
                    mastered_kanji = self.flashcard_db["kanji"].count_documents({
                        "userId": user_sub,
                        "$or": [{"srs_stage": {"$gte": 5}}, {"difficulty": "easy"}],
                    })
                    for aid, tier in kanji_tiers:
                        if aid not in unlocked and mastered_kanji >= tier:
                            new_achievements.append(aid)
                            unlocked.add(aid)

                # Achievements 7-8: reading milestones from tracked activity
                # (duration is minutes, as reported by track-activity).
                # Note: the planned coverage_90 and quest_7 achievements are
                # skipped - both need client-reported signals that don't exist
                # server-side yet.
                if "first_reading" not in unlocked or "dedicated_reader_600" not in unlocked:
                    reading_docs = list(self.db_l["activity_tracking"].find(
                        {"userId": user_sub, "activityType": "reading"}, {"duration": 1, "date": 1}
                    ))
                    if "first_reading" not in unlocked and len(reading_docs) > 0:
                        new_achievements.append("first_reading")
                        unlocked.add("first_reading")
                    # Every reader credits once a day, the moment that day's
                    # reading first reaches 5 minutes - a doc certifies "5+
                    # minutes that day", not the session length, so summing
                    # durations needed ~120 reading days for "10 hours". Count
                    # the days: 120 of them is still at least 10 hours read.
                    reading_days = {
                        doc.get("date") for doc in reading_docs
                        if isinstance(doc.get("duration"), (int, float)) and doc["duration"] >= 5
                    }
                    if "dedicated_reader_600" not in unlocked and len(reading_days) >= 120:
                        new_achievements.append("dedicated_reader_600")
                        unlocked.add("dedicated_reader_600")

                # The day each achievement first unlocked.
                # Achievements unlocked before this was recorded keep no date.
                today = datetime.utcnow().strftime("%Y-%m-%d")
                unlocked_at = dict(user_achievements.get("unlockedAt") or {})
                if new_achievements:
                    for aid in new_achievements:
                        unlocked_at.setdefault(aid, today)
                    achievements_collection.update_one(
                        {"userId": user_sub},
                        {"$set": {
                            "unlocked": list(unlocked),
                            "updatedAt": datetime.utcnow(),
                            **{f"unlockedAt.{aid}": unlocked_at[aid] for aid in new_achievements},
                        }}
                    )
                
                all_achievements = [
                    {
                        "id": "comeback_king",
                        "name": "Comeback King",
                        "description": "Repaired a streak after breaking it",
                        "icon": "SparklesIcon",
                        "unlocked": "comeback_king" in unlocked
                    },
                    {
                        "id": "weekend_warrior",
                        "name": "Weekend Warrior",
                        "description": "Studied every weekend for a full month",
                        "icon": "ShieldCheckIcon",
                        "unlocked": "weekend_warrior" in unlocked
                    },
                    {
                        "id": "vacation_scholar",
                        "name": "Vacation Scholar",
                        "description": "Logged in during an active vacation period",
                        "icon": "SunIcon",
                        "unlocked": "vacation_scholar" in unlocked
                    },
                    {
                        "id": "kanji_collector_100",
                        "name": "Kanji Collector",
                        "description": "Mastered 100 kanji in your flashcards",
                        "icon": "AcademicCapIcon",
                        "unlocked": "kanji_collector_100" in unlocked
                    },
                    {
                        "id": "kanji_collector_500",
                        "name": "Kanji Connoisseur",
                        "description": "Mastered 500 kanji in your flashcards",
                        "icon": "TrophyIcon",
                        "unlocked": "kanji_collector_500" in unlocked
                    },
                    {
                        "id": "kanji_collector_1000",
                        "name": "Kanji Sage",
                        "description": "Mastered 1,000 kanji in your flashcards",
                        "icon": "StarIcon",
                        "unlocked": "kanji_collector_1000" in unlocked
                    },
                    {
                        "id": "first_reading",
                        "name": "First Pages",
                        "description": "Logged your first reading session",
                        "icon": "BookOpenIcon",
                        "unlocked": "first_reading" in unlocked
                    },
                    {
                        "id": "dedicated_reader_600",
                        "name": "Dedicated Reader",
                        "description": "Read for 5+ minutes on 120 different days",
                        "icon": "BookmarkIcon",
                        "unlocked": "dedicated_reader_600" in unlocked
                    }
                ]
                
                for a in all_achievements:
                    a["unlockedAt"] = unlocked_at.get(a["id"]) if a["unlocked"] else None
                return jsonify({
                    "achievements": all_achievements,
                    "newUnlocked": new_achievements
                }), 200
                
            except Exception as e:
                logging.error(f"Error fetching achievements: {str(e)}")
                return jsonify({"error": "Failed to fetch achievements"}), 500


        #######################################################
        # ENHANCEMENT FEATURE 3: STREAK FREEZE REPLENISHMENT
        #######################################################
        @app.route("/f-api/v1/check-freeze-rewards", methods=["POST"])
        @token_required
        def check_freeze_rewards():
            """Report a newly reached freeze milestone, once (the freezes it
            earned are counted by /user-data from the best streak)"""
            payload = g.get("user", {})
            user_sub = payload.get("sub")
            
            if not user_sub:
                return jsonify({"error": "Invalid token payload"}), 400
            
            try:
                # One rule with /user-data: the allowance is 3 plus the
                # milestones (30, 60, 100, then every 50) the best streak has
                # reached, so this only reports that news and changes no
                # count. lastMilestone is the highest milestone reported so
                # far; until a new one lands a call only reads.
                current_streak, longest_streak, best_before = _get_streaks_for_user(user_sub)
                info = _calculate_freeze_milestones(longest_streak, current_streak)
                new_milestone = max((m for m in info["milestones"] if longest_streak >= m), default=0)
                
                user_collection = self.db_l["users"]
                user_data = user_collection.find_one({"userId": user_sub}, {"lastMilestone": 1}) or {}
                reward_awarded = False
                
                if new_milestone > (user_data.get("lastMilestone") or 0):
                    # $max is the once-only gate: the page and the sidebar both
                    # ask, and only the call that raises the marker reports it.
                    result = user_collection.update_one(
                        {"userId": user_sub},
                        {"$max": {"lastMilestone": new_milestone}},
                        upsert=True
                    )
                    raised = result.modified_count > 0 or result.upserted_id is not None
                    # A milestone an older run reached is recorded, not
                    # announced: only the current run passing its old best is news.
                    reward_awarded = raised and new_milestone > best_before
                
                return jsonify({
                    "rewardAwarded": reward_awarded,
                    "milestone": new_milestone if reward_awarded else None,
                    "currentStreak": current_streak,
                    "message": f"Streak freeze awarded for reaching {new_milestone} day streak!" if reward_awarded else None
                }), 200
                
            except Exception as e:
                logging.error(f"Error checking freeze rewards: {str(e)}")
                return jsonify({"error": "Failed to check freeze rewards"}), 500


        #######################################################
        # ENHANCEMENT FEATURE 4: ACTIVITY TYPE TRACKING
        #######################################################
        @app.route("/f-api/v1/track-activity", methods=["POST"])
        @token_required
        def track_activity():
            """Track different types of learning activities"""
            payload = g.get("user", {})
            user_sub = payload.get("sub")
            
            if not user_sub:
                return jsonify({"error": "Invalid token payload"}), 400
            
            data = request.json
            activity_type = data.get("activityType")
            duration = data.get("duration", 0)
            count = data.get("count", 1)
            
            if activity_type not in ["vocabulary", "grammar", "listening", "reading", "srs"]:
                return jsonify({"error": "Invalid activity type"}), 400
            
            try:
                activity_collection = self.db_l["activity_tracking"]
                today = datetime.utcnow().strftime("%Y-%m-%d")
                
                activity_collection.insert_one({
                    "userId": user_sub,
                    "activityType": activity_type,
                    "date": today,
                    "duration": duration,
                    "count": count,
                    "timestamp": datetime.utcnow()
                })
                
                # Also record login for streak purposes
                self.logins_collection.find_one_and_update(
                    {"userId": user_sub, "date": today},
                    {"$inc": {"count": 1}},
                    upsert=True
                )
                
                return jsonify({"message": "Activity tracked successfully"}), 200
                
            except Exception as e:
                logging.error(f"Error tracking activity: {str(e)}")
                return jsonify({"error": "Failed to track activity"}), 500


        @app.route("/f-api/v1/activity-breakdown", methods=["GET"])
        @token_required
        def get_activity_breakdown():
            """Get breakdown of activity types over a time period"""
            payload = g.get("user", {})
            user_sub = payload.get("sub")
            
            if not user_sub:
                return jsonify({"error": "Invalid token payload"}), 400
            
            try:
                days = int(request.args.get("days", 30))
                activity_collection = self.db_l["activity_tracking"]
                start_date = (datetime.utcnow() - timedelta(days=days)).strftime("%Y-%m-%d")
                
                activities = list(activity_collection.find({
                    "userId": user_sub,
                    "date": {"$gte": start_date}
                }))
                
                breakdown = {
                    "vocabulary": {"count": 0, "duration": 0},
                    "grammar": {"count": 0, "duration": 0},
                    "listening": {"count": 0, "duration": 0},
                    "reading": {"count": 0, "duration": 0},
                    "srs": {"count": 0, "duration": 0}
                }
                
                for activity in activities:
                    activity_type = activity["activityType"]
                    if activity_type in breakdown:
                        breakdown[activity_type]["count"] += activity.get("count", 0)
                        breakdown[activity_type]["duration"] += activity.get("duration", 0)
                
                return jsonify({
                    "breakdown": breakdown,
                    "period": f"Last {days} days"
                }), 200
                
            except Exception as e:
                logging.error(f"Error fetching activity breakdown: {str(e)}")
                return jsonify({"error": "Failed to fetch activity breakdown"}), 500


        #######################################################
        # P2.4 §5.4: DAILY KNOWLEDGE SNAPSHOTS (GROWTH CHART)
        #######################################################
        # curl -X GET "http://localhost:5100/f-api/v1/knowledge-snapshots?days=90"
        @app.route("/f-api/v1/knowledge-snapshots", methods=["GET"])
        @token_required
        def get_knowledge_snapshots():
            """The user's daily knowledge snapshots, ascending by date."""
            payload = g.get("user", {})
            user_sub = payload.get("sub")

            if not user_sub:
                return jsonify({"error": "Invalid token payload"}), 400

            try:
                days = int(request.args.get("days", 90))
            except (TypeError, ValueError):
                days = 90
            days = max(1, min(days, 365))

            try:
                start_date = (datetime.utcnow() - timedelta(days=days)).strftime("%Y-%m-%d")
                snapshots = list(
                    self.snapshots_collection
                    .find(
                        {"userId": user_sub, "date": {"$gte": start_date}},
                        {"_id": 0, "date": 1, "known": 1, "learning": 1,
                         "seen": 1, "familiar": 1, "mastered": 1, "def": 1},
                    )
                    .sort("date", 1)
                    .limit(365)
                )
                return jsonify({"snapshots": snapshots, "total": len(snapshots)}), 200
            except Exception as e:
                logging.error(f"Error fetching knowledge snapshots: {str(e)}")
                return jsonify({"error": "Failed to fetch knowledge snapshots"}), 500

