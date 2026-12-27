"""Tests for user-triggered account deletion (modules/account_deletion.py).

Run: .venv/bin/python -m pytest tests/ -q  (from backend/flask)

The invariant that matters most here is not "the data is gone" - it is "only
this user's data is gone". Every destructive test seeds a second account and
asserts it survives untouched, because the failure mode of a bug in this module
is silent, total and unrecoverable.
"""
import sys
from pathlib import Path

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.account_deletion as ad  # noqa: E402

USER = "user|learner-1"
OTHER = "user|learner-2"
ADMIN = "user|admin-1"
PHRASE = ad.CONFIRMATION_PHRASE


@pytest.fixture(autouse=True)
def fresh_db(monkeypatch):
    """Swap the module's Mongo clients for one in-memory server."""
    mock_client = mongomock.MongoClient()
    monkeypatch.setattr(ad, "client", mock_client)
    return mock_client


@pytest.fixture(autouse=True)
def no_outbound_calls(monkeypatch):
    """Deletion must never depend on express-llm being reachable."""
    monkeypatch.setattr(ad, "_purge_llm_usage", lambda sub, email, report: None)


@pytest.fixture
def app():
    flask_app = Flask(__name__)
    ad.register_routes(flask_app)
    flask_app.testing = True
    return flask_app


@pytest.fixture
def as_user(app, monkeypatch):
    """Sign requests as an arbitrary user without minting real JWTs."""
    identities = {}
    monkeypatch.setattr(auth, "resolve_user", lambda token: identities[token])

    def _client(sub=USER, email="learner@example.com"):
        token = f"token::{sub}"
        identities[token] = {"sub": sub, "email": email, "email_verified": True}
        client = app.test_client()
        client.environ_base["HTTP_AUTHORIZATION"] = f"Bearer {token}"
        return client
    return _client


def seed_learning_data(db_client, sub):
    """One document in a representative slice of the manifest, per user."""
    db_client["login_db"]["logins"].insert_one({"userId": sub, "count": 3})
    db_client["login_db"]["users"].insert_one({"userId": sub, "avatar": "icon:🌸"})
    db_client["login_db"]["motivation_forms"].insert_one({"user_id": sub, "goal": "JLPT"})
    db_client["flaskFlashcardDB"]["words"].insert_one({"userId": sub, "word": "水"})
    db_client["flaskFlashcardDB"]["kanji"].insert_one({"userId": sub, "kanji": "日"})
    db_client["mecabWords"]["mecab_words"].insert_one({"userId": sub, "word": "本"})
    db_client["library"]["video_progress"].insert_one({"userId": sub, "videoId": "abc"})
    db_client["sentenceMining"]["vocabulary"].insert_one({"userId": sub, "word": "花"})
    db_client["notifications_db"]["preferences"].insert_one({"userId": sub, "email": True})
    db_client["flaskFlashcardDB"]["mokuro_usage"].insert_one({"user_sub": sub, "pages": 4})


def delete(client, phrase=PHRASE):
    return client.post("/f-api/v1/account/delete", json={"confirm": phrase})


