"""Familiar-word harvest - /f-api/v1/harvest-candidates (flashcards prompt,
quick vocab "From your media" deck).

Run: .venv/bin/python -m pytest tests/ -q  (from backend/flask)

Harvest had the same gap as the dashboard's comprehension-debt card (see
tests/test_dash_comprehension_debt.py): "never studied" meant only "no
flashcard card and no parser known/seen", so it offered words the learner had
already mined, or had marked known in quick vocab.
Its card lookup also matched the bare form only, so a legacy 無くす_ card
never hid 無くす. It now shares learner_insights.studied_subset (through
unstudied_rows). Pinned here:

  * nothing in the known-words union is offered - checked against the real
    GET /f-api/v1/known-words for every source the parity test seeds;
  * a legacy 無くす_ card hides 無くす, and an HSK card or a Japanese parser
    status does not hide the Chinese or Japanese word written the same way;
  * a learner whose most-met words are all studied still gets a feed - the
    ranked rows are checked a batch at a time until it is full, up to a cap
    (the batching itself is pinned in test_dash_comprehension_debt.py);
  * harvest keeps its own 8-encounter floor, encounters ordering and shape;
  * the encounter write in the same module loads without the read stack.

tests/test_harvest_candidates.py keeps the glue-filter and batch guards.
"""
import importlib
import os
import sys
from pathlib import Path

import mongomock
import pymongo
import pytest
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

# lexeme_encounters builds its indexes at import time. Should this file be the
# first to import it, point it at a port nothing listens on: the import fails
# fast instead of waiting out server selection, and never reaches a local
# mongod. Restored right after, for the modules other files import.
_saved_mongo_uri = os.environ.get("MONGO_URI")
os.environ["MONGO_URI"] = "mongodb://127.0.0.1:1/?serverSelectionTimeoutMS=200&connectTimeoutMS=200"
import auth  # noqa: E402
import modules.known_words as kw  # noqa: E402
import modules.learner_insights as li  # noqa: E402
import modules.lexeme_encounters as le  # noqa: E402
if _saved_mongo_uri is None:
    os.environ.pop("MONGO_URI", None)
else:
    os.environ["MONGO_URI"] = _saved_mongo_uri

USER = "google-oauth2|test"
OTHER = "google-oauth2|someone-else"
AUTH = {"Authorization": "Bearer fake.token.here"}
HARVEST = "/f-api/v1/harvest-candidates"


@pytest.fixture
def client(monkeypatch):
    mc = mongomock.MongoClient()
    monkeypatch.setattr(le, "lexeme_encounters_collection", mc["login_db"]["lexeme_encounters"])
    # studied_subset's own handles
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
    app.register_blueprint(le.lexeme_encounters_bp)
    app.register_blueprint(kw.known_words_bp)
    app.test_db = mc
    return app.test_client()


# ------------------------------------------------------------------ seeding

