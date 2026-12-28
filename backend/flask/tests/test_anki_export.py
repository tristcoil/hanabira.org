"""Anki export (.apkg) of a learner's own decks - modules/anki_export.py.

Every test opens the produced package the way Anki does (a zip holding a
collection.anki2 SQLite file and a `media` JSON map) and checks what a learner
would see after importing it.

Run: .venv/bin/python -m pytest tests/test_anki_export.py -q  (from backend/flask)
"""
import base64
import io
import json
import sqlite3
import sys
import tempfile
import zipfile
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import mongomock
import pytest
from bson import ObjectId
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.anki_export as ae  # noqa: E402

USER = "user|reader"
OTHER = "user|someone-else"
H = {"Authorization": f"Bearer {USER}"}

PNG = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"manga-panel" * 20).decode()
MP3 = b"ID3" + b"\x00" * 64


STATIC = {
    "kanji": [
        {"kanji": "日", "reading": "にち / ひ", "k_audio": "/audio/japanese/kanji/k_日.mp3",
         "exampleWord": "日本", "exampleReading": "にほん", "translation": "Japan",
         "audio": "/audio/japanese/kanji/v_日本.mp3", "p_tag": "JLPT_N5", "s_tag": "part_1"},
        {"kanji": "月", "reading": "げつ / つき", "k_audio": "", "exampleWord": "月曜日",
         "exampleReading": "げつようび", "translation": "Monday", "audio": "", "p_tag": "JLPT_N5", "s_tag": "part_1"},
    ],
    "grammars": [
        {"title": "A が いちばん～", "short_explanation": "the most", "formation": "Noun + が + いちばん",
         "long_explanation": "Use **いちばん** for the top.\n\nSecond paragraph.", "p_tag": "JLPT_N5", "s_tag": "1",
         "examples": [{"jp": "寿司が一番好きです。", "romaji": "Sushi ga ichiban suki desu.", "en": "I like sushi most.",
                       "grammar_audio": "/audio/japanese/grammar/s_sushi.mp3"}]},
    ],
    "words": [
        {"vocabulary_original": "上がる", "vocabulary_simplified": "あがる", "vocabulary_english": "to go up",
         "word_type": "Verb", "vocabulary_audio": "/audio/vocab/v_上がる.mp3", "p_tag": "essential_600_verbs", "s_tag": "verbs-1"},
        # /e-api/v1/words ignores its params: another deck's row comes back too
        {"vocabulary_original": "上がる", "vocabulary_simplified": "WRONG", "vocabulary_english": "wrong deck",
         "p_tag": "suru_essential_600_verbs", "s_tag": "verbs-1"},
    ],
    "tanos_words": [],
}


class FakeResp:
    def __init__(self, status=200, body=None, content=b"", ctype="audio/mpeg"):
        self.status_code = status
        self._body = body
        self._content = content
        self.headers = {"Content-Type": ctype}

    def json(self):
        return self._body

    def iter_content(self, n):
        yield self._content


FETCHED = []


def fake_e_api(url, timeout=None):
    parts = urlsplit(url)
    route = parts.path.rsplit("/", 1)[-1]
    q = {k: v[0] for k, v in parse_qs(parts.query).items()}
    rows = STATIC.get(route, [])
    if route != "words":  # words ignores its params, like the real e-api
        rows = [r for r in rows if r["p_tag"] == q.get("p_tag") and ("s_tag" not in q or r["s_tag"] == q["s_tag"])]
    return FakeResp(body=rows if route == "kanji" else {route: rows})


class FakeSession:
    def get(self, url, **kw):
        FETCHED.append(url)
        if "missing" in url:
            return FakeResp(status=404)
        if "html-fallback" in url:
            return FakeResp(content=b"<html>", ctype="text/html")
        if url.endswith(".jpg"):
            return FakeResp(content=b"\xff\xd8thumb", ctype="image/jpeg")
        return FakeResp(content=MP3)

    def close(self):
        pass


@pytest.fixture
def app(monkeypatch):
    FETCHED.clear()
    mongo = mongomock.MongoClient()
    monkeypatch.setattr(ae, "flashcard_db", mongo["flaskFlashcardDB"])
    monkeypatch.setattr(ae, "mining_collection", mongo["sentenceMining"]["vocabulary"])
    monkeypatch.setattr(ae.requests, "get", fake_e_api)
    monkeypatch.setattr(ae.requests, "Session", FakeSession)
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": token})
    flask_app = Flask(__name__)
    flask_app.register_blueprint(ae.anki_export_bp)
    return flask_app.test_client(), mongo


