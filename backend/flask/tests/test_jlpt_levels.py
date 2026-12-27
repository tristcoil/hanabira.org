"""Express-backed JLPT reference index (modules/jlpt_levels.py).

Run: .venv/bin/python -m pytest tests/ -q  (from backend/flask)

Why this module exists: the Tanos lists live in express-db's mongod, and
flask runs its own. Every flask module that queried
`zenRelationshipsAutomated.tanoswords` directly was reading an empty
collection and reporting a plausible zero - /my-knowledge showed "0 / 0" on
every JLPT bar, /f-api/v1/almost-readable returned nothing, ever, and the
daily snapshot persisted zeroed byJlpt into coverage history.

The failure mode that matters is the silent one, so these tests pin that an
unreachable express yields *nothing* (callers hide the feature) and never
zeros (callers render a broken-looking page).
"""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from modules import jlpt_levels  # noqa: E402


def word(original, simplified="", english="", p_tag="JLPT_N5"):
    return {
        "vocabulary_original": original,
        "vocabulary_simplified": simplified,
        "vocabulary_english": english,
        "p_tag": p_tag,
    }


class FakeResponse:
    def __init__(self, payload, status=200):
        self._payload = payload
        self.status_code = status

    def json(self):
        return self._payload

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(f"HTTP {self.status_code}")


@pytest.fixture(autouse=True)
def clean_cache():
    """Every test starts with a cold index."""
    jlpt_levels._cache.update(
        {"at": 0.0, "failed_at": None, "level_of": {}, "meaning_of": {}, "reading_of": {},
         "entries": {}, "kanji_reading": {}, "grammar_total": {}}
    )
    yield


def install(monkeypatch, words_by_level, kanji=None, grammar=None, fail=False):
    def fake_get(url, params=None, timeout=None):
        if fail:
            raise RuntimeError("express unreachable")
        level = (params or {}).get("p_tag")
        if url.endswith("/tanos_words"):
            return FakeResponse({"words": words_by_level.get(level, [])})
        if url.endswith("/kanji"):
            rows = (kanji or {}).get(level)
            return FakeResponse(rows, 200) if rows else FakeResponse({}, 404)
        if url.endswith("/grammar-titles"):
            titles = (grammar or {}).get(level)
            return FakeResponse({"titles": titles}) if titles else FakeResponse({}, 400)
        raise AssertionError(f"unexpected url {url}")

    monkeypatch.setattr(jlpt_levels.requests, "get", fake_get)


class TestUnreachableExpressDegradesToNothing:
    def test_totals_are_empty_not_zeroed(self, monkeypatch):
        """{} lets a caller hide the bars; {"N5": 0} renders "0 / 0"."""
        install(monkeypatch, {}, fail=True)
        assert jlpt_levels.level_totals() == {}

    def test_known_by_level_is_none(self, monkeypatch):
        install(monkeypatch, {}, fail=True)
        assert jlpt_levels.known_by_level({"水"}) is None

    def test_lookups_return_nothing_without_raising(self, monkeypatch):
        install(monkeypatch, {}, fail=True)
        assert jlpt_levels.level_of("水") is None
        assert jlpt_levels.levels_for(["水"]) == {}
        assert jlpt_levels.meaning_of("水") is None
        assert jlpt_levels.words_in_level("JLPT_N5") == []
        assert jlpt_levels.kanji_readings_for(["水"]) == {}

    def test_an_empty_express_is_treated_as_unavailable(self, monkeypatch):
        """Every level answering with zero rows is a broken source, not a
        vocabulary of nothing."""
        install(monkeypatch, {lvl: [] for lvl in jlpt_levels.LEVELS})
        assert jlpt_levels.level_totals() == {}
        assert jlpt_levels.known_by_level({"水"}) is None


