"""Guards for the account-free difficulty score (docs/WATCH_READINESS.md).

Run: .venv/bin/python -m pytest tests/test_media_difficulty.py -q  (from backend/flask)

"Words needed for 95%" is only honest if three things hold, and each one fails
silently:

  * names and one-offs (words the corpus never saw) must not count against the
    threshold, or every show with a cast list reads as "advanced";
  * the threshold has to be token-weighted - a rare word said once is not as
    costly as a common one said forty times;
  * a corpus too small to rank anything must say so instead of publishing noise.
"""
import sys
from pathlib import Path

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import modules.coverage_history as ch  # noqa: E402
import modules.media_difficulty as md  # noqa: E402
import modules.video_word_lists as vwl  # noqa: E402


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    db = mongomock.MongoClient()["library"]
    jp = db["video_word_lists"]
    monkeypatch.setattr(ch, "video_word_lists_collection", jp)
    monkeypatch.setattr(vwl, "video_word_lists_collection", jp)
    monkeypatch.setattr(ch, "corpus_cache_collection", db["coverage_corpus_cache"])
    monkeypatch.setattr(ch, "reading_word_lists_collection", db["reading_word_lists"])
    md._ranks_memo.clear()
    md._library_memo.clear()
    return db


@pytest.fixture
def client():
    app = Flask(__name__)
    app.register_blueprint(md.media_difficulty_bp)
    return app.test_client()


def ranks_for(*words):
    """Rank 1 is the first word given."""
    return {w: i + 1 for i, w in enumerate(words)}


def seed_videos(db, n, collection="video_word_lists", lang="jp", words=None):
    """n measured videos sharing one vocabulary, so ranks are deterministic:
    w0 is the most frequent word, w1 the next, and so on."""
    words = words or [["w%d" % i, 100 - i] for i in range(60)]
    for i in range(n):
        db[collection].insert_one({
            "videoId": ("v%010d" % i)[-11:],
            "lang": lang,
            "words": words,
            "totalTokens": sum(c for _, c in words),
        })


# ------------------------------------------------------------------ the maths

def test_threshold_is_token_weighted():
    ranks = ranks_for("common", "mid", "rare")
    # 90 tokens of the top word, 5 + 5 of the others: the top word alone
    # covers 90%, and the whole vocabulary is needed for anything above 95%.
    profile = md.difficulty_profile(
        [["common", 90], ["mid", 5], ["rare", 5]], ranks
    )
    assert profile["ready"]
    assert profile["wordsFor"] == {"90": 1, "95": 2, "98": 3}


def test_names_and_one_offs_do_not_count_against_the_threshold():
    ranks = ranks_for("a", "b")
    # 40 tokens of a cast name the corpus has never seen - under the allowance.
    profile = md.difficulty_profile([["a", 600], ["b", 400], ["田中", 40]], ranks)
    assert profile["wordsFor"]["95"] == 2
    assert profile["rarePct"] == round(40 * 100 / 1040, 1)


def test_content_beyond_the_corpus_reads_as_hard_not_easy():
    """Half the text unranked is not a cast list - it is vocabulary our
    spoken corpus never reaches (a Meiji novel, a legal drama)."""
    ranks = ranks_for("a")
    profile = md.difficulty_profile([["a", 50], ["zz", 50]], ranks)
    assert profile["wordsFor"]["95"] is None
    assert profile["band"] == "advanced"
    assert profile["curve"][-1]["pct"] == round(50 * 100 / 95, 1)


def test_too_short_is_reported_not_scored():
    profile = md.difficulty_profile([["a", 3]], ranks_for("a"))
    assert profile == {"ready": False, "reason": "too_short"}


def test_japanese_keys_are_underscore_normalized():
    ranks = ranks_for("無くす")
    assert md.difficulty_profile([["無くす_", 40]], ranks, "jp")["ready"]


