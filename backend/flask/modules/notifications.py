"""
Notifications - email + web push (BEST_ON_MARKET_INSIGHTS §1).

Before this module Hanabira had no way to contact a user at all: no SMTP, no
push, and an email waitlist that had never been mailed. Every retention
mechanic already built (streaks, freezes, vacation mode, due badges) only pays
out if the user comes back, and coming back was 100% user-initiated.

Three messages, each with a hard frequency cap:

  daily_due   at most once/day, only when cards are actually due, skipped when
              the user already studied today or is on vacation, auto-paused
              once they have been away for a while.
  weekly      at most once per ISO week; carries coverage growth (§2).

Preferences default ON (see DEFAULT_PREFS) with one-click List-Unsubscribe on
every message; unsubscribe links are HMAC-signed so they need no session and
cannot be guessed - the same pattern as the leaderboard/forum public ids.
"""

import hashlib
import hmac
import json
import logging
import os
from datetime import datetime, timedelta, timezone

from flask import Blueprint, request, jsonify, g, redirect
from bson import ObjectId
from pymongo import MongoClient, ASCENDING

from auth import token_required
from modules.flashcards import STUDY_LANGS, srs_due_filter, study_lang_filter
from modules.mailer import send_email, base_url, is_configured
from modules import email_templates

logger = logging.getLogger(__name__)

notifications_bp = Blueprint("notifications", __name__)

MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
client = MongoClient(MONGO_URI)

notif_db = client["notifications_db"]
prefs_collection = notif_db["preferences"]
push_collection = notif_db["push_subscriptions"]
sends_collection = notif_db["sends"]

login_db = client["login_db"]
logins_collection = login_db["logins"]
vacation_collection = login_db["vacation_periods"]
snapshots_collection = login_db["knowledge_snapshots"]
email_db = client["email_db"]
users_collection = email_db["users"]
flashcard_db = client["flaskFlashcardDB"]
sentence_mining_db = client["sentenceMining"]
# Words the learner met in their own media (modules/lexeme_encounters.py):
# the daily push quotes one due word from here.
encounters_collection = login_db["lexeme_encounters"]
# Daily activity (modules/vocabulary_activity.py): the weekly digest counts
# the grammar points practised from it.
activity_collection = login_db["vocabulary_activity"]

# --- policy knobs (change these to change the product's behaviour) ----------

#: New users get these until they visit /settings/notifications.
#:
#: **Email is off by default and deliberately so** (owner decision 2026-07-29):
#: bulk mail from a young domain lands in Gmail's spam folder unless you commit
#: to SPF/DKIM/DMARC, IP warming and staying under Gmail's 0.3% spam-rate
#: threshold - and a bad reputation would also poison the auth mail the domain
#: has to send. Web push carries none of that risk (no domain reputation, no
#: spam filter), so it is the retention channel we actually run.
#:
#: The email jobs still work if you ever set SMTP env AND flip these to True;
#: until then they are inert. To remove email entirely:
#:   git rm modules/mailer.py modules/email_templates.py
#: and delete the three run_*_job functions below.
DEFAULT_PREFS = {"dailyDue": False, "weekly": False}

#: Don't email a daily reminder unless at least this many cards are due -
#: a "1 review is waiting" email is noise, not a nudge.
MIN_DUE_FOR_EMAIL = 5

#: Stop daily reminders once the user has been away this long.
DAILY_PAUSE_AFTER_DAYS = 14

_INDEXES_READY = False


def _ensure_indexes():
    global _INDEXES_READY
    if _INDEXES_READY:
        return
    try:
        prefs_collection.create_index([("userId", ASCENDING)], unique=True)
        push_collection.create_index([("endpoint", ASCENDING)], unique=True)
        push_collection.create_index([("userId", ASCENDING)])
        # one row per (user, type, period) = the frequency cap, enforced by Mongo
        sends_collection.create_index(
            [("userId", ASCENDING), ("type", ASCENDING), ("periodKey", ASCENDING)],
            unique=True,
        )
        _INDEXES_READY = True
    except Exception as e:
        logger.warning("[NOTIFICATIONS] index creation skipped: %s", e)


# --------------------------------------------------------------------------
# unsubscribe tokens
# --------------------------------------------------------------------------

def _unsub_secret() -> str:
    secret = os.environ.get("NOTIFICATIONS_UNSUB_SECRET")
    if not secret:
        # Deterministic dev fallback so links work locally; production must set
        # the env var (see .env.example).
        logger.warning("[NOTIFICATIONS] NOTIFICATIONS_UNSUB_SECRET unset - using dev fallback")
        return "hanabira-dev-unsubscribe-secret"
    return secret


def unsub_token(user_id: str) -> str:
    return hmac.new(
        _unsub_secret().encode("utf-8"), user_id.encode("utf-8"), hashlib.sha256
    ).hexdigest()[:32]


