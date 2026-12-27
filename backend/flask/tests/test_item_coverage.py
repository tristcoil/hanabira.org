"""Guards for the per-item coverage store (IDENTITY_AND_COVERAGE plan C1).

Run: .venv/bin/python -m pytest tests/ -q  (from backend/flask)

The delta this store feeds ("71% -> 84% since you last opened this") is the
number a learner actually feels, and every way of getting it wrong is silent:

  * comparing against the previous *measurement* rather than the previous
    *visit* collapses the delta to zero the moment a page re-renders, and
    fragments one session's progress into several small deltas;
  * an unbounded history array grows a document forever;
  * a baseline that moves mid-visit makes the number shrink as the learner
    improves, which is the exact opposite of the intended feeling.
"""
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.item_coverage as ic  # noqa: E402

USER = "google-oauth2|test"
OTHER = "google-oauth2|stranger"
AUTH = {"Authorization": "Bearer fake.token.here"}
VIDEO = "yt:dQw4w9WgXcQ"


@pytest.fixture
def client(monkeypatch):
    db = mongomock.MongoClient()["test"]
    monkeypatch.setattr(ic, "item_coverage_collection", db["item_coverage"])
    monkeypatch.setattr(ic, "_INDEXES_READY", False)
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": USER})

    app = Flask(__name__)
    app.register_blueprint(ic.item_coverage_bp)
    app.test_db = db
    return app.test_client()


def post(client, pct, content_id=VIDEO, content_type="video", **extra):
    body = {"contentType": content_type, "contentId": content_id, "pct": pct}
    body.update(extra)
    return client.post("/f-api/v1/item-coverage", json=body, headers=AUTH)


def age_last_measurement(db, hours, content_id=VIDEO):
    """Pretend the stored measurement happened `hours` ago, so the next write
    is treated as a new visit. Cheaper and less brittle than freezing time."""
    doc = db["item_coverage"].find_one({"contentId": content_id})
    db["item_coverage"].update_one(
        {"_id": doc["_id"]},
        {"$set": {"at": datetime.now(timezone.utc) - timedelta(hours=hours)}},
    )


# ------------------------------------------------------------------ baselines

def test_first_measurement_has_no_baseline(client):
    res = post(client, 71.0)

    assert res.status_code == 200
    assert res.get_json()["prevPct"] is None


def test_new_visit_rolls_the_baseline_forward(client):
    db = client.application.test_db
    post(client, 71.0)
    age_last_measurement(db, hours=ic.SESSION_GAP_HOURS + 1)

    res = post(client, 84.0)

    assert res.get_json()["prevPct"] == 71.0


def test_baseline_holds_still_while_coverage_rises_within_one_visit(client):
    """The whole point: closing a gap mid-session must not shrink the delta."""
    db = client.application.test_db
    post(client, 71.0)
    age_last_measurement(db, hours=ic.SESSION_GAP_HOURS + 1)

    assert post(client, 84.0).get_json()["prevPct"] == 71.0
    # ...learner closes the gap without leaving the page
    assert post(client, 91.0).get_json()["prevPct"] == 71.0
    assert post(client, 91.0).get_json()["prevPct"] == 71.0


def test_same_visit_rewrite_does_not_push_history(client):
    """A re-render or a re-tokenize is not a visit."""
    db = client.application.test_db
    post(client, 71.0)
    post(client, 71.0)
    post(client, 71.4)

    doc = db["item_coverage"].find_one({"contentId": VIDEO})
    assert doc["history"] == []
    assert doc["pct"] == 71.4


def test_history_records_one_entry_per_visit(client):
    db = client.application.test_db
    for pct in (10.0, 20.0, 30.0):
        post(client, pct)
        age_last_measurement(db, hours=ic.SESSION_GAP_HOURS + 1)
    post(client, 40.0)

    doc = db["item_coverage"].find_one({"contentId": VIDEO})
    assert [h["pct"] for h in doc["history"]] == [10.0, 20.0, 30.0]


def test_history_is_bounded(client):
    db = client.application.test_db
    for i in range(ic.MAX_HISTORY + 6):
        post(client, float(i))
        age_last_measurement(db, hours=ic.SESSION_GAP_HOURS + 1)

    doc = db["item_coverage"].find_one({"contentId": VIDEO})
    assert len(doc["history"]) == ic.MAX_HISTORY
    # The cap keeps the newest visits, not the oldest.
    assert doc["history"][-1]["pct"] == float(ic.MAX_HISTORY + 4)


# ----------------------------------------------------------------- validation

def test_unknown_content_type_is_rejected(client):
    assert post(client, 71.0, content_type="hologram").status_code == 400


