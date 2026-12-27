"""
Legacy trailing-underscore word namespace, unified.

The essential_600_verbs / suru_essential_600_verbs seed decks historically
suffixed every vocabulary_original with "_" (無くす_) to avoid key collisions
with the JLPT decks in per-user copies. The suffix leaked into user SRS
cards, activity maps and inventory rows, where it broke every exact-string
join against bare parser/dictionary forms (known-words union, lexeme status,
coverage, audio URLs) and double-counted lexemes a user knew in both forms.

The namespace is retired: static decks and new writes are bare. These
helpers keep every boundary underscore-agnostic so un-migrated data (old
user cards, old clients, prod during rollout) keeps working - reads
normalize, joins normalize both sides, and Mongo lookups match both forms.
"""


def normalize_word(word):
    """無くす_ → 無くす; non-str and bare words pass through unchanged."""
    if isinstance(word, str) and word.endswith("_"):
        return word.rstrip("_")
    return word


def word_match_variants(words):
    """Both lookup forms for a bare-word iterable - use for $in queries that
    must still hit legacy underscored docs."""
    out = set()
    for w in words:
        if not w:
            continue
        out.add(w)
        bare = normalize_word(w)
        out.add(bare)
        out.add(bare + "_")
    return list(out)