def unsub_url(user_id: str, kind: str) -> str:
    return (
        f"{base_url()}/f-api/v1/notifications/unsubscribe"
        f"?u={user_id}&t={unsub_token(user_id)}&k={kind}"
    )


# --------------------------------------------------------------------------
# preferences
# --------------------------------------------------------------------------

def get_prefs(user_id: str) -> dict:
    """Stored preferences merged over the defaults; always has an email key."""
    _ensure_indexes()
    doc = prefs_collection.find_one({"userId": user_id}) or {}
    prefs = dict(DEFAULT_PREFS)
    for key in DEFAULT_PREFS:
        if key in doc:
            prefs[key] = bool(doc[key])
    prefs["email"] = doc.get("email") or _lookup_email(user_id)
    prefs["push"] = bool(doc.get("push", False))
    return prefs


def _lookup_email(user_id: str):
    """Account email saved by an earlier release (users.userName), if any."""
    doc = users_collection.find_one({"userId": user_id}, {"userName": 1})
    name = (doc or {}).get("userName") or ""
    return name if "@" in name else None


@notifications_bp.route("/f-api/v1/notification-preferences", methods=["GET"])
@token_required
def read_preferences():
    user_sub = g.get("user", {}).get("sub")
    if not user_sub:
        return jsonify({"error": "Invalid token payload"}), 400
    prefs = get_prefs(user_sub)
    return jsonify({
        **prefs,
        "configured": is_configured(),
        "pushAvailable": bool(os.environ.get("VAPID_PUBLIC_KEY")),
    }), 200


@notifications_bp.route("/f-api/v1/notification-preferences", methods=["POST"])
@token_required
def write_preferences():
    user_sub = g.get("user", {}).get("sub")
    if not user_sub:
        return jsonify({"error": "Invalid token payload"}), 400

    data = request.get_json(silent=True) or {}
    update = {"userId": user_sub, "updatedAt": datetime.now(timezone.utc)}
    for key in DEFAULT_PREFS:
        if key in data:
            update[key] = bool(data[key])
    # Let the user correct the stored address.
    email = data.get("email")
    if isinstance(email, str) and "@" in email and len(email) <= 254:
        update["email"] = email.strip()

    _ensure_indexes()
    prefs_collection.update_one({"userId": user_sub}, {"$set": update}, upsert=True)
    return jsonify(get_prefs(user_sub)), 200


@notifications_bp.route("/f-api/v1/notifications/unsubscribe", methods=["GET", "POST"])
def unsubscribe():
    """
    One-click unsubscribe. No auth on purpose: it is reached from an email
    client (including RFC 8058 automated POSTs), where no session exists.
    """
    user_id = request.args.get("u", "")
    token = request.args.get("t", "")
    kind = request.args.get("k", "all")

    if not user_id or not hmac.compare_digest(token, unsub_token(user_id)):
        return jsonify({"error": "Invalid unsubscribe link"}), 403

    keys = list(DEFAULT_PREFS) if kind == "all" else [kind]
    update = {k: False for k in keys if k in DEFAULT_PREFS}
    if not update:
        return jsonify({"error": "Unknown notification type"}), 400

    _ensure_indexes()
    prefs_collection.update_one(
        {"userId": user_id},
        {"$set": {**update, "userId": user_id, "updatedAt": datetime.now(timezone.utc)}},
        upsert=True,
    )
    logger.info("[NOTIFICATIONS] unsubscribed %s from %s", user_id, kind)

    if request.method == "POST":
        return jsonify({"message": "Unsubscribed"}), 200
    return redirect(f"{base_url()}/settings/notifications?unsubscribed={kind}", code=302)


# --------------------------------------------------------------------------
# web push subscriptions
# --------------------------------------------------------------------------

@notifications_bp.route("/f-api/v1/notifications/vapid-public-key", methods=["GET"])
def vapid_public_key():
    return jsonify({"key": os.environ.get("VAPID_PUBLIC_KEY", "")}), 200


@notifications_bp.route("/f-api/v1/push-subscription", methods=["POST"])
@token_required
def save_push_subscription():
    user_sub = g.get("user", {}).get("sub")
    if not user_sub:
        return jsonify({"error": "Invalid token payload"}), 400

    data = request.get_json(silent=True) or {}
    endpoint = data.get("endpoint")
    keys = data.get("keys") or {}
    if not endpoint or not keys.get("p256dh") or not keys.get("auth"):
        return jsonify({"error": "Invalid subscription"}), 400

    _ensure_indexes()
    push_collection.update_one(
        {"endpoint": endpoint},
        {"$set": {
            "userId": user_sub,
            "endpoint": endpoint,
            "keys": {"p256dh": keys["p256dh"], "auth": keys["auth"]},
            "updatedAt": datetime.now(timezone.utc),
        }},
        upsert=True,
    )
    prefs_collection.update_one(
        {"userId": user_sub},
        {"$set": {"userId": user_sub, "push": True}},
        upsert=True,
    )
    return jsonify({"message": "Subscribed"}), 200


