"""Study-worthiness filter (modules/word_filters.py).

Run: .venv/bin/python -m pytest tests/ -q  (from backend/flask)

This exists because /japanese/flashcards offered a paying user "You keep
running into these: の ×5977, に ×4786, が ×4633, は ×4473, と ×4387".
The suggestion feeds rank the exposure log by raw frequency, and Japanese
text is roughly a third particles, so unfiltered they can only ever surface
grammar glue and tokenizer residue (ます, います, でした).

The two failure modes are symmetric, so both are pinned here: leaking glue
into the feed, and hiding real vocabulary from it.
"""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from modules.word_filters import (  # noqa: E402
    filter_study_worthy,
    function_words,
    is_study_worthy,
)

# The exact five chips from the bug report.
REPORTED = ["の", "に", "が", "は", "と"]

GLUE = [
    # particles
    "を", "へ", "で", "も", "か", "ね", "よ", "や",
    "から", "まで", "など", "だけ", "ほど", "ばかり", "くらい",
    "ので", "のに", "けど", "って", "とか", "ながら",
    # copula + polite auxiliaries: the "masu imasu" complaint
    "です", "でした", "だ", "である", "でしょう",
    "ます", "ました", "ません", "ませんでした", "ましょう",
    # fragments a tokenizer leaves behind
    "まし", "でし", "ん", "っ", "れ", "た", "て", "ない", "なかった",
    # auxiliaries
    "れる", "られる", "せる", "たい", "そう", "よう", "みたい", "べき",
    "てる", "ちゃう",
    # light verbs
    "ある", "いる", "する", "なる", "くる", "いく", "います", "あります",
    # demonstratives / pronouns
    "この", "それ", "どこ", "こんな", "わたし", "あなた", "なに",
    # formal nouns
    "こと", "もの", "ため", "とき", "ところ", "わけ", "はず",
    # bound forms and interjections inherited from the manga stoplist
    "たり", "という", "のだ", "んだ", "かもしれない", "とおり", "うち",
    "すら", "こちら", "どちら", "なぜ", "はい", "いいえ", "うん",
    "さん", "ちゃん", "様", "氏", "、", "。", "・", "…", "ー", "～",
]

VOCABULARY = [
    # multi-character content words
    "勉強", "食べる", "飲む", "面白い", "経験", "距離", "個性", "資格",
    "乗り越える", "受け止める", "仏教", "元素", "思い出",
    # single kanji are real words; single kana never are
    "人", "気", "手", "目", "水", "本", "時", "所", "方",
    # katakana
    "ネコ", "コーヒー", "テレビ", "アニメ",
    # kana-only words that are genuinely vocabulary
    "ねこ", "いぬ", "うみ", "やま", "はな",
]


class TestTheReportedBug:
    @pytest.mark.parametrize("word", REPORTED)
    def test_the_five_chips_are_gone(self, word):
        assert not is_study_worthy(word)


class TestGlueIsRejected:
    @pytest.mark.parametrize("word", GLUE)
    def test_glue(self, word):
        assert not is_study_worthy(word)


class TestVocabularyIsKept:
    @pytest.mark.parametrize("word", VOCABULARY)
    def test_vocabulary(self, word):
        assert is_study_worthy(word)

    @pytest.mark.parametrize("word", ["出る", "取る", "説く", "見る", "行く", "来る"])
    def test_kanji_forms_of_filtered_kana_survive(self, word):
        """でる/とる are NOT filtered precisely so these cannot be hidden."""
        assert is_study_worthy(word)

    @pytest.mark.parametrize("word", ["言う", "見る", "人", "時", "また"])
    def test_words_the_manga_stoplist_deliberately_keeps(self, word):
        """vocabTokenize.ts names these as common-but-real; the backend filter
        is seeded from that list and must not diverge on them."""
        assert is_study_worthy(word)


class TestShapeRules:
    @pytest.mark.parametrize("word", ["1", "42", "the", "word", "。", "、", "！", "...", "ABC"])
    def test_non_japanese_tokens_are_rejected(self, word):
        assert not is_study_worthy(word)

    @pytest.mark.parametrize("word", ["", "   ", None, 42, [], {}])
    def test_junk_input_is_rejected_without_raising(self, word):
        assert not is_study_worthy(word)

    def test_single_kana_rejected_single_kanji_kept(self):
        assert not is_study_worthy("あ")
        assert is_study_worthy("木")


class TestOtherLanguages:
    @pytest.mark.parametrize("lang", ["kr", "ko", "zh"])
    def test_nothing_is_study_worthy_outside_japanese(self, lang):
        assert not is_study_worthy("학교", lang)
        assert not is_study_worthy("勉強", lang)

    def test_hangul_is_never_japanese_vocabulary(self):
        assert not is_study_worthy("학교")


class TestHelpers:
    def test_filter_preserves_order_and_drops_glue(self):
        assert filter_study_worthy(["の", "勉強", "は", "食べる"]) == ["勉強", "食べる"]

    def test_function_words_are_sorted_strings_for_mongo_nin(self):
        fw = function_words("jp")
        assert fw == sorted(fw)
        assert all(isinstance(w, str) and w for w in fw)
        assert "の" in fw and "ます" in fw
        assert "勉強" not in fw
