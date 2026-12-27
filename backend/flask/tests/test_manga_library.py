"""Manga shelf sync (/f-api/v1/manga/library, /f-api/v1/manga/page-ocr).

Run: .venv/bin/python -m pytest tests/test_manga_library.py -q  (from backend/flask)

The contract that matters: two devices pushing in any order converge on the
same record; reading on two devices adds up instead of overwriting; a removed
volume stays removed until it is actually read again; page OCR round-trips by
page hash per user; and nothing that is not text - no image, no cover - is
ever stored, whatever a device sends.
"""
import sys
from pathlib import Path

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.manga_library as ml  # noqa: E402

USER = "google-oauth2|reader"
OTHER = "google-oauth2|someone-else"
AUTH = {"Authorization": "Bearer fake.token.here"}
T = 1_790_000_000_000
KEY = "c1:37:abc123"
HASH = "p1:" + "a" * 32
HASH2 = "p1:" + "b" * 32


@pytest.fixture
def env(monkeypatch):
    db = mongomock.MongoClient()["test"]
    who = {"sub": USER}
    monkeypatch.setattr(auth, "resolve_user", lambda token: dict(who))
    clock = {"now": T}
    monkeypatch.setattr(ml, "_now_ms", lambda: clock["now"])
    module = ml.MangaLibrary(volumes=db["manga_library"], pages=db["manga_page_ocr"])
    app = Flask(__name__)
    module.register_routes(app)
    client = app.test_client()
    client.db = db
    client.clock = clock
    client.who = who
    return client


def push(c, *volumes):
    res = c.post("/f-api/v1/manga/library", json={"volumes": list(volumes)}, headers=AUTH)
    assert res.status_code == 200, res.get_json()
    return res.get_json()["volumes"]


def listing(c):
    res = c.get("/f-api/v1/manga/library", headers=AUTH)
    assert res.status_code == 200
    return res.get_json()


def full(c, key=KEY):
    return c.get(f"/f-api/v1/manga/library/{key}", headers=AUTH)


def vol(**over):
    base = {"key": KEY, "title": "Yotsuba v3", "titleAt": T - 100, "lastPage": 10, "posAt": T - 100, "pageCount": 190}
    base.update(over)
    return base


def test_newest_position_wins_in_any_order(env):
    push(env, vol(lastPage=40, posAt=T - 10))
    push(env, vol(lastPage=12, posAt=T - 50))  # an older device catching up
    assert listing(env)["volumes"][0]["lastPage"] == 40


def test_reading_on_two_devices_adds_up(env):
    push(env, vol(device="desktop-aaaa", stats={"c": 5000, "p": 40, "m": 600_000}))
    push(env, vol(device="phone-bbbbbb", stats={"c": 1200, "p": 9, "m": 120_000}))
    # a device re-pushing a smaller (stale) counter never lowers it
    push(env, vol(device="desktop-aaaa", stats={"c": 4000, "p": 30, "m": 500_000}))
    totals = listing(env)["volumes"][0]["totals"]
    assert totals == {"chars": 6200, "pages": 49, "ms": 720_000}


def test_word_list_newest_wins_with_its_pages(env):
    old = [{"w": "守る", "n": 3, "p": [1], "sf": ["守ら"]}]
    new = [{"w": "稼ぐ", "n": 2, "p": [4], "j": "JLPT_N3", "g": "to earn"}]
    push(env, vol(vocab=new, vocabAt=T - 5, vocabPages=[0, 1, 2], vocabV=7))
    push(env, vol(vocab=old, vocabAt=T - 50, vocabPages=[0], vocabV=6))
    v = full(env).get_json()["volume"]
    assert [e["w"] for e in v["vocab"]] == ["稼ぐ"]
    assert v["vocabPages"] == [0, 1, 2] and v["vocabV"] == 7


def test_mined_words_union_across_devices(env):
    push(env, vol(mined=[{"w": "守る", "at": T - 20, "s": "うちが守らなあかん。", "p": 0}]))
    push(env, vol(mined=[{"w": "稼ぐ", "at": T - 10}, {"w": "守る", "at": T - 30, "s": "older"}]))
    mined = {m["w"]: m for m in full(env).get_json()["volume"]["mined"]}
    assert set(mined) == {"守る", "稼ぐ"}
    assert mined["守る"]["s"] == "うちが守らなあかん。", "the newer copy of a word wins"


