"""
Account Deletion Module (GDPR Art. 17 - right to erasure)

Self-service, user-triggered deletion of a Hanabira account and every piece of
personal data attached to it. Two endpoints:

  GET  /f-api/v1/account/deletion-preview  - what would be erased, plus warnings
  POST /f-api/v1/account/delete            - erase it (requires typed confirmation)

Design notes, in the order they matter:

1. **Never touch another user's data.** Every write in this module is filtered
   by the caller's own `sub` (the local user's id) and validated by
   `_safe_sub()` before it is allowed near a query. That guard exists because a
   Mongo filter value that is a dict instead of a string turns
   `{"userId": sub}` into an operator expression - `{"userId": {"$ne": None}}`
   would match every document on the platform. A sub that is not a plain string
   matching the expected shape raises before any query runs.

2. **The manifest is explicit.** Collections are listed one by one with their
   user-key field rather than discovered at runtime, so a shared cache
   (library.video_word_lists, library.reading_word_lists,
   library.coverage_corpus_cache) or a static content database
   (zenRelationshipsAutomated, jmdictDatabase, jitendexDatabase) can never be
   swept into a delete by accident. Static content lives in databases this
   module never opens a handle to.

3. **Money records are pseudonymized, not deleted.** Credit ledgers and redeemed
   promo codes are accounting records we have a legal obligation to keep, and
   clearing `redeemedBy` would silently release a paid seat for a stranger to
   redeem. Those rows keep their amounts and dates and lose their identity: the
   sub is replaced with a one-way hash and IPs are dropped.

4. **Forum content is de-identified, not removed from other people's threads.**
   A user's posts go through the same soft-delete the "delete my post" button
   uses (body redacted server-side, author hidden), and then lose their
   `userId`, so replies from other people stay readable and nothing links the
   remaining shell to a person.

5. **There is no external login identity.** The self-hosted build has no
   sign-in provider, so erasing the app data is the whole deletion.
"""

import hashlib
import logging
import os
import re
from datetime import datetime, timezone

import requests
from flask import g, jsonify, request
from pymongo import MongoClient
from pymongo.errors import PyMongoError

from auth import token_required

logger = logging.getLogger(__name__)

MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
client = MongoClient(MONGO_URI)

# Databases are resolved through these helpers rather than bound to module
# globals at import time, so the manifest below can name databases as plain
# strings - readable at a glance, and swappable for an in-memory client in tests.
LOGIN_DB = "login_db"
FLASHCARD_DB = "flaskFlashcardDB"
SENTENCE_MINING_DB = "sentenceMining"
MECAB_DB = "mecabWords"
KOREAN_DB = "koreanWords"
CHINESE_DB = "chineseWords"
LIBRARY_DB = "library"
EMAIL_DB = "email_db"
NOTIFICATIONS_DB = "notifications_db"
FORUM_DB = "forum_db"


def _db(name):
    return client[name]


# A user id looks like "testUserId" (or a legacy "provider|id"). Anything
# outside this shape is refused rather than passed to Mongo - see design note 1.
SUB_RE = re.compile(r"^[A-Za-z0-9|_.@:^-]{4,128}$")

CONFIRMATION_PHRASE = "DELETE MY ACCOUNT"

class UnsafeSubject(Exception):
    """The identity from the token is not a plain string of the expected shape."""


def _safe_sub(sub):
    """Return `sub` only if it is safe to interpolate into a Mongo filter."""
    if not isinstance(sub, str):
        raise UnsafeSubject(f"sub must be a string, got {type(sub).__name__}")
    sub = sub.strip()
    if not SUB_RE.fullmatch(sub):
        raise UnsafeSubject("sub has an unexpected shape")
    return sub


def _now():
    return datetime.now(timezone.utc)


def _pseudonym(sub):
    """Stable one-way id for retained accounting rows. Salted so the mapping
    cannot be rebuilt by hashing a guessed list of user ids."""
    salt = (
        os.environ.get("ACCOUNT_DELETION_SALT")
        or os.environ.get("LEADERBOARD_NAME_SECRET")
        or "hanabira-deleted-account"
    )
    return "deleted:" + hashlib.sha256(f"{salt}|{sub}".encode()).hexdigest()[:24]


# ---------------------------------------------------------------------------
# The manifest: (database handle, collection, user-key field, label)
#
# `label` groups collections into the areas the preview shows the user. Adding a
# user-scoped collection anywhere in the backend means adding a line here.
# ---------------------------------------------------------------------------

