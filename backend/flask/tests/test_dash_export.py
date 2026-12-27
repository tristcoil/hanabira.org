"""'Download My Data' (modules/data_export.py) measured against account deletion.

Run: .venv/bin/python -m pytest tests/test_dash_export.py -q  (from backend/flask)

The export is the GDPR access/portability copy, and the delete dialog offers
it as the safety net ("Download my data first"). So it has to hold what
deletion would destroy, and nothing that is not the user's. Pinned here:

- every collection account deletion erases or pseudonymizes is exported or
  excluded with a reason - checked against deletion's lists AND against the
  collections a real deletion run opens;
- secrets (push keys, feed tokens, gift codes, Stripe ids) and other people's
  identities inside the user's own rows never reach the file;
- another user's documents never leak in;
- the original top-level keys stay, so older readers of the file keep working;
- a cut or a failed read in any section, original or new, shows in
  exportCoverage, and so does what an exported collection leaves out.
"""
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import mongomock
import pytest
from bson import Binary, ObjectId
from flask import Flask
from pymongo.errors import ServerSelectionTimeoutError

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.account_deletion as ad  # noqa: E402
import modules.data_export as de  # noqa: E402

USER = "user|learner-1"
OTHER = "user|learner-2"
ADMIN = "user|admin-1"
EMAIL = "learner@example.com"
OTHER_EMAIL = "other@example.com"

# Every (db, collection, user key) that deletion filters by the user's sub:
# its lists, the steps outside them, and the class posts it anonymises.
SUB_KEYED = (
    [(d, c, f) for d, c, f, _label in ad.USER_COLLECTIONS]
    + [tuple(entry) for entry in ad.PSEUDONYMIZED_COLLECTIONS]
    + [(d, c, f[0] if isinstance(f, tuple) else f) for d, c, f in de.EXTRA_SOURCES]
    + [("flaskFlashcardDB", "class_posts", "authorSub")]
)

# The keys the file had before it followed the deletion manifest.
LEGACY_TOP_LEVEL = [
    "exportDate", "userId", "platform", "version", "loginHistory", "streakRepairs",
    "streakFreezes", "vacationPeriods", "userProfile", "savedVocabulary", "vocabularyActivity",
    "flashcards", "chineseWordStatuses", "sentenceMining", "libraryTexts", "customVideos",
    "playlists", "videoProgress", "poemCards", "interviewProgress", "mangaLibrary",
    "mangaPageOcrCount", "classAwards", "classPosts", "subtitleDownloads",
    "wordKnowledgeStatuses", "billing", "summary",
]


def undecided(paths):
    """Paths with neither an export line nor a written exclusion."""
    decided = set(de.LEGACY_KEYS) | set(de.COLLECTION_SPECS) | set(de.EXCLUDED)
    return sorted(set(paths) - decided)


@pytest.fixture
def db(monkeypatch):
    mock = mongomock.MongoClient()
    monkeypatch.setattr(de, "MongoClient", lambda *args, **kwargs: mock)
    return mock


@pytest.fixture
def export(db, monkeypatch):
    """export(sub=..., verified=...) -> the response; export.exporter is the
    DataExport instance behind the route."""
    identities = {}
    monkeypatch.setattr(auth, "resolve_user", lambda token: identities[token])
    app = Flask(__name__)
    exporter = de.DataExport()
    exporter.register_routes(app)
    app.testing = True

    def _get(sub=USER, email=EMAIL, verified=True):
        token = f"token::{len(identities)}"
        identities[token] = {"sub": sub, "email": email, "email_verified": verified}
        return app.test_client().get(
            "/f-api/v1/export-user-data", headers={"Authorization": f"Bearer {token}"})
    _get.exporter = exporter
    return _get


def seed(db, sub, tag, email):
    """One probe row per collection deletion touches, plus the rows that hang
    off the user's memberships, and school records."""
    for d, c, f in SUB_KEYED:
        db[d][c].insert_one({f: sub, "probe": f"{tag}:{d}.{c}"})
    fdb = db["flaskFlashcardDB"]
    member = fdb["class_members"].find_one({"userId": sub})["_id"]
    for name in de.MEMBER_KEYED:
        fdb[name].insert_one({"memberId": member, "probe": f"{tag}:flaskFlashcardDB.{name}"})
    record = fdb["class_org_students"].find_one({"userId": sub})["_id"]
    fdb["class_term_reports"].insert_one({"studentId": record, "probe": f"{tag}:flaskFlashcardDB.class_term_reports"})
    fdb["class_sessions"].insert_one({"memberId": str(member), "probe": f"{tag}:flaskFlashcardDB.class_sessions"})
    db["email_db"]["emails"].insert_one({"email": email, "probe": f"{tag}:email_db.emails"})


