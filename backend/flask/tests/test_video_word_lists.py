"""Tests for the video word lists that /comprehensible ranks.

Run: .venv/bin/python -m pytest tests/ -q  (from backend/flask)

Two things went wrong here and both were silent, which is why they are pinned
by tests rather than by a comment:

  1. `words` was capped at 500 rows while `totalTokens` counted every token, so
     a long video's coverage could never reach 100% - it topped out in the high
     80s, below the "just right" floor, and long videos became unrecommendable.
  2. Nothing but a manual "Score for me" click ever created a row, so the
     library /comprehensible ranks was a fraction of the subtitle cache.
"""
import sys
from pathlib import Path
from collections import Counter

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.video_word_lists as vwl  # noqa: E402
import modules.coverage_history as ch  # noqa: E402

USER = "user|learner-1"
CATALOG_ID = "aaaaaaaaaaa"
STRANGER_ID = "bbbbbbbbbbb"


def srt(lines):
    """Minimal well-formed SRT around the given dialogue lines."""
    out = []
    for i, line in enumerate(lines, start=1):
        out.append(str(i))
        out.append("00:00:%02d,000 --> 00:00:%02d,000" % (i % 60, (i + 1) % 60))
        out.append(line)
        out.append("")
    return "\n".join(out)


def long_track(distinct=1200):
    """A track with `distinct` distinct words - well past the old 500 cap.

    Word 0 is repeated heavily and the tail appears once, which is the shape of
    real speech and the shape that made the truncation bug invisible.
    """
    lines = ["語0 " * 50]
    lines += ["語%d" % i for i in range(1, distinct)]
    return srt(lines)


@pytest.fixture(autouse=True)
def fresh(monkeypatch, tmp_path):
    """In-memory Mongo, a temp subtitle dir, and a deterministic tokenizer."""
    mock_client = mongomock.MongoClient()
    collection = mock_client["library"]["video_word_lists"]
    monkeypatch.setattr(vwl, "video_word_lists_collection", collection)
    monkeypatch.setattr(ch, "video_word_lists_collection", collection)
    monkeypatch.setattr(vwl, "SUBTITLES_DIR", str(tmp_path))

    # No MeCab and no dictionary service in the test environment - split on
    # whitespace instead, which keeps the counts exact and checkable.
    monkeypatch.setattr(vwl, "tagger", None)
    monkeypatch.setattr(
        vwl,
        "tokenize_dictionary_service",
        lambda lines: Counter(w for line in lines for w in line.split()),
    )
    return mock_client, collection, tmp_path


def write_subtitle(tmp_path, video_id, content):
    (tmp_path / f"{video_id}_ja.srt").write_text(content, encoding="utf-8")


# ---------------------------------------------------------------- truncation

def test_long_track_keeps_every_word_so_coverage_can_reach_100(fresh):
    """The stored counts must add up to totalTokens, or pct is capped below it."""
    _, collection, tmp_path = fresh
    write_subtitle(tmp_path, CATALOG_ID, long_track())

    doc = vwl.build_word_list(CATALOG_ID)

    assert len(doc["words"]) == 1200
    assert sum(count for _, count in doc["words"]) == doc["totalTokens"]


def test_stored_words_stay_under_the_cap(fresh):
    _, _, tmp_path = fresh
    write_subtitle(tmp_path, CATALOG_ID, long_track(distinct=vwl.MAX_WORDS + 500))

    doc = vwl.build_word_list(CATALOG_ID)

    assert len(doc["words"]) == vwl.MAX_WORDS


def test_missing_subtitle_is_not_an_error(fresh):
    assert vwl.build_word_list(CATALOG_ID) is None


def test_outdated_row_survives_a_deleted_subtitle(fresh):
    """No SRT left to rebuild from - keep the stale row, don't 404 the video."""
    _, collection, _ = fresh
    collection.insert_one(
        {"videoId": CATALOG_ID, "words": [["\u8a9e0", 50]], "totalTokens": 60, "lang": "jp"}
    )

    doc = vwl.build_word_list(CATALOG_ID)

    assert doc is not None and doc["videoId"] == CATALOG_ID


# ------------------------------------------------------------------ rebuilds

def test_current_row_is_served_without_retokenizing(fresh, monkeypatch):
    _, collection, tmp_path = fresh
    write_subtitle(tmp_path, CATALOG_ID, long_track(distinct=10))
    vwl.build_word_list(CATALOG_ID)

    monkeypatch.setattr(
        vwl, "tokenize_dictionary_service",
        lambda lines: pytest.fail("rebuilt a current row"),
    )
    assert vwl.build_word_list(CATALOG_ID)["videoId"] == CATALOG_ID


def test_v1_row_is_rebuilt_in_place(fresh):
    """A row from before the cap was raised understates coverage - replace it."""
    _, collection, tmp_path = fresh
    collection.insert_one({
        "videoId": CATALOG_ID,
        "words": [["語0", 50]],          # truncated
        "totalTokens": 1249,             # counted the whole track
        "lang": "jp",
    })
    write_subtitle(tmp_path, CATALOG_ID, long_track())

    doc = vwl.build_word_list(CATALOG_ID)

    assert doc["version"] == vwl.WORD_LIST_VERSION
    assert sum(count for _, count in doc["words"]) == doc["totalTokens"]
    assert collection.count_documents({"videoId": CATALOG_ID}) == 1


