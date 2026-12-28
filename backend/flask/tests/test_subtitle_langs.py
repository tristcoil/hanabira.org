"""Which YouTube caption track each study language loads.

Run: .venv/bin/python -m pytest tests/test_subtitle_langs.py -q  (from backend/flask)
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from modules.subtitle_langs import SUBTITLE_LANGS, caption_codes, chosen_caption_code  # noqa: E402


def test_japanese_is_the_only_subtitle_language():
    assert SUBTITLE_LANGS == ("ja",)


def test_japanese_and_exact_codes_are_unchanged():
    assert caption_codes("ja") == ["ja"]
    assert caption_codes("en-US") == ["en-US"]


def test_chosen_code_manual_before_generated():
    assert chosen_caption_code("ja", ["ja"], []) == ("ja", "native")
    assert chosen_caption_code("ja", [], ["ja"]) == ("ja", "auto")
    assert chosen_caption_code("ja", ["en"], ["en"]) == (None, None)