def seed_season(db):
    db["login_db"]["leaderboard_seasons"].insert_one({
        "_id": "2026-09", "label": "September 2026",
        "boards": {"xp": [{"uid": OTHER, "value": 900}, {"uid": USER, "value": 500}]},
        "champion": {"uid": OTHER},
    })


# ---------------------------------------------------------------------------
# (1) Coverage: nothing deletion erases is missing without a reason
# ---------------------------------------------------------------------------


class TestCoverage:
    def test_every_collection_on_the_deletion_lists_is_exported_or_excluded(self):
        paths = (
            [f"{d}.{c}" for d, c, _f, _label in ad.USER_COLLECTIONS]
            + [f"{d}.{c}" for d, c, _f in ad.PSEUDONYMIZED_COLLECTIONS]
            + ["forum_db.posts", "forum_db.threads"]
        )
        assert undecided(paths) == [], (
            "account deletion erases these, so the export must carry them: add a "
            "line to COLLECTION_SPECS in modules/data_export.py, or an entry with "
            "the reason in EXCLUDED")

    def test_the_check_bites_on_a_collection_nobody_decided_about(self):
        assert undecided(["login_db.brand_new_things", "login_db.logins"]) == ["login_db.brand_new_things"]

    def test_exclusions_say_why_and_never_overlap_an_export(self):
        for path, reason in de.EXCLUDED.items():
            assert reason.strip(), path
            assert path not in de.COLLECTION_SPECS and path not in de.LEGACY_KEYS, path
        assert not set(de.COLLECTION_SPECS) & set(de.LEGACY_KEYS)

    def test_what_an_exported_collection_leaves_out_is_written_down(self):
        exported = set(de.LEGACY_KEYS) | set(de.COLLECTION_SPECS)
        for path, reason in de.PARTIAL.items():
            assert reason.strip() and path in exported and path not in de.EXCLUDED, path
        # What "download first, then delete" would otherwise lose unannounced.
        assert {"flaskFlashcardDB.class_recordings", "forum_db.uploads", "library.manga_page_ocr"} <= set(de.PARTIAL)

    def test_every_collection_a_real_deletion_run_opens_is_exported_or_excluded(self, db, monkeypatch):
        """Deletion also erases outside its lists (forum scrub, money records,
        class posts, season archives). Run it and look at what it opened."""
        opened = set()

        class Recording:
            def __init__(self, database):
                self._database = database

            def __getitem__(self, name):
                opened.add(f"{self._database.name}.{name}")
                return self._database[name]

        monkeypatch.setattr(ad, "client", db)
        monkeypatch.setattr(ad, "_db", lambda name: Recording(db[name]))
        monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": USER, "email": EMAIL, "email_verified": True})
        monkeypatch.setattr(ad, "_purge_llm_usage", lambda sub, email, report: None)

        seed(db, USER, "mine", EMAIL)
        seed_season(db)
        # Rows that steer deletion into its conditional branches.
        db["flaskFlashcardDB"]["classes"].insert_one({"ownerSub": USER, "archivedAt": None})
        db["forum_db"]["posts"].update_one({"userId": USER}, {"$set": {"threadId": ObjectId()}})
        db["flaskFlashcardDB"]["lifetime_email_grants"].insert_one({"_id": EMAIL, "claimedBy": USER})

        app = Flask(__name__)
        ad.register_routes(app)
        res = app.test_client().post(
            "/f-api/v1/account/delete", json={"confirm": ad.CONFIRMATION_PHRASE},
            headers={"Authorization": "Bearer t"})
        assert res.status_code == 200, res.get_json()
        assert res.get_json()["partialFailures"] == []

        # The run really went through the lists and the data-gated branches.
        assert {f"{d}.{c}" for d, c, _f, _label in ad.USER_COLLECTIONS} <= opened
        assert {"flaskFlashcardDB.class_writings", "flaskFlashcardDB.class_term_reports",
                "flaskFlashcardDB.classes",
                "login_db.leaderboard_seasons", "forum_db.uploads"} <= opened
        assert undecided(opened) == []

    def test_a_new_deletion_collection_is_exported_even_before_it_gets_a_line(self, db, export, monkeypatch):
        monkeypatch.setattr(de, "USER_COLLECTIONS", de.USER_COLLECTIONS + [("login_db", "brand_new_things", "userId", "x")])
        db["login_db"]["brand_new_things"].insert_one({"userId": USER, "note": "mine"})
        db["login_db"]["brand_new_things"].insert_one({"userId": OTHER, "note": "theirs"})
        body = export().get_json()
        assert [r["note"] for r in body["collections"]["login_db.brand_new_things"]] == ["mine"]
        assert body["exportCoverage"]["included"]["login_db.brand_new_things"] == "collections"