# ------------------------------------------------------------------ backfill

def test_backfill_covers_every_cached_subtitle(fresh):
    _, collection, tmp_path = fresh
    write_subtitle(tmp_path, CATALOG_ID, long_track(distinct=5))
    write_subtitle(tmp_path, STRANGER_ID, long_track(distinct=7))
    (tmp_path / "short_ja.srt").write_text("junk", encoding="utf-8")
    (tmp_path / f"{CATALOG_ID}_en.srt").write_text("junk", encoding="utf-8")

    stats = vwl.backfill_word_lists()

    assert stats["seen"] == 2 and stats["built"] == 2 and stats["failed"] == 0
    assert collection.count_documents({}) == 2


def test_backfill_is_cheap_on_a_second_run(fresh, monkeypatch):
    _, _, tmp_path = fresh
    write_subtitle(tmp_path, CATALOG_ID, long_track(distinct=5))
    vwl.backfill_word_lists()

    monkeypatch.setattr(
        vwl, "tokenize_dictionary_service",
        lambda lines: pytest.fail("re-tokenized a current row"),
    )
    assert vwl.backfill_word_lists() == {
        "seen": 1, "built": 0, "rebuilt": 0, "failed": 0, "pending": 0,
    }


# -------------------------------------------------------- ranking is scoped

@pytest.fixture
def ranked(monkeypatch):
    """A signed-in client for /f-api/v1/comprehensible-content."""
    app = Flask(__name__)
    app.register_blueprint(ch.coverage_history_bp)
    app.testing = True

    token = f"token::{USER}"
    monkeypatch.setattr(auth, "resolve_user", lambda t: {"sub": USER})
    monkeypatch.setattr(ch, "known_word_set", lambda sub: {"語0"})
    monkeypatch.setattr(ch, "warming_word_set", lambda sub: set())
    monkeypatch.setattr(ch, "reading_word_lists_collection",
                        mongomock.MongoClient()["library"]["reading_word_lists"])

    client = app.test_client()
    client.environ_base["HTTP_AUTHORIZATION"] = f"Bearer {token}"
    return client


def seed_scored_video(collection, video_id):
    """A video the seeded learner understands ~93% of."""
    collection.insert_one({
        "videoId": video_id,
        "words": [["語0", 93], ["語1", 7]],
        "totalTokens": 100,
        "lang": "jp",
        "version": vwl.WORD_LIST_VERSION,
    })


def test_post_ids_scopes_the_scan_to_what_the_page_can_name(fresh, ranked):
    """Videos other people cached must not eat the caller's result slots."""
    _, collection, _ = fresh
    seed_scored_video(collection, CATALOG_ID)
    seed_scored_video(collection, STRANGER_ID)

    body = ranked.post(
        "/f-api/v1/comprehensible-content?ideal=93&limit=10&min=35",
        json={"ids": [CATALOG_ID]},
    ).get_json()

    assert [i["id"] for i in body["items"]] == [CATALOG_ID]


def test_get_still_ranks_the_whole_library(fresh, ranked):
    _, collection, _ = fresh
    seed_scored_video(collection, CATALOG_ID)
    seed_scored_video(collection, STRANGER_ID)

    body = ranked.get(
        "/f-api/v1/comprehensible-content?ideal=93&limit=10&min=35"
    ).get_json()

    assert len(body["items"]) == 2


def test_a_mining_heavy_learner_still_gets_something(fresh, ranked, monkeypatch):
    """The reported prod case: lots mined and flipped, only a little marked
    known. Everything scores below the floor - but an empty page reads as a
    broken feature, so hand back the closest matches and say why."""
    _, collection, _ = fresh
    monkeypatch.setattr(ch, "known_word_set", lambda sub: {"\u8a9e0"})
    monkeypatch.setattr(ch, "warming_word_set", lambda sub: {"w%d" % i for i in range(1840)})
    collection.insert_one({
        "videoId": CATALOG_ID,
        "words": [["\u8a9e0", 12], ["\u8a9e1", 88]],   # 12% known
        "totalTokens": 100,
        "lang": "jp",
        "version": vwl.WORD_LIST_VERSION,
    })

    body = ranked.post(
        "/f-api/v1/comprehensible-content?ideal=93&limit=10&min=35",
        json={"ids": [CATALOG_ID]},
    ).get_json()

    assert [i["id"] for i in body["items"]] == [CATALOG_ID]
    d = body["diagnostics"]
    assert d["reason"] == "all_below_floor" and d["belowFloor"] is True
    assert d["bestPct"] == 12.0 and d["floor"] == 35
    # The number that actually explains this learner's empty page.
    assert d["warmingWords"] == 1840


