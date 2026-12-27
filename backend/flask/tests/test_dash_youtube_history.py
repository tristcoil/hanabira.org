"""YouTube history Clear / Delete hides rows; it never erases the usage record.

Run: .venv/bin/python -m pytest tests/test_dash_youtube_history.py -q  (from backend/flask)

library.subtitle_downloads is three things at once: the dashboard's YouTube
history, the daily download count (SubtitleQuotaManager) and the
usage ledger behind the stats views. "Clear History" and "Delete video" only
set hiddenFromHistory, so today's count and the usage record survive.

server.py cannot be imported in a test - it pings MongoDB and starts the OCR
queue and the job scheduler at import time - so the four route functions are
compiled straight out of its source and registered on a test app under the
URL rules their @app.route decorators declare.
"""
import ast
import re
import sys
from datetime import datetime, timedelta
from pathlib import Path

import mongomock
import pytest
import requests
from flask import Flask, g, jsonify, request

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import auth  # noqa: E402
import modules.dashboard_analytics as da  # noqa: E402
from modules.subtitle_quota import SubtitleQuotaManager  # noqa: E402

SERVER = ROOT / "server.py"
ROUTES = (
    "get_user_subtitle_stats",
    "get_user_subtitle_history",
    "clear_user_subtitle_history",
    "delete_user_subtitle_video",
)
USER = "google-oauth2|supporter"
OTHER = "google-oauth2|someone-else"


def _register_server_routes(app, namespace):
    """Compile ROUTES out of server.py into `namespace` and register each on
    `app` behind auth.token_required, under its own @app.route rule."""
    tree = ast.parse(SERVER.read_text(encoding="utf-8"), filename=str(SERVER))
    funcs = {n.name: n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in ROUTES}
    assert set(funcs) == set(ROUTES), f"server.py no longer defines {set(ROUTES) - set(funcs)}"

    rules = {}
    for name, fn in funcs.items():
        for dec in fn.decorator_list:
            if isinstance(dec, ast.Call) and ast.unparse(dec.func) == "app.route":
                methods = next(ast.literal_eval(k.value) for k in dec.keywords if k.arg == "methods")
                rules[name] = (ast.literal_eval(dec.args[0]), methods)
        assert "token_required" in [ast.unparse(d) for d in fn.decorator_list], name
        fn.decorator_list = []

    module = ast.Module(body=list(funcs.values()), type_ignores=[])
    exec(compile(module, str(SERVER), "exec"), namespace)
    for name, (rule, methods) in rules.items():
        app.add_url_rule(rule, name, auth.token_required(namespace[name]), methods=methods)


@pytest.fixture
def env(monkeypatch):
    mc = mongomock.MongoClient()
    manager = SubtitleQuotaManager(mc, db_name="library")

    def no_network(*args, **kwargs):
        raise RuntimeError("tests must not call YouTube oEmbed")

    monkeypatch.setattr(requests, "get", no_network)
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": token.split("::", 1)[1]})

    app = Flask(__name__)
    _register_server_routes(app, {
        "app": app, "subtitle_quota_manager": manager,
        "g": g, "request": request, "jsonify": jsonify, "re": re,
    })

    # The dashboard's Recent Activity reads the same collection.
    for attr in ("login_db", "mecab_db"):
        monkeypatch.setattr(da, attr, mc[attr])
    monkeypatch.setattr(da, "library_db", manager.db)
    app.register_blueprint(da.dashboard_analytics_bp)

    c = app.test_client()

    def call(method, path, sub=USER):
        return c.open(path, method=method, headers={"Authorization": f"Bearer t::{sub}"})

    c.call = call
    c.manager = manager
    return c


def today_start():
    return datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)


def download(env, video_id, user=USER, cached=False, at=None):
    """The row SubtitleQuotaManager.log_download writes (inserted directly so
    the test never appends to the real audit log file)."""
    env.manager.collection.insert_one({
        "userId": user,
        "videoId": video_id,
        "videoUrl": f"https://www.youtube.com/watch?v={video_id}",
        "cached": cached,
        "languages": ["ja", "en"],
        "timestamp": at or today_start(),
        "title": f"Video {video_id}",
        "channel": "NHK",
    })


