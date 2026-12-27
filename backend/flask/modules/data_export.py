"""
User Data Export Module

Provides an endpoint for users to download all their personal data
as a JSON file. This supports GDPR-style data portability and
allows users to create backups of their learning progress.

Aggregates data from all MongoDB databases:
- login_db: logins, streak_repairs, streak_freezes, vacation_periods, users, vocabulary
- flaskFlashcardDB: kanji, words, grammars
- sentenceMining: vocabulary
- login_db: vocabulary_activity
- library: subtitle_downloads, texts, videos, playlists, video_progress, poem_cards (legacy), interview_progress, interview_coding, interview_videos,
  manga_library (manga_page_ocr as a count)
- mecabWords: mecab_words

Everything else account deletion erases or pseudonymizes is exported under
`collections`, keyed "db.collection", by walking modules/account_deletion.py's
own lists - so the file holds what "delete my account" would destroy.
`exportCoverage` says which key holds each collection, which ones are left out
and why, what stays out of the ones it holds, and any that were cut short,
could not be read, or were not looked up for this sign-in (`skipped`, with the
reason) - in the original sections as well as under `collections`.
"""

import logging
from datetime import date, datetime
from flask import jsonify, g
from pymongo import MongoClient
from bson import ObjectId

from auth import token_required
from modules.account_deletion import (
    PSEUDONYMIZED_COLLECTIONS,
    USER_COLLECTIONS,
)

logger = logging.getLogger(__name__)


def _serialize_doc(doc):
    """Convert MongoDB document to JSON-serializable dict."""
    if doc is None:
        return None
    if isinstance(doc, list):
        return [_serialize_doc(d) for d in doc]
    if isinstance(doc, dict):
        result = {}
        for key, value in doc.items():
            if isinstance(value, ObjectId):
                result[key] = str(value)
            elif isinstance(value, datetime):
                result[key] = value.isoformat()
            elif isinstance(value, dict):
                result[key] = _serialize_doc(value)
            elif isinstance(value, list):
                result[key] = [_serialize_doc(v) if isinstance(v, (dict, list)) else
                               str(v) if isinstance(v, ObjectId) else
                               v.isoformat() if isinstance(v, datetime) else v
                               for v in value]
            else:
                result[key] = value
        return result
    return doc


# ---------------------------------------------------------------------------
# Coverage: every collection account deletion touches, and where it lands
#
# The original sections in export_user_data keep their keys (LEGACY_KEYS) so
# older readers of the file keep working. The rest go under "collections".
# A collection added to account_deletion's lists is exported even without a
# line here (as is, with the global redactions in _clean), and
# tests/test_dash_export.py fails until it gets one - export and erasure
# never drift apart silently.
# ---------------------------------------------------------------------------

# Most rows exported from one collection, under "collections" and for subtitle
# downloads: one heavy user's export must not exhaust the single worker. A cut
# is never silent - exportCoverage.truncated lists it.
ROW_LIMIT = 20000

# Class posts carry whole message bodies (up to 2,000 characters each), so they
# keep a tighter cap of their own. A cut there is listed the same way.
CLASS_POST_LIMIT = 5000

REDACTED = "[redacted]"

# Collections the original sections export, by the key they use.
LEGACY_KEYS = {
    "login_db.logins": "loginHistory",
    "login_db.streak_repairs": "streakRepairs",
    "login_db.streak_freezes": "streakFreezes",
    "login_db.vacation_periods": "vacationPeriods",
    "login_db.users": "userProfile",
    "login_db.vocabulary": "savedVocabulary",
    "login_db.vocabulary_activity": "vocabularyActivity",
    "flaskFlashcardDB.kanji": "flashcards",
    "flaskFlashcardDB.words": "flashcards",
    "flaskFlashcardDB.grammars": "flashcards",
    "chineseWords.chinese_vocab_status": "chineseWordStatuses",
    "sentenceMining.vocabulary": "sentenceMining",
    "library.texts": "libraryTexts",
    "library.videos": "customVideos",
    "library.playlists": "playlists",
    "library.video_progress": "videoProgress",
    "library.poem_cards": "poemCards",
    "library.interview_progress": "interviewProgress",
    "library.interview_coding": "interviewCoding",
    "library.interview_videos": "interviewVideos",
    "library.manga_library": "mangaLibrary",
    "library.manga_page_ocr": "mangaPageOcrCount",
    "library.subtitle_downloads": "subtitleDownloads",
    "mecabWords.mecab_words": "wordKnowledgeStatuses",
    "flaskFlashcardDB.class_awards": "classAwards",
    "flaskFlashcardDB.class_posts": "classPosts",
    "flaskFlashcardDB.stripe_subscriptions": "billing",
    "flaskFlashcardDB.stripe_payments": "billing",
}