@notifications_bp.route("/f-api/v1/push-subscription", methods=["DELETE"])
@token_required
def delete_push_subscription():
    user_sub = g.get("user", {}).get("sub")
    if not user_sub:
        return jsonify({"error": "Invalid token payload"}), 400
    endpoint = (request.get_json(silent=True) or {}).get("endpoint")
    query = {"endpoint": endpoint} if endpoint else {"userId": user_sub}
    push_collection.delete_many(query)
    prefs_collection.update_one(
        {"userId": user_sub}, {"$set": {"userId": user_sub, "push": False}}, upsert=True
    )
    return jsonify({"message": "Unsubscribed"}), 200


def send_push(user_id: str, title: str, body: str, url: str) -> int:
    """
    Push to every device of one user. Returns the number of successful sends.
    pywebpush is an optional dependency: without it (or without VAPID keys)
    this is a no-op so email still works.
    """
    public_key = os.environ.get("VAPID_PUBLIC_KEY")
    private_key = os.environ.get("VAPID_PRIVATE_KEY")
    if not public_key or not private_key:
        return 0
    try:
        from pywebpush import webpush, WebPushException
    except ImportError:
        logger.warning("[NOTIFICATIONS] pywebpush not installed - push skipped")
        return 0

    subject = os.environ.get("VAPID_SUBJECT", "mailto:hello@hanabira.org")
    payload = json.dumps({"title": title, "body": body, "url": url})
    sent = 0
    for sub in push_collection.find({"userId": user_id}):
        try:
            webpush(
                subscription_info={"endpoint": sub["endpoint"], "keys": sub["keys"]},
                data=payload,
                vapid_private_key=private_key,
                vapid_claims={"sub": subject},
                timeout=10,
            )
            sent += 1
        except WebPushException as e:
            # 404/410 mean the browser dropped the subscription - clean it up.
            status = getattr(getattr(e, "response", None), "status_code", None)
            if status in (404, 410):
                push_collection.delete_one({"endpoint": sub["endpoint"]})
            else:
                logger.warning("[NOTIFICATIONS] push failed for %s: %s", user_id, e)
        except Exception as e:
            logger.warning("[NOTIFICATIONS] push error for %s: %s", user_id, e)
    return sent


# --------------------------------------------------------------------------
# shared job helpers
# --------------------------------------------------------------------------

def _claim_send(user_id: str, kind: str, period_key: str) -> bool:
    """
    Atomically claim the right to send (user, kind, period). Returns False if
    it was already claimed - the unique index is the frequency cap, so a job
    that runs twice (retry, overlapping cron) cannot double-send.
    """
    _ensure_indexes()
    try:
        sends_collection.insert_one({
            "userId": user_id,
            "type": kind,
            "periodKey": period_key,
            "sentAt": datetime.now(timezone.utc),
        })
        return True
    except Exception:
        return False


def _release_send(user_id: str, kind: str, period_key: str):
    """Undo a claim when delivery failed, so the next run can retry."""
    try:
        sends_collection.delete_one(
            {"userId": user_id, "type": kind, "periodKey": period_key}
        )
    except Exception:
        pass


def _decks():
    """Same four SRS decks dashboard_analytics counts, by study_lang_filter
    deck name."""
    return [
        ("kanji", flashcard_db["kanji"]),
        ("words", flashcard_db["words"]),
        ("grammars", flashcard_db["grammars"]),
        ("mining", sentence_mining_db["vocabulary"]),
    ]


def cards_by_lang(base_filter: dict) -> dict:
    """{ja, ko, zh} card counts matching `base_filter` across the four decks.
    study_lang_filter partitions every deck, so the values add up to the
    plain total."""
    counts = {lang: 0 for lang in STUDY_LANGS}
    for deck, coll in _decks():
        for lang in STUDY_LANGS:
            scope = study_lang_filter(deck, lang)
            if scope is None:
                continue
            counts[lang] += coll.count_documents({"$and": [base_filter, scope]} if scope else base_filter)
    return counts


def leading_lang(counts: dict) -> str:
    """The study language holding the most cards; Japanese wins ties, so a
    learner with nothing counted keeps today's Japanese routes."""
    lead = "ja"
    for lang in STUDY_LANGS:
        if (counts.get(lang) or 0) > (counts.get(lead) or 0):
            lead = lang
    return lead


def review_path(breakdown: dict) -> str:
    """Where the review button lands: the flashcards page."""
    return "/japanese/flashcards"