class TestIsolation:
    """Nothing in here is allowed to touch a second account."""

    def test_only_the_caller_data_is_deleted(self, as_user, fresh_db):
        seed_learning_data(fresh_db, USER)
        seed_learning_data(fresh_db, OTHER)

        res = delete(as_user(USER))
        assert res.status_code == 200

        for db, coll, field in [
            ("login_db", "logins", "userId"),
            ("login_db", "users", "userId"),
            ("login_db", "motivation_forms", "user_id"),
            ("flaskFlashcardDB", "words", "userId"),
            ("flaskFlashcardDB", "kanji", "userId"),
            ("mecabWords", "mecab_words", "userId"),
            ("library", "video_progress", "userId"),
            ("sentenceMining", "vocabulary", "userId"),
            ("notifications_db", "preferences", "userId"),
            ("flaskFlashcardDB", "mokuro_usage", "user_sub"),
        ]:
            assert fresh_db[db][coll].count_documents({field: USER}) == 0, f"{db}.{coll} kept caller data"
            assert fresh_db[db][coll].count_documents({field: OTHER}) == 1, f"{db}.{coll} destroyed another user"

    def test_shared_caches_and_static_content_are_untouched(self, as_user, fresh_db):
        """Collections with no user key must never be swept into the delete."""
        fresh_db["library"]["video_word_lists"].insert_one({"videoId": "abc", "words": ["日"]})
        fresh_db["library"]["coverage_corpus_cache"].insert_one({"key": "n5", "words": 100})
        fresh_db["library"]["reading_word_lists"].insert_one({"key": "r1"})
        fresh_db["zenRelationshipsAutomated"]["tanoswords"].insert_one({"word": "水"})
        fresh_db["flaskFlashcardDB"]["landing_events"].insert_one({"event": "cta_click"})

        assert delete(as_user(USER)).status_code == 200

        assert fresh_db["library"]["video_word_lists"].count_documents({}) == 1
        assert fresh_db["library"]["coverage_corpus_cache"].count_documents({}) == 1
        assert fresh_db["library"]["reading_word_lists"].count_documents({}) == 1
        assert fresh_db["zenRelationshipsAutomated"]["tanoswords"].count_documents({}) == 1
        assert fresh_db["flaskFlashcardDB"]["landing_events"].count_documents({}) == 1

    def test_a_hostile_sub_never_reaches_mongo(self, fresh_db):
        """A non-string sub would turn {"userId": sub} into an operator query
        matching every document on the platform."""
        for hostile in [{"$ne": None}, {"$exists": True}, ["user|x"], None, 42, ""]:
            with pytest.raises(ad.UnsafeSubject):
                ad._safe_sub(hostile)

    def test_a_hostile_sub_is_rejected_by_the_endpoint(self, app, monkeypatch, fresh_db):
        seed_learning_data(fresh_db, OTHER)
        monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": {"$ne": None}})
        client = app.test_client()
        client.environ_base["HTTP_AUTHORIZATION"] = "Bearer anything"

        res = client.post("/f-api/v1/account/delete", json={"confirm": PHRASE})

        assert res.status_code == 400
        assert fresh_db["login_db"]["logins"].count_documents({"userId": OTHER}) == 1


class TestConfirmation:
    def test_wrong_phrase_deletes_nothing(self, as_user, fresh_db):
        seed_learning_data(fresh_db, USER)

        res = delete(as_user(USER), phrase="delete")

        assert res.status_code == 400
        assert fresh_db["login_db"]["logins"].count_documents({"userId": USER}) == 1

    def test_phrase_is_case_insensitive_and_trimmed(self, as_user, fresh_db):
        seed_learning_data(fresh_db, USER)

        res = delete(as_user(USER), phrase=f"  {PHRASE.lower()} ")

        assert res.status_code == 200
        assert fresh_db["login_db"]["logins"].count_documents({"userId": USER}) == 0

    def test_missing_body_deletes_nothing(self, as_user, fresh_db):
        seed_learning_data(fresh_db, USER)

        res = as_user(USER).post("/f-api/v1/account/delete")

        assert res.status_code == 400
        assert fresh_db["login_db"]["logins"].count_documents({"userId": USER}) == 1