def test_streaming_episode_is_a_content_type(client):
    """Netflix / Disney+ episodes measured by the browser extension."""
    res = post(client, 76.0, content_id="netflix:81234567", content_type="stream")
    assert res.status_code == 200


def test_pct_out_of_range_is_rejected(client):
    assert post(client, 140.0).status_code == 400
    assert post(client, -1.0).status_code == 400
    assert post(client, "banana").status_code == 400


def test_missing_content_id_is_rejected(client):
    assert post(client, 71.0, content_id="  ").status_code == 400


def test_label_is_truncated_not_rejected(client):
    db = client.application.test_db
    res = post(client, 71.0, label="x" * 500)

    assert res.status_code == 200
    doc = db["item_coverage"].find_one({"contentId": VIDEO})
    assert len(doc["label"]) == ic.MAX_LABEL_LEN


# -------------------------------------------------------------------- reading

def test_get_returns_stored_item_with_baseline(client):
    db = client.application.test_db
    post(client, 71.0, label="Some video")
    age_last_measurement(db, hours=ic.SESSION_GAP_HOURS + 1)
    post(client, 84.0)

    res = client.get(
        f"/f-api/v1/item-coverage?contentType=video&contentId={VIDEO}", headers=AUTH
    )

    item = res.get_json()["item"]
    assert item["pct"] == 84.0
    assert item["prevPct"] == 71.0
    assert item["label"] == "Some video"


def test_get_unmeasured_item_is_not_an_error(client):
    res = client.get(
        "/f-api/v1/item-coverage?contentType=video&contentId=yt:nothing", headers=AUTH
    )

    assert res.status_code == 200
    assert res.get_json()["item"] is None


def test_recent_is_scoped_to_the_caller(client):
    db = client.application.test_db
    post(client, 71.0)
    db["item_coverage"].insert_one({
        "userId": OTHER,
        "contentType": "video",
        "contentId": "yt:someone-elses",
        "pct": 99.0,
        "at": datetime.now(timezone.utc),
        "history": [],
    })

    rows = client.get("/f-api/v1/item-coverage/recent", headers=AUTH).get_json()["items"]

    assert [r["contentId"] for r in rows] == [VIDEO]


def test_items_of_different_types_do_not_collide(client):
    """A book and a video may legitimately share an id string."""
    db = client.application.test_db
    post(client, 71.0, content_id="same-id", content_type="video")
    post(client, 12.0, content_id="same-id", content_type="book")

    assert db["item_coverage"].count_documents({"contentId": "same-id"}) == 2


# =========================================================================
# Coverage plans (plan D1/D2)
# =========================================================================

@pytest.fixture
def plans(monkeypatch, client):
    """Plan collection wired to the same in-memory db as `client`."""
    db = client.application.test_db
    monkeypatch.setattr(ic, "coverage_plans_collection", db["coverage_plans"])
    monkeypatch.setattr(ic, "_PLAN_INDEXES_READY", False)
    return db["coverage_plans"]


def make_plan(client, words=("場合", "確か"), pct=71.0, projected=91.0, **extra):
    body = {
        "contentType": "video",
        "contentId": VIDEO,
        "label": "Some video",
        "words": list(words),
        "pctAtPlan": pct,
        "projectedPct": projected,
    }
    body.update(extra)
    return client.post("/f-api/v1/coverage-plan", json=body, headers=AUTH)


def run_job(monkeypatch, known_words, calls=None):
    """Run the completion job with a stubbed knowledge set."""
    import modules.coverage_history as ch

    def fake_known(user_id):
        if calls is not None:
            calls.append(user_id)
        return set(known_words)

    monkeypatch.setattr(ch, "known_word_set", fake_known)
    return ic.run_coverage_plans_job()


def test_accepting_a_plan_records_it(client, plans):
    assert make_plan(client).status_code == 200

    doc = plans.find_one({"userId": USER})
    assert doc["status"] == "open"
    assert doc["words"] == ["場合", "確か"]
    assert doc["pctAtPlan"] == 71.0
    assert doc["projectedPct"] == 91.0


def test_replanning_supersedes_rather_than_stacks(client, plans):
    """A learner must not accumulate half-finished promises for one item."""
    make_plan(client, words=("場合",))
    make_plan(client, words=("確か", "猫"))

    assert plans.count_documents({"status": "open"}) == 1
    assert plans.count_documents({"status": "abandoned"}) == 1
    assert plans.find_one({"status": "open"})["words"] == ["確か", "猫"]