def due_breakdown(user_id: str) -> dict:
    """Review debt of the flashcard decks, by study language (byLang; lang =
    the leader). Callers that just need a total use due_count()."""
    now = datetime.utcnow()
    by_lang = cards_by_lang(srs_due_filter(user_id, now))
    cards = sum(by_lang.values())
    lang = leading_lang(by_lang)
    return {"cards": cards, "total": cards, "byLang": by_lang, "lang": lang}


# --------------------------------------------------------------------------
# the daily push speaks from the learner's memory
# --------------------------------------------------------------------------

#: Lookback for "you met it Nx this week".
MEMORY_DAYS = 7
#: Due headwords read per deck when looking for one the learner met lately.
MEMORY_SCAN_CARDS = 300
#: Stored lexeme_encounters lang per study language.
_ENCOUNTER_LANG = {"ja": "jp"}


def _encounter_variants(word: str, lang: str):
    """Forms an encounter row may carry for a card headword."""
    return (word,)


def due_memory_word(user_id: str, lang: str, now=None):
    """{word, count}: the due word card (words or mining deck, study language
    `lang`) the learner met most in their own videos and books over the last
    MEMORY_DAYS days, or None. Best effort: any read error is None."""
    now = now or datetime.utcnow()
    try:
        heads = []
        for deck, coll in (("words", flashcard_db["words"]), ("mining", sentence_mining_db["vocabulary"])):
            scope = study_lang_filter(deck, lang)
            if scope is None:
                continue
            query = {"$and": [srs_due_filter(user_id, now), scope]} if scope else srs_due_filter(user_id, now)
            if deck == "mining":
                # Whole-sentence cards carry no single word to quote.
                query = {"$and": [query, {"card_kind": {"$ne": "sentence"}}]}
            for doc in coll.find(query, {"_id": 0, "vocabulary_original": 1}).limit(MEMORY_SCAN_CARDS):
                word = doc.get("vocabulary_original")
                if isinstance(word, str):
                    word = word.strip().rstrip("_")
                    if word:
                        heads.append(word)
        if not heads:
            return None
        form_to_head = {}
        for head in heads:
            for form in _encounter_variants(head, lang):
                form_to_head.setdefault(form, head)
        totals = {}
        rows = encounters_collection.find(
            {
                "userId": user_id,
                "lang": _ENCOUNTER_LANG.get(lang, lang),
                "word": {"$in": sorted(form_to_head)},
                "lastAt": {"$gte": now - timedelta(days=MEMORY_DAYS)},
            },
            {"_id": 0, "word": 1, "count": 1},
        )
        for row in rows:
            head = form_to_head.get(row.get("word"))
            if head:
                totals[head] = totals.get(head, 0) + int(row.get("count") or 0)
        best = max(sorted(totals), key=lambda w: totals[w], default=None)
        if best is None or totals[best] < 1:
            return None
        return {"word": best, "count": totals[best]}
    except Exception as e:
        logger.warning("[NOTIFICATIONS] memory word lookup failed for %s: %s", user_id, e)
        return None


def daily_due_push_copy(due: int, memory=None):
    """(title, body) of the daily reviews push. With a memory word the body
    names one card the learner met in their own media this week; without
    one it is the plain nudge."""
    plural = "review" if due == 1 else "reviews"
    title = f"{due} {plural} ready"
    if memory and memory.get("word") and (memory.get("count") or 0) > 0:
        count = int(memory["count"])
        times = "once" if count == 1 else f"{count}x"
        return title, f"{memory['word']} is one - you met it {times} this week."
    return title, "A few minutes keeps the pile from growing."


def due_count(user_id: str) -> int:
    return due_breakdown(user_id)["total"]


def last_login_date(user_id: str):
    doc = logins_collection.find_one({"userId": user_id}, sort=[("date", -1)])
    if not doc:
        return None
    try:
        return datetime.strptime(doc["date"], "%Y-%m-%d").date()
    except (KeyError, ValueError):
        return None


def on_vacation(user_id: str) -> bool:
    today = datetime.utcnow().strftime("%Y-%m-%d")
    return bool(vacation_collection.find_one({
        "userId": user_id,
        "active": True,
        "startDate": {"$lte": today},
        "endDate": {"$gte": today},
    }))


def current_streak(user_id: str) -> int:
    """Consecutive days ending today or yesterday - display only."""
    dates = {
        d["date"] for d in logins_collection.find({"userId": user_id}, {"date": 1})
    }
    today = datetime.utcnow().date()
    if today.strftime("%Y-%m-%d") not in dates:
        today = today - timedelta(days=1)
        if today.strftime("%Y-%m-%d") not in dates:
            return 0
    streak, cursor = 0, today
    while cursor.strftime("%Y-%m-%d") in dates:
        streak += 1
        cursor -= timedelta(days=1)
    return streak


def _candidate_user_ids():
    """Everyone who has ever logged in - the only population worth mailing."""
    return logins_collection.distinct("userId")


# --------------------------------------------------------------------------
# job 1: daily reviews-due
# --------------------------------------------------------------------------