def mined(word, s_tag, lang="jp", user=USER, **sentence):
    doc = {
        "_id": ObjectId(), "userId": user, "p_tag": "sentence_mining", "s_tag": s_tag,
        "vocabulary_original": word, "vocabulary_simplified": sentence.pop("reading", ""),
        "vocabulary_english": sentence.pop("meaning", "meaning"), "vocabulary_audio": sentence.pop("word_audio", ""),
        "difficulty": sentence.pop("difficulty", "unknown"),
        "sentences": [sentence] if sentence else [],
    }
    if lang:
        doc["lang"] = lang
    return doc


def open_apkg(resp):
    """(notes as dicts keyed by field name, media map, zip names, deck names, tags)."""
    assert resp.status_code == 200, resp.get_json()
    z = zipfile.ZipFile(io.BytesIO(resp.data))
    media = json.loads(z.read("media"))
    with tempfile.NamedTemporaryFile(suffix=".anki2") as f:
        f.write(z.read("collection.anki2"))
        f.flush()
        db = sqlite3.connect(f.name)
        models = json.loads(db.execute("select models from col").fetchone()[0])
        decks = json.loads(db.execute("select decks from col").fetchone()[0])
        notes = []
        for mid, flds, tags, guid in db.execute("select mid, flds, tags, guid from notes"):
            names = [fl["name"] for fl in models[str(mid)]["flds"]]
            notes.append({"_model": models[str(mid)]["name"], "_tags": tags.split(), "_guid": guid,
                          **dict(zip(names, flds.split("\x1f")))})
        db.close()
    return notes, media, set(z.namelist()), {d["name"] for d in decks.values()}


def test_manga_deck_exports_only_my_cards_with_the_panel_picture(app):
    client, mongo = app
    coll = mongo["sentenceMining"]["vocabulary"]
    coll.insert_many([
        mined("宝物", "manga", sentence_original="だけどこの石は私の宝物です", sentence_english="But this stone is my treasure",
              sentence_picture=f"data:image/png;base64,{PNG}", reading="たからもの"),
        mined("彼女", "disney"),
        mined("秘密", "manga", user=OTHER),  # someone else's manga card
    ])
    coll.update_one({"vocabulary_original": "宝物"}, {"$set": {"sources": [{"kind": "manga", "series": "Yotsuba", "volume": "1", "page": 12}]}})

    notes, media, names, decks = open_apkg(client.get(
        "/f-api/v1/anki-export?collection=vocabulary&lang=jp&s_tag=manga&deck=Manga", headers=H))

    assert [n["Word"] for n in notes] == ["宝物"]
    note = notes[0]
    assert note["_model"] == "Hanabira Word"
    assert note["Sentence"] == "だけどこの石は私の<b>宝物</b>です"
    assert note["Reading"] == "たからもの"
    assert note["Lang"] == "ja"
    assert "Yotsuba · vol. 1 · p. 12" in note["Source"]
    assert "Hanabira::Japanese::Manga" in decks
    # The picture is inside the package, referenced by the note.
    pic = next(v for v in media.values() if v.endswith(".png"))
    assert note["Picture"] == f'<img src="{pic}">'
    assert any(media_key in names for media_key in media)
    # Japanese words without audio fall back to the dictionary's word audio.
    assert note["WordAudio"].startswith("[sound:hanabira_") and note["WordAudio"].endswith(".mp3]")
    assert any("/d-api/v1/audio/v_" in u for u in FETCHED)
    assert set(note["_tags"]) >= {"hanabira", "hanabira::japanese", "hanabira::manga"}


def test_only_japanese_is_exported(app):
    client, mongo = app
    mongo["sentenceMining"]["vocabulary"].insert_many([
        mined("学校", "youtube", lang="jp"),
        mined("legacy", "youtube", lang=None),  # old Japanese cards carry no lang
        mined("학교", "youtube", lang="ko"),
        mined("学校", "youtube", lang="zh"),
    ])
    jp, *_ = open_apkg(client.get("/f-api/v1/anki-export?collection=vocabulary&lang=jp&s_tag=youtube", headers=H))
    assert sorted(n["Word"] for n in jp) == ["legacy", "学校"]
    for lang in ("ko", "zh"):
        res = client.get(f"/f-api/v1/anki-export?collection=vocabulary&lang={lang}&s_tag=youtube", headers=H)
        assert res.status_code == 400
    res = client.get("/f-api/v1/anki-export?collection=words&p_tag=KOREAN_1", headers=H)
    assert res.status_code == 400