def test_a_measured_library_reports_ok(fresh, ranked):
    _, collection, _ = fresh
    seed_scored_video(collection, CATALOG_ID)

    body = ranked.post(
        "/f-api/v1/comprehensible-content?ideal=93&limit=10&min=35",
        json={"ids": [CATALOG_ID]},
    ).get_json()

    d = body["diagnostics"]
    assert d["reason"] == "ok" and d["belowFloor"] is False
    assert d["videosScored"] == 1 and d["bestPct"] == 93.0


def test_an_unmeasured_library_says_so_rather_than_nothing(fresh, ranked):
    """No word lists at all is a completely different message to the learner
    than "nothing is at your level"."""
    body = ranked.post(
        "/f-api/v1/comprehensible-content?ideal=93&limit=10&min=35",
        json={"ids": [CATALOG_ID]},
    ).get_json()

    assert body["items"] == []
    assert body["diagnostics"]["reason"] == "nothing_measured"


def test_no_known_words_still_reports_the_warming_tier(fresh, ranked, monkeypatch):
    """Mined-but-never-marked-known is the most likely cause of an empty page,
    so the number has to survive the early exit."""
    monkeypatch.setattr(ch, "known_word_set", lambda sub: set())
    monkeypatch.setattr(ch, "warming_word_set", lambda sub: {"a", "b", "c"})

    body = ranked.post(
        "/f-api/v1/comprehensible-content?ideal=93&limit=10&min=35",
        json={"ids": [CATALOG_ID]},
    ).get_json()

    d = body["diagnostics"]
    assert d["reason"] == "no_known_words" and d["warmingWords"] == 3


def test_diagnostics_report_the_measurement_backlog(fresh, ranked, tmp_path):
    """"212 cached, 43 measured" is the honest answer to "I have 200 videos"."""
    _, collection, subs = fresh
    for i in range(4):
        write_subtitle(subs, "vid%08d" % i, long_track(distinct=3))
    seed_scored_video(collection, CATALOG_ID)

    body = ranked.post(
        "/f-api/v1/comprehensible-content?ideal=93&limit=10&min=35",
        json={"ids": [CATALOG_ID]},
    ).get_json()

    d = body["diagnostics"]
    assert d["subtitlesCached"] == 4 and d["measured"] == 1 and d["pending"] == 3


def test_empty_id_list_is_not_read_as_zero_videos(fresh, ranked):
    _, collection, _ = fresh
    seed_scored_video(collection, CATALOG_ID)

    body = ranked.post(
        "/f-api/v1/comprehensible-content?ideal=93&limit=10&min=35",
        json={"ids": []},
    ).get_json()

    assert len(body["items"]) == 1


def test_backfill_caps_each_pass_and_reports_the_rest(fresh):
    """An uncapped v1 migration would hammer the tokenizer at container boot."""
    _, collection, tmp_path = fresh
    for i in range(5):
        write_subtitle(tmp_path, "vid%08d" % i, long_track(distinct=3))

    stats = vwl.backfill_word_lists(limit=2)

    assert stats["seen"] == 5 and stats["built"] == 2 and stats["pending"] == 3
    assert collection.count_documents({}) == 2
    # The next pass picks up where this one stopped.
    assert vwl.backfill_word_lists(limit=2)["built"] == 2


def test_concurrent_requests_for_one_video_build_it_once(fresh, monkeypatch):
    """server.py fires this hook on every subtitle read - a burst for one video
    must not start a thread and a duplicate tokenizer pass each."""
    import threading

    _, _, tmp_path = fresh
    write_subtitle(tmp_path, CATALOG_ID, long_track(distinct=5))
    started, release = [], threading.Event()

    def slow(lines):
        started.append(1)
        release.wait(5)
        return Counter(w for line in lines for w in line.split())

    monkeypatch.setattr(vwl, "tokenize_dictionary_service", slow)
    for _ in range(5):
        vwl.ensure_word_list_async(CATALOG_ID)
    while not started:
        pass
    release.set()
    for t in threading.enumerate():
        if t.name.startswith("word-list-"):
            t.join(timeout=5)

    assert started == [1]


def test_the_guard_clears_so_a_later_rebuild_can_run(fresh):
    """A one-shot guard would wedge the video out of every future build."""
    import threading

    _, _, tmp_path = fresh
    write_subtitle(tmp_path, CATALOG_ID, long_track(distinct=5))

    def drain():
        for t in threading.enumerate():
            if t.name.startswith("word-list-"):
                t.join(timeout=5)

    vwl.ensure_word_list_async(CATALOG_ID)
    drain()
    assert CATALOG_ID not in vwl._inflight


def test_an_unmeasured_library_is_not_reported_as_below_floor(fresh, ranked):
    """"belowFloor" drives copy about how close you are - meaningless when
    nothing was scored at all."""
    body = ranked.post(
        "/f-api/v1/comprehensible-content?ideal=93&limit=10&min=35",
        json={"ids": [CATALOG_ID]},
    ).get_json()

    assert body["diagnostics"]["belowFloor"] is False
