"""DELETE /f-api/v1/vocabulary-activity/reset wipes only the caller's own
vocabulary_activity (the self-hosted build has one local user and no admin role).

Run: .venv/bin/python -m pytest tests/test_dash_activity_reset.py -q  (from backend/flask)
"""
import os
import sys
from pathlib import Path

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

# vocabulary_activity builds its indexes at import time. Should this file be
# the first to import it, point it at a port nothing listens on: the import
# fails fast instead of waiting out server selection, and never reaches a
# local mongod. Restored right after, for the modules other files import.
_saved_mongo_uri = os.environ.get("MONGO_URI")
os.environ["MONGO_URI"] = "mongodb://127.0.0.1:1/?serverSelectionTimeoutMS=200&connectTimeoutMS=200"
import auth  # noqa: E402
import modules.vocabulary_activity as va  # noqa: E402
if _saved_mongo_uri is None:
    os.environ.pop("MONGO_URI", None)
else:
    os.environ["MONGO_URI"] = _saved_mongo_uri

ME = "testUserId"
OTHER = "someone-else"
RESET = "/f-api/v1/vocabulary-activity/reset"


@pytest.fixture
def client(monkeypatch):
    db = mongomock.MongoClient()["login_db"]
    monkeypatch.setattr(va, "vocabulary_activity_collection", db["vocabulary_activity"])
    identities = {}
    monkeypatch.setattr(auth, "resolve_user", lambda token: identities[token])

    app = Flask(__name__)
    app.register_blueprint(va.vocabulary_activity_bp)
    app.test_db = db
    c = app.test_client()

    def delete_as(sub):
        token = f"t::{sub}"
        identities[token] = {"sub": sub}
        return c.delete(RESET, headers={"Authorization": f"Bearer {token}"})

    c.delete_as = delete_as
    return c


def seed(client, user, days):
    client.application.test_db["vocabulary_activity"].insert_many(
        [{"userId": user, "date": f"2026-10-{d + 1:02d}", "totalFlips": 5} for d in range(days)])


def activity_docs(client, user):
    return client.application.test_db["vocabulary_activity"].count_documents({"userId": user})


def test_reset_deletes_only_the_callers_activity(client):
    seed(client, ME, 2)
    seed(client, OTHER, 3)

    res = client.delete_as(ME)

    assert res.status_code == 200
    assert res.get_json()["deletedCount"] == 2
    assert activity_docs(client, ME) == 0
    assert activity_docs(client, OTHER) == 3