def test_merged_text_parser_deck_takes_a_tag_list(app):
    client, mongo = app
    mongo["sentenceMining"]["vocabulary"].insert_many([
        mined("申請", "japanese-vocab-1"), mined("友達", "verbs-1"), mined("映画", "youtube"),
    ])
    notes, *_ = open_apkg(client.get(
        "/f-api/v1/anki-export?collection=vocabulary&lang=jp&s_tag=japanese-vocab-1,verbs-1", headers=H))
    assert sorted(n["Word"] for n in notes) == ["友達", "申請"]


def test_youtube_card_links_the_moment_and_embeds_the_thumbnail(app):
    client, mongo = app
    mongo["sentenceMining"]["vocabulary"].insert_one(mined(
        "上司", "youtube", sentence_original="上司が帰る前に", sentence_english="before the boss leaves",
        sentence_audio="https://www.youtube.com/watch?v=abc&t=42s",
        sentence_picture="https://img.youtube.com/vi/abc/hqdefault.jpg", source_title="Working life in Japan"))
    notes, media, *_ = open_apkg(client.get("/f-api/v1/anki-export?collection=vocabulary&lang=jp&s_tag=youtube", headers=H))
    note = notes[0]
    assert note["Source"] == '<a href="https://www.youtube.com/watch?v=abc&amp;t=42s">Working life in Japan</a>'
    assert note["Picture"].startswith('<img src="hanabira_') and any(v.endswith(".jpg") for v in media.values())
    assert note["SentenceAudio"] == ""  # a video link is not audio


def test_media_is_fetched_from_the_allow_list_only(app):
    client, mongo = app
    mongo["sentenceMining"]["vocabulary"].insert_many([
        mined("一", "youtube", sentence_original="一", sentence_picture="https://169.254.169.254/latest/meta-data.jpg"),
        mined("二", "youtube", sentence_original="二", sentence_picture="http://img.youtube.com/vi/x/hqdefault.jpg"),
        mined("三", "youtube", sentence_original="三", sentence_audio="/audio/../../etc/passwd.mp3"),
        mined("四", "youtube", sentence_original="四", word_audio="/audio/missing.mp3"),
        mined("五", "youtube", sentence_original="五", word_audio="/audio/html-fallback.mp3"),
    ])
    notes, media, *_ = open_apkg(client.get("/f-api/v1/anki-export?collection=vocabulary&lang=jp&s_tag=youtube", headers=H))
    assert len(notes) == 5
    assert not any("169.254" in u or "passwd" in u or u.startswith("http://img") for u in FETCHED)
    by_word = {n["Word"]: n for n in notes}
    assert by_word["一"]["Picture"] == "" and by_word["二"]["Picture"] == ""
    # Failed fetches leave no dangling [sound:] reference.
    assert by_word["四"]["WordAudio"] == "" and by_word["五"]["WordAudio"] == ""


def test_user_text_is_escaped(app):
    client, mongo = app
    mongo["sentenceMining"]["vocabulary"].insert_one(
        mined("<script>", "news", meaning='<img src=x onerror="alert(1)">', sentence_original="a <b>b</b>"))
    notes, *_ = open_apkg(client.get("/f-api/v1/anki-export?collection=vocabulary&lang=jp&s_tag=news", headers=H))
    assert notes[0]["Word"] == "&lt;script&gt;"
    assert "<img" not in notes[0]["Meaning"]
    assert notes[0]["Sentence"] == "a &lt;b&gt;b&lt;/b&gt;"