# --------------------------------------------------------------------------
# plan completion - the payoff push (IDENTITY_AND_COVERAGE plan D3)
#
# Every other message this module sends is an obligation ("N reviews ready").
# This one is the opposite kind: a delivery on a promise the learner opted into
# by choosing that specific video or book, and the best payload the product
# can send. Push only - email is deliberately off (see DEFAULT_PREFS) and this
# does not reopen that decision. No separate preference: the device push
# switch is the switch; a once-ever celebration is what people turned it on
# for, and a toggle for one rare, wanted message is clutter.
# --------------------------------------------------------------------------

def _q(value: str) -> str:
    """Content ids are client-supplied strings; never interpolate one raw.
    Same safe set as the client's encodeURIComponent."""
    from urllib.parse import quote
    return quote(value, safe="!'()*~")


#: Type prefix of a stored content id, stripped before linking. Mirrors
#: bareContentId in src/features/coverage/itemCoverage.ts.
_ID_PREFIX = {
    "video": "yt:", "book": "book:", "manga": "manga:", "reading": "reading:",
    "text": "text:", "subtitle": "sub:",
}


def _bare_id(kind: str, cid: str) -> str:
    prefix = _ID_PREFIX.get(kind)
    return cid[len(prefix):] if prefix and cid.startswith(prefix) else cid


def _stream_link(cid: str, lang: str = "ja") -> str:
    """A Netflix / Disney+ episode (measured by the browser extension) can only
    be reopened on the service itself."""
    if cid.startswith("netflix:"):
        return f"https://www.netflix.com/watch/{_q(cid[8:])}"
    if cid.startswith("disney:"):
        return f"https://www.disneyplus.com/play/{_q(cid[7:])}"
    return "/comprehensible"


def _video_link(cid: str, lang: str = "ja") -> str:
    bare = _bare_id("video", cid)
    if not bare:
        return "/text-parser"
    # Same params, in the same order, as the client's link. The YouTube URL
    # travels encoded (the id is client-supplied); the player reads back the
    # same url and lang.
    return f"/text-parser?type=youtube&url={_q('https://www.youtube.com/watch?v=' + bare)}&lang={lang}"


def _reading_link(cid: str, lang: str = "ja") -> str:
    bare = _bare_id("reading", cid)
    return f"/japanese/reading/{_q(bare)}" if bare else "/japanese/reading"


def _subtitle_link(cid: str, lang: str = "ja") -> str:
    # Subtitle-library titles have their own page; a show checked on
    # /season-check is kept in that browser's IndexedDB.
    bare = _bare_id("subtitle", cid)
    if bare.startswith("sublib:"):
        return "/subtitle-library"
    return f"/season-check?show={_q(bare)}" if bare else "/season-check"


#: Where a completed plan reopens, per content type: (content id, StudyLang)
#: -> path. plan_link() mirrors contentHref in
#: src/features/coverage/itemCoverage.ts, so a push and a shelf row land in
#: the same place.
_PLAN_LINKS = {
    "video": _video_link,
    "book": lambda cid, lang="ja": "/epub-reader",
    "manga": lambda cid, lang="ja": "/manga-reader",
    "reading": _reading_link,
    "subtitle": _subtitle_link,
    "stream": _stream_link,
}


def _slug_page(base: str):
    """A route that needs the id's rest: base + rest, or no page when empty."""
    return lambda rest, cid, lang: f"{base}{_q(rest)}" if rest else None


#: Content-id prefix -> the page that shows that content again: (rest after
#: the prefix, full id, StudyLang) -> path, or None when the place has no
#: page. Mirrors PLACE_ROUTES in src/features/coverage/itemCoverage.ts.
_PLACE_ROUTES = (
    ("yt:", lambda rest, cid, lang: plan_link("video", cid, lang)),
    ("reading:", _slug_page("/japanese/reading/")),
    # Removed in the Community Edition: no page (old records fall back).
    ("reading-ko:", lambda rest, cid, lang: None),
    ("reading-zh:", lambda rest, cid, lang: None),
    ("ln:", lambda rest, cid, lang: plan_link("book", cid, lang)),
    # Removed in the Community Edition: no page (old records fall back).
    ("news:", lambda rest, cid, lang: None),
    ("theater:", lambda rest, cid, lang: None),
    ("poetry:", lambda rest, cid, lang: None),
    ("poetry-ko:", lambda rest, cid, lang: None),
    ("monogatari:", lambda rest, cid, lang: None),
    ("kirie:", lambda rest, cid, lang: "/kirie"),
    ("book:", lambda rest, cid, lang: "/epub-reader"),
    ("epub:", lambda rest, cid, lang: "/epub-reader"),
    ("sublib:", lambda rest, cid, lang: "/subtitle-library"),
    ("sub:", lambda rest, cid, lang: plan_link("subtitle", cid, lang)),
)