class TestIndexing:
    @pytest.fixture(autouse=True)
    def data(self, monkeypatch):
        install(
            monkeypatch,
            {
                "JLPT_N5": [
                    word("水", "みず", "water", "JLPT_N5"),
                    word("勉強", "べんきょうする", "to study", "JLPT_N5"),
                    word("水", "みず", "water", "JLPT_N5"),  # repeats across batches
                ],
                "JLPT_N3": [word("勉強", "べんきょう", "study", "JLPT_N3")],
            },
            kanji={"JLPT_N5": [{"kanji": "学", "reading": "ガク"}]},
            grammar={"JLPT_N5": ["a", "b", "c"]},
        )

    def test_totals_count_distinct_headwords(self):
        """勉強 appears twice in N5's rows; the denominator counts it once."""
        assert jlpt_levels.level_totals()["N5"] == 2

    def test_hardest_level_wins_for_a_word_listed_twice(self):
        """勉強 is N5 as べんきょうする and N3 as べんきょう - the rule every
        call site already applied keeps the harder N3."""
        assert jlpt_levels.level_of("勉強") == "JLPT_N3"
        assert jlpt_levels.level_of("勉強", short=True) == "N3"

    def test_both_spellings_resolve(self):
        assert jlpt_levels.level_of("みず", short=True) == "N5"
        assert jlpt_levels.meaning_of("みず") == "water"

    def test_levels_for_omits_unlisted_words(self):
        assert jlpt_levels.levels_for(["水", "ZZZ"]) == {"水": "N5"}

    def test_meanings_for_omits_words_without_a_gloss(self):
        assert jlpt_levels.meanings_for(["水", "ZZZ"]) == {"水": "water"}

    def test_known_counts_either_spelling(self):
        """Declaring the kana form must count for the headword."""
        assert jlpt_levels.known_by_level({"べんきょう"})["N3"]["known"] == 1
        assert jlpt_levels.known_by_level({"勉強"})["N3"]["known"] == 1

    def test_membership_is_per_level_not_deduped(self):
        """勉強 sits in both lists, so it counts toward both denominators."""
        by_level = jlpt_levels.known_by_level({"勉強"})
        assert by_level["N5"]["known"] == 1
        assert by_level["N3"]["known"] == 1

    def test_unknown_words_count_for_nothing(self):
        assert jlpt_levels.known_by_level({"ZZZ"})["N5"]["known"] == 0

    def test_words_in_level_is_distinct_and_ordered(self):
        assert jlpt_levels.words_in_level("JLPT_N5") == ["水", "勉強"]

    def test_kanji_readings(self):
        assert jlpt_levels.kanji_readings_for(["学", "水"]) == {"学": "ガク"}

    def test_grammar_totals(self):
        assert jlpt_levels.grammar_totals() == {"JLPT_N5": 3}


class TestVariantSpellings:
    """Tanos joins variant spellings with "/" in one cell - "川/河",
    "いい/よい", "堅/硬/固い" (20 rows across the five lists). Indexed raw, none
    of them can ever match a learner's word, so those headwords were
    invisible: no JLPT badge, never credited in coverage, and
    /almost-readable would offer the literal string "川/河" as vocabulary."""

    @pytest.fixture(autouse=True)
    def data(self, monkeypatch):
        install(monkeypatch, {"JLPT_N5": [
            word("川/河", "かわ", "river", "JLPT_N5"),
            word("堅/硬/固い", "かたい", "hard", "JLPT_N5"),
            word("勉強", "べんきょう", "to study", "JLPT_N5"),
        ]})

    @pytest.mark.parametrize("spelling", ["川", "河", "堅", "硬", "固い"])
    def test_every_spelling_resolves(self, spelling):
        assert jlpt_levels.level_of(spelling, short=True) == "N5"
        assert jlpt_levels.meaning_of(spelling) is not None

    def test_the_raw_joined_cell_is_not_a_word(self):
        assert "川/河" not in jlpt_levels.words_in_level("JLPT_N5")
        assert jlpt_levels.words_in_level("JLPT_N5") == ["川", "堅", "勉強"]

    @pytest.mark.parametrize("spelling", ["川", "河"])
    def test_any_spelling_earns_the_credit(self, spelling):
        assert jlpt_levels.known_by_level({spelling})["N5"]["known"] == 1

    def test_knowing_both_spellings_is_still_one_word(self):
        assert jlpt_levels.known_by_level({"川", "河"})["N5"]["known"] == 1

    def test_a_variant_row_is_one_headword_in_the_denominator(self):
        """川 and 河 are one word spelled two ways, not two words to learn."""
        assert jlpt_levels.level_totals()["N5"] == 3


class TestPartialSourcesAreTolerated:
    def test_a_404_kanji_level_is_not_an_error(self, monkeypatch):
        """N2/N1 kanji were never seeded; express answers 404 for them."""
        install(monkeypatch, {"JLPT_N5": [word("水", "みず", "water")]}, kanji={})
        assert jlpt_levels.level_totals()["N5"] == 1
        assert jlpt_levels.kanji_readings_for(["学"]) == {}

    def test_vocabulary_survives_when_grammar_is_unavailable(self, monkeypatch):
        install(monkeypatch, {"JLPT_N5": [word("水", "みず", "water")]}, grammar={})
        assert jlpt_levels.level_totals()["N5"] == 1
        assert jlpt_levels.grammar_totals() == {}


