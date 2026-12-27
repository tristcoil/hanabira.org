"""Regression tests for film subtitle parsing, storage shape, and readiness."""

import argparse
import sys
from collections import Counter
from pathlib import Path

import mongomock
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import modules.subtitle_library as library  # noqa: E402


def test_srt_and_ass_remove_cues_and_keep_japanese_dialogue():
    srt = "1\n00:00:01,000 --> 00:00:02,000\n<i>行きたい</i>\n\n2\n00:00:03,000 --> 00:00:04,000\n[音楽]\n"
    assert library.subtitle_lines(srt) == ["行きたい", "[音楽]"]
    ass = "[Events]\nDialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,{\\i1}ありがとう\\Nまたね"
    assert library.subtitle_lines(ass) == ["ありがとう またね"]


def test_derived_import_does_not_store_subtitle_text(monkeypatch, tmp_path):
    raw = "\n".join(f"{i}\n00:00:01,000 --> 00:00:02,000\n映画で話す秘密{i}\n" for i in range(1, 22))
    file = tmp_path / "movie.srt"
    file.write_text(raw, encoding="utf-8")
    database = mongomock.MongoClient()["library"]["subtitle_analyses"]
    monkeypatch.setattr(library, "collection", database)
    monkeypatch.setattr(library, "tokenize_subtitle_words", lambda lines: (Counter({"映画": 12, "話す": 8}), Counter({"映画": 12, "話す": 8})))
    monkeypatch.setattr(library, "analyze_grammar", lambda lines: ([{"title": "～ている", "level": "JLPT_N5", "count": 2, "explanation": ""}], "estimated"))
    args = argparse.Namespace(file=str(file), jimaku_entry=None, title="Test movie", id="movie-1", year=2024,
                              kind="movie", episode=None, audio_language="ja", watch_url=None, poster_url=None, backdrop_url=None,
                              source="manual", source_url=None, tmdb_id=None, skip_grammar=False)
    library.import_file(args)
    doc = database.find_one({"id": "movie-1"}, {"_id": 0})
    assert doc["totalTokens"] == 20
    assert doc["lexicalTokens"] == 20
    assert doc["subtitleLines"] == 21
    assert doc["grammar"][0]["title"] == "～ている"
    assert "映画で話す秘密" not in str(doc)
    assert "subtitle" not in doc and "text" not in doc


def test_tmdb_poster_enrichment_uses_exact_id_and_keeps_manual_override(monkeypatch, tmp_path):
    raw = "\n".join(f"{i}\n00:00:01,000 --> 00:00:02,000\n映画の話{i}\n" for i in range(1, 22))
    file = tmp_path / "movie.srt"
    file.write_text(raw, encoding="utf-8")
    database = mongomock.MongoClient()["library"]["subtitle_analyses"]
    monkeypatch.setattr(library, "collection", database)
    monkeypatch.setattr(library, "tokenize_subtitle_words", lambda lines: (Counter({"映画": 20}), Counter({"映画": 20})))
    monkeypatch.setenv("TMDB_READ_TOKEN", "test-token")

    class Response:
        def raise_for_status(self):
            pass

        def json(self):
            return {"poster_path": "/poster.jpg", "backdrop_path": "/backdrop.jpg", "overview": "A movie.",
                    "release_date": "1988-07-16", "runtime": 124, "genres": [{"name": "Animation"}]}

    calls = []

    def fake_get(url, **kwargs):
        calls.append((url, kwargs))
        return Response()

    monkeypatch.setattr(library.requests, "get", fake_get)
    args = argparse.Namespace(file=str(file), jimaku_entry=None, title="Test movie", id="movie-2", year=None,
                              kind="movie", episode=None, audio_language="ja", watch_url=None,
                              poster_url="https://example.com/custom.jpg", backdrop_url=None, source="manual",
                              source_url=None, tmdb_id="movie:47", skip_grammar=True)
    library.import_file(args)
    doc = database.find_one({"id": "movie-2"})
    assert calls[0][0] == "https://api.themoviedb.org/3/movie/47"
    assert calls[0][1]["headers"]["Authorization"] == "Bearer test-token"
    assert doc["posterUrl"] == "https://example.com/custom.jpg"
    assert doc["backdropUrl"] == "https://image.tmdb.org/t/p/w780/backdrop.jpg"
    assert doc["year"] == 1988 and doc["runtimeMinutes"] == 124


def test_poster_backfill_keeps_existing_word_analysis(monkeypatch):
    database = mongomock.MongoClient()["library"]["subtitle_analyses"]
    database.insert_one({"id": "old", "tmdbId": "movie:47", "posterUrl": None,
                         "words": [["映画", 12]], "totalTokens": 12})
    monkeypatch.setattr(library, "collection", database)
    monkeypatch.setattr(library, "tmdb_metadata", lambda _: {"posterUrl": "https://image.tmdb.org/t/p/w500/poster.jpg", "year": 1988})
    assert library.enrich_posters()["updated"] == 1
    doc = database.find_one({"id": "old"})
    assert doc["posterUrl"].endswith("/poster.jpg")
    assert doc["words"] == [["映画", 12]] and doc["totalTokens"] == 12


