"""Account ownership and optimistic concurrency for progress snapshots."""
import sys
from pathlib import Path

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import auth
import modules.quiz_progress as qp


@pytest.fixture
def client(monkeypatch):
    mongo = mongomock.MongoClient()
    monkeypatch.setattr(qp, "MongoClient", lambda *a, **k: mongo)
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": token})
    module = qp.QuizProgress()
    app = Flask(__name__)
    module.register_routes(app)
    client = app.test_client()
    client.coll = module.quiz_progress_collection
    return client


def get(client, owner="A"):
    return client.get("/f-api/v1/quiz-progress?quizId=writing-zh", headers={"Authorization": f"Bearer {owner}"}).get_json()


def put(client, data, owner="A", **extra):
    return client.post("/f-api/v1/quiz-progress", json={"quizId": "writing-zh", "data": data, **extra},
                       headers={"Authorization": f"Bearer {owner}"})


def test_two_devices_cannot_replace_each_others_unseen_work(client):
    assert get(client)["revision"] == 0
    assert put(client, {"cards": {"学": [1, 1, 1, 0, 1]}}, expectedRevision=0).status_code == 200
    assert put(client, {"cards": {"好": [1, 1, 1, 0, 2]}}, expectedRevision=0).status_code == 409
    latest = get(client)
    assert "学" in latest["data"]["cards"]
    latest["data"]["cards"]["好"] = [1, 1, 1, 0, 2]
    assert put(client, latest["data"], expectedRevision=latest["revision"]).status_code == 200
    assert set(get(client)["data"]["cards"]) == {"学", "好"}
    assert get(client)["revision"] == 2


def test_owner_is_taken_from_token_not_body_and_revisions_are_per_account(client):
    assert put(client, {"cards": {"学": []}}, userId="B", expectedRevision=0).status_code == 200
    assert get(client, "B")["data"] is None
    assert put(client, {"cards": {"好": []}}, owner="B", expectedRevision=0).status_code == 200
    assert set(get(client, "A")["data"]["cards"]) == {"学"}
    assert set(get(client, "B")["data"]["cards"]) == {"好"}


def test_pre_revision_records_migrate_without_losing_ownership(client):
    client.coll.insert_one({"userId": "A", "quizId": "writing-zh", "data": {"cards": {"学": []}}})
    assert get(client)["revision"] == 0
    assert put(client, {"cards": {"学": [], "好": []}}, expectedRevision=0).status_code == 200
    assert get(client)["revision"] == 1


def test_legacy_client_write_invalidates_a_new_clients_snapshot(client):
    assert put(client, {"legacy": True}).status_code == 200
    assert get(client)["revision"] == 1
    assert put(client, {"stale": True}, expectedRevision=0).status_code == 409
    assert get(client)["data"] == {"legacy": True}


@pytest.mark.parametrize("revision", [True, -1, "1", None, 1.5])
def test_invalid_revisions_are_rejected_without_writing(client, revision):
    assert put(client, {}, expectedRevision=revision).status_code == 400
    assert client.coll.count_documents({}) == 0
