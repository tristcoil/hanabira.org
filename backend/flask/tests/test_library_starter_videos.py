"""Starter videos in the personal video library (/f-api/v1/custom-videos).

Run: .venv/bin/python -m pytest tests/test_library_starter_videos.py -q  (from backend/flask)

The contract: an empty library gets one Japanese sample video
on its first read, exactly once per account. A removed sample never comes
back, and a library that already has videos is never added to.
"""
import sys
from pathlib import Path

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.library as library  # noqa: E402

USER = "google-oauth2|starter-test"
AUTH = {"Authorization": "Bearer fake.token.here"}


@pytest.fixture
def env(monkeypatch):
    mock = mongomock.MongoClient()
    monkeypatch.setattr(library, "MongoClient", lambda *args, **kwargs: mock)
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": USER})
    module = library.LibraryTexts()
    app = Flask(__name__)
    module.register_routes(app)
    client = app.test_client()
    client.videos = mock["library"]["videos"]
    client.state = mock["library"]["video_library_state"]
    return client


def listing(c, query=""):
    res = c.get(f"/f-api/v1/custom-videos{query}", headers=AUTH)
    assert res.status_code == 200, res.get_json()
    return res.get_json()


def test_empty_library_gets_one_japanese_sample(env):
    videos = listing(env)
    assert [v["lang"] for v in videos] == ["jp"]
    assert all(v["starter"] is True for v in videos)
    assert all(v["userId"] == USER for v in videos)
    assert all(v["customTitle"] for v in videos)


def test_samples_are_added_once(env):
    listing(env)
    listing(env)
    assert env.videos.count_documents({"userId": USER}) == 1


def test_a_removed_sample_never_comes_back(env):
    for video in listing(env):
        res = env.delete(f"/f-api/v1/custom-videos/{video['_id']}", headers=AUTH)
        assert res.status_code == 200
    assert listing(env) == []


def test_an_existing_library_is_left_alone(env):
    env.videos.insert_one({"userId": USER, "url": "https://www.youtube.com/watch?v=aaaaaaaaaaa",
                           "customTitle": "Mine", "lang": "jp"})
    assert [v["customTitle"] for v in listing(env)] == ["Mine"]
    # ...and stays marked, so emptying it later does not add samples either.
    env.videos.delete_many({"userId": USER})
    assert listing(env) == []


def test_a_filtered_read_still_seeds_the_whole_library(env):
    assert [v["lang"] for v in listing(env, "?lang=jp")] == ["jp"]
    assert env.videos.count_documents({"userId": USER}) == 1


def test_a_failed_insert_releases_the_claim(env, monkeypatch):
    def boom(*args, **kwargs):
        raise RuntimeError("mongo down")

    monkeypatch.setattr(env.videos.__class__, "insert_many", boom)
    assert listing(env) == []  # the library still loads
    assert env.state.count_documents({"userId": USER}) == 0
    monkeypatch.undo()
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": USER})
    assert len(listing(env)) == 1
