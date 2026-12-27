"""Bucketing tests for the "My Knowledge" inventory (modules/word_inventory.py).

Run: .venv/bin/python -m pytest tests/ -q  (from backend/flask)

These exist because a paying user's first day showed "Learning: 710". The
flashcards page auto-clones essential_600_verbs + suru_essential_600_verbs on
first visit (406 + 295 words), each inserted with difficulty "unknown" and no
srs_stage. _display_status had no branch for that shape and fell through to
"learning", so the page claimed the user was learning words they had never
been shown. The rule these tests pin down: a card is only "learning" once
there is evidence the user answered it.
"""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from modules.known_words import _srs_doc_state  # noqa: E402
from modules.word_inventory import _display_status, _row_sources  # noqa: E402


def entry(**kw):
    """A _build_inventory row with no evidence on it."""
    row = {
        "word": "見る",
        "reading": None,
        "declared": None,
        "declaredSource": None,
        "srsStage": None,
        "srsMature": False,
        "srsYoung": False,
        "srsCard": False,
        "mined": False,
        "updatedAt": None,
    }
    row.update(kw)
    return row


def card(srs_stage=None, difficulty="unknown"):
    """A row built from one flashcard doc, the way _build_inventory builds it."""
    row = entry(srsCard=True)
    if srs_stage is not None:
        row["srsStage"] = int(srs_stage)
    if (srs_stage is not None and int(srs_stage) >= 5) or difficulty == "easy":
        row["srsMature"] = True
    elif (srs_stage is not None and 1 <= int(srs_stage) <= 4) or (
        srs_stage is None and difficulty in ("medium", "hard")
    ):
        row["srsYoung"] = True
    return row


class TestClonedButNeverAnswered:
    def test_untouched_clone_is_not_learning(self):
        """The regression: 701 auto-cloned words reported as "Learning"."""
        assert _display_status(card()) == "seen"

    def test_stage_zero_is_not_learning(self):
        assert _display_status(card(srs_stage=0)) == "seen"

    def test_untouched_clone_is_attributed_to_the_srs_deck(self):
        """It also had no source tag, so the Sources chips summed to far less
        than the word list - the user could not see where the words came from."""
        assert _row_sources(card()) == ["srs"]


class TestSrsEvidence:
    @pytest.mark.parametrize(
        "stage,expected",
        [(1, "learning"), (4, "learning"), (5, "known"), (8, "known")],
    )
    def test_stage_buckets(self, stage, expected):
        assert _display_status(card(srs_stage=stage)) == expected

    @pytest.mark.parametrize(
        "difficulty,expected",
        [("easy", "known"), ("medium", "learning"), ("hard", "learning")],
    )
    def test_self_rating_without_a_stage(self, difficulty, expected):
        assert _display_status(card(difficulty=difficulty)) == expected


class TestDeclarationsWin:
    def test_declared_known_overrides_an_unstarted_card(self):
        row = card()
        row["declared"] = "known"
        assert _display_status(row) == "known"

    def test_mature_srs_beats_declared_unknown(self):
        """Owner decision 9: the /known-words rule - a mature card stays known."""
        row = card(srs_stage=8)
        row["declared"] = "unknown"
        assert _display_status(row) == "known"

    def test_declared_unknown_without_srs_progress(self):
        row = card()
        row["declared"] = "unknown"
        assert _display_status(row) == "unknown"

    def test_declared_unknown_beats_quick_vocab(self):
        assert _display_status(entry(declared="unknown", blobKnown=True)) == "unknown"

    def test_declared_seen_is_learning(self):
        """Owner decision 1: a declared "seen" is tier 3 Learning everywhere."""
        assert _display_status(entry(declared="seen")) == "learning"

    def test_anki_import_is_tagged_import_not_parser(self):
        assert _row_sources(entry(declared="known", declaredSource="anki_import")) == ["import"]


class TestOtherSources:
    def test_mined_is_learning(self):
        assert _display_status(entry(mined=True)) == "learning"

    def test_mined_card_reviewed_to_maturity_is_known(self):
        assert _display_status(entry(mined=True, minedState=5)) == "known"

    def test_quick_vocab_is_known_is_known(self):
        row = entry(blobKnown=True)
        assert _display_status(row) == "known"
        assert _row_sources(row) == ["quick_vocab"]


class TestAgreesWithLexemeProfile:
    """_display_status feeds the stat tiles; _srs_doc_state feeds the ULP state
    shown in the detail drawer on the same page. They disagreed on exactly the
    shape that mattered, so a word counted as "Learning" opened as "Seen"."""

    # ULP state -> the bucket the tiles must put the same word in.
    TIER = {0: "unknown", 1: "seen", 2: "seen", 3: "learning", 4: "known", 5: "known"}

    @pytest.mark.parametrize(
        "doc",
        [
            {"difficulty": "unknown"},                  # freshly cloned
            {"difficulty": "easy"},
            {"difficulty": "medium"},
            {"difficulty": "hard"},
            {"srs_stage": 0, "difficulty": "unknown"},
            {"srs_stage": 1, "difficulty": "unknown"},
            {"srs_stage": 4, "difficulty": "unknown"},
            {"srs_stage": 5, "difficulty": "unknown"},
            {"srs_stage": 8, "difficulty": "unknown"},
            {"srs_stage": 2, "difficulty": "easy"},     # rated easy early
        ],
    )
    def test_same_card_lands_in_the_same_tier(self, doc):
        row = card(srs_stage=doc.get("srs_stage"), difficulty=doc.get("difficulty"))
        assert _display_status(row) == self.TIER[_srs_doc_state(doc)]