def test_plan_requires_words_and_percentages(client, plans):
    assert make_plan(client, words=()).status_code == 400
    assert make_plan(client, pct=500).status_code == 400
    assert make_plan(client, projected="soon").status_code == 400


def test_plan_words_are_capped(client, plans):
    make_plan(client, words=[f"語{i}" for i in range(ic.MAX_PLAN_WORDS + 10)])

    assert len(plans.find_one({"status": "open"})["words"]) == ic.MAX_PLAN_WORDS


def test_job_completes_a_plan_whose_words_are_known(client, plans, monkeypatch):
    make_plan(client, words=("場合", "確か"))

    stats = run_job(monkeypatch, {"場合", "確か"})

    assert stats["completed"] == 1
    doc = plans.find_one({"userId": USER})
    assert doc["status"] == "complete"
    assert doc["wordsKnownAtCompletion"] == 2
    assert doc["completedAt"] is not None


def test_job_completes_at_the_ratio_not_at_perfection(client, plans, monkeypatch):
    """19 of 20 known is a delivered promise; one leech must not hold it open."""
    words = [f"語{i}" for i in range(20)]
    make_plan(client, words=words)

    stats = run_job(monkeypatch, set(words[:16]))  # exactly 80%

    assert stats["completed"] == 1
    assert plans.find_one({"userId": USER})["status"] == "complete"


def test_job_leaves_a_plan_below_the_ratio_open(client, plans, monkeypatch):
    words = [f"語{i}" for i in range(20)]
    make_plan(client, words=words)

    stats = run_job(monkeypatch, set(words[:15]))  # 75%

    assert stats["completed"] == 0
    assert plans.find_one({"userId": USER})["status"] == "open"


def test_job_is_idempotent(client, plans, monkeypatch):
    make_plan(client, words=("場合",))

    first = run_job(monkeypatch, {"場合"})
    second = run_job(monkeypatch, {"場合"})

    assert first["completed"] == 1
    assert second["completed"] == 0  # nothing left open to complete
    assert plans.count_documents({"status": "complete"}) == 1


def test_job_computes_the_known_set_once_per_user(client, plans, monkeypatch):
    """The expensive half is the knowledge set, not the comparison."""
    make_plan(client, words=("場合",), contentId="yt:a")
    make_plan(client, words=("確か",), contentId="yt:b")
    make_plan(client, words=("猫",), contentId="yt:c")
    calls = []

    run_job(monkeypatch, {"場合", "確か", "猫"}, calls=calls)

    assert calls == [USER]


def test_completion_ignores_a_measurement_taken_before_the_plan(client, plans, monkeypatch):
    """At plan time the stored value IS the pre-plan number (same coverage
    object the chip posted). Quoting it would read "71% -> 71%"."""
    post(client, 71.0)                                   # the chip's measurement
    make_plan(client, words=("場合",), pct=71.0, projected=88.0)

    run_job(monkeypatch, {"場合"})

    assert plans.find_one({"userId": USER})["pctAtCompletion"] is None  # -> projection


def test_completion_quotes_a_measurement_taken_after_the_plan(client, plans, monkeypatch):
    """Once the learner reopens the content, the real number wins."""
    make_plan(client, words=("場合",), pct=71.0, projected=88.0)
    plans.update_one({"userId": USER}, {"$set": {"createdAt": datetime(2020, 1, 1, tzinfo=timezone.utc)}})
    post(client, 91.0)                                   # measured later, and higher

    run_job(monkeypatch, {"場合"})

    assert plans.find_one({"userId": USER})["pctAtCompletion"] == 91.0


def test_completion_ignores_a_later_measurement_that_did_not_rise(client, plans, monkeypatch):
    make_plan(client, words=("場合",), pct=71.0, projected=88.0)
    plans.update_one({"userId": USER}, {"$set": {"createdAt": datetime(2020, 1, 1, tzinfo=timezone.utc)}})
    post(client, 70.0)

    run_job(monkeypatch, {"場合"})

    assert plans.find_one({"userId": USER})["pctAtCompletion"] is None


def test_abandoned_plans_are_never_completed(client, plans, monkeypatch):
    make_plan(client, words=("場合",))
    make_plan(client, words=("確か",))  # abandons the first

    run_job(monkeypatch, {"場合", "確か"})

    assert plans.count_documents({"status": "abandoned"}) == 1
    assert plans.find_one({"status": "abandoned"})["completedAt"] is None


def test_get_plan_returns_the_newest_live_plan(client, plans, monkeypatch):
    make_plan(client, words=("場合",))
    make_plan(client, words=("確か",))

    res = client.get(
        f"/f-api/v1/coverage-plan?contentType=video&contentId={VIDEO}", headers=AUTH
    )

    assert res.get_json()["plan"]["words"] == ["確か"]


