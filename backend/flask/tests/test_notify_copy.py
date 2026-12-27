"""Push and email copy that speaks from the learner's memory (Knowledge
Everywhere T-NOTIFY).

Run: .venv/bin/python -m pytest tests/test_notify_copy.py -q  (from backend/flask)

  * the daily push names one due word the learner met in their own media
    this week ("37 reviews ready" / "結局 is one - you met it 9x this week")
    and falls back to the plain nudge when there is none;
  * it routes to the flashcards of the language holding most due cards;
  * the weekly digest reports the language the learner actually studied;
  * a completed plan reopens where the client's contentHref sends a shelf
    row (src/features/coverage/itemCoverage.ts).
"""
import sys
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import mongomock
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import modules.email_templates as et  # noqa: E402
import modules.notifications as n  # noqa: E402

USER = "user|learner"
EM_DASH = chr(0x2014)


@pytest.fixture
def decks(monkeypatch):
    """Mongomock decks, encounters and snapshots wired into the module."""
    mc = mongomock.MongoClient()
    flash, mining, login = mc["flash"], mc["mining"], mc["login"]
    monkeypatch.setattr(n, "flashcard_db", flash)
    monkeypatch.setattr(n, "sentence_mining_db", mining)
    monkeypatch.setattr(n, "encounters_collection", login["lexeme_encounters"])
    monkeypatch.setattr(n, "snapshots_collection", login["knowledge_snapshots"])
    monkeypatch.setattr(n, "logins_collection", login["logins"])
    monkeypatch.setattr(n, "activity_collection", login["vocabulary_activity"])
    return flash, mining, login


NOW = datetime.utcnow()
PAST = NOW - timedelta(days=1)


def due_word(coll, word, **over):
    doc = {"userId": USER, "vocabulary_original": word, "next_review_at": PAST, "p_tag": "JLPT_N3"}
    doc.update(over)
    coll.insert_one(doc)


def met(login, word, count, days_ago=1, lang="jp", content="yt:abc"):
    login["lexeme_encounters"].insert_one({
        "userId": USER, "word": word, "lang": lang, "source": "video",
        "contentId": content, "count": count, "lastAt": NOW - timedelta(days=days_ago),
    })


# ------------------------------------------------------------- copy builder

def test_copy_names_the_word_and_how_often_it_was_met():
    title, body = n.daily_due_push_copy(37, {"word": "結局", "count": 9})
    assert title == "37 reviews ready"
    assert body == "結局 is one - you met it 9x this week."


def test_copy_says_once_for_a_single_meeting():
    _, body = n.daily_due_push_copy(12, {"word": "場合", "count": 1})
    assert body == "場合 is one - you met it once this week."


@pytest.mark.parametrize("memory", [None, {}, {"word": "", "count": 4}, {"word": "結局", "count": 0}])
def test_copy_falls_back_to_the_plain_nudge(memory):
    title, body = n.daily_due_push_copy(40, memory)
    assert title == "40 reviews ready"
    assert body == "A few minutes keeps the pile from growing."


def test_copy_has_no_em_dash():
    for memory in (None, {"word": "結局", "count": 3}):
        assert EM_DASH not in "".join(n.daily_due_push_copy(8, memory))


# ------------------------------------------------------------- memory word

def test_memory_word_is_the_due_word_met_most_this_week(decks):
    flash, mining, login = decks
    due_word(flash["words"], "結局_")          # legacy underscored headword
    due_word(mining["vocabulary"], "場合")
    met(login, "結局", 4, content="yt:a")
    met(login, "結局", 5, content="book:b")
    met(login, "場合", 6)

    assert n.due_memory_word(USER, "ja") == {"word": "結局", "count": 9}


def test_memory_word_ignores_old_meetings_and_cards_not_due(decks):
    flash, mining, login = decks
    due_word(flash["words"], "結局")
    due_word(flash["words"], "場合", next_review_at=NOW + timedelta(days=3))
    met(login, "結局", 20, days_ago=10)        # outside the week
    met(login, "場合", 20)                     # not due

    assert n.due_memory_word(USER, "ja") is None


def test_memory_word_skips_whole_sentence_cards(decks):
    flash, mining, login = decks
    due_word(mining["vocabulary"], "昨日は雨でした", card_kind="sentence")
    met(login, "昨日は雨でした", 3)

    assert n.due_memory_word(USER, "ja") is None


