"""Japanese-scoped SRS (Community Edition).

/f-api/v1/srs-review-queue serves Japanese cards only, with or without
?lang=ja, and /f-api/v1/srs-due-cards reports byLang {ja: {due, new, total}}.
A Korean or Chinese card left in a shared database is recognised and left out:
  zh - lang "zh" on any card, or an HSK_* deck
  ko - a KOREAN_* deck, lang "ko"/"kr", or a mined card with a Hangul headword
  ja - everything else, every kanji card included
spec_lang() below states those rules in plain Python; the Mongo filter is
checked against it card by card.

Run: .venv/bin/python -m pytest tests/test_srs_lang_scope.py -q  (from backend/flask)
"""
import copy
import hashlib
import json
import sys
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import mongomock
import pytest
from bson import ObjectId
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.dashboard_analytics as da  # noqa: E402
import modules.flashcards as fc  # noqa: E402

NOW = datetime(2026, 10, 23, 12, 0, 0)
USER = "u1"
OTHER = "u2"


class FrozenDatetime(datetime):
    @classmethod
    def utcnow(cls):
        return NOW


def oid(n):
    return ObjectId("%024x" % n)


def ago(**kw):
    return NOW - timedelta(**kw)


def later(**kw):
    return NOW + timedelta(**kw)


# ---------------------------------------------------------------------------
# The W1-05 rules in plain Python (the oracle)
# ---------------------------------------------------------------------------

def has_hangul(text):
    """Hangul Jamo, Compatibility Jamo or Syllables (isHangulKey's ranges)."""
    return isinstance(text, str) and any(
        0x1100 <= ord(ch) <= 0x11FF or 0x3130 <= ord(ch) <= 0x318F or 0xAC00 <= ord(ch) <= 0xD7A3
        for ch in text
    )


def spec_lang(deck, card):
    if deck == "kanji":
        return "ja"
    p_tag = card.get("p_tag") if isinstance(card.get("p_tag"), str) else ""
    lang = card.get("lang") if isinstance(card.get("lang"), str) else ""
    if lang in ("zh", "chinese") or p_tag.startswith("HSK_"):
        return "zh"
    if p_tag.startswith("KOREAN_") or lang in ("ko", "kr", "korean"):
        return "ko"
    if deck == "mining" and has_hangul(card.get("vocabulary_original")):
        return "ko"
    return "ja"


def is_due(card):
    when = card.get("next_review_at")
    return (when is not None and when <= NOW) or (when is None and card.get("difficulty") == "hard")


def is_new(card):
    return card.get("next_review_at") is None and card.get("difficulty") in (None, "unknown", "")


# ---------------------------------------------------------------------------
# Fixture: one learner studying all three languages, plus another learner
# ---------------------------------------------------------------------------

KANJI = ("flaskFlashcardDB", "kanji")
WORDS = ("flaskFlashcardDB", "words")
GRAMMARS = ("flaskFlashcardDB", "grammars")
MINING = ("sentenceMining", "vocabulary")
DECK_OF = {KANJI: "kanji", WORDS: "words", GRAMMARS: "grammars", MINING: "mining"}
# srs-review-queue's collection names -> deck names
QUEUE_DECK = {"kanji": "kanji", "words": "words", "grammars": "grammars", "vocabulary": "mining"}


def mined(n, word, s_tag, user=USER, **fields):
    return {"_id": oid(n), "userId": user, "vocabulary_original": word,
            "p_tag": "sentence_mining", "s_tag": s_tag, "sentences": [], **fields}


