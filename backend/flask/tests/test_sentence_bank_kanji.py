"""best-sentences mode "kanji": reads sentences
built mostly from the kanji a learner has studied."""
import random

from modules.sentence_bank import _rank_kanji


def _row(jp):
    return {"original": jp, "english": "", "audio": "", "key": jp, "words": frozenset()}


def test_fewest_unstudied_kanji_first_and_your_kanji_reported():
    rows = [_row("日本の山は大きい。"), _row("一人で山に行く。"), _row("本を読む。"), _row("すしです。")]
    random.seed(0)
    picked = _rank_kanji(rows, {"日", "本", "山", "大", "一", "人"}, limit=4)
    order = [r["original"] for r, _unknown, _yours in picked]
    # no kanji at all → not a reading exercise for kanji, left out
    assert "すしです。" not in order
    # 日本の山は大きい uses four studied kanji and nothing else: first
    assert order[0] == "日本の山は大きい。"
    by_text = {r["original"]: (unknown, yours) for r, unknown, yours in picked}
    assert by_text["一人で山に行く。"] == (1, ["一", "人", "山"])  # 行 not studied
    assert by_text["本を読む。"] == (1, ["本"])


def test_nothing_studied_nothing_offered():
    assert _rank_kanji([_row("日本")], set(), limit=3) == []


def test_grammar_mode_matches_the_pattern_easiest_first():
    from modules.sentence_bank import _rank_grammar

    rows = [
        {**_row("雨が降ったら、家にいます。"), "words": frozenset({"雨", "降る", "家", "いる"})},
        {**_row("暇だったら、来てください。"), "words": frozenset({"暇", "来る"})},
        {**_row("本を読む。"), "words": frozenset({"本", "読む"})},
    ]
    picked = _rank_grammar(rows, "～たら", {"暇", "来る", "雨"}, limit=5)
    assert [r["original"] for r, _u, _y in picked] == ["暇だったら、来てください。", "雨が降ったら、家にいます。"]
    assert [u for _r, u, _y in picked] == [0, 3]