def met(mc, word, count, content="yt:aaaaaaaaaaa", title="Some video", lang="jp", user=USER):
    mc["login_db"]["lexeme_encounters"].insert_one({
        "userId": user, "word": word, "lang": lang, "source": "video",
        "contentId": content, "contentTitle": title, "count": count,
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


def harvest_words(client, query=""):
    res = client.get(HARVEST + query, headers=AUTH)
    assert res.status_code == 200
    return [w["word"] for w in res.get_json()["words"]]


# ------------------------------------------------------- the reported gaps

class TestAlreadyStudiedWordsAreNotOffered:
    def test_a_word_mined_from_the_same_video_is_not_offered(self, client):
        mc = client.application.test_db
        met(mc, "練習", 15)
        met(mc, "経験", 9)
        mine(mc, "練習")
        assert harvest_words(client) == ["経験"]

    def test_quick_vocab_known_words_are_not_offered(self, client):
        """Legacy blob-only knowledge (before the inventory bridge)."""
        mc = client.application.test_db
        met(mc, "天気", 10)
        met(mc, "経験", 9)
        quick_vocab_known(mc, "天気")
        assert harvest_words(client) == ["経験"]

    def test_a_legacy_underscored_card_hides_the_bare_word(self, client):
        """The essential-verbs decks stored 無くす_; the old lookup matched
        the bare form only and kept offering 無くす to its card holder."""
        mc = client.application.test_db
        met(mc, "無くす", 10)
        met(mc, "経験", 9)
        card(mc, "無くす_", 0)
        assert harvest_words(client) == ["経験"]

class TestParityWithKnownWords:
    def test_harvest_never_offers_a_word_the_known_words_union_holds(self, client):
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

        offered = harvest_words(client, "?limit=50")
        assert not set(offered) & union
        # ...and nothing beyond the union and the card rule is held back.
        assert set(offered) == set(words) - union - {"料理"}
        assert {"日", "映画", "経験", "距離"} <= set(offered)


# --------------------------------------------- harvest's own rules still hold

class TestHarvestKeepsItsOwnRules:
    def test_floor_ordering_and_shape_are_unchanged(self, client):
        """Ranked by encounters (debt would put 経験 first: 9 x 2 sources),
        floored at 8 encounters, one row per word."""
        mc = client.application.test_db
        met(mc, "経験", 5, content="c1", title="Video A")
        met(mc, "経験", 4, content="c2", title="Video B")
        met(mc, "距離", 12, content="c3")
        met(mc, "勉強", le.MIN_HARVEST_ENCOUNTERS - 1)
        body = client.get(HARVEST, headers=AUTH).get_json()
        assert set(body) == {"words", "generatedAt"}
        assert body["words"] == [
            {"word": "距離", "encounters": 12, "sources": 1, "topSource": "Some video"},
            {"word": "経験", "encounters": 9, "sources": 2, "topSource": "Video A"},
        ]


class TestPastTheBasics:
    def test_studied_top_words_do_not_starve_the_feed(self, client):
        """100 studied words outrank the first unstudied one. The old
        headroom (limit * 3 + 20 = 80 rows) stopped before reaching it, so
        the flashcards prompt, which needs 3 words, never showed."""
        mc = client.application.test_db
        studied = [chr(0x4E00 + 2 * i) + chr(0x4E01 + 2 * i) for i in range(100)]
        for w in studied:
            met(mc, w, 50)
            mine(mc, w)
        met(mc, "距離", 9)
        assert harvest_words(client, "?limit=20") == ["距離"]

    def test_a_head_start_learner_still_gets_a_feed(self, client):
        """A head-start commit marks the top 2000-8000 frequency words known:
        here 600 parser-known words outrank the first unknown one, which a
        fixed 500-row window never reached."""
        mc = client.application.test_db
        for w in [chr(0x4E00 + 2 * i) + chr(0x4E01 + 2 * i) for i in range(600)]:
            met(mc, w, 50)
            declare(mc, w, "known")
        met(mc, "距離", 9)
        assert harvest_words(client, "?limit=20") == ["距離"]

    def test_the_scan_is_capped(self, client, monkeypatch):
        monkeypatch.setattr(le, "HARVEST_SCAN_ROWS", 2)
        mc = client.application.test_db
        for w, n in (("練習", 60), ("先生", 50), ("距離", 20)):
            met(mc, w, n)
        for w in ("練習", "先生"):
            mine(mc, w)
        assert harvest_words(client) == []


# ------------------------------------------------ users and other languages

class TestScoping:
    def test_an_hsk_card_does_not_hide_the_japanese_word(self, client):
        mc = client.application.test_db
        met(mc, "学生", 10)
        card(mc, "学生", 0, lang="zh")
        assert harvest_words(client) == ["学生"]

    def test_another_users_study_does_not_hide_a_word(self, client):
        mc = client.application.test_db
        met(mc, "練習", 10)
        mine(mc, "練習", user=OTHER)
        quick_vocab_known(mc, "練習", user=OTHER)
        declare(mc, "練習", "known", user=OTHER)
        card(mc, "練習", 0, user=OTHER)
        assert harvest_words(client) == ["練習"]

    def test_other_languages_are_rejected(self, client):
        for lang in ("kr", "ko", "zh"):
            assert client.get(f"{HARVEST}?lang={lang}", headers=AUTH).status_code == 400


# ------------------------------------------------------- the write path

class TestTheEncounterWriteStandsAlone:
    def test_the_module_loads_without_the_read_stack(self, monkeypatch):
        """POST /lexeme-encounters/batch, the write every producer posts to,
        lives in this module, and server.py drops a blueprint whose import
        fails. Harvest imports learner_insights (and through it known_words)
        when it runs, so a broken read stack costs harvest, never the write."""
        import modules
        monkeypatch.setitem(sys.modules, "modules.learner_insights", None)  # importing it fails
        monkeypatch.delitem(sys.modules, "modules.lexeme_encounters")
        monkeypatch.setattr(modules, "lexeme_encounters", le)  # put back after the fresh import
        monkeypatch.setattr(pymongo, "MongoClient", mongomock.MongoClient)  # create_indexes runs at import
        fresh = importlib.import_module("modules.lexeme_encounters")
        assert fresh is not le

        app = Flask(__name__)
        app.register_blueprint(fresh.lexeme_encounters_bp)
        assert "/f-api/v1/lexeme-encounters/batch" in {r.rule for r in app.url_map.iter_rules()}