BASE_DOCS = {
    KANJI: [
        {"_id": oid(1), "userId": USER, "kanji": "日", "p_tag": "JLPT_N5", "s_tag": "part_1",
         "difficulty": "medium", "srs_stage": 2, "next_review_at": ago(hours=2)},
        {"_id": oid(2), "userId": USER, "kanji": "学", "p_tag": "JLPT_N4", "s_tag": "part_1", "difficulty": "unknown"},
        {"_id": oid(3), "userId": USER, "kanji": "生", "p_tag": "JLPT_N5", "s_tag": "part_1",
         "difficulty": "easy", "srs_stage": 8, "next_review_at": None},
    ],
    WORDS: [
        {"_id": oid(11), "userId": USER, "vocabulary_original": "食べる", "p_tag": "JLPT_N5", "s_tag": "1",
         "difficulty": "medium", "srs_stage": 1, "next_review_at": ago(hours=3)},
        {"_id": oid(12), "userId": USER, "vocabulary_original": "抑える", "p_tag": "essential_600_verbs",
         "s_tag": "verbs-1", "difficulty": "hard"},
        {"_id": oid(13), "userId": USER, "vocabulary_original": "勉強する", "p_tag": "suru_essential_600_verbs",
         "s_tag": "verbs-1", "difficulty": "unknown"},
        {"_id": oid(14), "userId": USER, "vocabulary_original": "急ぐ", "p_tag": "JLPT_N4", "s_tag": "2"},
    ],
    GRAMMARS: [
        {"_id": oid(21), "userId": USER, "title": "ばかり (just; only)", "p_tag": "JLPT_N3", "s_tag": "1",
         "difficulty": "medium", "srs_stage": 3, "next_review_at": ago(hours=5)},
        {"_id": oid(22), "userId": USER, "title": "이/가 [i/ga] (Subject markers)", "p_tag": "KOREAN_1", "s_tag": "1",
         "difficulty": "medium", "srs_stage": 2, "next_review_at": ago(hours=4)},
        {"_id": oid(23), "userId": USER, "title": "-(으)면 [-(eu)myeon] (If, when)", "p_tag": "KOREAN_2", "s_tag": "1",
         "difficulty": "unknown"},
        {"_id": oid(24), "userId": USER, "title": "은/는 [eun/neun] (Topic markers)", "p_tag": "KOREAN_1", "s_tag": "2",
         "difficulty": "unknown"},
        {"_id": oid(25), "userId": USER, "title": "比 (Comparisons: A 比 B)", "p_tag": "HSK_1", "s_tag": "2",
         "difficulty": "medium", "srs_stage": 2, "next_review_at": ago(minutes=30)},
        {"_id": oid(26), "userId": USER, "title": "-고 있다 [-go itda] (Progressive)", "p_tag": "KOREAN_1", "s_tag": "3",
         "difficulty": "hard", "srs_stage": 4, "lapse_count": 5, "next_review_at": later(hours=5)},
        {"_id": oid(27), "userId": USER, "title": "てもいい (may; it's ok to)", "p_tag": "JLPT_N5", "s_tag": "4",
         "difficulty": "hard", "srs_stage": 3, "lapse_count": 4, "next_review_at": later(hours=20)},
        {"_id": oid(51), "userId": OTHER, "title": "이/가 [i/ga] (Subject markers)", "p_tag": "KOREAN_1", "s_tag": "1",
         "difficulty": "medium", "srs_stage": 2, "next_review_at": ago(hours=9)},
    ],
    MINING: [
        mined(31, "학교", "flow", lang="ko", difficulty="medium", srs_stage=2, next_review_at=ago(hours=6),
              sentences=[{"sentence_original": "학교에 가요.", "sentence_english": "I go to school."}]),
        # /learn lessons and word-relations save Korean as "kr"
        mined(32, "먹다", "korean-verbs", lang="kr", difficulty="unknown"),
        # mined before cards carried a lang: Hangul says Korean
        mined(33, "사랑", "text-parser", difficulty="hard"),
        mined(34, "猫", "youtube", lang="jp", difficulty="medium", srs_stage=1, next_review_at=ago(hours=7),
              sentences=[{"sentence_original": "猫が好きです。", "sentence_english": "I like cats."}]),
        mined(35, "犬", "text-parser"),
        mined(36, "学生", "hsk", lang="zh", difficulty="medium", srs_stage=2, next_review_at=ago(hours=2)),
        mined(37, "ありがとう", "text-parser", lang="", difficulty=""),
        # a Hangul headword saved as "jp" is still Korean
        mined(38, "커피", "youtube", lang="jp", difficulty="medium", srs_stage=1, next_review_at=ago(hours=1)),
        # Compatibility Jamo only
        mined(39, "ㅋㅋ", "webtoon", difficulty="unknown"),
        mined(40, "어렵다", "flow", lang="ko", difficulty="hard", srs_stage=4, lapse_count=4,
              next_review_at=later(hours=10)),
        mined(52, "학생", "flow", user=OTHER, lang="ko", difficulty="medium", srs_stage=1,
              next_review_at=ago(hours=9)),
    ],
}