USER_COLLECTIONS = [
    # --- identity, streaks, activity -------------------------------------
    (LOGIN_DB, "users", "userId", "profile"),
    (LOGIN_DB, "logins", "userId", "streak"),
    (LOGIN_DB, "streak_repairs", "userId", "streak"),
    (LOGIN_DB, "streak_freezes", "userId", "streak"),
    (LOGIN_DB, "vacation_periods", "userId", "streak"),
    (LOGIN_DB, "achievements", "userId", "streak"),
    (LOGIN_DB, "activity_tracking", "userId", "streak"),
    (LOGIN_DB, "activation_events", "userId", "analytics"),
    (LOGIN_DB, "feature_usage", "userId", "analytics"),
    (LOGIN_DB, "daily_meters", "userId", "analytics"),
    (LOGIN_DB, "motivation_forms", "user_id", "profile"),
    (LOGIN_DB, "village_scores", "userId", "games"),
    (LOGIN_DB, "game_time", "userId", "games"),
    # --- vocabulary, knowledge, coverage ---------------------------------
    (LOGIN_DB, "vocabulary", "userId", "vocabulary"),
    (LOGIN_DB, "vocabulary_activity", "userId", "vocabulary"),
    (LOGIN_DB, "lexeme_encounters", "userId", "vocabulary"),
    (LOGIN_DB, "knowledge_snapshots", "userId", "vocabulary"),
    (LOGIN_DB, "coverage_history", "userId", "vocabulary"),
    (LOGIN_DB, "item_coverage", "userId", "vocabulary"),
    (LOGIN_DB, "coverage_plans", "userId", "vocabulary"),
    (LOGIN_DB, "flow_events", "userId", "vocabulary"),
    (MECAB_DB, "mecab_words", "userId", "vocabulary"),
    (KOREAN_DB, "korean_vocab_status", "userId", "vocabulary"),
    (CHINESE_DB, "chinese_vocab_status", "userId", "vocabulary"),
    (SENTENCE_MINING_DB, "vocabulary", "userId", "vocabulary"),
    (SENTENCE_MINING_DB, "word_graph", "userId", "vocabulary"),
    (SENTENCE_MINING_DB, "word_graph_meta", "userId", "vocabulary"),
    # --- SRS flashcards ---------------------------------------------------
    (FLASHCARD_DB, "kanji", "userId", "flashcards"),
    (FLASHCARD_DB, "words", "userId", "flashcards"),
    (FLASHCARD_DB, "grammars", "userId", "flashcards"),
    (FLASHCARD_DB, "srs_rebalance", "userId", "flashcards"),
    # --- library, immersion, quotas --------------------------------------
    (LIBRARY_DB, "texts", "userId", "library"),
    (LIBRARY_DB, "videos", "userId", "library"),
    (LIBRARY_DB, "playlists", "userId", "library"),
    # When the starter sample videos were added (modules/library.py).
    (LIBRARY_DB, "video_library_state", "userId", "library"),
    (LIBRARY_DB, "video_progress", "userId", "library"),
    (LIBRARY_DB, "subtitle_downloads", "userId", "library"),
    (LIBRARY_DB, "manga_reading", "userId", "library"),
    # The manga shelf synced across devices (modules/manga_library.py):
    # volume records and page OCR text - never page images.
    (LIBRARY_DB, "manga_library", "userId", "library"),
    (LIBRARY_DB, "manga_page_ocr", "userId", "library"),
    (LIBRARY_DB, "quiz_progress", "userId", "games"),
    (LIBRARY_DB, "poem_cards", "userId", "games"),
    (LIBRARY_DB, "interview_progress", "userId", "games"),
    (LIBRARY_DB, "interview_coding", "userId", "games"),
    (LIBRARY_DB, "interview_videos", "userId", "games"),
    # Written by earlier builds that had Whisper speech-to-text; kept so an
    # erasure still clears it from an upgraded database.
    (LIBRARY_DB, "whisper_usage", "userId", "quotas"),
    (LIBRARY_DB, "subtitle_segmentation_usage", "userId", "quotas"),
    (LIBRARY_DB, "subtitle_translation_usage", "userId", "quotas"),
    (FLASHCARD_DB, "mokuro_usage", "user_sub", "quotas"),
    (FLASHCARD_DB, "novel_ocr_usage", "user_sub", "quotas"),
    # OCR queue job mirror (modules/ocr_queue.py): page counts for refunds.
    (FLASHCARD_DB, "ocr_jobs", "user_sub", "quotas"),
    # --- memberships, rewards, notifications ------------------------------
    (FLASHCARD_DB, "user_memberships", "user_sub", "membership"),
    (FLASHCARD_DB, "patreon_link_attempts", "user_sub", "membership"),
    (FLASHCARD_DB, "user_grants", "user_sub", "membership"),
    # The account-to-Stripe-customer link, kept from the server build's data.
    (FLASHCARD_DB, "stripe_customers", "user_sub", "membership"),
    (LOGIN_DB, "leaderboard_rewards", "userId", "membership"),
    # Class memberships (modules/classroom.py). Classes the user TEACHES are
    # archived and their students released in _scrub_owned_classes instead.
    (FLASHCARD_DB, "class_members", "userId", "classroom"),
    (FLASHCARD_DB, "class_awards", "userId", "classroom"),
    (FLASHCARD_DB, "class_org_members", "userId", "classroom"),
    (FLASHCARD_DB, "class_join_attempts", "userId", "classroom"),
    # Teacher tools (modules/classroom_teaching.py): what the user wrote about
    # themselves as a teacher, and their private calendar-feed token.
    (FLASHCARD_DB, "class_teacher_profiles", "userId", "classroom"),
    (FLASHCARD_DB, "class_calendar_feeds", "userId", "classroom"),
    # Schools (modules/classroom_schools.py): what the user told us about the
    # product. Their school student record and term reports are keyed by the
    # record, so _scrub_class_posts removes those before this list runs.
    (FLASHCARD_DB, "class_feedback", "userId", "classroom"),
    # Nudges (modules/classroom_nudges.py) sent to the user; the ones they sent
    # as staff lose the sender below and stay in the school's numbers.
    (FLASHCARD_DB, "class_nudges", "userId", "classroom"),
    # Speaking homework recordings (modules/classroom_speaking.py): the voice
    # is the student's own, so it goes with the account.
    (FLASHCARD_DB, "class_recordings", "userId", "classroom"),
    # The class forum (modules/classroom_forum.py): when the user last looked.
    # Their posts there are class_posts, anonymised by _scrub_class_posts.
    (FLASHCARD_DB, "class_forum_reads", "userSub", "classroom"),
    # The teacher plan (modules/teacher_plan.py): a teacher's own plan record.
    # Their classes are archived and students released by _scrub_owned_classes.
    (FLASHCARD_DB, "class_teacher_plans", "ownerSub", "classroom"),
    # leaderboard_gift_codes is NOT listed here: a code the user minted may
    # already be in a friend's hands, so it is de-identified instead of deleted
    # (see _scrub_leaderboard_identity).
    (NOTIFICATIONS_DB, "preferences", "userId", "notifications"),
    (NOTIFICATIONS_DB, "push_subscriptions", "userId", "notifications"),
    (NOTIFICATIONS_DB, "sends", "userId", "notifications"),
    (EMAIL_DB, "users", "userId", "profile"),
    # --- forum records that are purely the user's own ---------------------
    (FORUM_DB, "reactions", "userId", "forum"),
    (FORUM_DB, "subscriptions", "userId", "forum"),
    # The reporter key is reporterSub, not userId. Reports filed *against* this
    # user carry their sub in authorSub and are de-identified, not deleted -
    # they are another member's moderation record.
    (FORUM_DB, "reports", "reporterSub", "forum"),
    (FORUM_DB, "notifications", "userId", "forum"),
    (FORUM_DB, "authors", "sub", "forum"),
]