#: Text that lives only on the device (pasted, imported) has no page of its
#: own: its plan opens the custom-text reader's landing.
_DEVICE_TEXT_PREFIXES = ("custom:", "text:")


def plan_link(kind: str, cid: str, lang: str = "ja") -> str:
    """Light-novel ids ("ln:<id>") open their reader whatever the type; old
    public-domain library ids ("library:...") have no page any more; device-only text opens
    /custom-text; an id prefixed for another place ("reading-ko:",
    "news:"...) routes by its prefix (_PLACE_ROUTES); everything else by
    type."""
    cid = cid or ""
    if cid.startswith("library:"):
        return "/comprehensible"
    if cid.startswith("ln:"):
        return "/light-novel-reader"
    if cid.startswith(_DEVICE_TEXT_PREFIXES):
        return "/custom-text"
    if _bare_id(kind, cid) == cid:
        for prefix, route in _PLACE_ROUTES:
            if cid.startswith(prefix):
                return route(cid[len(prefix):], cid, lang) or "/comprehensible"
    link = _PLAN_LINKS.get(kind)
    return link(cid, lang) if link else "/comprehensible"

_PLAN_VERBS = {
    "video": "watch", "book": "read", "manga": "read", "reading": "read",
    "subtitle": "watch", "stream": "watch",
}


def _plan_lang(value) -> str:
    """A plan row's study language: always ja in this build (absent = ja,
    as in modules/item_coverage.py)."""
    return "ja"


def _pending_plan_completion(user_id: str):
    """The newest completed plan nobody has been told about, or None."""
    try:
        from modules.item_coverage import coverage_plans_collection

        return coverage_plans_collection.find_one(
            {"userId": user_id, "status": "complete", "notifiedAt": None},
            sort=[("completedAt", -1)],
        )
    except Exception as e:
        logger.warning("[NOTIFICATIONS] plan lookup failed for %s: %s", user_id, e)
        return None


def _plan_push_payload(plan: dict):
    """(title, body, url) for one completed plan. Quotes the measured percent
    when one exists, the projection otherwise - never a mix of the two."""
    kind = plan.get("contentType") or "video"
    label = (plan.get("label") or "").strip()
    verb = _PLAN_VERBS.get(kind, "open")
    before = round(plan.get("pctAtPlan") or 0)
    after = round(plan.get("pctAtCompletion") or plan.get("projectedPct") or 0)
    title = f"You can {verb} {label} now" if label else f"You can {verb} this now"
    body = f"{before}% -> {after}%. The words you studied closed the gap."
    link = plan_link(kind, plan.get("contentId") or "", _plan_lang(plan.get("lang")))
    return title, body, link if link.startswith("https://") else f"{base_url()}{link}"


def _mark_plan_notified(plan_id):
    try:
        from modules.item_coverage import coverage_plans_collection

        coverage_plans_collection.update_one(
            {"_id": plan_id}, {"$set": {"notifiedAt": datetime.now(timezone.utc)}}
        )
    except Exception as e:
        logger.warning("[NOTIFICATIONS] plan notified stamp failed: %s", e)