# Cards the queue cannot join with static content today (the e-api words
# route holds Japanese rows only), plus edge shapes for the filters. They are
# counted by srs-due-cards, so the count tests use them.
EXTRA_DOCS = {
    WORDS: [
        {"_id": oid(15), "userId": USER, "vocabulary_original": "学生", "p_tag": "HSK_1", "s_tag": "1", "lang": "zh",
         "difficulty": "medium", "srs_stage": 2, "next_review_at": ago(hours=1)},
        {"_id": oid(16), "userId": USER, "vocabulary_original": "학교", "p_tag": "KOREAN_1", "s_tag": "1",
         "difficulty": "unknown"},
        {"_id": oid(17), "userId": USER, "vocabulary_original": "猫", "p_tag": "flow", "s_tag": "missed",
         "difficulty": "unknown"},
        # lang alone decides outside mining: no Hangul rule for words decks
        {"_id": oid(18), "userId": USER, "vocabulary_original": "사과", "p_tag": "flow", "s_tag": "missed",
         "lang": "kr", "difficulty": "unknown"},
    ],
    GRAMMARS: [
        {"_id": oid(28), "userId": USER, "title": "了 (completed action)", "p_tag": "custom", "s_tag": "1",
         "lang": "zh", "difficulty": "hard"},
    ],
    MINING: [
        mined(41, "爱", "hsk", p_tag="HSK_2", difficulty="unknown"),
        mined(42, "한국", "news", lang="korean", difficulty="medium", srs_stage=5, next_review_at=later(days=3)),
        mined(43, "大学", "news", lang="chinese", difficulty="hard"),
        mined(44, None, "broken", difficulty="unknown"),
        # a hanja spelling has no Hangul; its "kr" tag makes it Korean
        mined(45, "學校", "korean-verbs", lang="kr", difficulty="unknown"),
        # first match wins: an explicit "zh" beats the Hangul rule
        mined(46, "한자", "hsk", lang="zh", difficulty="unknown"),
    ],
}


def merged(*doc_sets):
    out = {}
    for docs in doc_sets:
        for key, rows in docs.items():
            out.setdefault(key, []).extend(rows)
    return out


ALL_DOCS = merged(BASE_DOCS, EXTRA_DOCS)

# Headwords just inside and just outside each Hangul range
_EDGES = [(0x1100, True), (0x11FF, True), (0x10FF, False), (0x1200, False),
          (0x3130, True), (0x318F, True), (0x312F, False), (0x3190, False),
          (0xAC00, True), (0xD7A3, True), (0xABFF, False), (0xD7A4, False)]
EDGE_DOCS = {
    MINING: [mined(100 + i, "a" + chr(cp), "edge", difficulty="unknown") for i, (cp, _) in enumerate(_EDGES)],
}


# ---------------------------------------------------------------------------
# A fake e-api with the shapes of backend/express/my_server.js
# ---------------------------------------------------------------------------

