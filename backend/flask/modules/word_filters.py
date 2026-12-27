"""
Study-worthiness filter for word suggestion feeds.

Feeds that rank a user's exposure log by raw frequency (harvest candidates,
comprehension debt) always surface the same thing first: の, に, が, は, と.
Japanese text is roughly a third particles, so "the words you meet most and
have never studied" is, unfiltered, a list of grammar glue - plus whatever
conjugation residue the producers' tokenizers failed to lemmatize (ます,
います, でした). Offering those as flashcards wastes the prompt and makes the
product look like it cannot tell a word from a morpheme.

This module answers one question - "is this token worth offering a learner as
vocabulary?" - so every feed answers it the same way.

Scope: suggestion/display feeds only. Filtered words are still logged as
encounters and still count in coverage denominators; they are just never
*offered*. Same contract as coverage_history._DISPLAY_SKIP, which this
generalizes.
"""

import re

# Any CJK ideograph, hiragana, or katakana (incl. the halfwidth katakana block).
_JP_CHAR_RE = re.compile(
    r"[぀-ゟ゠-ヿㇰ-ㇿｦ-ﾟ一-鿿㐀-䶿]"
)
_KANJI_RE = re.compile(r"[一-鿿㐀-䶿]")

#: Grammatical glue: nothing here is vocabulary a learner studies from a
#: flashcard, and every one of them outranks real words on frequency alone.
#: Seeded from the two lists this repo already trusts in production -
#: coverage_history._DISPLAY_SKIP and features/manga/vocabTokenize.ts's
#: STOPLIST - so the backend feeds and the manga panel agree on what counts
#: as a word. Keep them in step when extending either.
#: Kana forms only - the kanji spellings (行く, 来る, 見る, 時, 所, 方) are real
#: dictionary entries and are deliberately NOT filtered.
_FUNCTION_WORDS = {
    # ── particles ────────────────────────────────────────────────────────
    "は", "が", "を", "に", "へ", "と", "で", "や", "の", "か", "も", "ね",
    "よ", "な", "さ", "ぞ", "ぜ", "わ", "し", "ば",
    "から", "まで", "より", "など", "なんか", "なんて", "だけ", "ほど",
    "ばかり", "ばっかり", "くらい", "ぐらい", "こそ", "しか", "さえ", "でも",
    "ながら", "つつ", "ので", "のに", "けれど", "けれども", "けど", "けども",
    "って", "とか", "ては", "ても", "では", "には", "とは", "にも", "とも",
    "たら", "なら", "ならば", "ものの", "どころか", "ずつ",
    # ── copula ───────────────────────────────────────────────────────────
    "だ", "です", "でした", "でしょう", "だろう", "だった", "である",
    "であった", "じゃ", "じゃない", "ではない", "ではありません",
    "じゃありません",
    # ── polite auxiliaries + the fragments tokenizers leave behind ───────
    "ます", "ました", "ません", "ませんでした", "ましょう", "まして",
    "まし", "でし", "ませ",
    # ── plain auxiliaries ────────────────────────────────────────────────
    "た", "て", "ない", "なかった", "ぬ", "ず", "ん",
    "れる", "られる", "せる", "させる", "される",
    "たい", "たかった", "たがる",
    "そう", "らしい", "みたい", "よう", "ようだ", "べき", "べきだ", "まい",
    # (でる / とる / とく are deliberately absent: they collide with 出る,
    # 取る, 説く once a producer emits kana, and hiding a real verb is worse
    # than letting one contraction through.)
    "ちゃう", "じゃう", "ちゃった", "てる", "てた",
    # ── light verbs (same set coverage_history._DISPLAY_SKIP skips) ──────
    "ある", "いる", "する", "なる", "くる", "いく", "おる", "ゆく",
    "あります", "います", "します", "なります", "きます", "いきます",
    "あった", "いた", "した", "なった",
    # ── demonstratives + pronouns (kana forms) ───────────────────────────
    "この", "その", "あの", "どの", "これ", "それ", "あれ", "どれ",
    "ここ", "そこ", "あそこ", "どこ", "こう", "ああ", "どう",
    "こんな", "そんな", "あんな", "どんな",
    "わたし", "わたくし", "あなた", "かれ", "かのじょ", "ぼく", "おれ",
    "きみ", "だれ", "なに", "なん", "いつ",
    # ── formal nouns: glue in kana, real words only in kanji ─────────────
    "こと", "もの", "ため", "とき", "ところ", "わけ", "はず", "つもり",
    "ほう", "まま",
    # ── conjunctions ─────────────────────────────────────────────────────
    "そして", "しかし", "だから", "ですから", "それで", "つまり",
    "ただし", "もしくは", "および", "ところが", "だって", "くせに",
    # ── remaining bound forms, from the manga panel's stoplist ───────────
    "たり", "という", "のだ", "んだ", "だの", "なり", "かもしれない",
    "なきゃ", "とおり", "うち", "すら", "きり", "のみ", "やら",
    "ながらも", "とも", "なぜ",
    "こちら", "そちら", "あちら", "どちら",
    # ── interjections MeCab files as nouns ───────────────────────────────
    "あっ", "ええ", "おい", "こら", "うわ", "ふん", "へえ", "あら", "おや",
    "やあ", "はい", "いいえ", "うん", "ううん", "さあ", "ほら", "まあ", "ねえ",
    # ── honorific suffixes when they arrive detached ─────────────────────
    "さん", "ちゃん", "くん", "さま", "様", "氏",
}

def is_study_worthy(word, lang="jp"):
    """True when `word` is worth offering a learner as vocabulary.

    Community Edition is Japanese-only: any other `lang` is never study-worthy.
    Rejects, in order: empties, tokens with no Japanese script at all
    (latin, digits, punctuation), single-character tokens that are not kanji
    (a lone kana is never a study item; 人 or 気 very much is), and the
    function-word set above.
    """
    if not isinstance(word, str):
        return False
    word = word.strip()
    if not word:
        return False

    if lang not in ("jp", "ja"):
        return False

    if not _JP_CHAR_RE.search(word):
        return False
    if len(word) == 1 and not _KANJI_RE.match(word):
        return False
    return word not in _FUNCTION_WORDS


def filter_study_worthy(words, lang="jp"):
    """The study-worthy subset of an iterable, order preserved."""
    return [w for w in words if is_study_worthy(w, lang)]


def function_words(lang="jp"):
    """The function-word set as a list, for Mongo `$nin` stages.

    Feeds that rank by frequency must exclude these *inside* the aggregation:
    glue outranks real vocabulary so heavily that a post-$limit filter in
    Python can consume the entire page and return nothing. The shape rules in
    is_study_worthy() still run afterwards - this only removes the bulk."""
    return sorted(_FUNCTION_WORDS)