def run_daily_due_job(dry_run: bool = False) -> dict:
    today = datetime.utcnow().date()
    period_key = today.strftime("%Y-%m-%d")
    stats = {"considered": 0, "sent": 0, "skipped": 0, "pushed": 0, "planPushed": 0}

    for user_id in _candidate_user_ids():
        stats["considered"] += 1
        prefs = get_prefs(user_id)

        # Payoff first. If a plan completed, that is today's one message - it
        # replaces the due reminder rather than joining it (two pushes in a
        # day is one too many), and it goes out even to someone who studied
        # today or drifted away: it is not a nag, it is the reason to return.
        if prefs.get("push") and not on_vacation(user_id):
            plan = _pending_plan_completion(user_id)
            if plan is not None:
                if dry_run:
                    stats["planPushed"] += 1
                    continue
                if _claim_send(user_id, "plan_complete", str(plan["_id"])):
                    title, body, url = _plan_push_payload(plan)
                    pushed = send_push(user_id, title, body, url)
                    # Stamp even on zero deliveries: the subscription may be
                    # dead, and retrying a celebration daily would be worse.
                    _mark_plan_notified(plan["_id"])
                    if pushed:
                        stats["planPushed"] += 1
                        stats["pushed"] += pushed
                        stats["sent"] += 1
                        continue

        # Push is gated by the device switch alone; `dailyDue` is the EMAIL
        # switch (the settings page labels it "Same reminder as above, by
        # email"). Before this, a push-only user was skipped here because
        # dailyDue defaults to False, so the push the settings page promised
        # never went out.
        wants_push = bool(prefs.get("push"))
        wants_email = bool(prefs.get("dailyDue") and prefs.get("email"))
        if not wants_push and not wants_email:
            stats["skipped"] += 1
            continue

        last = last_login_date(user_id)
        # already studied today -> the reminder would be noise
        if last == today:
            stats["skipped"] += 1
            continue
        # away too long: stop reminding
        if last is None or (today - last).days > DAILY_PAUSE_AFTER_DAYS:
            stats["skipped"] += 1
            continue
        if on_vacation(user_id):
            stats["skipped"] += 1
            continue

        breakdown = due_breakdown(user_id)
        due = breakdown["total"]
        if due < MIN_DUE_FOR_EMAIL:
            stats["skipped"] += 1
            continue

        if dry_run:
            stats["sent"] += 1
            continue
        if not _claim_send(user_id, "daily_due", period_key):
            stats["skipped"] += 1
            continue

        streak = current_streak(user_id)
        pushed = 0
        if wants_push:
            # One due word the learner met in their own media this week, in
            # the language holding most of the debt. A breakdown without a
            # language split has nothing to quote: the plain nudge.
            memory = (
                due_memory_word(user_id, breakdown["lang"]) if breakdown.get("lang") else None
            )
            title, body = daily_due_push_copy(due, memory)
            pushed = send_push(user_id, title, body, f"{base_url()}{review_path(breakdown)}")
            stats["pushed"] += pushed

        if wants_email:
            subject, html, text = email_templates.reviews_due_email(
                due, streak, unsub_url(user_id, "dailyDue"),
                path=review_path(breakdown),
            )
            if send_email(prefs["email"], subject, html, text, unsub_url(user_id, "dailyDue")):
                stats["sent"] += 1
            elif not pushed:
                _release_send(user_id, "daily_due", period_key)
                stats["skipped"] += 1
        elif pushed:
            stats["sent"] += 1

    logger.info("[NOTIFICATIONS] daily_due %s", stats)
    return stats


# --------------------------------------------------------------------------
# job 2: weekly progress digest
# --------------------------------------------------------------------------

def _snapshot_known(doc: dict, lang: str):
    """Known-word count of one knowledge snapshot (modules/login_streak.py)."""
    return doc.get("known", 0)


def _weekly_stats(user_id: str) -> dict:
    """Week-over-week deltas from the knowledge snapshots login already
    writes, in the study language the learner reviewed most this week."""
    today = datetime.utcnow().date()
    week_ago = today - timedelta(days=7)
    since = datetime.utcnow() - timedelta(days=7)

    reviews_by_lang = cards_by_lang({"userId": user_id, "last_reviewed_at": {"$gte": since}})
    reviews_done = sum(reviews_by_lang.values())
    lang = leading_lang(reviews_by_lang)

    snaps = list(
        snapshots_collection.find(
            {"userId": user_id, "date": {"$gte": week_ago.strftime("%Y-%m-%d")}},
            {"_id": 0, "date": 1, "known": 1, "learning": 1},
        ).sort("date", 1)
    )
    known = [k for k in (_snapshot_known(d, lang) for d in snaps) if k is not None]
    words_learned = 0
    if len(known) >= 2:
        words_learned = max(0, known[-1] - known[0])

    active_days = logins_collection.count_documents({
        "userId": user_id, "date": {"$gte": week_ago.strftime("%Y-%m-%d")}
    })

    # Coverage comes from the snapshot history.
    kanji_learned = flashcard_db["kanji"].count_documents({
        "userId": user_id,
        "last_reviewed_at": {"$gte": since},
        "$or": [{"srs_stage": {"$gte": 5}}, {"difficulty": "easy"}],
    })
    coverage_pct, coverage_delta = _coverage_trend(user_id)
    return {
        **_weekly_tracking(user_id, lang, since, week_ago.strftime("%Y-%m-%d")),
        "lang": lang,
        "words_learned": words_learned,
        "kanji_learned": kanji_learned,
        "reviews_done": reviews_done,
        "active_days": active_days,
        "coverage_pct": coverage_pct,
        "coverage_delta": coverage_delta,
        "top_content": None,
    }


#: Encounter rows store a language under either spelling (clients sent both).
_ENCOUNTER_LANGS = {"ja": ["jp", "ja"]}
#: Mined vocabulary: Japanese rows predate the lang field.
_MINED_LANG = {"ja": {"$nin": ["ko", "kr", "zh"]}}
#: What to call a place whose row carries no title.
_PLACE_NOUNS = {
    "video": "A video", "flow": "A video", "subtitle": "A show", "book": "A book",
    "manga": "A manga", "reading": "A reading", "conversation": "A conversation",
    "interview": "Interview practice",  # rows from older releases
}
#: Ids whose page plan_link knows; anything else (device-only text,
#: interview and conversation ids) is named without a link.
_LINKABLE_PREFIXES = ("ln:",) + tuple(prefix for prefix, _ in _PLACE_ROUTES)
WEEKLY_TOP_PLACES = 3