# Retained for accounting, stripped of identity. See design note 3.
PSEUDONYMIZED_COLLECTIONS = [
    (FLASHCARD_DB, "lifetime_ledger", "user_sub"),
    (FLASHCARD_DB, "promo_codes", "redeemedBy"),
    # Card subscriptions and purchases: amounts and dates are accounting
    # records; the Stripe customer they point to is deleted with the account.
    (FLASHCARD_DB, "stripe_subscriptions", "user_sub"),
    (FLASHCARD_DB, "stripe_payments", "user_sub"),
]


# ---------------------------------------------------------------------------
# Counting (preview) and erasing (delete)
# ---------------------------------------------------------------------------


def _count_user_data(sub):
    """Per-area document counts for the confirmation screen."""
    areas = {}
    total = 0
    for db_name, name, field, label in USER_COLLECTIONS:
        try:
            n = _db(db_name)[name].count_documents({field: sub})
        except PyMongoError as e:
            logger.warning(f"[DELETE] count failed for {db_name}.{name}: {e}")
            continue
        if n:
            areas[label] = areas.get(label, 0) + n
            total += n

    # Classes the user teaches: the preview should say so, because deleting
    # the account archives them and releases every student.
    try:
        owned = _db(FLASHCARD_DB)["classes"].count_documents({"ownerSub": sub, "archivedAt": None})
        if owned:
            areas["classroom"] = areas.get("classroom", 0) + owned
            total += owned
    except PyMongoError as e:
        logger.warning(f"[DELETE] classroom count failed: {e}")

    try:
        forum_posts = _db(FORUM_DB)["posts"].count_documents({"userId": sub})
        forum_threads = _db(FORUM_DB)["threads"].count_documents({"userId": sub})
        if forum_posts or forum_threads:
            areas["forum"] = areas.get("forum", 0) + forum_posts + forum_threads
            total += forum_posts + forum_threads
    except PyMongoError as e:
        logger.warning(f"[DELETE] forum count failed: {e}")

    return areas, total


def _delete_manifest(sub, report):
    """Delete every collection in the manifest, filtered by this user alone."""
    for db_name, name, field, _label in USER_COLLECTIONS:
        try:
            res = _db(db_name)[name].delete_many({field: sub})
            if res.deleted_count:
                report["deleted"][f"{db_name}.{name}"] = res.deleted_count
        except PyMongoError as e:
            logger.error(f"[DELETE] failed on {db_name}.{name}: {e}")
            report["errors"].append(f"{db_name}.{name}")


def _delete_waitlist_email(email, report):
    """Marketing waitlist rows are keyed by email address, not by sub."""
    if not email:
        return
    try:
        res = _db(EMAIL_DB)["emails"].delete_many({"email": email})
        if res.deleted_count:
            report["deleted"]["email_db.emails"] = res.deleted_count
    except PyMongoError as e:
        logger.error(f"[DELETE] waitlist email cleanup failed: {e}")
        report["errors"].append("email_db.emails")