def test_kanji_part_joins_static_content_and_audio(app):
    client, mongo = app
    mongo["flaskFlashcardDB"]["kanji"].insert_many([
        {"userId": USER, "kanji": "日", "p_tag": "JLPT_N5", "s_tag": "part_1", "difficulty": "hard"},
        {"userId": USER, "kanji": "月", "p_tag": "JLPT_N5", "s_tag": "part_1", "difficulty": "unknown"},
        {"userId": OTHER, "kanji": "火", "p_tag": "JLPT_N5", "s_tag": "part_1"},
    ])
    notes, media, _, decks = open_apkg(client.get(
        "/f-api/v1/anki-export?collection=kanji&p_tag=JLPT_N5&s_tag=part_1&deck=Kanji%20JLPT%20N5", headers=H))
    by = {n["Kanji"]: n for n in notes}
    assert set(by) == {"日", "月"}
    assert by["日"]["_model"] == "Hanabira Kanji"
    assert by["日"]["ExampleWord"] == "日本" and by["日"]["KanjiAudio"].startswith("[sound:")
    assert "hanabira::rated_hard" in by["日"]["_tags"]
    assert "Hanabira::Japanese::Kanji JLPT N5" in decks
    assert any(u.endswith("/audio/japanese/kanji/k_%E6%97%A5.mp3") for u in FETCHED)


def test_grammar_level_renders_examples_with_audio(app):
    client, mongo = app
    mongo["flaskFlashcardDB"]["grammars"].insert_one(
        {"userId": USER, "title": "A が いちばん～", "p_tag": "JLPT_N5", "s_tag": "1"})
    notes, *_ = open_apkg(client.get("/f-api/v1/anki-export?collection=grammars&p_tag=JLPT_N5&s_tag=all", headers=H))
    g = notes[0]
    assert g["_model"] == "Hanabira Grammar"
    assert "寿司が一番好きです。" in g["Examples"] and "[sound:hanabira_" in g["Examples"]
    assert g["Explanation"] == "Use <b>いちばん</b> for the top.<br><br>Second paragraph."


def test_words_join_their_own_deck_only(app):
    client, mongo = app
    mongo["flaskFlashcardDB"]["words"].insert_one(
        {"userId": USER, "vocabulary_original": "上がる_", "p_tag": "essential_600_verbs", "s_tag": "verbs-1"})
    notes, *_ = open_apkg(client.get(
        "/f-api/v1/anki-export?collection=words&p_tag=essential_600_verbs&s_tag=verbs-1", headers=H))
    assert notes[0]["Word"] == "上がる" and notes[0]["Reading"] == "あがる"


def test_reexport_keeps_note_ids_so_anki_updates_instead_of_duplicating(app):
    client, mongo = app
    mongo["sentenceMining"]["vocabulary"].insert_one(mined("宝物", "manga"))
    url = "/f-api/v1/anki-export?collection=vocabulary&lang=jp&s_tag=manga"
    first, *_ = open_apkg(client.get(url, headers=H))
    second, *_ = open_apkg(client.get(url, headers=H))
    assert first[0]["_guid"] == second[0]["_guid"]


def test_empty_selection_and_bad_params(app):
    client, _ = app
    assert client.get("/f-api/v1/anki-export?collection=vocabulary&lang=jp&s_tag=manga", headers=H).status_code == 404
    assert client.get("/f-api/v1/anki-export?collection=vocabulary&s_tag=manga", headers=H).status_code == 400
    assert client.get("/f-api/v1/anki-export?collection=users", headers=H).status_code == 400
    assert client.get("/f-api/v1/anki-export?collection=kanji&p_tag=KOREAN_1", headers=H).status_code == 400
    assert client.get("/f-api/v1/anki-export?collection=grammars&p_tag=%24where", headers=H).status_code == 400
    assert client.get("/f-api/v1/anki-export?collection=vocabulary&lang=jp").status_code == 401


def test_one_export_at_a_time(app):
    client, mongo = app
    mongo["sentenceMining"]["vocabulary"].insert_one(mined("宝物", "manga"))
    assert ae._export_slot.acquire(blocking=False)
    try:
        resp = client.get("/f-api/v1/anki-export?collection=vocabulary&lang=jp&s_tag=manga", headers=H)
        assert resp.status_code == 429 and resp.headers["Retry-After"]
    finally:
        ae._export_slot.release()
    assert client.get("/f-api/v1/anki-export?collection=vocabulary&lang=jp&s_tag=manga", headers=H).status_code == 200


def test_deck_label_cannot_escape_the_hanabira_tree(app):
    client, mongo = app
    mongo["sentenceMining"]["vocabulary"].insert_one(mined("宝物", "manga"))
    resp = client.get("/f-api/v1/anki-export?collection=vocabulary&lang=jp&s_tag=manga&deck=Default::Evil", headers=H)
    _, _, _, decks = open_apkg(resp)
    assert "Hanabira::Japanese::Default - Evil" in decks
    assert "hanabira-japanese-default-evil.apkg" in resp.headers["Content-Disposition"]