# How each collection lands in "collections". Options:
#   fields - Mongo projection; money records name what they export
#   redact - fields (dotted when nested) replaced with REDACTED: secrets and
#            internal ids that are not the user's data
#   sort   - (field, direction) on an indexed field, so a cut keeps the newest
#   match  - user-key fields, when the deletion list's one field is not enough
#   link   - doc -> extra fields, e.g. where to fetch a file kept out of the JSON
COLLECTION_SPECS = {
    # --- identity, streaks, activity -------------------------------------
    "login_db.achievements": {},
    "login_db.activity_tracking": {},
    "login_db.activation_events": {},
    "login_db.feature_usage": {},
    "login_db.daily_meters": {},
    "login_db.motivation_forms": {},
    "login_db.village_scores": {},
    "login_db.game_time": {},
    "email_db.users": {},
    # The marketing waitlist, matched by the token's verified email only:
    # an unverified address would make this a lookup of someone else's.
    "email_db.emails": {},
    # --- vocabulary, knowledge, coverage ---------------------------------
    "login_db.lexeme_encounters": {},
    "login_db.knowledge_snapshots": {},
    "login_db.coverage_history": {},
    "login_db.item_coverage": {},
    "login_db.coverage_plans": {},
    "login_db.flow_events": {"sort": ("at", -1)},
    "koreanWords.korean_vocab_status": {},
    "flaskFlashcardDB.srs_rebalance": {},
    # --- library, games, quotas ------------------------------------------
    "library.manga_reading": {},
    "library.quiz_progress": {},
    # Legacy: Whisper speech-to-text usage from earlier builds.
    "library.whisper_usage": {"redact": ("jobId",)},
    "library.subtitle_segmentation_usage": {"redact": ("jobId",)},
    "library.subtitle_translation_usage": {"redact": ("jobId",)},
    "flaskFlashcardDB.mokuro_usage": {},
    "flaskFlashcardDB.novel_ocr_usage": {},
    "flaskFlashcardDB.ocr_jobs": {"redact": ("job_id",)},
    # --- memberships, money, rewards -------------------------------------
    "flaskFlashcardDB.user_memberships": {},
    "flaskFlashcardDB.patreon_link_attempts": {},
    "flaskFlashcardDB.user_grants": {},
    "flaskFlashcardDB.stripe_customers": {"redact": ("customer_id",)},
    "flaskFlashcardDB.user_lifetime": {"redact": ("source_codes",)},
    "flaskFlashcardDB.lifetime_ledger": {"redact": ("code", "idempotency_key")},
    "flaskFlashcardDB.lifetime_link_requests": {"redact": ("matchesPendingGrant", "orderRefMismatch")},
    "flaskFlashcardDB.lifetime_redeem_attempts": {},
    # Keyed by the buyer's address; the admin's note and name stay out.
    "flaskFlashcardDB.lifetime_email_grants": {"fields": {
        "kind": 1, "credits": 1, "orderRef": 1, "claimedAt": 1,
        "claimedFromEmail": 1, "revoked": 1, "createdAt": 1}},
    # The code is the _id and may still be redeemable; the redeemer list
    # names other people. What was redeemed, and when, is the user's.
    "flaskFlashcardDB.promo_codes": {
        "match": ("redeemedBy", "redeemers"),
        "fields": {"kind": 1, "credits": 1, "redeemedAt": 1, "expiresAt": 1, "revoked": 1},
        "redact": ("_id",)},
    # Gift codes and vouchers are bearer secrets - the app shows them.
    "login_db.leaderboard_rewards": {"redact": ("payload.codes", "payload.voucherCode")},
    "login_db.leaderboard_gift_codes": {"redact": ("_id",)},
    # Only the user's own rows of each archived season (built in code).
    "login_db.leaderboard_seasons": {},
    # --- classroom -------------------------------------------------------
    "flaskFlashcardDB.class_members": {},
    "flaskFlashcardDB.class_org_members": {},
    "flaskFlashcardDB.class_join_attempts": {},
    "flaskFlashcardDB.class_teacher_profiles": {},
    "flaskFlashcardDB.class_calendar_feeds": {"redact": ("token",)},
    "flaskFlashcardDB.class_feedback": {},
    "flaskFlashcardDB.class_nudges": {},
    # The voice itself is kept out of the JSON (up to 3 MB a clip); the
    # transcript, the check and the teacher's note travel.
    "flaskFlashcardDB.class_recordings": {"fields": {"audio": 0}},
    "flaskFlashcardDB.class_forum_reads": {},
    "flaskFlashcardDB.class_teacher_plans": {},
    "flaskFlashcardDB.class_post_reads": {},
    "flaskFlashcardDB.class_material_reads": {},
    "flaskFlashcardDB.class_writings": {},
    "flaskFlashcardDB.class_reports": {},
    "flaskFlashcardDB.class_org_students": {},
    "flaskFlashcardDB.class_term_reports": {},
    "flaskFlashcardDB.class_assignment_submissions": {},
    "flaskFlashcardDB.class_assignment_runs": {},
    "flaskFlashcardDB.class_assignment_feedback": {},
    "flaskFlashcardDB.class_assignment_feedback_reads": {},
    "flaskFlashcardDB.class_outbox": {},
    "flaskFlashcardDB.class_sessions": {},
    "flaskFlashcardDB.class_school_announcements": {},
    # --- notifications ---------------------------------------------------
    "notifications_db.preferences": {},
    # Endpoint + keys are what lets anyone push to the device.
    "notifications_db.push_subscriptions": {"redact": ("endpoint", "keys")},
    "notifications_db.sends": {},
    # --- forum -----------------------------------------------------------
    "forum_db.threads": {},
    "forum_db.posts": {},
    "forum_db.uploads": {"link": lambda d: {"url": f"/f-api/v1/forum/media/{d.get('_id')}"}},
    "forum_db.reactions": {},
    "forum_db.subscriptions": {},
    # Reports the user filed. Reports about them, and notifications they
    # caused, belong to the other member and stay out.
    "forum_db.reports": {},
    "forum_db.notifications": {},
    "forum_db.authors": {},
}