def _scrub_forum_content(sub, report):
    """Soft-delete the user's threads and posts, then unlink them from the user.

    Hard-deleting would tear replies out of other people's conversations. The
    soft-delete path is the same one the forum's own delete button uses: the
    body is redacted server-side and the author is hidden. Clearing `userId`
    afterwards is what makes it erasure rather than concealment.
    """
    now = _now()
    # Captured before the scrub clears userId: these threads may belong to other
    # people, and their denormalized replyCount/lastReplyUserId would otherwise
    # keep pointing at replies that no longer exist.
    try:
        touched_threads = _db(FORUM_DB)["posts"].distinct("threadId", {"userId": sub})
    except PyMongoError as e:
        logger.error(f"[DELETE] forum thread lookup failed: {e}")
        touched_threads = []

    for name in ("threads", "posts"):
        try:
            coll = _db(FORUM_DB)[name]
            redaction = {
                "deleted": True,
                "deletedAt": now,
                "deletedBy": "self",
                "body": "",
                "userId": None,
                "authorName": None,
            }
            if name == "threads":
                redaction["title"] = "[deleted]"
            res = coll.update_many({"userId": sub}, {"$set": redaction})
            if res.modified_count:
                report["anonymized"][f"forum_db.{name}"] = res.modified_count
        except PyMongoError as e:
            logger.error(f"[DELETE] forum {name} scrub failed: {e}")
            report["errors"].append(f"forum_db.{name}")

    # Same denormalized fields modules/forum.py::_recount_thread maintains,
    # recomputed here rather than imported: that module binds its own Mongo
    # handles at import time, and this one must talk only to _db().
    try:
        posts = _db(FORUM_DB)["posts"]
        threads = _db(FORUM_DB)["threads"]
        for thread_id in touched_threads:
            live = list(
                posts.find({"threadId": thread_id, "deleted": {"$ne": True}})
                .sort("createdAt", -1)
                .limit(1)
            )
            thread = threads.find_one({"_id": thread_id}, {"createdAt": 1})
            threads.update_one({"_id": thread_id}, {"$set": {
                "replyCount": posts.count_documents(
                    {"threadId": thread_id, "deleted": {"$ne": True}}
                ),
                "lastReplyAt": live[0].get("createdAt") if live else (thread or {}).get("createdAt"),
                "lastReplyUserId": live[0].get("userId") if live else None,
                "updatedAt": now,
            }})
    # Broad on purpose: recounting is bookkeeping on threads that are not even
    # the caller's. A legacy document missing a field must never be able to
    # abort an erasure that has already started.
    except Exception as e:
        logger.error(f"[DELETE] forum recount failed: {e}")
        report["errors"].append("forum_db.threads(recount)")

    # Reaction/mention events raised *by* this user against other people's posts.
    try:
        res = _db(FORUM_DB)["notifications"].delete_many({"actorSub": sub})
        if res.deleted_count:
            report["deleted"]["forum_db.notifications(actor)"] = res.deleted_count
    except PyMongoError as e:
        logger.error(f"[DELETE] forum actor notifications failed: {e}")
        report["errors"].append("forum_db.notifications")


def _scrub_moderation_reports(sub, report):
    """Reports filed *against* this user name them in `authorSub`.

    The report itself belongs to the member who filed it, so it is kept and
    de-identified rather than deleted - otherwise erasing an account would also
    erase other people's moderation history.
    """
    pseudo = _pseudonym(sub)
    try:
        res = _db(FORUM_DB)["reports"].update_many(
            {"authorSub": sub}, {"$set": {"authorSub": pseudo, "identityRedactedAt": _now()}}
        )
        if res.modified_count:
            report["anonymized"]["forum_db.reports(reported-user)"] = res.modified_count
    except PyMongoError as e:
        logger.error(f"[DELETE] report authorSub scrub failed: {e}")
        report["errors"].append("forum_db.reports")

    # Moderator actions this user took while holding admin rights.
    try:
        res = _db(FORUM_DB)["reports"].update_many(
            {"resolvedBy": sub}, {"$set": {"resolvedBy": pseudo}}
        )
        if res.modified_count:
            report["anonymized"]["forum_db.reports(resolver)"] = res.modified_count
    except PyMongoError as e:
        logger.error(f"[DELETE] report resolvedBy scrub failed: {e}")
        report["errors"].append("forum_db.reports")


def _scrub_owned_classes(sub, report):
    """Classes the user teaches (modules/classroom.py): archived, students
    released, owner cleared - so no roster keeps other people's names under a
    dead account. Runs through _db() like the manifest; the classroom module
    only gets told to drop its seat snapshot."""
    now = _now()
    classes = _db(FLASHCARD_DB)["classes"]
    members = _db(FLASHCARD_DB)["class_members"]
    try:
        # Organisations the user owns: archived, owner cleared (classes in
        # them keep running for their own teachers until the plan ends).
        orgs = _db(FLASHCARD_DB)["class_orgs"].update_many(
            {"ownerSub": sub}, {"$set": {"archivedAt": now, "ownerSub": None, "updatedAt": now}}
        )
        if orgs.modified_count:
            report["anonymized"]["flaskFlashcardDB.class_orgs"] = orgs.modified_count
        ids = [c["_id"] for c in classes.find({"ownerSub": sub}, {"_id": 1})]
        if not ids:
            return
        released = members.update_many(
            {"classId": {"$in": ids}, "leftAt": None, "removedAt": None},
            {"$set": {"leftAt": now}},
        )
        classes.update_many(
            {"_id": {"$in": ids}},
            {"$set": {"archivedAt": now, "joinEnabled": False, "memberCount": 0,
                      "ownerSub": None, "updatedAt": now}},
        )
        report["anonymized"]["flaskFlashcardDB.classes"] = len(ids)
        if released.modified_count:
            report["anonymized"]["flaskFlashcardDB.class_members"] = released.modified_count
    except PyMongoError as e:
        logger.error(f"[DELETE] owned-class scrub failed: {e}")
        report["errors"].append("flaskFlashcardDB.classes")