STATIC = {
    "kanji": [
        {"_id": "sk1", "kanji": "日", "reading": "にち、ひ", "k_english": "day, sun", "p_tag": "JLPT_N5", "s_tag": "part_1"},
        {"_id": "sk2", "kanji": "学", "reading": "がく、まな.ぶ", "k_english": "study", "p_tag": "JLPT_N4", "s_tag": "part_1"},
        {"_id": "sk3", "kanji": "生", "reading": "せい、い.きる", "k_english": "life", "p_tag": "JLPT_N5", "s_tag": "part_1"},
    ],
    # The Word model is Japanese only: HSK and Korean word sets have their own routes.
    "words": [
        {"_id": "sw1", "vocabulary_original": "食べる", "vocabulary_simplified": "たべる", "vocabulary_english": "to eat",
         "p_tag": "JLPT_N5", "s_tag": "1"},
        {"_id": "sw2", "vocabulary_original": "抑える_", "vocabulary_simplified": "おさえる", "vocabulary_english": "to suppress",
         "p_tag": "essential_600_verbs", "s_tag": "verbs-1"},
        {"_id": "sw3", "vocabulary_original": "勉強する", "vocabulary_simplified": "べんきょうする", "vocabulary_english": "to study",
         "p_tag": "suru_essential_600_verbs", "s_tag": "verbs-1"},
    ],
    "tanos_words": [
        {"_id": "st1", "vocabulary_original": "急ぐ", "vocabulary_simplified": "いそぐ", "vocabulary_english": "to hurry",
         "p_tag": "JLPT_N4", "s_tag": "2"},
    ],
    "grammars": [
        {"_id": "sg1", "title": "ばかり (just; only)", "p_tag": "JLPT_N3", "s_tag": "1",
         "examples": [{"jp": "食べたばかりです。", "en": "I just ate."}]},
        {"_id": "sg2", "title": "이/가 [i/ga] (Subject markers)", "p_tag": "KOREAN_1", "s_tag": "1",
         "examples": [{"kr": "친구가 와요.", "en": "My friend is coming."}]},
        {"_id": "sg3", "title": "-(으)면 [-(eu)myeon] (If, when)", "p_tag": "KOREAN_2", "s_tag": "1",
         "examples": [{"kr": "비가 오면 집에 있어요.", "en": "If it rains, I stay home."}]},
        {"_id": "sg4", "title": "은/는 [eun/neun] (Topic markers)", "p_tag": "KOREAN_1", "s_tag": "2",
         "examples": [{"kr": "저는 학생이에요.", "en": "I am a student."}]},
        {"_id": "sg5", "title": "比 (Comparisons: A 比 B)", "p_tag": "HSK_1", "s_tag": "2",
         "examples": [{"cn": "我比他高。", "en": "I am taller than him."}]},
        {"_id": "sg6", "title": "-고 있다 [-go itda] (Progressive)", "p_tag": "KOREAN_1", "s_tag": "3",
         "examples": [{"kr": "밥을 먹고 있어요.", "en": "I am eating."}]},
        {"_id": "sg7", "title": "てもいい (may; it's ok to)", "p_tag": "JLPT_N5", "s_tag": "4",
         "examples": [{"jp": "ここに座ってもいいですか。", "en": "May I sit here?"}]},
    ],
}
GRAMMAR_MODEL_KEYS = ("JLPT_", "VIET", "HSK_", "KOREAN_", "CU-TFL_")


class FakeResponse:
    def __init__(self, status_code, payload):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        return copy.deepcopy(self._payload)


def fake_e_api(url, timeout=None, **kwargs):
    parts = urlsplit(url)
    query = {k: v[0] for k, v in parse_qs(parts.query).items()}
    route = parts.path.rsplit("/", 1)[-1]
    p_tag, s_tag = query.get("p_tag", ""), query.get("s_tag")

    def pick(rows):
        return [r for r in rows if r["p_tag"] == p_tag and (s_tag is None or r["s_tag"] == s_tag)]

    if route == "kanji":
        rows = pick(STATIC["kanji"])
        return FakeResponse(200, rows) if rows else FakeResponse(404, {"error": "Kanji data not found"})
    if route in ("words", "tanos_words"):
        return FakeResponse(200, {"words": pick(STATIC[route])})
    if route == "grammars":
        if not any(key in p_tag for key in GRAMMAR_MODEL_KEYS):
            return FakeResponse(400, {"error": "Invalid p_tag or no model available for provided p_tag"})
        return FakeResponse(200, {"grammars": pick(STATIC["grammars"])})
    return FakeResponse(404, {"error": "not found"})