def test_get_plan_is_none_when_there_is_none(client, plans):
    res = client.get(
        "/f-api/v1/coverage-plan?contentType=video&contentId=yt:nothing", headers=AUTH
    )

    assert res.status_code == 200
    assert res.get_json()["plan"] is None


def test_marking_a_plan_seen_stops_the_banner(client, plans, monkeypatch):
    make_plan(client, words=("場合",))
    run_job(monkeypatch, {"場合"})

    res = client.post(
        "/f-api/v1/coverage-plan/seen",
        json={"contentType": "video", "contentId": VIDEO},
        headers=AUTH,
    )

    assert res.status_code == 200
    assert plans.find_one({"userId": USER})["seenAt"] is not None


def test_another_users_plan_is_untouched(client, plans, monkeypatch):
    plans.insert_one({
        "userId": OTHER, "contentType": "video", "contentId": VIDEO,
        "words": ["場合"], "status": "open", "pctAtPlan": 10.0,
        "projectedPct": 20.0, "createdAt": datetime.now(timezone.utc),
        "completedAt": None, "seenAt": None,
    })
    make_plan(client, words=("場合",))

    client.post(
        "/f-api/v1/coverage-plan/seen",
        json={"contentType": "video", "contentId": VIDEO},
        headers=AUTH,
    )

    assert plans.find_one({"userId": OTHER})["status"] == "open"
    assert plans.find_one({"userId": OTHER})["seenAt"] is None


# =========================================================================
# Study language (Knowledge Everywhere P8)
# =========================================================================

def test_measurements_store_their_language_defaulting_to_japanese(client):
    db = client.application.test_db
    post(client, 70.0)
    assert db["item_coverage"].find_one({"contentId": VIDEO})["lang"] == "ja"
    for lang in ("kr", "ko", "zh", "xx"):
        assert post(client, 60.0, content_id="yt:koreanvideo", lang=lang).status_code == 400
    assert db["item_coverage"].find_one({"contentId": "yt:koreanvideo"}) is None


def test_recent_is_japanese_and_old_rows_count_as_japanese(client):
    db = client.application.test_db
    db["item_coverage"].insert_one({
        "userId": USER, "contentType": "video", "contentId": "yt:legacy",
        "pct": 80.0, "at": datetime.now(timezone.utc) - timedelta(hours=1),
    })
    db["item_coverage"].insert_one({  # left in a shared database
        "userId": USER, "contentType": "video", "contentId": "yt:koreanvideo", "lang": "ko",
        "pct": 60.0, "at": datetime.now(timezone.utc),
    })
    post(client, 70.0)

    for query in ("?lang=ja", ""):
        ja = client.get(f"/f-api/v1/item-coverage/recent{query}", headers=AUTH).get_json()["items"]
        assert {i["contentId"] for i in ja} == {VIDEO, "yt:legacy"}
        assert all(i["lang"] == "ja" for i in ja)
    assert client.get("/f-api/v1/item-coverage/recent?lang=kr", headers=AUTH).status_code == 400


def test_recent_completed_plans_returns_the_newest_unseen_one(client, plans):
    now = datetime.now(timezone.utc)
    base = {"userId": USER, "contentType": "video", "words": ["場合"], "status": "complete",
            "pctAtPlan": 70.0, "projectedPct": 90.0, "createdAt": now, "seenAt": None}
    plans.insert_many([
        {**base, "contentId": "yt:old", "completedAt": now - timedelta(days=2)},
        {**base, "contentId": "yt:new", "completedAt": now - timedelta(hours=1)},
        {**base, "contentId": "yt:seen", "completedAt": now, "seenAt": now},
        {**base, "contentId": "yt:open", "status": "open", "completedAt": None},
        {**base, "contentId": "yt:ko", "lang": "ko", "completedAt": now},
        {**base, "userId": OTHER, "contentId": "yt:other", "completedAt": now},
    ])
    ja = client.get("/f-api/v1/coverage-plans/recent?lang=ja", headers=AUTH).get_json()["plans"]
    assert [p["contentId"] for p in ja] == ["yt:new"]
    assert set(ja[0]) >= {"words", "pctAtPlan", "projectedPct", "status", "seenAt"}
    unscoped = client.get("/f-api/v1/coverage-plans/recent", headers=AUTH).get_json()["plans"]
    assert [p["contentId"] for p in unscoped] == ["yt:new"]
    assert client.get("/f-api/v1/coverage-plans/recent?lang=ko", headers=AUTH).status_code == 400