# Erased or pseudonymized by account deletion's own steps rather than its
# lists (_scrub_*, _pseudonymize_money_records), with their user key. A tuple
# key matches either field.
EXTRA_SOURCES = [
    ("forum_db", "threads", "userId"),
    ("forum_db", "posts", "userId"),
    ("forum_db", "uploads", "userId"),
    ("flaskFlashcardDB", "user_lifetime", "user_sub"),
    ("flaskFlashcardDB", "lifetime_link_requests", "user_sub"),
    ("flaskFlashcardDB", "lifetime_redeem_attempts", "user_sub"),
    ("flaskFlashcardDB", "lifetime_email_grants", "claimedBy"),
    ("flaskFlashcardDB", "class_org_students", "userId"),
    ("flaskFlashcardDB", "class_school_announcements", "byUserId"),
    ("login_db", "leaderboard_gift_codes", ("ownerUserId", "redeemedBy")),
]

# Classroom rows keyed by the user's class membership, not by the user.
MEMBER_KEYED = ("class_post_reads", "class_material_reads", "class_writings", "class_reports",
                "class_assignment_submissions", "class_assignment_runs", "class_assignment_feedback",
                "class_assignment_feedback_reads", "class_outbox")

# Collections account deletion touches that the file leaves out, and why.
EXCLUDED = {
    "sentenceMining.word_graph": "Cache: links between your words, recomputed from your vocabulary, which is exported.",
    "sentenceMining.word_graph_meta": "Cache marker for the word links above.",
    "library.video_library_state": "A marker that your library's two sample videos were added once, so removed ones never come back.",
    "login_db.account_deletions": "Written by account deletion itself.",
    "flaskFlashcardDB.classes": "Belongs to the class; deletion keeps it and only removes your name.",
    "flaskFlashcardDB.class_orgs": "Belongs to the school; deletion keeps it and only removes your name.",
    "flaskFlashcardDB.class_materials": "Belongs to the class; deletion keeps it and only removes your name.",
    "flaskFlashcardDB.class_packs": "Belongs to the class; deletion keeps it and only removes your name.",
    "flaskFlashcardDB.class_library_books": "Belongs to the class; deletion keeps it and only removes your name.",
    "flaskFlashcardDB.class_invites": "Belongs to the class; deletion keeps it and only removes your name.",
    "flaskFlashcardDB.class_org_invites": "Belongs to the school; deletion keeps it and only removes your name.",
    "flaskFlashcardDB.classroom_events": "Product analytics about classes; deletion only removes your name.",
    "express-llm.usage_logs": "A log of when you used each AI feature (times and counts, no prompts or replies), "
                              "kept by the AI service rather than this database.",
}