class TestForumContent:
    def test_posts_are_redacted_and_unlinked_not_removed(self, as_user, fresh_db):
        """Other people's replies must survive; the author link must not."""
        forum = fresh_db["forum_db"]
        thread_id = forum["threads"].insert_one({
            "userId": USER, "title": "How do I read 生?", "body": "help", "deleted": False,
        }).inserted_id
        forum["posts"].insert_one({"threadId": thread_id, "userId": USER, "body": "mine", "deleted": False})
        forum["posts"].insert_one({"threadId": thread_id, "userId": OTHER, "body": "theirs", "deleted": False})

        assert delete(as_user(USER)).status_code == 200

        mine = forum["posts"].find_one({"body": ""})
        assert mine is not None and mine["deleted"] is True and mine["userId"] is None
        theirs = forum["posts"].find_one({"userId": OTHER})
        assert theirs["body"] == "theirs" and theirs["deleted"] is False
        thread = forum["threads"].find_one({"_id": thread_id})
        assert thread["deleted"] is True and thread["userId"] is None and thread["body"] == ""

    def test_another_users_thread_is_recounted_after_losing_a_reply(self, as_user, fresh_db):
        """A stale replyCount would advertise replies that no longer exist, and
        lastReplyUserId would still name the deleted account."""
        from datetime import datetime, timezone
        forum = fresh_db["forum_db"]
        t0 = datetime(2026, 8, 1, tzinfo=timezone.utc)
        tid = forum["threads"].insert_one({
            "userId": OTHER, "title": "theirs", "body": "q", "deleted": False,
            "createdAt": t0, "replyCount": 2, "lastReplyUserId": USER,
        }).inserted_id
        forum["posts"].insert_one(
            {"threadId": tid, "userId": OTHER, "body": "a", "deleted": False, "createdAt": t0})
        forum["posts"].insert_one(
            {"threadId": tid, "userId": USER, "body": "b", "deleted": False, "createdAt": t0})

        assert delete(as_user(USER)).status_code == 200

        thread = forum["threads"].find_one({"_id": tid})
        assert thread["deleted"] is False, "another user's thread must survive"
        assert thread["title"] == "theirs"
        assert thread["replyCount"] == 1
        assert thread["lastReplyUserId"] == OTHER

    def test_reactions_and_uploads_are_removed_for_the_caller_only(self, as_user, fresh_db):
        forum = fresh_db["forum_db"]
        forum["reactions"].insert_many([{"userId": USER, "emoji": "👍"}, {"userId": OTHER, "emoji": "👍"}])
        forum["uploads"].insert_many([
            {"_id": "aaaaaaaaaaaa", "userId": USER, "ext": "png"},
            {"_id": "bbbbbbbbbbbb", "userId": OTHER, "ext": "png"},
        ])

        assert delete(as_user(USER)).status_code == 200

        assert forum["reactions"].count_documents({"userId": USER}) == 0
        assert forum["reactions"].count_documents({"userId": OTHER}) == 1
        assert forum["uploads"].count_documents({"userId": USER}) == 0
        assert forum["uploads"].count_documents({"userId": OTHER}) == 1

    def test_notifications_raised_by_the_caller_are_removed(self, as_user, fresh_db):
        """Reaction/mention events name the actor, so they carry identity too."""
        forum = fresh_db["forum_db"]
        forum["notifications"].insert_one({"userId": OTHER, "actorSub": USER, "type": "reaction"})
        forum["notifications"].insert_one({"userId": OTHER, "actorSub": "user|third", "type": "reaction"})

        assert delete(as_user(USER)).status_code == 200

        assert forum["notifications"].count_documents({"actorSub": USER}) == 0
        assert forum["notifications"].count_documents({"userId": OTHER}) == 1


class TestHiddenIdentity:
    """Identity that does not live in the row's own key field.

    Every case here was a real defect found by auditing the write sites rather
    than the read sites: the data survived deletion because the manifest keyed
    on a field the application does not actually write.
    """

    def test_reports_are_keyed_on_reporter_sub_not_user_id(self, as_user, fresh_db):
        forum = fresh_db["forum_db"]
        forum["reports"].insert_one({"reporterSub": USER, "authorSub": OTHER, "targetId": "t1"})
        forum["reports"].insert_one({"reporterSub": OTHER, "authorSub": USER, "targetId": "t2"})

        assert delete(as_user(USER)).status_code == 200

        assert forum["reports"].count_documents({"reporterSub": USER}) == 0
        # Another member's report survives, no longer naming the deleted user.
        kept = forum["reports"].find_one({"reporterSub": OTHER})
        assert kept is not None
        assert kept["authorSub"] == ad._pseudonym(USER)

    def test_moderator_actions_are_de_identified(self, as_user, fresh_db):
        forum = fresh_db["forum_db"]
        forum["reports"].insert_one(
            {"reporterSub": OTHER, "authorSub": OTHER, "status": "closed", "resolvedBy": USER})

        assert delete(as_user(USER)).status_code == 200

        assert forum["reports"].find_one({})["resolvedBy"] == ad._pseudonym(USER)

    def test_season_archives_keep_history_and_lose_the_person(self, fresh_db, as_user):
        """boards[] and champion.uid carry raw subs that no collection-level
        delete can reach."""
        seasons = fresh_db["login_db"]["leaderboard_seasons"]
        seasons.insert_one({
            "_id": "2026-07",
            "boards": {"xp": [{"uid": USER, "value": 900}, {"uid": OTHER, "value": 800}]},
            "champion": {"uid": USER, "activeDays": 30},
            "participants": 2,
        })

        assert delete(as_user(USER)).status_code == 200

        doc = seasons.find_one({"_id": "2026-07"})
        assert doc["boards"]["xp"][0]["uid"] == ad._pseudonym(USER)
        assert doc["boards"]["xp"][0]["value"] == 900, "the ranking must survive"
        assert doc["boards"]["xp"][1]["uid"] == OTHER, "another user's row is untouched"
        assert doc["champion"]["uid"] == ad._pseudonym(USER)
        assert doc["champion"]["activeDays"] == 30

    def test_gift_codes_survive_de_identified(self, as_user, fresh_db):
        """A code the user minted may already be in a friend's hands."""
        codes = fresh_db["login_db"]["leaderboard_gift_codes"]
        codes.insert_one({"_id": "GIFT-1", "ownerUserId": USER, "redeemedBy": None})
        codes.insert_one({"_id": "GIFT-2", "ownerUserId": OTHER, "redeemedBy": USER})

        assert delete(as_user(USER)).status_code == 200

        assert codes.count_documents({}) == 2, "a friend's unredeemed code must still work"
        assert codes.find_one({"_id": "GIFT-1"})["ownerUserId"] == ad._pseudonym(USER)
        assert codes.find_one({"_id": "GIFT-2"})["redeemedBy"] == ad._pseudonym(USER)
        assert codes.find_one({"_id": "GIFT-2"})["ownerUserId"] == OTHER

    def test_promo_code_redeemers_array_is_scrubbed(self, as_user, fresh_db):
        codes = fresh_db["flaskFlashcardDB"]["promo_codes"]
        codes.insert_one({"_id": "HANA-X", "redeemedBy": USER, "redeemers": [USER, OTHER],
                          "redemptions": 2})

        assert delete(as_user(USER)).status_code == 200

        doc = codes.find_one({"_id": "HANA-X"})
        assert USER not in doc["redeemers"]
        assert OTHER in doc["redeemers"], "another redeemer must not be pulled"
        assert ad._pseudonym(USER) in doc["redeemers"]
        assert doc["redemptions"] == 2, "the redemption count must not drift"