def test_memory_word_skips_foreign_cards(decks):
    flash, mining, login = decks
    due_word(flash["words"], "먹다", p_tag="KOREAN_A1")  # left in a shared database
    due_word(flash["words"], "結局")
    met(login, "먹다", 90, lang="kr")
    met(login, "結局", 50)

    assert n.due_memory_word(USER, "ja") == {"word": "結局", "count": 50}


def test_memory_word_read_error_is_none(decks, monkeypatch):
    flash, _, login = decks
    due_word(flash["words"], "結局")

    class Broken:
        def find(self, *a, **k):
            raise RuntimeError("down")

    monkeypatch.setattr(n, "encounters_collection", Broken())
    assert n.due_memory_word(USER, "ja") is None


# --------------------------------------------------------- language routing

def test_due_breakdown_counts_japanese_cards_only(decks):
    flash, mining, _ = decks
    due_word(flash["words"], "結局")
    for w in ("먹다", "가다", "보다"):
        due_word(flash["words"], w, p_tag="KOREAN_A1")
    due_word(mining["vocabulary"], "学习", lang="zh", p_tag="sentence_mining")

    b = n.due_breakdown(USER)

    assert b["byLang"] == {"ja": 1}
    assert b["cards"] == 1 and b["total"] == 1
    assert b["lang"] == "ja"
    assert n.review_path(b) == "/japanese/flashcards"


@pytest.mark.parametrize("breakdown,path", [
    ({"total": 12, "kanji": 0, "cards": 12}, "/japanese/flashcards"),   # legacy shape
    ({"total": 9, "kanji": 0, "cards": 9, "lang": "zh"}, "/japanese/flashcards"),  # legacy value
    ({"total": 9, "kanji": 0, "cards": 9, "lang": "ja"}, "/japanese/flashcards"),
])
def test_review_path(breakdown, path):
    assert n.review_path(breakdown) == path


def test_leading_lang_is_always_japanese():
    assert n.leading_lang({"ja": 0}) == "ja"
    assert n.leading_lang({"ja": 1, "ko": 2, "zh": 3}) == "ja"


# --------------------------------------------------------- the daily job

@pytest.fixture
def daily(decks, monkeypatch):
    pushes = []
    monkeypatch.setattr(n, "_candidate_user_ids", lambda: [USER])
    monkeypatch.setattr(n, "get_prefs", lambda uid: {"dailyDue": False, "push": True, "email": None})
    monkeypatch.setattr(n, "on_vacation", lambda uid: False)
    monkeypatch.setattr(n, "last_login_date", lambda uid: datetime.utcnow().date() - timedelta(days=2))
    monkeypatch.setattr(n, "current_streak", lambda uid: 0)
    monkeypatch.setattr(n, "_pending_plan_completion", lambda uid: None)
    monkeypatch.setattr(n, "_claim_send", lambda *a: True)
    monkeypatch.setattr(n, "_release_send", lambda *a: None)
    monkeypatch.setattr(n, "send_push", lambda uid, title, body, url: (pushes.append((title, body, url)), 1)[1])
    return decks, pushes


def test_daily_push_quotes_a_word_met_this_week(daily):
    (flash, _, login), pushes = daily
    for w in ("結局", "場合", "予定", "最近", "普通"):
        due_word(flash["words"], w)
    met(login, "結局", 9)

    n.run_daily_due_job()

    title, body, url = pushes[0]
    assert title == "5 reviews ready"
    assert body == "結局 is one - you met it 9x this week."
    assert url.endswith("/japanese/flashcards")


def test_daily_push_falls_back_without_a_word(daily):
    (flash, _, _), pushes = daily
    for w in ("結局", "場合", "予定", "最近", "普通"):
        due_word(flash["words"], w)

    n.run_daily_due_job()

    title, body, url = pushes[0]
    assert title == "5 reviews ready"
    assert body == "A few minutes keeps the pile from growing."
    assert url.endswith("/japanese/flashcards")


def test_foreign_cards_alone_send_nothing(daily):
    (flash, _, _), pushes = daily
    for w in ("먹다", "가다", "보다", "하다", "오다"):
        due_word(flash["words"], w, p_tag="KOREAN_A1")

    n.run_daily_due_job()

    assert pushes == []


# ---------------------------------------------------------- weekly digest

def snapshot(login, days_ago, known):
    date = (datetime.utcnow() - timedelta(days=days_ago)).strftime("%Y-%m-%d")
    login["knowledge_snapshots"].insert_one({"userId": USER, "date": date, "known": known})


