"""'Words that unlock your media' - /f-api/v1/comprehension-debt (dashboard).

Run: .venv/bin/python -m pytest tests/ -q  (from backend/flask)

The card offers the words a learner meets most in their own media and has
never studied. "Never studied" used to mean only "no flashcard card and no
parser status", so it offered words the learner had already mined from that
very video, or had marked known in quick vocab.
The rules pinned here:

  * nothing in the known-words union (known + learning, exactly what
    GET /f-api/v1/known-words reports) is ever offered - checked against the
    real endpoint for every source the parity test seeds (a new union source
    needs a seed there, or drift goes unnoticed);
  * known_words' precedence still holds: an explicit "unknown" beats
    the quick-vocab blob, so a demoted word comes back;
  * the older exclusions (any card, even a stage-0 clone or a legacy 無くす_
    card; parser known/seen) still apply;
  * a learner past the basics, whose top words are all studied, still gets
    words - the ranked rows are checked a batch at a time until the card is
    full (up to a cap), and the reads a batch cannot narrow (the
    kr/zh unions) happen once per request;
  * Korean and Chinese use their own unions, and another user's study or
    another language's mining, card or parser status never hides a word.
"""
import sys
from pathlib import Path

import mongomock
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.known_words as kw  # noqa: E402
import modules.learner_insights as li  # noqa: E402

USER = "google-oauth2|test"
OTHER = "google-oauth2|someone-else"
AUTH = {"Authorization": "Bearer fake.token.here"}
DEBT = "/f-api/v1/comprehension-debt"


@pytest.fixture
def client(monkeypatch):
    mc = mongomock.MongoClient()
    # learner_insights' own handles
    monkeypatch.setattr(li, "vocabulary_activity_collection", mc["login_db"]["vocabulary_activity"])
    monkeypatch.setattr(li, "lexeme_encounters_collection", mc["login_db"]["lexeme_encounters"])
    monkeypatch.setattr(li, "flashcard_words_collection", mc["flaskFlashcardDB"]["words"])
    monkeypatch.setattr(li, "mecab_words_collection", mc["mecabWords"]["mecab_words"])
    # The known-words union's sources, on the same fake server
    monkeypatch.setattr(kw, "mecab_words_collection", mc["mecabWords"]["mecab_words"])
    monkeypatch.setattr(kw, "flashcard_db", mc["flaskFlashcardDB"])
    monkeypatch.setattr(kw, "vocabulary_collection", mc["sentenceMining"]["vocabulary"])
    monkeypatch.setattr(kw, "vocabulary_blob_collection", mc["login_db"]["vocabulary"])
    # JLPT lists come from e-api over HTTP - not needed here
    monkeypatch.setattr(kw.jlpt_levels, "known_by_level", lambda known: None)
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": USER})

    app = Flask(__name__)
    app.register_blueprint(li.learner_insights_bp)
    app.register_blueprint(kw.known_words_bp)
    app.test_db = mc
    return app.test_client()


# ------------------------------------------------------------------ seeding

def met(mc, word, count, content="yt:aaaaaaaaaaa", lang="jp", user=USER):
    mc["login_db"]["lexeme_encounters"].insert_one({
        "userId": user, "word": word, "lang": lang, "source": "video",
        "contentId": content, "contentTitle": "Some video", "count": count,
    })


def mine(mc, word, lang="jp", user=USER):
    mc["sentenceMining"]["vocabulary"].insert_one({
        "userId": user, "vocabulary_original": word, "p_tag": "sentence_mining",
        "s_tag": "youtube", "lang": lang,
    })


def declare(mc, word, status, user=USER):
    mc["mecabWords"]["mecab_words"].insert_one({
        "userId": user, "original": word, "dictionary": word, "status": status,
    })


def card(mc, word, stage, lang=None, user=USER):
    """A words-deck card: Japanese cards carry no lang, HSK cards lang "zh"."""
    doc = {"userId": user, "vocabulary_original": word, "srs_stage": stage}
    if lang:
        doc["lang"] = lang
    mc["flaskFlashcardDB"]["words"].insert_one(doc)


def quick_vocab_known(mc, *words, lang=None, user=USER):
    """The quick_vocab blob: the Japanese doc has no lang field at all."""
    doc = {"userId": user, "vocabularyData": {w: {"isKnown": True, "flipCount": 3} for w in words}}
    if lang:
        doc["lang"] = lang
    mc["login_db"]["vocabulary"].insert_one(doc)


def debt_words(client, query=""):
    res = client.get(DEBT + query, headers=AUTH)
    assert res.status_code == 200
    return [w["word"] for w in res.get_json()["words"]]


