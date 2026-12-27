"""Property tests for the f-api flashcard SRS core (modules/flashcards.py).

Run: .venv/bin/python -m pytest tests/ -q  (from backend/flask)
"""
import sys
from datetime import datetime, timedelta
from pathlib import Path

import mongomock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from modules.flashcards import (  # noqa: E402
    SRS_MAX_STAGE,
    SRS_STAGE_INTERVALS_HOURS,
    srs_due_filter,
    srs_fields_for_rating,
    srs_new_filter,
)


def rate(doc, rating):
    return srs_fields_for_rating(doc, rating)


class TestLadder:
    def test_medium_walks_full_ladder_with_table_intervals(self):
        doc = None
        for expected_stage in range(1, SRS_MAX_STAGE + 1):
            fields = rate(doc, "medium")
            assert fields["srs_stage"] == expected_stage
            interval = SRS_STAGE_INTERVALS_HOURS[expected_stage]
            if interval is None:
                assert fields["next_review_at"] is None  # burned
            else:
                delta = fields["next_review_at"] - datetime.utcnow()
                assert abs(delta - timedelta(hours=interval)) < timedelta(minutes=1)
            doc = fields

    def test_easy_fast_tracks_two_stages(self):
        fields = rate({"srs_stage": 3}, "easy")
        assert fields["srs_stage"] == 5
        assert fields["next_review_at"] is not None

    def test_hard_drops_two_with_floor_at_zero(self):
        assert rate({"srs_stage": 1}, "hard")["srs_stage"] == 0
        assert rate({"srs_stage": 0}, "hard")["srs_stage"] == 0
        assert rate(None, "hard")["srs_stage"] == 0

    def test_cap_at_burned_and_never_due_again(self):
        fields = rate({"srs_stage": SRS_MAX_STAGE - 1}, "easy")
        assert fields["srs_stage"] == SRS_MAX_STAGE
        assert fields["next_review_at"] is None

    def test_burned_stays_burned(self):
        fields = rate({"srs_stage": SRS_MAX_STAGE}, "medium")
        assert fields["srs_stage"] == SRS_MAX_STAGE
        assert fields["next_review_at"] is None


class TestLapses:
    def test_hard_on_mature_card_is_a_lapse(self):
        fields = rate({"srs_stage": 4, "lapse_count": 1}, "hard")
        assert fields["lapse_count"] == 2

    def test_hard_on_young_card_is_not_a_lapse(self):
        fields = rate({"srs_stage": 3, "lapse_count": 1}, "hard")
        assert fields["lapse_count"] == 1

    def test_review_count_always_increments(self):
        assert rate({"review_count": 7}, "easy")["review_count"] == 8


class TestDueAndNewFilters:
    def setup_method(self):
        self.coll = mongomock.MongoClient()["t"]["cards"]
        now = datetime.utcnow()
        self.coll.insert_many([
            # scheduled & overdue -> DUE
            {"userId": "u", "w": "due", "next_review_at": now - timedelta(hours=1),
             "difficulty": "medium", "srs_stage": 2},
            # scheduled in the future -> not due
            {"userId": "u", "w": "future", "next_review_at": now + timedelta(hours=1),
             "difficulty": "medium", "srs_stage": 2},
            # legacy: rated hard before scheduling existed -> DUE
            {"userId": "u", "w": "legacy", "next_review_at": None, "difficulty": "hard"},
            # burned: null schedule but easy -> neither due nor new
            {"userId": "u", "w": "burned", "next_review_at": None,
             "difficulty": "easy", "srs_stage": SRS_MAX_STAGE},
            # never rated -> NEW only
            {"userId": "u", "w": "new", "next_review_at": None},
            # someone else's card
            {"userId": "other", "w": "foreign", "next_review_at": now - timedelta(hours=1),
             "difficulty": "medium"},
        ])

    def words(self, filt):
        return {d["w"] for d in self.coll.find(filt)}

    def test_due_filter(self):
        assert self.words(srs_due_filter("u")) == {"due", "legacy"}

    def test_new_filter(self):
        assert self.words(srs_new_filter("u")) == {"new"}

    def test_burned_is_neither_due_nor_new(self):
        assert "burned" not in self.words(srs_due_filter("u"))
        assert "burned" not in self.words(srs_new_filter("u"))

    def test_legacy_empty_difficulty_mining_card_is_new(self):
        # cards mined via text-parser-words before the default fix carried
        # difficulty "" - they must classify as NEW, not vanish
        self.coll.insert_one({"userId": "u", "w": "mined", "next_review_at": None,
                              "difficulty": ""})
        assert "mined" in self.words(srs_new_filter("u"))
        assert "mined" not in self.words(srs_due_filter("u"))