def test_weekly_stays_japanese_with_coverage(decks, monkeypatch):
    flash, _, login = decks
    monkeypatch.setattr(n, "_coverage_trend", lambda uid: (64.0, 2.0))
    due_word(flash["words"], "結局", last_reviewed_at=NOW - timedelta(days=1))
    snapshot(login, 6, 900)
    snapshot(login, 0, 912)

    stats = n._weekly_stats(USER)

    assert stats["lang"] == "ja" and stats["words_learned"] == 12
    assert stats["coverage_pct"] == 64.0 and stats["kanji_learned"] == 0
    subject, html, text = et.weekly_digest_email(stats, "https://x/unsub")
    assert subject == "Your week in Japanese"
    assert "of what's said in our Japanese videos is in words you know" in html
    assert "Kanji learned" in html
    assert EM_DASH not in html + text


def place(login, word, content, title=None, lang="jp", source="video", days_ago=1):
    doc = {"userId": USER, "word": word, "lang": lang, "source": source, "contentId": content,
           "count": 3, "lastAt": NOW - timedelta(days=days_ago)}
    if title:
        doc["contentTitle"] = title
    login["lexeme_encounters"].insert_one(doc)


def test_weekly_reports_what_hanabira_saw(decks, monkeypatch):
    flash, mining, login = decks
    monkeypatch.setattr(n, "_coverage_trend", lambda uid: (None, None))
    due_word(flash["words"], "結局", last_reviewed_at=NOW - timedelta(days=1))
    snapshot(login, 6, 900)
    snapshot(login, 0, 910)
    for w in ("結局", "場合", "勉強", "先生"):
        place(login, w, "yt:abc", "Your Name <b>ep 3</b>")
    place(login, "結局", "reading:tanuki", "Tanuki")
    place(login, "猫", "custom:local-1")                     # device text: named, no link
    place(login, "古い", "yt:old", "Old video", days_ago=9)  # last week: not counted
    place(login, "먹다", "reading-ko:x", "Korean", lang="kr")  # another language
    mining["vocabulary"].insert_many([
        {"userId": USER, "vocabulary_original": "結局"},
        {"userId": USER, "vocabulary_original": "학교", "lang": "ko"},
    ])
    day = (datetime.utcnow() - timedelta(days=2)).strftime("%Y-%m-%d")
    login["vocabulary_activity"].insert_one({
        "userId": USER, "date": day,
        "grammarQuiz": {"〜ばかり": {"correct": 2, "wrong": 0}, "〜わけ": {"correct": 0, "wrong": 1}},
        "ko": {"grammarQuiz": {"-아서": {"correct": 1, "wrong": 0}}},
    })

    stats = n._weekly_stats(USER)

    assert stats["lang"] == "ja"
    assert stats["words_met"] == 5
    assert stats["words_mined"] == 1 and stats["grammar_practised"] == 2
    top = stats["top_places"]
    assert [p["words"] for p in top] == [4, 1, 1]
    assert top[0]["path"].startswith("/text-parser?type=youtube")
    by_title = {p["title"]: p["path"] for p in top}
    assert by_title["Tanuki"] == "/japanese/reading/tanuki"
    assert by_title["A video"] is None

    _, html, text = et.weekly_digest_email(stats, "https://x/unsub")
    assert "Where you met them" in html and "Where you met them:" in text
    assert "Your Name &lt;b&gt;ep 3&lt;/b&gt;" in html and "<b>ep 3</b>" not in html
    assert "Words met while reading and watching" in html and "Words mined" in html
    assert "Grammar points practised" in html
    assert EM_DASH not in html + text


def test_weekly_quiet_week_hides_the_tracking_rows(decks, monkeypatch):
    flash, _, login = decks
    monkeypatch.setattr(n, "_coverage_trend", lambda uid: (None, None))
    due_word(flash["words"], "結局", last_reviewed_at=NOW - timedelta(days=1))
    snapshot(login, 6, 900)
    snapshot(login, 0, 905)

    stats = n._weekly_stats(USER)
    _, html, text = et.weekly_digest_email(stats, "https://x/unsub")

    assert stats["words_met"] == 0 and stats["top_places"] == []
    assert "words learned this week" in html
    for label in ("Words met", "Words mined", "Grammar points", "Where you met them"):
        assert label not in html and label not in text