def test_curve_reports_coverage_at_each_vocabulary_size():
    ranks = {"a": 1, "b": 1500, "c": 4000}
    profile = md.difficulty_profile([["a", 50], ["b", 30], ["c", 20]], ranks)
    curve = {p["words"]: p["pct"] for p in profile["curve"]}
    assert curve[1000] == 50.0
    assert curve[2000] == 80.0
    assert curve[3000] == 80.0
    assert curve[5000] == 100.0
    assert curve[12000] == 100.0


def test_bands():
    assert md.band_for(800) == "beginner"
    assert md.band_for(1500) == "beginner"
    assert md.band_for(2500) == "elementary"
    assert md.band_for(5000) == "intermediate"
    assert md.band_for(9000) == "upper_intermediate"
    assert md.band_for(20000) == "advanced"
    assert md.band_for(None) == "advanced"


def test_junk_rows_are_skipped():
    ranks = ranks_for("a")
    profile = md.difficulty_profile(
        [["a", 40], ["b"], "c", [None, 3], ["d", "x"], ["e", -4]], ranks
    )
    assert profile["ready"] and profile["rankedTokens"] == 40


# ------------------------------------------------------------------ endpoint

def test_profile_endpoint_rejects_an_empty_list(client):
    assert client.post("/f-api/v1/difficulty-profile", json={"words": []}).status_code == 400


def test_small_corpus_says_so_instead_of_publishing_noise(client, fresh):
    seed_videos(fresh, md.MIN_CORPUS_DOCS - 1)
    res = client.post("/f-api/v1/difficulty-profile", json={"words": [["w0", 50]]})
    assert res.status_code == 200
    assert res.get_json()["ready"] is False
    assert res.get_json()["reason"] == "corpus_small"


def test_profile_endpoint_ranks_against_the_platform_corpus(client, fresh):
    seed_videos(fresh, md.MIN_CORPUS_DOCS)
    res = client.post(
        "/f-api/v1/difficulty-profile",
        json={"lang": "jp", "words": [["w0", 95], ["w9", 5]]},
    ).get_json()
    assert res["ready"] and res["corpusDocs"] == md.MIN_CORPUS_DOCS
    assert res["wordsFor"]["90"] == 1
    assert res["wordsFor"]["98"] == 10


def test_other_languages_are_rejected(client):
    for lang in ("ko", "kr", "zh"):
        res = client.post("/f-api/v1/difficulty-profile", json={"lang": lang, "words": [["가다", 50]]})
        assert res.status_code == 400
        assert client.get(f"/f-api/v1/library-difficulty?lang={lang}").status_code == 400


# ------------------------------------------------------------------ library

def test_library_lists_measured_items_easiest_first(client, fresh):
    seed_videos(fresh, md.MIN_CORPUS_DOCS)
    fresh["video_word_lists"].insert_one({
        "videoId": "easyeasy123", "lang": "jp", "words": [["w0", 100]], "totalTokens": 100,
    })
    fresh["reading_word_lists"].insert_one({
        "key": "story-1", "title": "Story", "pTag": "N4",
        "words": [["w0", 40], ["w30", 40]], "totalTokens": 80,
    })
    res = client.get("/f-api/v1/library-difficulty").get_json()
    assert res["ready"]
    ids = [i["id"] for i in res["items"]]
    assert ids[0] == "easyeasy123"
    reading = next(i for i in res["items"] if i["type"] == "reading")
    assert reading["title"] == "Story" and reading["level"] == "N4"
    needs = [i["wordsFor95"] for i in res["items"]]
    assert needs == sorted(needs)


def test_library_scan_can_be_scoped_to_named_videos(client, fresh):
    seed_videos(fresh, md.MIN_CORPUS_DOCS)
    wanted = ("v%010d" % 3)[-11:]
    res = client.post("/f-api/v1/library-difficulty", json={"ids": [wanted, "not-an-id"]}).get_json()
    assert [i["id"] for i in res["items"] if i["type"] == "video"] == [wanted]
