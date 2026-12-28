"""Guards for the in-memory sentence corpus (modules/sentence_corpus.py).

Run: .venv/bin/python -m pytest tests/ -q  (from backend/flask)

Same contract as test_jlpt_levels: an unreachable express yields an EMPTY
corpus (callers hide the feature) and is not hammered; a good load survives a
later failure; and sentence_bank, which used to read an empty local
collection, now really sees the bank.
"""
import sys
import time
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import modules.sentence_corpus as sc  # noqa: E402
import modules.sentence_bank as sb  # noqa: E402


@pytest.fixture(autouse=True)
def cold(monkeypatch):
    monkeypatch.setattr(sc, "_cache", {"at": 0.0, "failed_at": None, "rows": []})


PAYLOAD = {
    "sentences": [
        {"id": "1", "jp": "猫を見る", "en": "I see a cat", "audio": "a.mp3", "key": "猫", "words": ["猫", "を", "見る"]},
        {"id": "2", "jp": "猫を見る", "en": "dup", "audio": None, "key": "猫", "words": ["猫", "を", "見る"]},
        {"id": "3", "jp": "untokenized", "en": "x", "words": []},
    ],
    "vocabexamples": [
        {"id": "9", "jp": "新しい本", "en": "a new book", "key": "新しい", "level": "JLPT_N5", "words": ["新しい", "本"]},
    ],
}


def test_loads_and_dedupes_from_express(monkeypatch):
    monkeypatch.setattr(sc, "_fetch", lambda: PAYLOAD)

    rows = sc.rows()

    assert [r["jp"] for r in rows] == ["猫を見る", "新しい本"]     # duplicate and untokenized dropped
    assert rows[0]["words"] == frozenset({"猫", "を", "見る"})
    assert rows[1]["source"] == "example" and rows[1]["level"] == "JLPT_N5"


def test_unreachable_express_yields_empty_never_raises(monkeypatch):
    def boom():
        raise ConnectionError("down")
    monkeypatch.setattr(sc, "_fetch", boom)

    assert sc.rows() == []


def test_a_failure_backs_off_instead_of_hammering(monkeypatch):
    calls = []
    def boom():
        calls.append(1)
        raise ConnectionError("down")
    monkeypatch.setattr(sc, "_fetch", boom)

    for _ in range(5):
        sc.rows()

    assert len(calls) == 1


def test_a_stale_corpus_survives_a_failed_refresh(monkeypatch):
    monkeypatch.setattr(sc, "_fetch", lambda: PAYLOAD)
    assert len(sc.rows()) == 2
    sc._cache["at"] = time.monotonic() - sc._TTL_SECONDS - 1   # stale
    def boom():
        raise ConnectionError("down")
    monkeypatch.setattr(sc, "_fetch", boom)

    assert len(sc.rows()) == 2


def test_sentence_bank_now_reads_the_corpus(monkeypatch):
    monkeypatch.setattr(sc, "_fetch", lambda: PAYLOAD)

    bank = sb._load_bank()

    assert bank[0]["original"] == "猫を見る" and bank[0]["audio"] == "a.mp3"
    assert bank[0]["words"] == frozenset({"猫", "を", "見る"})


def test_legacy_underscore_keys_are_normalised(monkeypatch):
    monkeypatch.setattr(sc, "_fetch", lambda: {"sentences": [
        {"id": "1", "jp": "愛用している", "key": "愛用する_", "words": ["愛用", "する"]}], "vocabexamples": []})

    assert sc.rows()[0]["key"] == "愛用する"