def test_weekly_hero_is_words_met_when_nothing_was_learned():
    stats = {"lang": "ja", "words_learned": 0, "kanji_learned": None, "reviews_done": 0,
             "active_days": 2, "coverage_pct": None, "coverage_delta": None,
             "words_met": 120, "words_mined": 0, "grammar_practised": 0, "top_places": []}
    _, html, text = et.weekly_digest_email(stats, "https://x/unsub")
    assert "words met in what you read and watched" in html
    assert "Words met while reading and watching" not in html  # no second copy as a row
    assert text.count("120 words met") == 1


def test_reviews_email_follows_the_routed_path():
    _, html, text = et.reviews_due_email(9, 0, "https://x/unsub", path="/japanese/flashcards?lang=zh")
    assert "/japanese/flashcards?lang=zh" in text


# -------------------------------------------- plan links mirror contentHref

def _parts(link):
    u = urlsplit(link)
    return u.scheme, u.netloc, u.path, parse_qs(u.query)


#: (contentType, contentId, lang, what contentHref returns for the same row)
CONTENT_HREF = [
    ("video", "yt:dQw4w9WgXcQ", "ja",
     "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=dQw4w9WgXcQ&lang=ja"),
    ("video", "yt:abc", "ko", "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=abc&lang=ko"),
    ("video", "abc", "zh", "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=abc&lang=zh"),
    ("reading", "reading:tanuki-story", "ja", "/japanese/reading/tanuki-story"),
    ("manga", "manga:x", "ja", "/manga-reader"),
    ("book", "book:abc", "ja", "/epub-reader"),
    ("subtitle", "sub:sublib:frieren", "ja", "/subtitle-library"),
    ("subtitle", "sublib:frieren", "ko", "/subtitle-library"),
    ("subtitle", "sub:show:abc", "ja", "/season-check?show=show%3Aabc"),
    ("stream", "netflix:81234567", "ja", "https://www.netflix.com/watch/81234567"),
    ("stream", "disney:abc", "ja", "https://www.disneyplus.com/play/abc"),
    ("stream", "other:1", "ja", "/comprehensible"),
    ("reading", "library:botchan:12", "ja", "/comprehensible"),
    ("book", "library:botchan", "ja", "/comprehensible"),
    ("book", "ln:4821", "ja", "/light-novel-reader"),
    ("video", "ln:4821", "ko", "/light-novel-reader"),
    ("text", "text:abc", "ja", "/custom-text"),
    # Korean/Chinese readings from older releases have no page here.
    ("reading", "reading-ko:the-fox", "ko", "/comprehensible"),
    ("reading", "reading-zh:xiao-ma", "zh", "/comprehensible"),
    ("reading", "poetry-ko:azaleas", "ko", "/comprehensible"),
    ("reading", "news:0123abcd", "ja", "/comprehensible"),
    ("reading", "theater:momotaro", "ja", "/comprehensible"),
    ("reading", "kirie:story", "ja", "/kirie"),
    ("reading", "monogatari:kaguya", "ja", "/comprehensible"),
    ("reading", "momotaro", "ja", "/japanese/reading/momotaro"),
    # Device-only text has no page: the custom-text reader's landing.
    ("reading", "custom:0123456789abcdef", "ja", "/custom-text"),
]


@pytest.mark.parametrize("kind,cid,lang,client", CONTENT_HREF)
def test_plan_link_mirrors_the_client_content_href(kind, cid, lang, client):
    assert _parts(n.plan_link(kind, cid, lang)) == _parts(client)


def test_plan_link_keeps_the_video_url_encoded():
    link = n.plan_link("video", "yt:a&b=c", "ja")
    assert "url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3Da%26b%3Dc" in link
    assert parse_qs(urlsplit(link).query)["url"] == ["https://www.youtube.com/watch?v=a&b=c"]


def test_plan_payload_links_in_japanese(monkeypatch):
    monkeypatch.setattr(n, "base_url", lambda: "https://hanabira.org")
    plan = {"contentType": "video", "contentId": "yt:abc", "label": "Vlog", "lang": "ko",
            "pctAtPlan": 70, "pctAtCompletion": 90}
    _, _, url = n._plan_push_payload(plan)
    assert parse_qs(urlsplit(url).query)["lang"] == ["ja"]
    plan.pop("lang")
    _, _, url = n._plan_push_payload(plan)
    assert parse_qs(urlsplit(url).query)["lang"] == ["ja"]