def test_removed_volume_stays_removed_until_read_again(env):
    push(env, vol())
    assert env.delete(f"/f-api/v1/manga/library/{KEY}", headers=AUTH).status_code == 200
    out = listing(env)
    assert out["volumes"] == [] and out["tombstones"][0]["key"] == KEY
    # a device that still has it pushes its old state: stays removed
    push(env, vol(posAt=T - 100))
    assert listing(env)["volumes"] == []
    # reading it again later brings it back
    env.clock["now"] = T + 1000
    push(env, vol(lastPage=11, posAt=T + 900))
    assert listing(env)["volumes"][0]["lastPage"] == 11


def test_nothing_but_text_is_stored(env):
    push(env, vol(cover="data:image/webp;base64,AAAA", pages=["data:image/jpeg;base64,BBBB"],
                  dirHandle={"kind": "directory"}, fileNames=["001.jpg"], extra="x" * 50))
    doc = env.db["manga_library"].find_one({"userId": USER})
    for banned in ("cover", "pages", "dirHandle", "fileNames", "extra"):
        assert banned not in doc


def test_bad_keys_and_values_are_rejected(env):
    push(env, vol())
    push(env, {"key": "../../etc", "title": "x", "titleAt": T}, vol(lastPage=-3, posAt=T - 1))
    doc = env.db["manga_library"].find_one({"userId": USER})
    assert doc["key"] == KEY
    assert doc["lastPage"] == 10, "a negative page is dropped, the stored one stays"
    assert env.get("/f-api/v1/manga/library/not-a-key", headers=AUTH).status_code == 400


def test_notes_keys_cannot_inject_mongo_operators(env):
    push(env, vol(notes={"$where": {"kind": "slang"}, "a.b": {"kind": "slang"}, "しゃあない": {"kind": "dialect", "note": "Kansai"}}))
    notes = full(env).get_json()["volume"]["notes"]
    assert list(notes) == ["しゃあない"]


def test_users_never_see_each_others_library(env):
    push(env, vol())
    env.who["sub"] = OTHER
    assert listing(env)["volumes"] == []
    assert full(env).get_json() == {"volume": None}


def test_page_ocr_round_trips_by_hash(env):
    block = {"text": "おばあちゃんの家…", "confidence": 95, "bbox": {"x0": 1, "y0": 2, "x1": 30, "y1": 90},
             "vertical": True, "lines": ["おばあちゃんの家…"], "fontSize": 22}
    res = env.post("/f-api/v1/manga/page-ocr", json={"pages": [
        {"hash": HASH, "blocks": [block, {"text": "", "bbox": {}}]},
        {"hash": "n1:namebased", "blocks": [block]},  # name-based hashes are not synced
    ]}, headers=AUTH)
    assert res.get_json()["stored"] == 1
    found = env.post("/f-api/v1/manga/page-ocr/lookup", json={"hashes": [HASH, HASH2]}, headers=AUTH).get_json()["pages"]
    assert list(found) == [HASH]
    assert found[HASH][0]["text"] == "おばあちゃんの家…" and found[HASH][0]["vertical"] is True
    assert len(found[HASH]) == 1, "an empty block is dropped"
    env.who["sub"] = OTHER
    assert env.post("/f-api/v1/manga/page-ocr/lookup", json={"hashes": [HASH]}, headers=AUTH).get_json()["pages"] == {}


def test_page_ocr_is_capped_per_user(env, monkeypatch):
    monkeypatch.setattr(ml, "MAX_PAGE_OCR_PER_USER", 2)
    for i, h in enumerate(["p1:" + c * 32 for c in "abc"]):
        env.clock["now"] = T + i
        env.post("/f-api/v1/manga/page-ocr", json={"pages": [{"hash": h, "blocks": [
            {"text": "x", "bbox": {"x0": 0, "y0": 0, "x1": 1, "y1": 1}}]}]}, headers=AUTH)
    hashes = sorted(d["hash"] for d in env.db["manga_page_ocr"].find({"userId": USER}))
    assert hashes == ["p1:" + "b" * 32, "p1:" + "c" * 32], "the oldest page goes first"


def test_payload_shape_errors(env):
    assert env.post("/f-api/v1/manga/library", json={"nope": 1}, headers=AUTH).status_code == 400
    assert env.post("/f-api/v1/manga/page-ocr/lookup", json={}, headers=AUTH).status_code == 400