# ---------------------------------------------------------------------------
# (2) Redaction: secrets and other people stay out
# ---------------------------------------------------------------------------


class TestRedaction:
    def test_secrets_and_other_peoples_identities_never_reach_the_file(self, db, export):
        fdb, ldb = db["flaskFlashcardDB"], db["login_db"]
        cls = ObjectId()
        ldb["users"].insert_one({"userId": USER, "avatar": "icon:sakura", "access_token": "SECRET-ACCESS",
                                 "password": "SECRET-PASSWORD"})
        db["notifications_db"]["push_subscriptions"].insert_one({
            "userId": USER, "endpoint": "https://push.example/SECRET-ENDPOINT",
            "keys": {"p256dh": "SECRET-P256", "auth": "SECRET-AUTH"}})
        fdb["class_calendar_feeds"].insert_one({"userId": USER, "token": "SECRET-FEED"})
        ldb["leaderboard_rewards"].insert_many([
            {"userId": USER, "kind": "gift_codes", "payload": {"count": 1, "codes": ["SECRET-GIFT"]}},
            {"userId": USER, "kind": "book_voucher", "payload": {"voucherCode": "SECRET-VOUCHER"}},
        ])
        ldb["leaderboard_gift_codes"].insert_many([
            {"_id": "HANA-SECRET-MINE", "ownerUserId": USER, "redeemedBy": OTHER, "seasonId": "2026-09"},
            {"_id": "HANA-SECRET-THEIRS", "ownerUserId": OTHER, "redeemedBy": USER, "seasonId": "2026-08"},
        ])
        # A multi-use code: the last redeemer (and their IP) is someone else.
        fdb["promo_codes"].insert_one({
            "_id": "SECRET-PROMO", "kind": "lifetime", "credits": 20000, "redeemedBy": OTHER,
            "redeemers": [USER, OTHER], "redeemedIp": "203.0.113.7", "createdBy": ADMIN,
            "reservedForEmail": OTHER_EMAIL, "batch": "SECRET-BATCH"})
        fdb["stripe_customers"].insert_one({"user_sub": USER, "customer_id": "cus_SECRET", "email": EMAIL})
        fdb["ocr_jobs"].insert_one({"user_sub": USER, "job_id": "SECRET-JOB", "total": 3})
        fdb["lifetime_ledger"].insert_one({"user_sub": USER, "delta": -1, "reason": "debit:translate",
                                           "code": "SECRET-LEDGER", "idempotency_key": "SECRET-IDEM"})
        fdb["user_lifetime"].insert_one({"user_sub": USER, "credits_remaining": 5, "source_codes": ["SECRET-SOURCE"]})
        fdb["lifetime_email_grants"].insert_one({"_id": EMAIL, "claimedBy": USER, "credits": 10,
                                                 "note": "SECRET-NOTE", "createdBy": ADMIN})
        fdb["lifetime_link_requests"].insert_one({"user_sub": USER, "status": "approved", "matchesPendingGrant": True,
                                                  "orderRefMismatch": True, "decidedBy": ADMIN})
        db["library"]["whisper_usage"].insert_one({"userId": USER, "videoId": "v1", "jobId": "SECRET-WHISPER"})
        db["library"]["subtitle_segmentation_usage"].insert_one({"userId": USER, "videoId": "v1", "jobId": "SECRET-SEGMENT"})
        db["library"]["subtitle_translation_usage"].insert_one({"userId": USER, "videoId": "v1", "jobId": "SECRET-TRANSLATE"})
        upload = db["forum_db"]["uploads"].insert_one(
            {"_id": "ab" * 16, "userId": USER, "kind": "image", "ext": "png"}).inserted_id
        db["forum_db"]["notifications"].insert_one({"userId": USER, "type": "reaction", "actorSub": OTHER, "emoji": "+1"})
        db["forum_db"]["reports"].insert_one({"reporterSub": USER, "authorSub": OTHER, "resolvedBy": ADMIN, "reason": "spam"})
        db["forum_db"]["threads"].insert_one({"userId": USER, "title": "My question", "lastReplyUserId": OTHER})
        fdb["class_nudges"].insert_one({"userId": USER, "bySub": OTHER, "reasons": ["quiet"]})
        rec = fdb["class_recordings"].insert_one({
            "userId": USER, "classId": cls, "audio": Binary(b"SECRET-AUDIO"), "size": 12,
            "transcript": "こんにちは", "audioDeletedAt": None}).inserted_id

        res = export()
        assert res.status_code == 200, res.get_json()
        text = res.get_data(as_text=True)
        for leaked in ("SECRET", OTHER, ADMIN, OTHER_EMAIL, "203.0.113.7"):
            assert leaked not in text, leaked

        body = res.get_json()
        col = body["collections"]
        assert body["userProfile"]["access_token"] == de.REDACTED
        assert body["userProfile"]["avatar"] == "icon:sakura"
        push = col["notifications_db.push_subscriptions"][0]
        assert push["endpoint"] == push["keys"] == de.REDACTED and push["userId"] == USER
        assert col["flaskFlashcardDB.class_calendar_feeds"][0]["token"] == de.REDACTED
        payloads = sorted(col["login_db.leaderboard_rewards"], key=lambda r: r["kind"])
        assert payloads[0]["payload"] == {"voucherCode": de.REDACTED}
        assert payloads[1]["payload"] == {"count": 1, "codes": de.REDACTED}
        gifts = {g["seasonId"]: g for g in col["login_db.leaderboard_gift_codes"]}
        assert gifts["2026-09"] == {"_id": de.REDACTED, "ownerUserId": USER, "redeemedBy": de.REDACTED, "seasonId": "2026-09"}
        assert gifts["2026-08"]["ownerUserId"] == de.REDACTED and gifts["2026-08"]["redeemedBy"] == USER
        assert col["flaskFlashcardDB.promo_codes"] == [{"_id": de.REDACTED, "kind": "lifetime", "credits": 20000}]
        assert col["flaskFlashcardDB.lifetime_email_grants"] == [{"_id": EMAIL, "credits": 10}]
        assert col["flaskFlashcardDB.stripe_customers"][0]["email"] == EMAIL
        assert col["flaskFlashcardDB.lifetime_ledger"][0]["reason"] == "debit:translate"
        link = col["flaskFlashcardDB.lifetime_link_requests"][0]
        assert link["status"] == "approved"
        assert link["matchesPendingGrant"] == link["orderRefMismatch"] == de.REDACTED
        for name in ("whisper_usage", "subtitle_segmentation_usage", "subtitle_translation_usage"):
            assert col[f"library.{name}"][0]["jobId"] == de.REDACTED, name
        assert col["forum_db.uploads"][0]["url"] == f"/f-api/v1/forum/media/{upload}"
        assert col["forum_db.notifications"][0]["emoji"] == "+1"
        assert col["forum_db.reports"][0]["reason"] == "spam"
        assert col["forum_db.threads"][0]["title"] == "My question"
        assert col["flaskFlashcardDB.class_nudges"][0]["reasons"] == ["quiet"]
        recording = col["flaskFlashcardDB.class_recordings"][0]
        assert "audio" not in recording
        assert recording["size"] == 12 and recording["transcript"] == "こんにちは"
        assert "audioUrl" not in recording

    def test_clean_keeps_the_users_own_identity_and_makes_values_json_safe(self):
        when = datetime(2026, 10, 1, 12, 0, tzinfo=timezone.utc)
        oid = ObjectId()
        doc = {"userId": USER, "createdBy": OTHER, "redeemers": [USER, OTHER], "deletedBy": "self",
               "nested": {"sub": OTHER, "clientSecret": "x", "word": "猫|ねこ"},
               "blob": b"abcd", "at": when, "ref": oid, "tags": ("a", "b")}
        assert de._clean(doc, USER) == {
            "userId": USER, "createdBy": de.REDACTED, "redeemers": [USER, de.REDACTED], "deletedBy": "self",
            "nested": {"sub": de.REDACTED, "clientSecret": de.REDACTED, "word": "猫|ねこ"},
            "blob": "[4 bytes not included]", "at": when.isoformat(), "ref": str(oid), "tags": ["a", "b"],
        }