class TestMoneyRecords:
    def test_the_ledger_keeps_its_numbers_and_loses_the_identity(self, as_user, fresh_db):
        fc = fresh_db["flaskFlashcardDB"]
        fc["lifetime_ledger"].insert_one({"user_sub": USER, "delta": -5, "reason": "translate"})
        fc["lifetime_ledger"].insert_one({"user_sub": OTHER, "delta": -7, "reason": "translate"})

        assert delete(as_user(USER)).status_code == 200

        assert fc["lifetime_ledger"].count_documents({"user_sub": USER}) == 0
        redacted = fc["lifetime_ledger"].find_one({"user_sub": ad._pseudonym(USER)})
        assert redacted["delta"] == -5, "the accounting figure must survive"
        assert fc["lifetime_ledger"].find_one({"user_sub": OTHER})["delta"] == -7

    def test_a_redeemed_code_stays_redeemed(self, as_user, fresh_db):
        """Clearing redeemedBy would release a paid seat for a stranger."""
        fc = fresh_db["flaskFlashcardDB"]
        fc["promo_codes"].insert_one({
            "_id": "HANA-TEST", "redeemedBy": USER, "redeemedIp": "1.2.3.4", "redemptions": 1,
        })

        assert delete(as_user(USER)).status_code == 200

        code = fc["promo_codes"].find_one({"_id": "HANA-TEST"})
        assert code["redeemedBy"] == ad._pseudonym(USER)
        assert code["redeemedBy"] != USER
        assert code.get("redeemedIp") is None
        assert code["redemptions"] == 1

    def test_the_live_seat_and_its_credits_are_deleted(self, as_user, fresh_db):
        fc = fresh_db["flaskFlashcardDB"]
        fc["user_lifetime"].insert_one({"user_sub": USER, "credits_remaining": 19000, "active": True})
        fc["user_lifetime"].insert_one({"user_sub": OTHER, "credits_remaining": 20000, "active": True})

        assert delete(as_user(USER)).status_code == 200

        assert fc["user_lifetime"].count_documents({"user_sub": USER}) == 0
        assert fc["user_lifetime"].count_documents({"user_sub": OTHER}) == 1


class TestPreview:
    def test_preview_counts_without_deleting(self, as_user, fresh_db):
        seed_learning_data(fresh_db, USER)

        res = as_user(USER).get("/f-api/v1/account/deletion-preview")

        assert res.status_code == 200
        body = res.get_json()
        assert body["totalRecords"] == 10
        assert body["areas"]["flashcards"] == 2
        assert body["confirmationPhrase"] == PHRASE
        assert fresh_db["login_db"]["logins"].count_documents({"userId": USER}) == 1

    def test_preview_counts_only_the_caller(self, as_user, fresh_db):
        seed_learning_data(fresh_db, USER)
        seed_learning_data(fresh_db, OTHER)

        body = as_user(USER).get("/f-api/v1/account/deletion-preview").get_json()

        assert body["totalRecords"] == 10