# ------------------------------------------------------- the reported gaps

class TestAlreadyStudiedWordsAreNotOffered:
    def test_a_word_mined_from_the_same_video_is_not_offered(self, client):
        """The audit's scenario: 練習 is in the sentence-mining deck, and the
        encounters log has it x15 from that same video, so it ranked first."""
        mc = client.application.test_db
        met(mc, "練習", 15)
        met(mc, "経験", 5)
        mine(mc, "練習")
        assert debt_words(client) == ["経験"]

    def test_quick_vocab_known_words_are_not_offered(self, client):
        """Legacy blob-only knowledge (before the inventory bridge)."""
        mc = client.application.test_db
        met(mc, "天気", 10)
        met(mc, "経験", 5)
        quick_vocab_known(mc, "天気")
        assert debt_words(client) == ["経験"]

    def test_the_korean_blob_does_not_count_for_japanese(self, client):
        mc = client.application.test_db
        met(mc, "天気", 10)
        quick_vocab_known(mc, "天気", lang="ko")
        assert debt_words(client) == ["天気"]


class TestKnownWordsPrecedence:
    def test_a_mined_word_stays_excluded_despite_a_declared_unknown(self, client):
        """Mining is learning in the union whatever the parser says."""
        mc = client.application.test_db
        met(mc, "映画", 10)
        declare(mc, "映画", "unknown")
        mine(mc, "映画")
        assert debt_words(client) == []


class TestParityWithKnownWords:
    def test_debt_never_offers_a_word_the_known_words_union_holds(self, client):
        mc = client.application.test_db
        words = ["練習", "先生", "学校", "本", "日", "天気", "映画", "電車",
                 "会社", "宿題", "料理", "経験", "距離"]
        for i, w in enumerate(words):
            met(mc, w, 50 - i)
        mine(mc, "練習")
        quick_vocab_known(mc, "天気", "映画")
        declare(mc, "映画", "unknown")
        declare(mc, "電車", "seen")
        declare(mc, "会社", "known")
        card(mc, "宿題", 3)
        card(mc, "料理", 0)  # a fresh clone: carded, but in neither set

        body = client.get("/f-api/v1/known-words", headers=AUTH).get_json()
        union = set(body["known"]) | set(body["learning"])
        # The union is non-trivial, so the comparison below means something.
        assert {"練習", "天気", "電車", "会社", "宿題"} <= union

        offered = debt_words(client, "?limit=50")
        assert not set(offered) & union
        # ...and nothing beyond the union and the card rule is held back.
        assert set(offered) == set(words) - union - {"料理"}
        assert {"映画", "経験", "距離"} <= set(offered)


# --------------------------------------------- older exclusions still hold

class TestExistingExclusionsStillHold:
    def test_any_card_is_excluded_including_a_legacy_underscored_one(self, client):
        mc = client.application.test_db
        for w in ("無くす", "勉強", "経験"):
            met(mc, w, 10)
        card(mc, "無くす_", 0)
        card(mc, "勉強", 0)
        assert debt_words(client) == ["経験"]

    def test_parser_known_and_seen_are_excluded(self, client):
        """seen is also what the card's own 'Add all' writes."""
        mc = client.application.test_db
        for w in ("勉強", "経験", "距離"):
            met(mc, w, 10)
        declare(mc, "勉強", "known")
        declare(mc, "経験", "seen")
        assert debt_words(client) == ["距離"]

    def test_glue_still_does_not_dominate_the_ranking(self, client):
        mc = client.application.test_db
        for w, n in [("の", 5977), ("に", 4786), ("は", 4473)]:
            for c in ("c1", "c2", "c3"):
                met(mc, w, n, content=c)
        met(mc, "勉強", 20)
        assert debt_words(client) == ["勉強"]

    def test_ranking_and_shape_are_unchanged(self, client):
        mc = client.application.test_db
        met(mc, "経験", 10, content="c1")
        met(mc, "経験", 4, content="c2")   # 14 x 2 sources = 28
        met(mc, "距離", 20)                 # 20 x 1 = 20
        res = client.get(DEBT, headers=AUTH)
        body = res.get_json()
        assert set(body) == {"words", "generatedAt"}
        assert body["words"][0] == {
            "word": "経験", "encounters": 14, "sources": 2, "topSource": "Some video",
        }
        assert [w["word"] for w in body["words"]] == ["経験", "距離"]