# ---------------------------------------------------------------------------
# (3) Isolation: another user's documents never leak in
# ---------------------------------------------------------------------------


class TestIsolation:
    def test_every_collection_carries_the_users_rows_and_none_of_anyone_elses(self, db, export):
        seed(db, USER, "mine", EMAIL)
        seed(db, OTHER, "theirs", OTHER_EMAIL)
        seed_season(db)

        res = export()
        assert res.status_code == 200, res.get_json()
        text = res.get_data(as_text=True)
        assert "theirs:" not in text
        assert OTHER not in text and OTHER_EMAIL not in text

        body = res.get_json()
        seeded = {f"{d}.{c}" for d, c, _f in SUB_KEYED}
        seeded |= {f"flaskFlashcardDB.{n}" for n in de.MEMBER_KEYED} | {"flaskFlashcardDB.class_term_reports",
                                                                        "flaskFlashcardDB.class_sessions"}
        seeded |= {"email_db.emails"}
        expected = {p for p in seeded if p not in de.LEGACY_KEYS and p not in de.EXCLUDED}
        assert set(body["collections"]) == expected | {"login_db.leaderboard_seasons"}
        # Every spec line has a source: a line nothing reads would pass the
        # coverage checks while exporting nothing.
        assert set(body["collections"]) == set(de.COLLECTION_SPECS)

        for path, rows in body["collections"].items():
            spec = de.COLLECTION_SPECS[path]
            if path == "login_db.leaderboard_seasons" or 1 in (spec.get("fields") or {}).values():
                continue  # built rows / a named projection: no probe field
            assert [r.get("probe") for r in rows] == [f"mine:{path}"], path

        # The season archive gives the user's own place, not the board.
        assert body["collections"]["login_db.leaderboard_seasons"] == [
            {"season": "2026-09", "label": "September 2026", "board": "xp", "rank": 2, "value": 500}]
        coverage = body["exportCoverage"]
        assert coverage["included"]["login_db.logins"] == "loginHistory"
        assert coverage["included"]["koreanWords.korean_vocab_status"] == "collections"
        assert coverage["excluded"] == de.EXCLUDED
        assert coverage["partial"] == de.PARTIAL
        assert coverage["truncated"] == {} and coverage["unavailable"] == [] and coverage["skipped"] == {}
        assert body["summary"]["totalCollectionRecords"] == sum(len(r) for r in body["collections"].values())

    def test_original_top_level_keys_stay_for_older_readers(self, db, export):
        seed(db, USER, "mine", EMAIL)
        body = export().get_json()
        assert [k for k in LEGACY_TOP_LEVEL if k not in body] == []
        assert set(body["flashcards"]) == {"kanji", "words", "grammars"}
        assert set(body["billing"]) == {"subscriptions", "purchases"}
        assert body["version"] == "1.0" and body["userId"] == USER
        # Nothing the original sections export is repeated under "collections".
        assert not set(body["collections"]) & set(de.LEGACY_KEYS)

    def test_the_waitlist_row_needs_a_verified_address(self, db, export):
        db["email_db"]["emails"].insert_one({"email": EMAIL, "sources": ["newsletter"]})
        body = export(verified=True).get_json()
        assert body["collections"]["email_db.emails"][0]["sources"] == ["newsletter"]
        assert body["exportCoverage"]["skipped"] == {}
        # Matched trimmed and lower-cased, as deletion matches it.
        assert export(email=f" {EMAIL.upper()} ").get_json()["collections"]["email_db.emails"][0]["sources"] == ["newsletter"]

    def test_an_unverified_address_is_reported_as_skipped_not_as_empty(self, db, export):
        """Deletion erases waitlist rows by the sign-in's address, verified or
        not. The export may not look them up for an unverified one, so it
        says so, instead of listing an empty email_db.emails as included."""
        db["email_db"]["emails"].insert_one({"email": EMAIL, "sources": ["newsletter"]})
        body = export(verified=False).get_json()
        coverage = body["exportCoverage"]
        assert "email_db.emails" not in body["collections"]
        assert "email_db.emails" not in coverage["included"]
        assert coverage["skipped"] == {"email_db.emails": de.UNVERIFIED_EMAIL_SKIP}
        assert "not verified" in coverage["skipped"]["email_db.emails"]
        assert "newsletter" not in json.dumps(body)

    def test_no_address_at_all_has_nothing_to_skip(self, db, export):
        """Without an address, deletion erases no waitlist row either."""
        db["email_db"]["emails"].insert_one({"email": EMAIL, "sources": ["newsletter"]})
        body = export(email=None).get_json()
        assert body["collections"]["email_db.emails"] == []
        assert body["exportCoverage"]["included"]["email_db.emails"] == "collections"
        assert body["exportCoverage"]["skipped"] == {}

    def test_an_operator_shaped_identity_is_refused(self, db, export):
        db["login_db"]["achievements"].insert_one({"userId": OTHER, "unlocked": ["first"]})
        res = export(sub={"$ne": None})
        assert res.status_code == 400
        assert OTHER not in res.get_data(as_text=True)