class TestReporting:
    def test_a_tombstone_records_the_erasure_without_the_identity(self, as_user, fresh_db):
        seed_learning_data(fresh_db, USER)

        assert delete(as_user(USER)).status_code == 200

        stone = fresh_db["login_db"]["account_deletions"].find_one({})
        assert stone["subHash"] == ad._pseudonym(USER)
        assert USER not in str(stone)
        assert stone["documentsDeleted"] == 10

    def test_deleting_twice_is_harmless(self, as_user, fresh_db):
        seed_learning_data(fresh_db, USER)

        assert delete(as_user(USER)).status_code == 200
        second = delete(as_user(USER))

        assert second.status_code == 200
        assert second.get_json()["documentsDeleted"] == 0

    def test_one_broken_step_does_not_abort_the_rest(self, as_user, fresh_db, monkeypatch):
        """A half-erased account is the worst outcome available."""
        seed_learning_data(fresh_db, USER)

        def boom(*_a, **_kw):
            raise RuntimeError("forum service exploded")
        monkeypatch.setattr(ad, "_scrub_forum_content", boom)

        res = delete(as_user(USER))

        assert res.status_code == 200
        assert "forum-content" in res.get_json()["partialFailures"]
        assert fresh_db["login_db"]["logins"].count_documents({"userId": USER}) == 0
        assert fresh_db["flaskFlashcardDB"]["words"].count_documents({"userId": USER}) == 0

    def test_no_login_identity_is_deleted(self, as_user, fresh_db):
        body = delete(as_user(USER)).get_json()

        assert body["authIdentityDeleted"] is False


class TestClassroomMemberRecords:
    """Homework, feedback, delivery records and private lessons are keyed by
    the membership, not the sub: the scrub joins through class_members."""

    def test_member_keyed_classroom_records_go_and_classmates_stay(self, fresh_db):
        from bson.objectid import ObjectId
        db = fresh_db["flaskFlashcardDB"]
        cid = ObjectId()
        mine = db.class_members.insert_one({"classId": cid, "userId": USER}).inserted_id
        other = db.class_members.insert_one({"classId": cid, "userId": OTHER}).inserted_id
        names = ("class_assignment_submissions", "class_assignment_runs", "class_assignment_feedback",
                 "class_assignment_feedback_reads", "class_outbox")
        for name in names:
            db[name].insert_many([{"memberId": mine, "classId": cid}, {"memberId": other, "classId": cid}])
        db.class_sessions.insert_many([
            {"classId": cid, "key": "s1", "memberId": str(mine), "notes": {"items": [{"text": "about the learner"}]}},
            {"classId": cid, "key": "s2", "memberId": None, "attendance": {str(mine): "absent", str(other): "present"}},
        ])
        db.classes.insert_one({"_id": cid, "ownerSub": "user|teacher", "schedule": {"slots": [
            {"id": "aaaaaa", "memberId": str(mine)}, {"id": "bbbbbb", "memberId": str(other)}]}})
        report = {"deleted": {}, "anonymized": {}, "errors": []}
        ad._scrub_class_posts(USER, report)
        for name in names:
            assert [d["memberId"] for d in db[name].find()] == [other], name
        assert db.class_sessions.count_documents({"key": "s1"}) == 0
        assert db.class_sessions.find_one({"key": "s2"})["attendance"] == {str(other): "present"}
        assert [s["id"] for s in db.classes.find_one({"_id": cid})["schedule"]["slots"]] == ["bbbbbb"]
        assert not report["errors"]

    def test_a_school_announcement_loses_its_sender(self, fresh_db):
        from bson.objectid import ObjectId
        db = fresh_db["flaskFlashcardDB"]
        org = ObjectId()
        db.class_school_announcements.insert_many([
            {"orgId": org, "body": "No lessons on Friday", "classIds": [], "postIds": [], "byUserId": USER, "byName": "Director"},
            {"orgId": org, "body": "Open day", "classIds": [], "postIds": [], "byUserId": OTHER, "byName": "Admin"},
        ])
        report = {"deleted": {}, "anonymized": {}, "errors": []}
        ad._scrub_class_posts(USER, report)
        mine, theirs = db.class_school_announcements.find().sort("_id", 1)
        assert (mine["byUserId"], mine["byName"], mine["body"]) == (None, None, "")
        assert mine["orgId"] == org  # it still counts towards the school's daily limit
        assert (theirs["byUserId"], theirs["byName"], theirs["body"]) == (OTHER, "Admin", "Open day")
        assert report["anonymized"]["flaskFlashcardDB.class_school_announcements"] == 1
        assert not report["errors"]