def history_ids(env):
    res = env.call("GET", "/f-api/v1/subtitle-stats/history")
    assert res.status_code == 200
    return [d["videoId"] for d in res.get_json()["downloads"]]


def test_clearing_history_keeps_todays_usage_counted(env):
    for i in range(15):
        download(env, f"vid{i:02d}", at=today_start() + timedelta(seconds=i))
    download(env, "theirs", user=OTHER)
    res = env.call("DELETE", "/f-api/v1/subtitle-stats/history")

    assert res.status_code == 200
    assert res.get_json()["success"] is True
    assert res.get_json()["deletedCount"] == 15
    assert history_ids(env) == []
    # The usage meter and the ledger are untouched.
    stats = env.call("GET", "/f-api/v1/subtitle-stats/user").get_json()
    assert stats["today_downloads"] == 15
    assert env.manager.collection.count_documents({"userId": USER, "cached": False}) == 15
    # Only the caller's own rows are hidden.
    assert "hiddenFromHistory" not in env.manager.collection.find_one({"userId": OTHER})
    assert env.call("GET", "/f-api/v1/subtitle-stats/history", sub=OTHER).get_json()["count"] == 1


def test_clearing_twice_reports_nothing_left(env):
    download(env, "a")
    env.call("DELETE", "/f-api/v1/subtitle-stats/history")
    res = env.call("DELETE", "/f-api/v1/subtitle-stats/history")
    assert res.status_code == 200
    assert res.get_json()["deletedCount"] == 0


def test_deleting_one_video_hides_only_that_video(env):
    download(env, "a", at=today_start())
    download(env, "a", at=today_start() + timedelta(seconds=5))
    download(env, "b", at=today_start() + timedelta(seconds=9))

    res = env.call("DELETE", "/f-api/v1/subtitle-stats/video/a")

    assert res.status_code == 200
    assert res.get_json()["deletedCount"] == 2
    assert history_ids(env) == ["b"]
    # Already gone from the history: same 404 as a video never opened.
    assert env.call("DELETE", "/f-api/v1/subtitle-stats/video/a").status_code == 404
    assert env.call("DELETE", "/f-api/v1/subtitle-stats/video/never").status_code == 404


def test_a_hidden_video_returns_when_it_is_opened_again(env):
    download(env, "a", at=today_start())
    env.call("DELETE", "/f-api/v1/subtitle-stats/history")
    assert history_ids(env) == []

    download(env, "a", cached=True, at=today_start() + timedelta(seconds=30))

    res = env.call("GET", "/f-api/v1/subtitle-stats/history").get_json()
    assert [d["videoId"] for d in res["downloads"]] == ["a"]
    assert res["downloads"][0]["cached"] is True  # the new row, not the hidden one


def test_cleared_downloads_leave_recent_activity_too(env):
    download(env, "a", at=today_start())
    download(env, "b", at=today_start() + timedelta(seconds=1))
    env.call("DELETE", "/f-api/v1/subtitle-stats/video/a")

    acts = env.call("GET", "/f-api/v1/recent-activity").get_json()["activities"]
    assert [a["description"] for a in acts if a["type"] == "subtitle_download"] == ["Video b"]


def test_the_stats_count_todays_new_videos(env):
    """today_downloads counts cleared rows too, so clearing the history never
    rewrites today's usage. There is no daily limit in the self-hosted build."""
    for i in range(4):
        download(env, f"vid{i}", at=today_start() + timedelta(seconds=i))
    download(env, "seen-before", cached=True)
    download(env, "theirs", user=OTHER)
    env.call("DELETE", "/f-api/v1/subtitle-stats/history")

    stats = env.call("GET", "/f-api/v1/subtitle-stats/user").get_json()

    assert stats["today_downloads"] == 4