# ---------------------------------------------------------------------------
# Caps and failures
# ---------------------------------------------------------------------------


class TestLimits:
    def test_a_huge_collection_is_capped_newest_first_and_says_so(self, db, export, monkeypatch):
        monkeypatch.setattr(de, "ROW_LIMIT", 3)
        start = datetime(2026, 10, 1, tzinfo=timezone.utc)
        for i in range(5):
            db["login_db"]["flow_events"].insert_one({"userId": USER, "n": i, "at": start + timedelta(minutes=i)})
        body = export().get_json()
        assert [r["n"] for r in body["collections"]["login_db.flow_events"]] == [4, 3, 2]
        assert body["exportCoverage"]["truncated"] == {"login_db.flow_events": 3}

    def test_the_whole_file_is_plain_json(self, db, export):
        seed(db, USER, "mine", EMAIL)
        db["flaskFlashcardDB"]["class_recordings"].insert_one({"userId": USER, "audio": Binary(b"x" * 64)})
        res = export()
        assert res.status_code == 200
        json.loads(res.get_data(as_text=True))


# ---------------------------------------------------------------------------
# (4) The original sections: their caps, removed posts and failed reads are
# reported like everything under "collections"
# ---------------------------------------------------------------------------


def add_subtitle_downloads(db, n, sub=USER):
    start = datetime(2026, 9, 1)
    db["library"]["subtitle_downloads"].insert_many(
        [{"userId": sub, "videoId": f"v{i}", "timestamp": start + timedelta(minutes=i)} for i in range(n)])