def _scrub_class_posts(sub, report):
    """Board replies the user wrote and the read receipts of their memberships.
    Receipts are keyed by memberId, so the memberships (still present at this
    point - the manifest delete runs later) are the join."""
    posts = _db(FLASHCARD_DB)["class_posts"]
    reads = _db(FLASHCARD_DB)["class_post_reads"]
    members = _db(FLASHCARD_DB)["class_members"]
    try:
        res = posts.update_many(
            {"authorSub": sub},
            {"$set": {"body": "", "authorSub": None, "authorName": None, "deletedAt": _now()}},
        )
        if res.modified_count:
            report["anonymized"]["flaskFlashcardDB.class_posts"] = res.modified_count
        member_ids = [m["_id"] for m in members.find({"userId": sub}, {"_id": 1})]
        if member_ids:
            deleted = reads.delete_many({"memberId": {"$in": member_ids}})
            if deleted.deleted_count:
                report["deleted"]["flaskFlashcardDB.class_post_reads"] = deleted.deleted_count
            mreads = _db(FLASHCARD_DB)["class_material_reads"].delete_many({"memberId": {"$in": member_ids}})
            if mreads.deleted_count:
                report["deleted"]["flaskFlashcardDB.class_material_reads"] = mreads.deleted_count
            # Journal entries the student wrote and the monthly reports about
            # them (modules/classroom_teaching.py) are keyed by membership.
            # Homework they handed in (words they mined, what they recorded),
            # the teacher's feedback on it, their runs, reads and push records
            # (modules/classroom.py, classroom_speaking.py) are keyed the same way.
            for name in ("class_writings", "class_reports", "class_assignment_submissions", "class_assignment_runs",
                         "class_assignment_feedback", "class_assignment_feedback_reads", "class_outbox"):
                gone = _db(FLASHCARD_DB)[name].delete_many({"memberId": {"$in": member_ids}})
                if gone.deleted_count:
                    report["deleted"][f"flaskFlashcardDB.{name}"] = gone.deleted_count
            # Lessons (modules/classroom_teaching.py): a private lesson is about
            # them alone, so it goes; in a class lesson their attendance mark goes.
            sessions = _db(FLASHCARD_DB)["class_sessions"]
            mids = [str(x) for x in member_ids]
            gone = sessions.delete_many({"memberId": {"$in": mids}})
            if gone.deleted_count:
                report["deleted"]["flaskFlashcardDB.class_sessions"] = gone.deleted_count
            class_ids = list({m["classId"] for m in members.find({"_id": {"$in": member_ids}}, {"classId": 1}) if m.get("classId")})
            if class_ids:
                marks = sessions.update_many({"classId": {"$in": class_ids}, "$or": [{f"attendance.{x}": {"$exists": True}} for x in mids]},
                                             {"$unset": {f"attendance.{x}": "" for x in mids}})
                if marks.modified_count:
                    report["anonymized"]["flaskFlashcardDB.class_sessions"] = marks.modified_count
                # their weekly lesson slots go with their private lessons
                slots = _db(FLASHCARD_DB)["classes"].update_many(
                    {"_id": {"$in": class_ids}, "schedule.slots.memberId": {"$in": mids}},
                    {"$pull": {"schedule.slots": {"memberId": {"$in": mids}}}})
                if slots.modified_count:
                    report["anonymized"]["flaskFlashcardDB.classes"] = report["anonymized"].get("flaskFlashcardDB.classes", 0) + slots.modified_count
        # Materials and packs a teacher authored stay with the class (the
        # class itself is archived by the owned-class scrub); the author
        # reference goes.
        mats = _db(FLASHCARD_DB)["class_materials"].update_many({"ownerSub": sub}, {"$set": {"ownerSub": None}})
        if mats.modified_count:
            report["anonymized"]["flaskFlashcardDB.class_materials"] = mats.modified_count
        packs = _db(FLASHCARD_DB)["class_packs"].update_many({"createdBy": sub}, {"$set": {"createdBy": None}})
        if packs.modified_count:
            report["anonymized"]["flaskFlashcardDB.class_packs"] = packs.modified_count
        # An invite the user redeemed names them in usedBy; keep it "used",
        # drop the identity. Funnel rows name the owner; same treatment.
        inv = _db(FLASHCARD_DB)["class_invites"].update_many({"usedBy": sub}, {"$set": {"usedBy": "deleted"}})
        if inv.modified_count:
            report["anonymized"]["flaskFlashcardDB.class_invites"] = inv.modified_count
        ev = _db(FLASHCARD_DB)["classroom_events"].update_many({"ownerSub": sub}, {"$set": {"ownerSub": None}})
        if ev.modified_count:
            report["anonymized"]["flaskFlashcardDB.classroom_events"] = ev.modified_count
        # Schools (modules/classroom_schools.py): the student's record in each
        # school (level, status, the school's note) and the term reports about
        # them go; what the user did as staff stays with the school without
        # their name.
        records = [r["_id"] for r in _db(FLASHCARD_DB)["class_org_students"].find({"userId": sub}, {"_id": 1})]
        if records:
            terms = _db(FLASHCARD_DB)["class_term_reports"].delete_many({"studentId": {"$in": records}})
            if terms.deleted_count:
                report["deleted"]["flaskFlashcardDB.class_term_reports"] = terms.deleted_count
            gone = _db(FLASHCARD_DB)["class_org_students"].delete_many({"_id": {"$in": records}})
            report["deleted"]["flaskFlashcardDB.class_org_students"] = gone.deleted_count
        for name, field, value in (("class_library_books", "createdBy", None), ("class_term_reports", "updatedBy", None),
                                   ("class_org_invites", "createdBy", None), ("class_org_invites", "usedBy", "deleted"),
                                   ("class_invites", "importedBy", None), ("classes", "createdBy", None),
                                   ("class_nudges", "bySub", None)):
            res = _db(FLASHCARD_DB)[name].update_many({field: sub}, {"$set": {field: value}})
            if res.modified_count:
                key = f"flaskFlashcardDB.{name}"
                report["anonymized"][key] = report["anonymized"].get(key, 0) + res.modified_count
        # A whole-school announcement: its class posts were scrubbed above with
        # the user's other posts, so its copy of the words goes with the name.
        sent = _db(FLASHCARD_DB)["class_school_announcements"].update_many(
            {"byUserId": sub}, {"$set": {"byUserId": None, "byName": None, "body": ""}})
        if sent.modified_count:
            report["anonymized"]["flaskFlashcardDB.class_school_announcements"] = sent.modified_count
    except PyMongoError as e:
        logger.error(f"[DELETE] class post scrub failed: {e}")
        report["errors"].append("flaskFlashcardDB.class_posts")