class TestPastTheBasics:
    def test_studied_top_words_do_not_starve_the_card(self, client):
        """100 studied words outrank the first unstudied one. The old
        headroom (limit * 3 + 20 = 80 rows) stopped before reaching it and
        the card showed its 'check back in a week or two' empty state."""
        mc = client.application.test_db
        studied = [chr(0x4E00 + 2 * i) + chr(0x4E01 + 2 * i) for i in range(100)]
        for w in studied:
            met(mc, w, 50)
            mine(mc, w)
        met(mc, "距離", 5)
        assert debt_words(client, "?limit=20") == ["距離"]

    def test_a_head_start_learner_still_gets_words(self, client):
        """A head-start commit marks the top 2000-8000 frequency words known,
        so the most-met words can be studied for more than one batch: here
        600 parser-known words outrank the first unknown one, which a fixed
        500-row window never reached."""
        mc = client.application.test_db
        for w in [chr(0x4E00 + 2 * i) + chr(0x4E01 + 2 * i) for i in range(600)]:
            met(mc, w, 50)
            declare(mc, w, "known")
        met(mc, "距離", 5)
        assert debt_words(client, "?limit=20") == ["距離"]

    def test_words_from_later_batches_keep_their_rank(self, client, monkeypatch):
        monkeypatch.setattr(li, "STUDIED_BATCH_ROWS", 2)
        mc = client.application.test_db
        for w, n in (("練習", 60), ("先生", 50), ("経験", 40), ("学校", 30), ("距離", 20)):
            met(mc, w, n)
        for w in ("練習", "先生", "学校"):
            mine(mc, w)
        assert debt_words(client) == ["経験", "距離"]

    def test_the_scan_stops_once_the_card_is_full(self, client, monkeypatch):
        """The usual learner costs one batch, however long their log is."""
        checked = []
        real = li.studied_subset

        def counting(user_sub, candidates, *args):
            checked.append(list(candidates))
            return real(user_sub, candidates, *args)

        monkeypatch.setattr(li, "studied_subset", counting)
        monkeypatch.setattr(li, "STUDIED_BATCH_ROWS", 2)
        mc = client.application.test_db
        for w, n in (("練習", 60), ("先生", 50), ("経験", 40), ("距離", 20)):
            met(mc, w, n)
        assert debt_words(client, "?limit=2") == ["練習", "先生"]
        assert checked == [["練習", "先生"]]

    def test_the_scan_is_capped(self, client, monkeypatch):
        """DEBT_SCAN_ROWS bounds a request for a learner who has studied
        nearly everything they watch."""
        monkeypatch.setattr(li, "DEBT_SCAN_ROWS", 2)
        mc = client.application.test_db
        for w, n in (("練習", 60), ("先生", 50), ("距離", 20)):
            met(mc, w, n)
        for w in ("練習", "先生"):
            mine(mc, w)
        assert debt_words(client) == []


# ------------------------------------------------ users and other languages

class TestScoping:
    def test_another_users_study_does_not_hide_a_word(self, client):
        mc = client.application.test_db
        met(mc, "練習", 10)
        mine(mc, "練習", user=OTHER)
        quick_vocab_known(mc, "練習", user=OTHER)
        declare(mc, "練習", "known", user=OTHER)
        assert debt_words(client) == ["練習"]

    def test_japanese_debt_ignores_chinese_mining(self, client):
        mc = client.application.test_db
        met(mc, "学生", 10)
        mine(mc, "学生", lang="zh")
        assert debt_words(client) == ["学生"]

    def test_an_hsk_card_does_not_hide_the_japanese_word(self, client):
        """HSK cards share the words deck tagged lang "zh"; the any-card rule
        splits them as known_words' srs_query does."""
        mc = client.application.test_db
        met(mc, "学生", 10)
        met(mc, "大学", 10)
        card(mc, "学生", 0, lang="zh")
        card(mc, "大学", 0)  # a Japanese clone still hides the Japanese word
        assert debt_words(client) == ["学生"]

class TestStudiedSubsetHelper:
    def test_empty_candidates_skip_every_lookup(self, monkeypatch):
        """No encounters yet must not cost a full known-words read."""
        def boom(*args, **kwargs):
            raise AssertionError("no lookup expected")

        monkeypatch.setattr(li, "flashcard_words_collection", None)
        assert li.studied_subset(USER, [], "jp") == set()
        assert li.studied_subset(USER, [None, ""], "jp") == set()

    def test_only_candidates_come_back(self, client):
        """A parser doc matched on one surface form must not leak its other
        one - the same guard _known_subset has."""
        mc = client.application.test_db
        mc["mecabWords"]["mecab_words"].insert_one({
            "userId": USER, "dictionary": "食べる", "original": "食べた", "status": "known",
        })
        card(mc, "無くす_", 0)
        assert li.studied_subset(USER, ["食べる", "無くす", "経験"], "jp") == {"食べる", "無くす"}