def add_class_posts(db, n, sub=USER):
    start = datetime(2026, 9, 1)
    db["flaskFlashcardDB"]["class_posts"].insert_many(
        [{"authorSub": sub, "kind": "reply", "body": f"post {i}", "createdAt": start + timedelta(minutes=i),
          "deletedAt": None} for i in range(n)])


class TestOriginalSections:
    def test_a_cut_in_the_original_sections_is_listed_like_any_other(self, db, export, monkeypatch):
        """subtitleDownloads and classPosts have caps of their own. Hitting one
        used to leave exportCoverage.truncated empty, so the file a learner
        downloads before deleting said nothing was missing."""
        monkeypatch.setattr(de, "ROW_LIMIT", 3)
        monkeypatch.setattr(de, "CLASS_POST_LIMIT", 2)
        add_subtitle_downloads(db, 4)
        add_class_posts(db, 3)
        body = export().get_json()
        assert [r["videoId"] for r in body["subtitleDownloads"]] == ["v3", "v2", "v1"]
        assert [r["body"] for r in body["classPosts"]] == ["post 1", "post 2"]  # the newest two
        coverage = body["exportCoverage"]
        assert coverage["truncated"] == {"library.subtitle_downloads": 3, "flaskFlashcardDB.class_posts": 2}
        assert coverage["included"]["library.subtitle_downloads"] == "subtitleDownloads"
        assert coverage["included"]["flaskFlashcardDB.class_posts"] == "classPosts"

    def test_a_cap_met_exactly_is_not_a_cut(self, db, export, monkeypatch):
        monkeypatch.setattr(de, "ROW_LIMIT", 3)
        monkeypatch.setattr(de, "CLASS_POST_LIMIT", 2)
        add_subtitle_downloads(db, 3)
        add_class_posts(db, 2)
        body = export().get_json()
        assert (len(body["subtitleDownloads"]), len(body["classPosts"])) == (3, 2)
        assert body["exportCoverage"]["truncated"] == {}

    def test_a_class_post_cut_keeps_the_newest_posts(self, db, export, monkeypatch):
        """The reviewer's probe: past the cap the copy kept the OLDEST posts
        (5,001 gave p0..p4999), so a teacher lost their latest messages. A
        cut keeps the newest, still listed oldest first, and still says so."""
        monkeypatch.setattr(de, "CLASS_POST_LIMIT", 3)
        add_class_posts(db, 5)
        add_class_posts(db, 2, sub=OTHER)
        body = export().get_json()
        assert [r["body"] for r in body["classPosts"]] == ["post 2", "post 3", "post 4"]
        assert body["exportCoverage"]["truncated"] == {"flaskFlashcardDB.class_posts": 3}

    def test_uncut_class_posts_keep_their_order(self, db, export):
        add_class_posts(db, 4)
        assert [r["body"] for r in export().get_json()["classPosts"]] == ["post 0", "post 1", "post 2", "post 3"]

    def test_cleared_subtitle_history_travels_marked_as_cleared(self, db, export):
        """Clear History only hides rows (the quota keeps counting them), and
        the export holds them - now saying which ones the learner cleared."""
        start = datetime(2026, 10, 1, 9)
        db["library"]["subtitle_downloads"].insert_many([
            {"userId": USER, "videoId": "kept", "timestamp": start, "cached": False},
            {"userId": USER, "videoId": "cleared", "timestamp": start + timedelta(minutes=1), "cached": False,
             "hiddenFromHistory": True},
        ])
        rows = {r["videoId"]: r for r in export().get_json()["subtitleDownloads"]}
        assert rows["cleared"]["hiddenFromHistory"] is True
        assert "hiddenFromHistory" not in rows["kept"]

    def test_weeks_of_subtitle_history_travel_whole(self, db, export):
        """The reviewer's probe: 600 downloads (40 days at the daily quota,
        before any cached hits, which are logged too) came out as 500."""
        add_subtitle_downloads(db, 600)
        add_subtitle_downloads(db, 3, sub=OTHER)
        body = export().get_json()
        assert len(body["subtitleDownloads"]) == body["summary"]["totalSubtitleDownloads"] == 600
        assert body["exportCoverage"]["truncated"] == {}

    def test_removed_class_posts_travel_marked_as_removed(self, db, export):
        """Removing a post hides it but keeps its body until account deletion
        blanks it, so the copy carries it, and says it was removed."""
        cls, at = ObjectId(), datetime(2026, 10, 1, 9)
        db["flaskFlashcardDB"]["class_posts"].insert_many([
            {"authorSub": USER, "classId": cls, "kind": "topic", "body": "Shown", "createdAt": at, "deletedAt": None},
            {"authorSub": USER, "classId": cls, "kind": "reply", "body": "Removed by the teacher",
             "createdAt": at + timedelta(hours=1), "deletedAt": at + timedelta(hours=2), "deletedBy": "teacher"},
            {"authorSub": OTHER, "classId": cls, "kind": "reply", "body": "Someone else's",
             "createdAt": at, "deletedAt": None},
        ])
        posts = export().get_json()["classPosts"]
        assert [(p["body"], p["deletedAt"], p.get("deletedBy")) for p in posts] == [
            ("Shown", None, None),
            ("Removed by the teacher", (at + timedelta(hours=2)).isoformat(), "teacher"),
        ]

    def test_an_unreadable_flashcard_deck_is_listed_not_passed_off_as_empty(self, db, export):
        real = export.exporter.flashcard_db

        class Down:
            def find(self, *args, **kwargs):
                raise ServerSelectionTimeoutError("words unreachable")

        class OneDeckDown:
            def __getitem__(self, name):
                return Down() if name == "words" else real[name]

        export.exporter.flashcard_db = OneDeckDown()
        db["flaskFlashcardDB"]["kanji"].insert_one({"userId": USER, "kanji": "日"})
        res = export()
        assert res.status_code == 200, res.get_json()
        body = res.get_json()
        assert body["flashcards"]["words"] == [] and body["flashcards"]["kanji"][0]["kanji"] == "日"
        coverage = body["exportCoverage"]
        assert coverage["unavailable"] == ["flaskFlashcardDB.words"]
        assert "flaskFlashcardDB.words" not in coverage["included"]
        assert coverage["included"]["flaskFlashcardDB.kanji"] == "flashcards"