def _scrub_leaderboard_identity(sub, report):
    """Identity that hides inside arrays and nested documents.

    Season archives are the one place a raw sub survives every collection-level
    delete: `boards` is a dict of board name -> ranked rows, each row carrying
    the sub, and `champion.uid` names the winner. Deleting the archives would
    rewrite the site's public history, so the sub is swapped for the deletion
    pseudonym: the ranks, values and the fact that a champion existed all stay,
    and the row can no longer be traced to a person. Public display names are
    derived from this value, so a de-identified row simply shows a different
    (stable, meaningless) pseudonym.
    """
    pseudo = _pseudonym(sub)

    # Seasons are monthly, so this scan is tens of documents, and the nested
    # board names are dynamic - there is no server-side update expression that
    # can rewrite them without knowing the keys.
    try:
        seasons = _db(LOGIN_DB)["leaderboard_seasons"]
        touched = 0
        for doc in seasons.find({}):
            update = {}
            boards = doc.get("boards") or {}
            for board_name, rows in boards.items():
                if not isinstance(rows, list):
                    continue
                for i, row in enumerate(rows):
                    if isinstance(row, dict) and row.get("uid") == sub:
                        update[f"boards.{board_name}.{i}.uid"] = pseudo
            if ((doc.get("champion") or {}).get("uid")) == sub:
                update["champion.uid"] = pseudo
            if update:
                seasons.update_one({"_id": doc["_id"]}, {"$set": update})
                touched += 1
        if touched:
            report["anonymized"]["login_db.leaderboard_seasons"] = touched
    except PyMongoError as e:
        logger.error(f"[DELETE] season archive scrub failed: {e}")
        report["errors"].append("login_db.leaderboard_seasons")

    # A gift code this user minted may already be in a friend's hands, and a
    # code they redeemed belongs to whoever minted it - so both sides are
    # de-identified rather than deleted.
    for field in ("ownerUserId", "redeemedBy"):
        try:
            res = _db(LOGIN_DB)["leaderboard_gift_codes"].update_many(
                {field: sub}, {"$set": {field: pseudo, "identityRedactedAt": _now()}}
            )
            if res.modified_count:
                report["anonymized"][f"login_db.leaderboard_gift_codes({field})"] = res.modified_count
        except PyMongoError as e:
            logger.error(f"[DELETE] gift code {field} scrub failed: {e}")
            report["errors"].append("login_db.leaderboard_gift_codes")