def test_jimaku_import_uses_entry_tmdb_id_for_poster(monkeypatch):
    database = mongomock.MongoClient()["library"]["subtitle_analyses"]
    monkeypatch.setattr(library, "collection", database)
    monkeypatch.setenv("JIMAKU_API_KEY", "test-key")
    monkeypatch.setattr(library, "analyze_subtitle", lambda *_args, **_kwargs: {
        "words": [["映画", 2]], "totalTokens": 2, "subtitleLines": 20,
        "grammar": [], "grammarStatus": "not_analyzed", "sourceHash": "hash", "analyzedAt": "now", "version": 1,
    })
    monkeypatch.setattr(library, "tmdb_metadata", lambda media_id: {
        "posterUrl": "https://image.tmdb.org/t/p/w500/akira.jpg", "metadataSource": "TMDB"
    } if media_id == "movie:149" else {})

    class Response:
        def __init__(self, data=None, content=b""):
            self.data, self.content = data, content

        def raise_for_status(self):
            pass

        def json(self):
            return self.data

    def fake_get(url, **_kwargs):
        if url.endswith("/files"):
            return Response([{"name": "AKIRA.ja.srt", "url": "/entry/2132/download/AKIRA.ja.srt"}])
        if url.endswith("/api/entries/2132"):
            return Response({"tmdb_id": "movie:149", "anilist_id": 47})
        return Response(content="映画 映画".encode())

    monkeypatch.setattr(library.requests, "get", fake_get)
    args = argparse.Namespace(file=None, jimaku_entry=2132, jimaku_file="AKIRA.ja.srt", title="AKIRA",
                              id="akira", year=1988, kind="movie", episode=None, audio_language="ja",
                              watch_url=None, poster_url=None, backdrop_url=None, source="manual", source_url=None,
                              tmdb_id=None, skip_grammar=True)
    library.import_file(args)
    doc = database.find_one({"id": "akira"})
    assert doc["tmdbId"] == "movie:149"
    assert doc["posterUrl"].endswith("/akira.jpg")
    assert doc["source"] == "jimaku"


def test_word_targets_are_frequency_weighted_and_cap_at_100():
    doc = {"totalTokens": 100, "words": [["知る", 70], ["映画", 15], ["話す", 10], ["珍しい", 5]],
           "grammar": [{"title": "～ている", "count": 4}, {"title": "～かもしれない", "count": 2}]}
    result = library.score_analysis(doc, {"知る"}, {"話す"}, {"～ている"})
    assert result["coveragePct"] == 70
    assert result["warmingPct"] == 10
    assert [row["word"] for row in result["wordsToTarget"]] == ["映画", "話す"]
    assert result["targetReachableWith100"] is True
    assert [row["title"] for row in result["grammarGaps"]] == ["～かもしれない"]


def test_recommendations_exclude_glue_fragments_and_legacy_character_names():
    doc = {"id": "jimaku-movie-440", "totalTokens": 1000, "words": [
        ["の", 446], ["三葉", 196], ["瀧", 187], ["ぬ", 139],
        ["する", 115], ["映画", 44], ["約束", 24], ["あ", 20],
    ], "grammar": []}
    result = library.score_analysis(doc, set(), set(), set())
    assert [row["word"] for row in result["wordsToTarget"]] == ["映画", "約束"]
    assert result["unknownWords"] == 2
    assert result["vocabularyTokens"] == 68
    assert result["wordsToTarget"][0]["gainPct"] == 64.71


def test_part_of_speech_filter_keeps_content_words_and_drops_names(monkeypatch):
    monkeypatch.setattr(library, "tagger", None)

    class Response:
        def raise_for_status(self):
            pass

        def json(self):
            return [
                ["三葉", "名詞", "固有名詞", "人名", "名", "*", "*", "三葉"],
                ["の", "助詞", "連体化", "*", "*", "*", "*", "の"],
                ["ぬ", "助動詞", "*", "*", "*", "*", "*", "ぬ"],
                ["映画", "名詞", "一般", "*", "*", "*", "*", "映画"],
                ["話した", "動詞", "自立", "*", "*", "*", "*", "話す"],
            ]

    monkeypatch.setattr(library.requests, "post", lambda *_args, **_kwargs: Response())
    all_words, vocabulary = library.tokenize_subtitle_words(["三葉の映画を話した"])
    assert all_words["三葉"] == 1 and all_words["の"] == 1
    assert vocabulary == Counter({"映画": 1, "話す": 1})


def test_rejects_too_short_tracks_without_persisting(monkeypatch):
    with pytest.raises(ValueError, match="Too few"):
        library.analyze_subtitle("1\n00:00:01,000 --> 00:00:02,000\nこんにちは")


def test_seed_retries_only_missing_or_grammarless_titles(monkeypatch):
    import scripts.seed_subtitle_library as seed

    database = mongomock.MongoClient()["library"]["subtitle_analyses"]
    first, second = seed.MOVIES[0][0], seed.MOVIES[1][0]
    database.insert_many([
        {"id": f"jimaku-movie-{first}", "grammarStatus": "estimated"},
        {"id": f"jimaku-movie-{second}", "grammarStatus": "unavailable"},
    ])
    imported = []
    monkeypatch.setattr(seed, "collection", database)
    monkeypatch.setattr(seed, "enrich_posters", lambda: {"updated": 0})
    monkeypatch.setattr(seed, "seed_one", lambda entry_id, *rest: imported.append(entry_id))

    stats = seed.seed_missing(limit=3)

    assert imported == [second, seed.MOVIES[2][0]]
    assert stats == {"imported": 2, "skipped": 1, "failed": 0, "postersAdded": 0}
