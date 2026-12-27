"""Video progress titles (modules/video_progress.py).

Run: .venv/bin/python -m pytest tests/test_video_progress_titles.py -q
     (from backend/flask)

Until 2026-10-21 the player synced every video under its URL tail
("watch?v=<id>"), so nothing server-side could say which videos people watch.
What these pin: the real title and channel are stored when the player knows
them, the YouTube id is kept alongside, and an early sync that only has the
placeholder never overwrites a real title.
"""
import sys
from pathlib import Path

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
from modules.video_progress import VideoProgress  # noqa: E402

URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"


@pytest.fixture
def setup(monkeypatch):
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": token})
    collection = mongomock.MongoClient()["library"]["video_progress"]
    progress = VideoProgress.__new__(VideoProgress)  # skip the real MongoClient
    progress.video_progress_collection = collection
    app = Flask(__name__)
    progress.register_routes(app)
    client = app.test_client()
    client.environ_base["HTTP_AUTHORIZATION"] = "Bearer user|viewer"
    return client, collection


def post(client, **body):
    res = client.post("/f-api/v1/video-progress", json={"videoUrl": URL, "timeWatched": 30, **body})
    assert res.status_code == 200, res.get_json()


def test_real_title_and_channel_are_kept_and_never_overwritten_by_the_placeholder(setup):
    client, collection = setup
    post(client, title="watch?v=dQw4w9WgXcQ")
    doc = collection.find_one({"userId": "user|viewer"})
    assert doc["videoId"] == "dQw4w9WgXcQ"
    assert doc["title"] == "watch?v=dQw4w9WgXcQ", "nothing better known yet"

    post(client, title="Never Gonna Give You Up", channel="Rick Astley")
    doc = collection.find_one({"userId": "user|viewer"})
    assert (doc["title"], doc["channel"]) == ("Never Gonna Give You Up", "Rick Astley")

    post(client, title="watch?v=dQw4w9WgXcQ")
    post(client)  # no title at all: the server falls back to the URL tail
    doc = collection.find_one({"userId": "user|viewer"})
    assert doc["title"] == "Never Gonna Give You Up"
    assert doc["totalTimeWatched"] == 120 and doc["sessionsCount"] == 4