def _delete_forum_uploads(sub, report):
    """Remove the user's uploaded images from disk as well as from Mongo."""
    upload_dir = os.environ.get(
        "FORUM_UPLOAD_DIR",
        os.path.join(
            os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "user_uploads"
        ),
    )
    removed = 0
    try:
        # find-then-delete (not delete_many) because the file name is derived
        # from the document, and a doc deleted without its file leaks disk.
        for doc in list(_db(FORUM_DB)["uploads"].find({"userId": sub})):
            media_id = doc.get("_id")
            path = os.path.join(upload_dir, f"{media_id}.{doc.get('ext', '')}")
            try:
                if os.path.isfile(path):
                    os.remove(path)
            except OSError as e:
                logger.warning(f"[DELETE] could not remove upload {path}: {e}")
            _db(FORUM_DB)["uploads"].delete_one({"_id": media_id, "userId": sub})
            removed += 1
    except PyMongoError as e:
        logger.error(f"[DELETE] forum uploads failed: {e}")
        report["errors"].append("forum_db.uploads")
    if removed:
        report["deleted"]["forum_db.uploads"] = removed


def _pseudonymize_money_records(sub, report):
    """Keep the accounting trail, drop the identity. See design note 3."""
    pseudo = _pseudonym(sub)
    for db_name, name, field in PSEUDONYMIZED_COLLECTIONS:
        try:
            res = _db(db_name)[name].update_many(
                {field: sub},
                {"$set": {field: pseudo, "identityRedactedAt": _now()},
                 "$unset": {"redeemedIp": "", "email": "", "customer_id": ""}},
            )
            if res.modified_count:
                report["anonymized"][f"{db_name}.{name}"] = res.modified_count
        except PyMongoError as e:
            logger.error(f"[DELETE] pseudonymize {db_name}.{name} failed: {e}")
            report["errors"].append(f"{db_name}.{name}")

    # A promo code also keeps every redeemer in an array, which the field-level
    # rewrite above cannot reach. Two updates, not one: Mongo rejects $pull and
    # $addToSet on the same field in a single expression.
    try:
        codes = _db(FLASHCARD_DB)["promo_codes"]
        res = codes.update_many({"redeemers": sub}, {"$pull": {"redeemers": sub}})
        if res.modified_count:
            codes.update_many(
                {"identityRedactedAt": {"$exists": True}, "redeemedBy": pseudo},
                {"$addToSet": {"redeemers": pseudo}},
            )
            report["anonymized"]["flaskFlashcardDB.promo_codes(redeemers)"] = res.modified_count
    except PyMongoError as e:
        logger.error(f"[DELETE] promo code redeemers scrub failed: {e}")
        report["errors"].append("flaskFlashcardDB.promo_codes")

    # An email grant is keyed by the buyer's address, so pseudonymizing it means
    # re-inserting it under a hashed id. Only grants this user actually claimed
    # are touched; an unclaimed grant is a paid seat nobody has used yet.
    try:
        for doc in list(_db(FLASHCARD_DB)["lifetime_email_grants"].find({"claimedBy": sub})):
            old_id = doc["_id"]
            doc["_id"] = _pseudonym(str(old_id))
            doc["claimedBy"] = pseudo
            doc["identityRedactedAt"] = _now()
            _db(FLASHCARD_DB)["lifetime_email_grants"].insert_one(doc)
            _db(FLASHCARD_DB)["lifetime_email_grants"].delete_one({"_id": old_id})
            report["anonymized"]["flaskFlashcardDB.lifetime_email_grants"] = (
                report["anonymized"].get("flaskFlashcardDB.lifetime_email_grants", 0) + 1
            )
    except PyMongoError as e:
        logger.error(f"[DELETE] email grant redaction failed: {e}")
        report["errors"].append("flaskFlashcardDB.lifetime_email_grants")

    # The live entitlement, the credit balance and the support paperwork are
    # operational data, not accounting records - those go.
    for name in ("user_lifetime", "lifetime_link_requests", "lifetime_redeem_attempts"):
        try:
            res = _db(FLASHCARD_DB)[name].delete_many({"user_sub": sub})
            if res.deleted_count:
                report["deleted"][f"flaskFlashcardDB.{name}"] = res.deleted_count
        except PyMongoError as e:
            logger.error(f"[DELETE] {name} failed: {e}")
            report["errors"].append(f"flaskFlashcardDB.{name}")


def _purge_llm_usage(sub, email, report):
    """Ask express-llm to drop this user's AI usage history (its own JSON logs).

    Best effort: the account is still deleted if the service is down, and the
    caller is told so it can be retried by hand.
    """
    base = os.environ.get("SUBTITLE_TRANSLATOR_URL", "http://express-llm:5400")
    try:
        resp = requests.post(
            f"{base}/llm-api/v1/internal/purge-user",
            # The subtitle tracker keys its per-user rows by email with the sub
            # as a fallback, so both identifiers have to travel or half of that
            # history would survive.
            json={"userId": sub, "email": email},
            timeout=10,
        )
        if resp.status_code == 200:
            report["deleted"]["express-llm.usage_logs"] = resp.json().get("removed", 0)
        else:
            report["errors"].append(f"express-llm purge HTTP {resp.status_code}")
    except requests.RequestException as e:
        logger.error(f"[DELETE] express-llm purge failed: {e}")
        report["errors"].append("express-llm purge unreachable")