# Collections the file exports, but not whole: what stays out, and why.
PARTIAL = {
    "flaskFlashcardDB.class_recordings": "Not the audio itself (up to 3 MB a clip). This edition has no "
                                         "Classroom, so the clip is not served; deleting the account erases it.",
    "forum_db.uploads": "Not the image itself: each row's url opens it, until the image or the account is deleted.",
    "library.manga_page_ocr": "Counted only (mangaPageOcrCount): the page text is the manga's own words, read off "
                              "your volumes. What you read and the words you mined are in mangaLibrary.",
    "forum_db.notifications": "Only your own feed. Alerts your reactions and mentions raised for other members "
                              "are in their feeds.",
    "forum_db.reports": "Only reports you filed. Reports about your posts, and ones you resolved as a moderator, "
                        "are other members' moderation records.",
    "flaskFlashcardDB.class_nudges": "Only nudges sent to you. Ones you sent as staff stay with the school's records.",
    "flaskFlashcardDB.class_term_reports": "Only reports about you. Ones you wrote as staff stay with the school's "
                                           "records.",
}

# Why a sign-in without a verified email gets no waitlist rows: they are keyed
# by address alone. Listed under exportCoverage.skipped, never as included.
UNVERIFIED_EMAIL_SKIP = ("Not looked up: waitlist sign-ups are matched by email address alone, and the address on "
                         "this sign-in is not verified, so they could be someone else's. Verify your email and "
                         "download again to include them.")

# Exact field names that are credentials wherever they appear.
_CREDENTIAL_FIELDS = {
    "password", "passwordHash", "password_hash", "access_token", "accessToken",
    "refresh_token", "refreshToken", "id_token", "idToken", "client_secret",
    "clientSecret", "api_key", "apiKey", "p256dh",
}


def _match(field, sub):
    if isinstance(field, tuple):
        return {"$or": [{f: sub} for f in field]}
    return {field: sub}


def _redact_path(doc, path):
    *parents, leaf = path.split(".")
    for part in parents:
        doc = doc.get(part) if isinstance(doc, dict) else None
    if isinstance(doc, dict) and leaf in doc:
        doc[leaf] = REDACTED


def _capped(cursor, limit):
    """Up to `limit` rows of the cursor, and whether it held more."""
    rows = list(cursor.limit(limit + 1))
    cut = len(rows) > limit
    del rows[limit:]
    return rows, cut


def _rows(coll, query, spec):
    """Up to ROW_LIMIT documents with the spec applied: (rows, truncated)."""
    cursor = coll.find(query, spec.get("fields"))
    if spec.get("sort"):
        cursor = cursor.sort(*spec["sort"])
    rows, truncated = _capped(cursor, ROW_LIMIT)
    for row in rows:
        for path in spec.get("redact", ()):
            _redact_path(row, path)
        if spec.get("link"):
            row.update(spec["link"](row))
    return rows, truncated


def _is_identity_key(key):
    return key in ("sub", "uid", "by", "redeemers") or key.endswith(
        ("Sub", "_sub", "By", "UserId", "userId", "user_id"))


def _clean(value, sub, identity=False):
    """Make the export JSON-safe and strip what is not the user's, in place.

    Credentials are redacted by name. A field that names a person (userId,
    actorSub, redeemedBy, ...) keeps the user's own sub but loses anyone
    else's - the thread someone else replied to last, the member who reacted,
    the staff member who sent a nudge. Bytes never reach the JSON.
    """
    if isinstance(value, dict):
        for key in list(value):
            if key in _CREDENTIAL_FIELDS:
                value[key] = REDACTED
            else:
                value[key] = _clean(value[key], sub, isinstance(key, str) and _is_identity_key(key))
        return value
    if isinstance(value, (list, tuple, set)):
        return [_clean(v, sub, identity) for v in value]
    if isinstance(value, str):
        return REDACTED if identity and "|" in value and value != sub else value
    if value is None or isinstance(value, (bool, int, float)):
        return value
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, bytes):
        return f"[{len(value)} bytes not included]"
    return str(value)