def build_app(mp, docs):
    """The SRS routes over a mongomock holding `docs`, with the fake e-api
    and a frozen clock. The bearer token is the user id."""
    mongo = mongomock.MongoClient()
    for (db_name, coll_name), rows in docs.items():
        if rows:
            mongo[db_name][coll_name].insert_many(copy.deepcopy(rows))

    class FakePyMongo:
        def __init__(self, app, uri=None):
            self.db = mongo["flaskFlashcardDB"]

    mp.setattr(fc, "PyMongo", FakePyMongo)
    mp.setattr(fc, "MongoClient", lambda *a, **k: mongo)
    mp.setattr(fc, "datetime", FrozenDatetime)
    mp.setattr(fc.requests, "get", fake_e_api)
    mp.setattr(da, "flashcard_db", mongo["flaskFlashcardDB"])
    mp.setattr(da, "sentence_mining_db", mongo["sentenceMining"])
    mp.setattr(da, "datetime", FrozenDatetime)
    mp.setattr(auth, "resolve_user", lambda token: {"sub": token})

    app = Flask(__name__)
    fc.FlashcardModule().register_routes(app)
    app.register_blueprint(da.dashboard_analytics_bp)
    return app.test_client(), mongo


def sha(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()


def card_key(item):
    card = item["card"]
    head = card.get("kanji") or card.get("title") or card.get("vocabulary_original")
    return f"{item['collection']}:{head}"


def queue_digest(body):
    return {"due": body["due"], "cards": [card_key(i) for i in body["cards"]], "sha256": sha(body)}


def due_cards_digest(body):
    # Fields added after the snapshot was recorded (byLang) are dropped; one
    # removed since (kanjiSrsDue, always 0 here) is put back as recorded.
    rest = {k: v for k, v in body.items() if k != "byLang"}
    rest.setdefault("kanjiSrsDue", 0)
    return {"total": rest["total"], "due": rest["due"], "newCards": rest["newCards"], "sha256": sha(rest)}


def get(client, path, user=USER):
    return client.get(path, headers={"Authorization": f"Bearer {user}"})


def queue(client, params=""):
    resp = get(client, "/f-api/v1/srs-review-queue" + (f"?{params}" if params else ""))
    assert resp.status_code == 200, resp.get_json()
    return resp.get_json()


def queue_langs(body):
    return [spec_lang(QUEUE_DECK[i["collection"]], i["card"]) for i in body["cards"]]


@pytest.fixture
def client(monkeypatch):
    return build_app(monkeypatch, BASE_DOCS)[0]


@pytest.fixture
def full(monkeypatch):
    return build_app(monkeypatch, ALL_DOCS)


# ---------------------------------------------------------------------------
# The language filter
# ---------------------------------------------------------------------------

def test_every_card_matches_its_own_language(monkeypatch):
    docs = merged(ALL_DOCS, EDGE_DOCS)
    _, mongo = build_app(monkeypatch, docs)
    checked = 0
    for (db_name, coll_name), rows in docs.items():
        deck = DECK_OF[(db_name, coll_name)]
        coll = mongo[db_name][coll_name]
        lang_query = fc.study_lang_filter(deck, "ja")
        for doc in rows:
            query = {"$and": [{"_id": doc["_id"]}, lang_query]} if lang_query else {"_id": doc["_id"]}
            assert bool(coll.count_documents(query)) == (spec_lang(deck, doc) == "ja"), (deck, doc)
            checked += 1
    assert checked == sum(len(rows) for rows in docs.values())


def test_hangul_range_edges():
    for i, (cp, inside) in enumerate(_EDGES):
        assert spec_lang("mining", EDGE_DOCS[MINING][i]) == ("ko" if inside else "ja"), hex(cp)


def test_only_japanese_is_served():
    assert fc.STUDY_LANGS == ("ja",)
    assert fc.study_lang_filter("kanji", "ja") == {}
    for lang in ("ko", "zh"):
        for deck in ("kanji", "words", "grammars", "mining"):
            assert fc.study_lang_filter(deck, lang) is None


def test_lang_param_spellings():
    for value in ("ja", "jp", " JA ", "japanese"):
        assert fc.normalize_study_lang(value) == "ja"
    for value in ("", "en", "ko", "kr", "korean", "zh", "chinese", None, 3):
        assert fc.normalize_study_lang(value) is None


# ---------------------------------------------------------------------------
# srs-review-queue
# ---------------------------------------------------------------------------

def test_the_queue_serves_only_japanese_cards_in_due_order(client):
    ja = queue(client, "lang=ja")
    assert set(queue_langs(ja)) == {"ja"}
    assert [card_key(i) for i in ja["cards"]] == [
        "vocabulary:猫",
        "grammars:ばかり (just; only)",
        "words:食べる",
        "kanji:日",
        "words:抑える",
        "vocabulary:犬",
        "vocabulary:ありがとう",
        "words:急ぐ",
        "kanji:学",
        "words:勉強する",
    ]


NO_LANG_MODES = [
    "",
    "limit=3",
    "new=true",
    "new=true&limit=4",
    "leeches=true",
    "deck=mining",
    "deck=grammars&limit=2",
    "deck=kanji&new=true",
]


@pytest.mark.parametrize("mode", NO_LANG_MODES)
def test_the_unscoped_queue_is_the_japanese_queue(client, mode):
    scoped = queue(client, f"{mode}&lang=ja" if mode else "lang=ja")
    assert queue(client, mode) == scoped
    assert set(queue_langs(scoped)) <= {"ja"}


def test_the_filter_runs_before_the_limit(client):
    # The oldest due mined card is Korean (학교, 6h) after 猫 (7h); a filter
    # applied after the per-deck limit would serve it.
    assert [card_key(i) for i in queue(client, "deck=mining&limit=2")["cards"]] == [
        "vocabulary:猫",
        "vocabulary:犬",
    ]


def test_leeches_skip_foreign_cards(client):
    assert [card_key(i) for i in queue(client, "leeches=true")["cards"]] == [
        "grammars:てもいい (may; it's ok to)",
    ]


def test_lang_spellings_and_errors(client):
    assert queue(client, "lang=jp") == queue(client, "lang=ja")
    assert queue(client, "lang=") == queue(client)
    for value in ("en", "ko", "kr", "zh"):
        resp = get(client, f"/f-api/v1/srs-review-queue?lang={value}")
        assert resp.status_code == 400 and resp.get_json() == {"error": "Invalid lang"}


# ---------------------------------------------------------------------------
# srs-due-cards byLang
# ---------------------------------------------------------------------------

def expected_ja(docs, user=USER):
    out = {"due": 0, "new": 0, "total": 0}
    for key, rows in docs.items():
        for card in rows:
            if card["userId"] != user or spec_lang(DECK_OF[key], card) != "ja":
                continue
            out["total"] += 1
            out["due"] += is_due(card)
            out["new"] += is_new(card)
    return out


def due_cards(client):
    resp = get(client, "/f-api/v1/srs-due-cards")
    assert resp.status_code == 200
    return resp.get_json()


def test_by_lang_counts_japanese_only(full):
    client, _ = full
    assert due_cards(client)["byLang"] == {"ja": expected_ja(ALL_DOCS)}


def test_by_lang_matches_what_the_queue_serves(client):
    by_lang = due_cards(client)["byLang"]
    due = queue(client, "limit=100")
    new = queue(client, "new=true&limit=100")
    served_due = [i for i in due["cards"] if not is_new_card(i["card"])]
    assert by_lang["ja"]["due"] == len(served_due)
    assert by_lang["ja"]["new"] == new["due"]


def is_new_card(card):
    return card.get("srs_stage") is None and card.get("difficulty") in (None, "unknown", "")


def test_other_learners_are_not_counted(full):
    client, _ = full
    body = get(client, "/f-api/v1/srs-due-cards", user=OTHER).get_json()
    assert body["byLang"] == {"ja": {"due": 0, "new": 0, "total": 0}}


def test_due_cards_is_otherwise_unchanged(full):
    client, _ = full
    assert due_cards_digest(due_cards(client)) == DUE_CARDS_SNAPSHOT


# ---------------------------------------------------------------------------
# Snapshot recorded from the pre-W1-05 modules
# ---------------------------------------------------------------------------

DUE_CARDS_SNAPSHOT = {
    "total": 35,
    "due": 14,
    "newCards": 16,
    "sha256": "26bc6e9b59875a79da356500b0c97b6428051cf642cc8469682c392f6fdf57c2"
}