def _write_tombstone(sub, report):
    """Proof that the erasure happened, with nothing personal left in it.

    Only a salted hash of the sub is stored, so the record can answer "was this
    account deleted, and when" without being personal data itself.
    """
    try:
        _db(LOGIN_DB)["account_deletions"].insert_one({
            "subHash": _pseudonym(sub),
            "at": _now(),
            "documentsDeleted": sum(report["deleted"].values()),
            "documentsAnonymized": sum(report["anonymized"].values()),
            "errors": report["errors"],
        })
    except PyMongoError as e:
        logger.error(f"[DELETE] tombstone write failed: {e}")


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------


def register_routes(app):
    """Register both endpoints."""

    preview_decorators = [
        app.route("/f-api/v1/account/deletion-preview", methods=["GET"]),
        token_required,
    ]

    def deletion_preview():
        """What deleting this account would erase, and what it would cost."""
        payload = g.get("user", {})
        try:
            sub = _safe_sub(payload.get("sub"))
        except UnsafeSubject as e:
            logger.warning(f"[DELETE] preview rejected: {e}")
            return jsonify({"error": "Invalid token payload"}), 400

        areas, total = _count_user_data(sub)

        warnings = []
        try:
            forum_count = _db(FORUM_DB)["posts"].count_documents(
                {"userId": sub, "deleted": {"$ne": True}}
            ) + _db(FORUM_DB)["threads"].count_documents(
                {"userId": sub, "deleted": {"$ne": True}}
            )
            if forum_count:
                warnings.append(
                    f"Your {forum_count} forum post(s) will be removed and "
                    "unlinked from you; replies from other people stay in place."
                )
        except PyMongoError:
            pass

        return jsonify({
            "areas": areas,
            "totalRecords": total,
            "warnings": warnings,
            "deletesLoginIdentity": False,
            "confirmationPhrase": CONFIRMATION_PHRASE,
        }), 200

    for decorator in reversed(preview_decorators):
        deletion_preview = decorator(deletion_preview)

    delete_decorators = [
        app.route("/f-api/v1/account/delete", methods=["POST"]),
        token_required,
    ]

    def delete_account():
        """Erase the calling user's account. Irreversible."""
        payload = g.get("user", {})
        try:
            sub = _safe_sub(payload.get("sub"))
        except UnsafeSubject as e:
            logger.warning(f"[DELETE] rejected: {e}")
            return jsonify({"error": "Invalid token payload"}), 400

        body = request.get_json(silent=True) or {}
        if (body.get("confirm") or "").strip().upper() != CONFIRMATION_PHRASE:
            return jsonify({
                "error": "Confirmation phrase does not match",
                "confirmationPhrase": CONFIRMATION_PHRASE,
            }), 400

        email = (payload.get("email") or "").strip().lower()

        logger.warning(f"[DELETE] account deletion starting for {_masked(sub)}")

        report = {"deleted": {}, "anonymized": {}, "errors": [], "skipped": []}

        # Order matters: entitlements and identity-bearing rows first, so a
        # failure part-way through never leaves an account that still has access
        # while its data is gone. Every step is independently re-runnable.
        #
        # Steps are isolated from each other: one unexpected failure must not
        # stop the remaining ones, because a half-erased account is the worst
        # outcome available. What broke is reported back rather than swallowed.
        steps = [
            ("money-records", lambda: _pseudonymize_money_records(sub, report)),
            ("forum-content", lambda: _scrub_forum_content(sub, report)),
            ("moderation-reports", lambda: _scrub_moderation_reports(sub, report)),
            ("leaderboard-archives", lambda: _scrub_leaderboard_identity(sub, report)),
            ("classroom-owned", lambda: _scrub_owned_classes(sub, report)),
            ("classroom-posts", lambda: _scrub_class_posts(sub, report)),
            ("forum-uploads", lambda: _delete_forum_uploads(sub, report)),
            ("user-collections", lambda: _delete_manifest(sub, report)),
            ("waitlist-email", lambda: _delete_waitlist_email(email, report)),
            ("llm-usage-logs", lambda: _purge_llm_usage(sub, email, report)),
        ]
        for label, step in steps:
            try:
                step()
            except Exception as e:
                logger.error(f"[DELETE] step '{label}' failed: {e}", exc_info=True)
                report["errors"].append(label)

        _write_tombstone(sub, report)

        logger.warning(
            f"[DELETE] account deletion finished for {_masked(sub)}: "
            f"{sum(report['deleted'].values())} deleted, "
            f"{sum(report['anonymized'].values())} anonymized, "
            f"{len(report['errors'])} error(s)"
        )

        return jsonify({
            "success": True,
            "documentsDeleted": sum(report["deleted"].values()),
            "documentsAnonymized": sum(report["anonymized"].values()),
            "authIdentityDeleted": False,
            "partialFailures": report["errors"],
            "skipped": report["skipped"],
            "detail": report["deleted"],
        }), 200

    for decorator in reversed(delete_decorators):
        delete_account = decorator(delete_account)


def _masked(sub):
    """Log-safe form of a sub (never log the raw identifier during erasure)."""
    parts = sub.split("|", 1)
    prefix = parts[0] if len(parts) > 1 else ""
    digest = hashlib.sha256(sub.encode()).hexdigest()[:8]
    return f"{prefix}|***{digest}" if prefix else f"***{digest}"