class TestCaching:
    def test_one_fetch_serves_many_lookups(self, monkeypatch):
        calls = []
        install(monkeypatch, {"JLPT_N5": [word("水", "みず", "water")]})
        inner = jlpt_levels.requests.get

        def counting(url, params=None, timeout=None):
            calls.append(url)
            return inner(url, params=params, timeout=timeout)

        monkeypatch.setattr(jlpt_levels.requests, "get", counting)
        for _ in range(50):
            jlpt_levels.level_of("水")
        # 5 vocabulary levels + 3 kanji levels + 5 grammar levels, fetched once.
        assert len(calls) == len(jlpt_levels.LEVELS) + len(jlpt_levels.KANJI_LEVELS) + len(jlpt_levels.LEVELS)

    def test_a_down_express_is_not_retried_on_every_request(self, monkeypatch):
        """The bug this guards: `at` is only set on success, so without a
        failure backoff every request re-ran five timing-out HTTP calls and
        /my-knowledge hung along with express."""
        calls = []

        def failing(url, params=None, timeout=None):
            calls.append(url)
            raise RuntimeError("express unreachable")

        monkeypatch.setattr(jlpt_levels.requests, "get", failing)
        for _ in range(20):
            jlpt_levels.level_of("水")
        # One rebuild attempt, which stops at the first failing level.
        assert len(calls) == 1

    def test_the_backoff_expires_so_recovery_is_automatic(self, monkeypatch):
        install(monkeypatch, {}, fail=True)
        jlpt_levels.level_of("水")
        assert jlpt_levels.level_totals() == {}

        jlpt_levels._cache["failed_at"] = None  # pretend the backoff elapsed
        install(monkeypatch, {"JLPT_N5": [word("水", "みず", "water")]})
        assert jlpt_levels.level_totals()["N5"] == 1

    def test_a_cold_index_makes_the_second_thread_wait(self, monkeypatch):
        """A stale index is served immediately, but a cold one is worth
        waiting for - otherwise the first requests after a restart each render
        a half-empty page."""
        import threading

        release = threading.Event()
        original = jlpt_levels._rebuild

        def slow_rebuild():
            release.wait(5)
            return original()

        install(monkeypatch, {"JLPT_N5": [word("水", "みず", "water")]})
        monkeypatch.setattr(jlpt_levels, "_rebuild", slow_rebuild)

        results = {}
        builder = threading.Thread(target=lambda: jlpt_levels._ensure())
        builder.start()
        threading.Event().wait(0.2)  # let the builder take the lock

        waiter = threading.Thread(
            target=lambda: results.update(totals=jlpt_levels.level_totals()))
        waiter.start()
        release.set()
        builder.join(10)
        waiter.join(10)
        assert results["totals"]["N5"] == 1

    def test_a_failed_refresh_keeps_the_previous_index(self, monkeypatch):
        """A stale index beats an empty one - a blip must not blank the bars."""
        install(monkeypatch, {"JLPT_N5": [word("水", "みず", "water")]})
        assert jlpt_levels.level_totals()["N5"] == 1

        jlpt_levels._cache["at"] = 0.0  # force staleness
        install(monkeypatch, {}, fail=True)
        assert jlpt_levels.level_totals()["N5"] == 1
        assert jlpt_levels.level_of("水") == "JLPT_N5"


class TestSentinels:
    def test_a_low_monotonic_clock_does_not_suppress_the_first_fetch(self, monkeypatch):
        """time.monotonic() is time since boot. With 0.0 as the "never failed"
        sentinel, a machine up for less than the backoff window read as
        "failed just now" and the index never built at all."""
        install(monkeypatch, {"JLPT_N5": [word("水", "みず", "water")]})
        monkeypatch.setattr(jlpt_levels.time, "monotonic", lambda: 3.0)
        assert jlpt_levels.level_totals()["N5"] == 1



class TestReadings:
    """reading_of feeds Flow's flip card, which shows the word before its
    meaning. A reading equal to the word is a card that says the word twice."""

    def test_kana_reading_of_a_kanji_headword(self, monkeypatch):
        install(monkeypatch, {"JLPT_N5": [word("上げる", "あげる", "to give", "JLPT_N5")]})
        assert jlpt_levels.reading_of("上げる") == "あげる"

    def test_variant_cells_never_yield_the_word_as_its_own_reading(self, monkeypatch):
        install(monkeypatch, {"JLPT_N5": [word("いい/よい", "いい/よい", "good", "JLPT_N5")]})
        assert jlpt_levels.reading_of("いい") is None
        assert jlpt_levels.reading_of("よい") is None

    def test_kana_only_words_have_no_reading(self, monkeypatch):
        install(monkeypatch, {"JLPT_N5": [word("とても", "とても", "very", "JLPT_N5")]})
        assert jlpt_levels.reading_of("とても") is None