def _place_path(source: str, cid: str, lang: str):
    """The page that shows a place again, or None when it has no page."""
    if not cid.startswith(_LINKABLE_PREFIXES):
        return None
    path = plan_link(source if source in _PLAN_LINKS else "reading", cid, lang)
    return None if path == "/comprehensible" else path


def _weekly_tracking(user_id: str, lang: str, since: datetime, since_day: str) -> dict:
    """
    What Hanabira saw this week in study language `lang`: distinct words met
    in the learner's own reading and watching (lexeme encounters, which only
    exist when they keep encounter sync on), the places most of them came
    from, words mined and grammar points practised. Every part degrades to
    empty on its own - a failed read never costs the email.
    """
    out = {"words_met": 0, "top_places": [], "words_mined": 0, "grammar_practised": 0}
    try:
        words, places = set(), {}
        for row in encounters_collection.find(
            {"userId": user_id, "lang": {"$in": _ENCOUNTER_LANGS[lang]}, "lastAt": {"$gte": since}},
            {"word": 1, "contentId": 1, "contentTitle": 1, "source": 1},
        ):
            word = row.get("word")
            if not word:
                continue
            words.add(word)
            cid = row.get("contentId") or ""
            place = places.setdefault(cid, {"words": set(), "title": "", "source": row.get("source") or ""})
            place["words"].add(word)
            if row.get("contentTitle") and not place["title"]:
                place["title"] = str(row["contentTitle"]).strip()
        out["words_met"] = len(words)
        ranked = sorted(
            ((cid, p, len(p["words"])) for cid, p in places.items() if cid),
            key=lambda item: (-item[2], item[1]["title"]),
        )
        out["top_places"] = [
            {
                "title": p["title"] or _PLACE_NOUNS.get(p["source"], "Something you read"),
                "words": count,
                "path": _place_path(p["source"], cid, lang),
            }
            for cid, p, count in ranked[:WEEKLY_TOP_PLACES]
        ]
    except Exception as e:
        logger.warning("[NOTIFICATIONS] weekly encounters failed for %s: %s", user_id, e)
    try:
        out["words_mined"] = sentence_mining_db["vocabulary"].count_documents({
            "userId": user_id,
            "_id": {"$gte": ObjectId.from_datetime(since)},
            "lang": _MINED_LANG[lang],
        })
    except Exception as e:
        logger.warning("[NOTIFICATIONS] weekly mined count failed for %s: %s", user_id, e)
    try:
        titles = set()
        for doc in activity_collection.find({"userId": user_id, "date": {"$gte": since_day}}, {"grammarQuiz": 1}):
            maps = doc.get("grammarQuiz")
            if isinstance(maps, dict):
                titles.update(k for k, v in maps.items() if isinstance(v, dict) and (v.get("correct") or v.get("wrong")))
        out["grammar_practised"] = len(titles)
    except Exception as e:
        logger.warning("[NOTIFICATIONS] weekly grammar count failed for %s: %s", user_id, e)
    return out


def _coverage_trend(user_id: str):
    """
    Latest coverage percent and its 7-day delta, from the snapshots written by
    the coverage-history job (modules/coverage_history.py). Returns (None, None)
    when the user has no snapshots yet.
    """
    try:
        from modules.coverage_history import latest_and_delta
        return latest_and_delta(user_id, days=7)
    except Exception:
        return None, None


def run_weekly_digest_job(dry_run: bool = False) -> dict:
    today = datetime.utcnow().date()
    iso_year, iso_week, _ = today.isocalendar()
    period_key = f"{iso_year}-W{iso_week:02d}"
    stats = {"considered": 0, "sent": 0, "skipped": 0}

    for user_id in _candidate_user_ids():
        stats["considered"] += 1
        prefs = get_prefs(user_id)
        email = prefs.get("email")
        if not prefs.get("weekly") or not email:
            stats["skipped"] += 1
            continue

        last = last_login_date(user_id)
        # A digest about a week of nothing is a bad email.
        if last is None or (today - last).days > 30:
            stats["skipped"] += 1
            continue

        data = _weekly_stats(user_id)
        if data["active_days"] == 0 and not data["reviews_done"] and not data["words_met"]:
            stats["skipped"] += 1
            continue

        if dry_run:
            stats["sent"] += 1
            continue
        if not _claim_send(user_id, "weekly", period_key):
            stats["skipped"] += 1
            continue

        subject, html, text = email_templates.weekly_digest_email(
            data, unsub_url(user_id, "weekly")
        )
        if send_email(email, subject, html, text, unsub_url(user_id, "weekly")):
            stats["sent"] += 1
        else:
            _release_send(user_id, "weekly", period_key)
            stats["skipped"] += 1

    logger.info("[NOTIFICATIONS] weekly %s", stats)
    return stats