class DataExport:
    def __init__(self):
        self.client = MongoClient("mongodb://localhost:27017/")

        # login_db
        self.login_db = self.client["login_db"]

        # flashcard DB
        self.flashcard_db = self.client["flaskFlashcardDB"]

        # sentence mining DB
        self.sentence_mining_db = self.client["sentenceMining"]

        # library DB (texts, videos, playlists, video_progress, subtitle_downloads)
        self.library_db = self.client["library"]

        # mecab vocabulary mining
        self.mecab_db = self.client["mecabWords"]

    def _collections_export(self, sub, payload):
        """Every collection account deletion erases that the sections in
        export_user_data do not cover. Returns (collections, truncated,
        unavailable, skipped); one unreadable collection never costs the whole
        file."""
        out, truncated, unavailable, skipped = {}, {}, [], {}

        def take(path, coll, query):
            if path in LEGACY_KEYS or path in EXCLUDED:
                return
            spec = COLLECTION_SPECS.get(path)
            if spec is None:
                logger.warning(f"[EXPORT] {path} has no line in COLLECTION_SPECS; exported as is")
                spec = {}
            if "match" in spec:
                query = _match(spec["match"], sub)
            try:
                rows, cut = _rows(coll, query, spec)
            except Exception as e:
                logger.warning(f"[EXPORT] {path} could not be read: {e}")
                unavailable.append(path)
                return
            out[path] = rows
            if cut:
                truncated[path] = ROW_LIMIT

        for db_name, name, field, _label in USER_COLLECTIONS:
            take(f"{db_name}.{name}", self.client[db_name][name], _match(field, sub))
        for db_name, name, field in [*PSEUDONYMIZED_COLLECTIONS, *EXTRA_SOURCES]:
            take(f"{db_name}.{name}", self.client[db_name][name], _match(field, sub))

        # Classroom rows keyed by the user's memberships and school records.
        try:
            member_ids = [m["_id"] for m in self.flashcard_db["class_members"].find({"userId": sub}, {"_id": 1})]
            record_ids = [r["_id"] for r in self.flashcard_db["class_org_students"].find({"userId": sub}, {"_id": 1})]
        except Exception as e:
            logger.warning(f"[EXPORT] class membership lookup failed: {e}")
            unavailable.extend(f"flaskFlashcardDB.{n}" for n in MEMBER_KEYED + ("class_term_reports", "class_sessions"))
        else:
            for name in MEMBER_KEYED:
                take(f"flaskFlashcardDB.{name}", self.flashcard_db[name], {"memberId": {"$in": member_ids}})
            take("flaskFlashcardDB.class_term_reports", self.flashcard_db["class_term_reports"],
                 {"studentId": {"$in": record_ids}})
            # Private lessons store the membership id as a string.
            take("flaskFlashcardDB.class_sessions", self.flashcard_db["class_sessions"],
                 {"memberId": {"$in": [str(m) for m in member_ids]}})

        # Season archives: only the user's own rows (rank, value), never the
        # rest of the board.
        try:
            ranks = []
            for season in self.login_db["leaderboard_seasons"].find({}, {"label": 1, "boards": 1, "champion": 1}):
                for board, rows in (season.get("boards") or {}).items():
                    for i, row in enumerate(rows if isinstance(rows, list) else []):
                        if isinstance(row, dict) and row.get("uid") == sub:
                            ranks.append({"season": season["_id"], "label": season.get("label"),
                                          "board": board, "rank": i + 1, "value": row.get("value")})
                if (season.get("champion") or {}).get("uid") == sub:
                    ranks.append({"season": season["_id"], "label": season.get("label"), "champion": True})
            out["login_db.leaderboard_seasons"] = ranks
        except Exception as e:
            logger.warning(f"[EXPORT] season archive read failed: {e}")
            unavailable.append("login_db.leaderboard_seasons")

        # Waitlist rows are keyed by address (lower-cased, as deletion does).
        # Deletion erases them by the address whether or not it is verified,
        # so an unverified one is reported as skipped, not as an empty list.
        email = (payload.get("email") or "").strip().lower()
        if email and payload.get("email_verified") in (True, "true"):
            take("email_db.emails", self.client["email_db"]["emails"], {"email": email})
        elif email:
            skipped["email_db.emails"] = UNVERIFIED_EMAIL_SKIP
        else:
            out["email_db.emails"] = []

        return out, truncated, unavailable, skipped

    def register_routes(self, app):

        export_decorators = [
            app.route("/f-api/v1/export-user-data", methods=["GET"]),
            token_required,
        ]

        def export_user_data():
            """
            Export all user data as a single JSON object.
            Rate limited to 3 requests per hour (server-enforced).
            
            Returns a comprehensive JSON with all user-specific data from every
            MongoDB collection, enabling full data backup / portability.
            """
            payload = g.get("user", {})
            user_id = payload.get("sub")
            # A non-string sub would turn every {field: sub} filter below into
            # an operator expression - and this endpoint reads everything.
            if not user_id or not isinstance(user_id, str):
                return jsonify({"error": "Invalid token payload"}), 400

            logger.info(f"Data export requested for user: {user_id}")

            try:
                export_data = {
                    "exportDate": datetime.utcnow().isoformat(),
                    "userId": user_id,
                    "platform": "Hanabira",
                    "version": "1.0",
                }
                # Cuts and read failures in the sections below; exportCoverage
                # lists them next to the ones under "collections".
                legacy_cut, legacy_unavailable = {}, []

                # ─── 1. Login History ───────────────────────────────────
                logins = list(self.login_db["logins"].find(
                    {"userId": user_id},
                    {"_id": 0}
                ).sort("date", 1))
                export_data["loginHistory"] = _serialize_doc(logins)

                # ─── 2. Streak Repairs ──────────────────────────────────
                repairs = list(self.login_db["streak_repairs"].find(
                    {"userId": user_id},
                    {"_id": 0}
                ))
                export_data["streakRepairs"] = _serialize_doc(repairs)

                # ─── 3. Streak Freezes ──────────────────────────────────
                freezes = list(self.login_db["streak_freezes"].find(
                    {"userId": user_id},
                    {"_id": 0}
                ))
                export_data["streakFreezes"] = _serialize_doc(freezes)

                # ─── 4. Vacation Periods ────────────────────────────────
                vacations = list(self.login_db["vacation_periods"].find(
                    {"userId": user_id}
                ))
                export_data["vacationPeriods"] = _serialize_doc(vacations)

                # ─── 5. User Profile (streak goal, freezes, etc.) ──────
                user_profile = self.login_db["users"].find_one(
                    {"userId": user_id}
                )
                export_data["userProfile"] = _serialize_doc(user_profile)

                # ─── 6. Saved Vocabulary (from login_db) ───────────────
                saved_vocab = list(self.login_db["vocabulary"].find(
                    {"userId": user_id}
                ))
                export_data["savedVocabulary"] = _serialize_doc(saved_vocab)

                # ─── 7. Vocabulary Activity ─────────────────────────────
                vocab_activity = list(self.login_db["vocabulary_activity"].find(
                    {"userId": user_id},
                    {"_id": 0}
                ).sort("date", -1))
                export_data["vocabularyActivity"] = _serialize_doc(vocab_activity)

                # ─── 8. Flashcards (kanji, words, grammars) ────────────
                flashcard_data = {}
                for collection_name in ["kanji", "words", "grammars"]:
                    try:
                        collection = self.flashcard_db[collection_name]
                        cards = list(collection.find({"userId": user_id}))
                        flashcard_data[collection_name] = _serialize_doc(cards)
                    except Exception as e:
                        logger.warning(f"Error exporting flashcard collection '{collection_name}': {e}")
                        flashcard_data[collection_name] = []
                        legacy_unavailable.append(f"flaskFlashcardDB.{collection_name}")
                export_data["flashcards"] = flashcard_data

                # ─── 9. Sentence Mining ─────────────────────────────────
                # Chinese word statuses (legacy data from older releases)
                chinese_statuses = list(self.client["chineseWords"]["chinese_vocab_status"].find(
                    {"userId": user_id}, {"_id": 0}
                ))
                export_data["chineseWordStatuses"] = _serialize_doc(chinese_statuses)

                mined_sentences = list(self.sentence_mining_db["vocabulary"].find(
                    {"userId": user_id}
                ))
                export_data["sentenceMining"] = _serialize_doc(mined_sentences)

                # ─── 10. Library Texts ──────────────────────────────────
                texts = list(self.library_db["texts"].find(
                    {"userId": user_id}
                ))
                export_data["libraryTexts"] = _serialize_doc(texts)

                # ─── 11. Custom Videos ──────────────────────────────────
                videos = list(self.library_db["videos"].find(
                    {"userId": user_id}
                ))
                export_data["customVideos"] = _serialize_doc(videos)

                # ─── 12. Playlists ──────────────────────────────────────
                playlists = list(self.library_db["playlists"].find(
                    {"userId": user_id}
                ))
                export_data["playlists"] = _serialize_doc(playlists)

                # ─── 13. Video Progress ─────────────────────────────────
                progress = list(self.library_db["video_progress"].find(
                    {"userId": user_id}
                ))
                export_data["videoProgress"] = _serialize_doc(progress)

                # ─── 13b. Poem Cards (legacy data from older releases) ────
                export_data["poemCards"] = _serialize_doc(self.library_db["poem_cards"].find_one(
                    {"userId": user_id}, {"_id": 0}
                ))

                # ─── 13b2. Interview Dojo (ratings, mocks, synced script) ─
                export_data["interviewProgress"] = _serialize_doc(self.library_db["interview_progress"].find_one(
                    {"userId": user_id}, {"_id": 0, "userId": 0, "rev": 0}
                ))

                # ─── 13b2b. Interview Dojo coding round (code drafts, submissions)
                export_data["interviewCoding"] = _serialize_doc(self.library_db["interview_coding"].find_one(
                    {"userId": user_id}, {"_id": 0, "userId": 0, "rev": 0}
                ))

                # ─── 13b2c. Interview video library (watched, saved, notes) ─
                export_data["interviewVideos"] = _serialize_doc(self.library_db["interview_videos"].find_one(
                    {"userId": user_id}, {"_id": 0, "userId": 0, "rev": 0}
                ))

                # ─── 13b3. Manga shelf synced across devices ──────────
                # Volume records (titles, positions, reading totals, word
                # lists, mined words). The synced page OCR is text extracted
                # from the reader's own manga - counted here, not dumped.
                export_data["mangaLibrary"] = _serialize_doc(list(self.library_db["manga_library"].find(
                    {"userId": user_id}, {"_id": 0, "userId": 0}
                )))
                export_data["mangaPageOcrCount"] = self.library_db["manga_page_ocr"].count_documents(
                    {"userId": user_id}
                )

                # ─── 13c. Class award cards (given by a teacher) ───────
                export_data["classAwards"] = _serialize_doc(list(self.flashcard_db["class_awards"].find(
                    {"userId": user_id}, {"_id": 0, "award": 1, "classId": 1, "createdAt": 1}
                )))

                # ─── 13d. What the user wrote in classes ───────────────
                # Private messages, announcements (as a teacher) and class
                # forum posts and replies (docs/CLASSROOM_MESSAGING_FORUM.md).
                # A post the author or the teacher removed keeps its body until
                # account deletion blanks it, so it travels too, with
                # deletedAt/deletedBy saying so. A cut keeps the newest posts
                # (read newest first), listed oldest first as before.
                class_posts, cut = _capped(self.flashcard_db["class_posts"].find(
                    {"authorSub": user_id},
                    {"_id": 0, "classId": 1, "kind": 1, "body": 1, "createdAt": 1, "editedAt": 1,
                     "deletedAt": 1, "deletedBy": 1}
                ).sort("createdAt", -1), CLASS_POST_LIMIT)
                class_posts.reverse()
                if cut:
                    legacy_cut["flaskFlashcardDB.class_posts"] = CLASS_POST_LIMIT
                export_data["classPosts"] = _serialize_doc(class_posts)

                # ─── 14. Subtitle Downloads ─────────────────────────────
                # Cached hits are logged too and rows live 90 days, so an
                # active learner passes a few hundred within weeks. Rows the
                # learner cleared from the YouTube history are still held (the
                # quota counts them), so they travel, marked hiddenFromHistory.
                subtitle_downloads, cut = _capped(self.library_db["subtitle_downloads"].find(
                    {"userId": user_id},
                    {
                        "_id": 0,
                        "videoId": 1,
                        "videoUrl": 1,
                        "cached": 1,
                        "languages": 1,
                        "timestamp": 1,
                        "title": 1,
                        "channel": 1,
                        "hiddenFromHistory": 1,
                    }
                ).sort("timestamp", -1), ROW_LIMIT)
                if cut:
                    legacy_cut["library.subtitle_downloads"] = ROW_LIMIT
                export_data["subtitleDownloads"] = _serialize_doc(subtitle_downloads)

                # ─── 15. Word knowledge statuses (mecab words) ──────────
                # known/seen/unknown declarations from the parser, bulk
                # head-start imports and Anki imports - NOT mined vocabulary,
                # which is exported above as `sentenceMining`.
                word_statuses = list(self.mecab_db["mecab_words"].find(
                    {"userId": user_id}
                ))
                export_data["wordKnowledgeStatuses"] = _serialize_doc(word_statuses)

                # ─── 16. Card billing (Stripe subscriptions + purchases) ─
                # What we hold about the person's payments. Card details
                # never reach us - Stripe keeps those.
                export_data["billing"] = {
                    "subscriptions": _serialize_doc(list(self.flashcard_db["stripe_subscriptions"].find(
                        {"user_sub": user_id},
                        {"_id": 0, "plan": 1, "status": 1, "unit_amount": 1, "currency": 1,
                         "interval": 1, "created_at": 1, "current_period_end": 1,
                         "cancel_at_period_end": 1, "ended_at": 1, "trial_end": 1},
                    ))),
                    "purchases": _serialize_doc(list(self.flashcard_db["stripe_payments"].find(
                        {"user_sub": user_id},
                        {"_id": 0, "plan": 1, "kind": 1, "amount_total": 1, "currency": 1,
                         "credits": 1, "status": 1, "created_at": 1},
                    ))),
                }

                # ─── 17. Everything else account deletion would erase ──
                collections, truncated, unavailable, skipped = self._collections_export(user_id, payload)
                export_data["collections"] = collections
                export_data["exportCoverage"] = {
                    "included": {**{path: key for path, key in LEGACY_KEYS.items() if path not in legacy_unavailable},
                                 **{path: "collections" for path in collections}},
                    "excluded": dict(EXCLUDED),
                    "partial": dict(PARTIAL),
                    "truncated": {**legacy_cut, **truncated},
                    "unavailable": legacy_unavailable + unavailable,
                    "skipped": skipped,
                }

                # ─── Summary stats ──────────────────────────────────────
                export_data["summary"] = {
                    "totalLogins": len(logins),
                    "totalStreakRepairs": len(repairs),
                    "totalStreakFreezes": len(freezes),
                    "totalVacationPeriods": len(vacations),
                    "totalSavedVocabulary": len(saved_vocab),
                    "totalVocabularyActivityDays": len(vocab_activity),
                    "totalFlashcardKanji": len(flashcard_data.get("kanji", [])),
                    "totalFlashcardWords": len(flashcard_data.get("words", [])),
                    "totalFlashcardGrammars": len(flashcard_data.get("grammars", [])),
                    "totalSentenceMining": len(mined_sentences),
                    "totalLibraryTexts": len(texts),
                    "totalCustomVideos": len(videos),
                    "totalPlaylists": len(playlists),
                    "totalVideoProgress": len(progress),
                    "totalSubtitleDownloads": len(subtitle_downloads),
                    "totalWordKnowledgeStatuses": len(word_statuses),
                    "totalCollectionRecords": sum(len(rows) for rows in collections.values()),
                }

                logger.info(
                    f"Data export completed for user {user_id}: "
                    f"{export_data['summary']}"
                )

                return jsonify(_clean(export_data, user_id)), 200

            except Exception as e:
                logger.error(f"Error exporting data for user {user_id}: {e}", exc_info=True)
                return jsonify({"error": "Failed to export user data"}), 500

        # Apply decorators in reverse order (innermost first)
        for decorator in reversed(export_decorators):
            export_user_data = decorator(export_user_data)
