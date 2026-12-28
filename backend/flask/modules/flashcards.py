import os
import hashlib
import logging
import random
import requests
from urllib.parse import urlencode
from flask import request, jsonify, g
from pymongo import MongoClient, UpdateOne

from modules.word_norm import normalize_word
from datetime import datetime, timedelta
from flask_pymongo import PyMongo

from auth import token_required

# Allowlist of valid MongoDB collection names to prevent NoSQL injection
ALLOWED_COLLECTIONS = {"kanji", "words", "grammars"}

def _static_words_source(p_tag):
    """(e-api path, lang tag) for a words deck: the Japanese words collection."""
    return "/e-api/v1/words", None


def _validate_collection_name(name):
    """Validate collection name against allowlist. Returns True if valid."""
    return isinstance(name, str) and name in ALLOWED_COLLECTIONS


# ----------------------------------------------------- #

# no point cloning the whole collection, just initialize it
# with these fields and with userid and email
# // Create a schema for flashcard state in flashcardDB
# const flashcardStateSchema = new mongoose.Schema({
#   userId: String,
#   difficulty: String, // easy, medium, hard, unknown
#   kanji: String,
#   p_tag: String,
#   s_tag: String,
# });
# the email is security risk, do not contain email in flashcard state
# ideally we should have translation table userid <-> email

# ----------------------------------------------------- #


def f_prioritize_and_shuffle(combined_data):
    """
    Order cards for review: unknown → hard → medium → easy, shuffled within
    each group. Each card appears exactly once - the previous implementation
    duplicated cards to bias frequency, which broke session completion counts
    in the frontend (a "deck pass" contained the same card several times).
    """
    groups = {"unknown": [], "hard": [], "medium": [], "easy": []}
    for item in combined_data:
        difficulty = item.get("difficulty") or "unknown"
        groups.get(difficulty, groups["unknown"]).append(item)

    ordered = []
    for key in ("unknown", "hard", "medium", "easy"):
        random.shuffle(groups[key])
        ordered.extend(groups[key])
    return ordered


# ---------------------------------------------------------------------------
# SRS scheduling - stage ladder (apprentice -> guru -> master ->
# enlightened -> burned)
# ---------------------------------------------------------------------------
# Stage index → hours until the next review. Last stage = burned (never due).
SRS_STAGE_INTERVALS_HOURS = [4, 8, 24, 48, 168, 336, 720, 2880, None]
SRS_MAX_STAGE = len(SRS_STAGE_INTERVALS_HOURS) - 1  # 8 = burned

# easy fast-tracks two stages, medium advances one, hard drops two
RATING_STAGE_DELTA = {"easy": 2, "medium": 1, "hard": -2}

# A card with no schedule yet (pre-SRS data) counts as DUE only when the
# user actively rated it hard before SRS scheduling existed. Cards that were
# never rated at all are NEW - available to learn, never "overdue". Counting
# never-studied cards as due made a freshly cloned account show thousands of
# reviews, which reads as unpayable debt instead of an invitation.
LEGACY_DUE_DIFFICULTIES = ["hard"]
# "" rescues mined cards inserted before the sentence_mining default fix -
# they carried difficulty "" and matched neither new nor due.
NEW_CARD_DIFFICULTIES = [None, "unknown", ""]

# A card lapsed this many times is a "leech" - repeatedly forgotten, worth
# drilling separately (surfaced by the leech trainer).
LEECH_LAPSE_THRESHOLD = 4

# At most this many NEW cards join a review session (Anki-style pacing -
# every new card learned today is a review due tomorrow, so an uncapped
# session quietly builds tomorrow's debt wall). Explicit learn sessions
# (?new=true) use the requested limit instead.
NEW_FILL_PER_SESSION = 10

# Curriculum order for serving new cards: personally mined words first
# (highest relevance), then beginner → advanced. Unknown tags go last.
NEW_CARD_TAG_ORDER = {
    "sentence_mining": 0,
    "JLPT_N5": 1,
    "essential_600_verbs": 2,
    "JLPT_N4": 3,
    "suru_essential_600_verbs": 4,
    "JLPT_N3": 5,
    "JLPT_N2": 6,
    "JLPT_N1": 7,
}

# Kanji per JLPT level - denominators for /collection-progress. These are the
# standard JLPT kanji-list totals and match this repo's own lists in
# prod/frontend-next/src/app/japanese/kanji-mnemonics/kanji_N*.json.
# (The static express DB content is still partial - e-api list lengths are
# not an authoritative denominator, and fetching them per request would cost
# five upstream calls.)
JLPT_KANJI_TOTALS = {
    "JLPT_N5": 79,
    "JLPT_N4": 166,
    "JLPT_N3": 367,
    "JLPT_N2": 367,
    "JLPT_N1": 1232,
}


def non_string_filter_value(data, keys):
    """Return the first key whose value is present but not a plain string.

    Values from the request body are used inside Mongo filters; an object like
    {"$gt": ""} would inject query operators (self-scoped, but still wrong).
    """
    for key in keys:
        val = data.get(key)
        if val is not None and not isinstance(val, str):
            return key
    return None


def srs_fields_for_rating(existing_doc, rating):
    """
    Compute the updated SRS scheduling fields for a rating on a card.
    `existing_doc` is the current Mongo document (or None for new cards).
    """
    now = datetime.utcnow()
    current_stage = 0
    review_count = 0
    lapse_count = 0
    if existing_doc:
        current_stage = int(existing_doc.get("srs_stage") or 0)
        review_count = int(existing_doc.get("review_count") or 0)
        lapse_count = int(existing_doc.get("lapse_count") or 0)

    delta = RATING_STAGE_DELTA.get(rating, 1)
    new_stage = max(0, min(SRS_MAX_STAGE, current_stage + delta))
    # A "hard" on a matured card (guru_1 equivalent and above) is a lapse
    if rating == "hard" and current_stage >= 4:
        lapse_count += 1

    interval_hours = SRS_STAGE_INTERVALS_HOURS[new_stage]
    next_review_at = (
        now + timedelta(hours=interval_hours) if interval_hours is not None else None
    )

    return {
        "srs_stage": new_stage,
        "next_review_at": next_review_at,
        "last_reviewed_at": now,
        "review_count": review_count + 1,
        "lapse_count": lapse_count,
    }


def srs_due_filter(user_id, now=None):
    """
    Mongo filter matching a user's due cards: scheduled cards whose
    next_review_at has passed, plus unscheduled cards the user rated hard
    before SRS scheduling existed. Never-rated cards are NOT due - they are
    new (see srs_new_filter).
    """
    now = now or datetime.utcnow()
    return {
        "userId": user_id,
        "$or": [
            {"next_review_at": {"$lte": now}},
            # matches missing field and explicit null, but only for cards the
            # legacy heuristic treated as due (burned cards also have null,
            # yet their difficulty is easy/medium so they stay excluded)
            {"next_review_at": None, "difficulty": {"$in": LEGACY_DUE_DIFFICULTIES}},
        ],
    }


def mining_deck_lang_filter(lang):
    """Mongo filter for the mined cards a flashcards-page tile holds: the
    Japanese ones, including every legacy card saved without a lang. A
    foreign card left in a shared database (lang ko / zh) is never served.
    The tile's counts (mining-deck-summary) and its study session
    (srs-review-queue?deck=mining&deck_lang=) both use it, so a tile serves
    exactly the cards it counts."""
    if lang:
        return {"$or": [{"lang": {"$in": ["jp", "ja"]}}, {"lang": {"$exists": False}}, {"lang": ""}]}
    return {}


def srs_tile_scope_filter(deck, p_tag, s_tag, deck_lang=None):
    """Mongo filter for the cards of one flashcards-page tile: its p_tag, its
    s_tag ("all" = the whole level) and, for a mined deck, its language - the
    same grouping srs-due-cards' tags and mining-deck-summary count by."""
    query = {"p_tag": p_tag}
    if s_tag and s_tag != "all":
        query["s_tag"] = s_tag
    if deck == "mining":
        query.update(mining_deck_lang_filter(deck_lang))
    return query


def srs_new_filter(user_id):
    """
    Mongo filter matching a user's NEW cards: never scheduled by the SRS and
    never rated (difficulty missing or unknown). These are things to learn at
    the user's own pace - reported separately from due reviews.
    """
    return {
        "userId": user_id,
        "next_review_at": None,
        "difficulty": {"$in": NEW_CARD_DIFFICULTIES},
    }


# ---------------------------------------------------------------------------
# Study language of a card
# ---------------------------------------------------------------------------
# This build serves Japanese only. A database shared with the server build
# can still hold Korean and Chinese cards; they are recognised and left out:
#   zh - lang "zh" on any card, or an HSK_* deck
#   ko - a KOREAN_* deck, lang "ko"/"kr", or a mined card whose headword
#        contains Hangul (Japanese is never Hangul)
#   ja - everything else: JLPT_*, essential_*, suru_essential_*, every kanji
#        card, and mined cards without Hangul
# The frontend's defensive queue filter (queueCardLang in
# src/components/flashcards/useReviewSession.ts) mirrors these rules.
STUDY_LANGS = ("ja",)
# ?lang= spellings, including the f-api's legacy jp
_STUDY_LANG_ALIASES = {"ja": "ja", "jp": "ja", "japanese": "ja"}
_KO_LANG_VALUES = ["ko", "kr", "korean"]
_ZH_LANG_VALUES = ["zh", "chinese"]
# Hangul Jamo, Compatibility Jamo and Syllables.
HANGUL_CLASS = "[%s-%s%s-%s%s-%s]" % (
    chr(0x1100), chr(0x11FF), chr(0x3130), chr(0x318F), chr(0xAC00), chr(0xD7A3),
)


def normalize_study_lang(value):
    """'ja' for a ?lang= value, or None when it names no served language."""
    if not isinstance(value, str):
        return None
    return _STUDY_LANG_ALIASES.get(value.strip().lower())


def _zh_card_conditions():
    return [{"lang": {"$in": _ZH_LANG_VALUES}}, {"p_tag": {"$regex": "^HSK_"}}]


def _ko_card_conditions(deck):
    conditions = [{"p_tag": {"$regex": "^KOREAN_"}}, {"lang": {"$in": _KO_LANG_VALUES}}]
    if deck == "mining":
        conditions.append({"vocabulary_original": {"$regex": HANGUL_CLASS}})
    return conditions


def study_lang_filter(deck, lang):
    """Mongo filter for the cards of `deck` (kanji | words | grammars |
    mining) in study language `lang`: {} when that is the whole deck, None
    when the deck holds none (kanji cards are Japanese only). It may use $or,
    so combine it with another filter through $and."""
    if lang != "ja":
        return None
    if deck == "kanji":
        return {}
    return {"$nor": _zh_card_conditions() + _ko_card_conditions(deck)}


def _grammar_s_tag(host, port, title, p_tag):
    """The set (s_tag) a grammar point belongs to, from the static lesson
    (e-api grammar-details; Japanese lessons only). "" when it cannot be
    resolved - the card still works, it just sits outside every set."""
    try:
        res = requests.post(
            f"http://{host}:{port}/e-api/v1/grammar-details",
            json={"title": title},
            timeout=5,
        )
        if res.status_code != 200:
            return ""
        grammar = (res.json() or {}).get("grammar") or {}
        if grammar.get("p_tag") not in (None, p_tag):
            return ""
        s_tag = grammar.get("s_tag")
        return s_tag if isinstance(s_tag, str) else ""
    except Exception:
        return ""


class FlashcardModule:
    def __init__(self):

        logging.basicConfig(
            level=logging.INFO,
            format="%(asctime)s %(levelname)s %(name)s %(threadName)s : %(message)s",
        )

    def register_routes(self, app):

        # Initialize PyMongo
        mongo_flaskFlashcardDB = PyMongo(
            app, uri="mongodb://localhost:27017/flaskFlashcardDB"
        )

        # Set up the MongoDB connection for flashcardDB
        client = MongoClient("mongodb://localhost:27017/")
        flashcard_db = client["flaskFlashcardDB"]
        # Sentence-mining cards live in their own DB but share the SRS
        # scheduling fields, so the review queue can serve them too.
        mining_collection = client["sentenceMining"]["vocabulary"]

        # ---------------------------------- Global vars ----------------------------------------------

        # Determine the environment (dev or prod) to use the correct port
        # Reading environment variable with a default value of "dev"
        # env var is baked into Dockerfile
        env = os.getenv("APP_ENV", "dev")  # prod/dev in Dockerfile
        port = "8000"  # port of static DB container
        #host = "host.docker.internal" if env == "prod" else "localhost"
        host = "express-db" if env == "prod" else "localhost" # compose service name

        # ------------------------------- PROD READY ----------------------------------------------

        # curl calls:
        # curl -X POST http://localhost:5100/f-api/v1/clone-static-collection-kanji -H "Content-Type: application/json" -d '{"userId": "testUser", "collection": "kanji", "p_tag": "JLPT_N3", "s_tag": "part_1"}'  # likely we do not need to clone such small parts
        # curl -X POST http://localhost:5100/f-api/v1/clone-static-collection-kanji -H "Content-Type: application/json" -d '{"userId": "testUser", "collection": "kanji", "p_tag": "JLPT_N3"}'  # w only p_tag
        # POST endpoint to retrieve and clone a collection from sourceDB to flashcardDB
        # we clone only given kanji and specific tags, and then we add SRS specific info - difficulty and so on
        @app.route("/f-api/v1/clone-static-collection-kanji", methods=["POST"])
        @token_required
        def clone_static_collection_kanji():
            """clones static collection from static db calling static api endpoint
            static prod endpoint runs typically on port 8000
            does only JLPT Nx level cloning
            so for JLPT N5-N1 we need to call this endpoint 5 times
            should work for kanji, vocabulary, grammar collections with p_tag and s_tag
            """


            logging.info("received POST at /f-api/v1/clone-static-collection-kanji")

            try:
                data = request.json
                user_id = g.get("user", {}).get("sub", "")
                if not user_id:
                    return jsonify({"error": "Unauthorized"}), 401
                collection_name = data[
                    "collection"
                ]  # The name of the source collection, e.g., -d '{"collection": "kanji"}'
                if not _validate_collection_name(collection_name):
                    return jsonify({"error": "Invalid collection name"}), 400
                p_tag = data.get(
                    "p_tag", None
                )  # Assuming primary tag is part of the request
                s_tag = data.get(
                    "s_tag", None
                )  # Assuming secondary tag is part of the request

                flashcard_collection = mongo_flaskFlashcardDB.db[
                    collection_name
                ]  # collections should have the same name for simplicity

                # Construct the URL for the GET request
                params = {"p_tag": p_tag}
                if s_tag:
                    params["s_tag"] = s_tag
                url = f"http://{host}:{port}/e-api/v1/kanji?{urlencode(params)}"

                # Make the GET request to the static data source API
                response = requests.get(url, timeout=10)
                if response.status_code == 200:
                    documents = response.json()  # This should be a list of dictionaries
                else:
                    return (
                        jsonify(
                            {"error": "Failed to fetch data from static data source"}
                        ),
                        response.status_code,
                    )

                # Batch check: Find all existing kanji for this user and tags
                # When s_tag is None, query by userId+p_tag only to avoid missing
                # existing documents that have a real s_tag stored.
                existing_kanji = set()
                existing_query = {"userId": user_id, "p_tag": p_tag}
                if s_tag is not None:
                    existing_query["s_tag"] = s_tag
                existing_docs = flashcard_collection.find(existing_query, {"kanji": 1, "_id": 0})
                for doc in existing_docs:
                    existing_kanji.add(doc.get("kanji"))

                new_documents = []  # To hold documents that need to be cloned
                for doc in documents:
                    kanji_char = doc.get("kanji")

                    # Guard against duplicates both from DB and within this batch
                    if kanji_char not in existing_kanji:
                        new_doc = {
                            "userId": user_id,
                            "difficulty": "unknown",
                            "kanji": kanji_char,
                            "p_tag": doc.get("p_tag", ""),
                            "s_tag": doc.get("s_tag", ""),
                        }
                        new_documents.append(new_doc)
                        existing_kanji.add(kanji_char)

                if not new_documents:
                    return jsonify({"message": "No new documents to clone"}), 200

                # Insert the new documents into the flashcard collection
                result = flashcard_collection.insert_many(new_documents)

                return (
                    jsonify(
                        {
                            "message": f"Successfully cloned {len(result.inserted_ids)} new documents."
                        }
                    ),
                    200,
                )

            except Exception:
                logging.exception("Error cloning static collection kanji")
                return jsonify({"error": "Internal server error"}), 500

        # curl calls:
        # curl -X POST http://localhost:5100/f-api/v1/clone-static-collection-words -H "Content-Type: application/json" -d '{"userId": "testUser", "collection": "words", "p_tag": "essential_600_verbs", "s_tag": "part_1"}'  # likely we do not need to clone such small parts
        # curl -X POST http://localhost:5100/f-api/v1/clone-static-collection-words -H "Content-Type: application/json" -d '{"userId": "testUser", "collection": "words", "p_tag": "suru_essential_600_verbs"}'  # w only p_tag
        # curl -X POST http://localhost:5100/f-api/v1/clone-static-collection-words -H "Content-Type: application/json" -d '{"userId": "testUser", "collection": "words", "p_tag": "essential_600_verbs"}'  # w only p_tag
        # POST endpoint to retrieve and clone a collection from sourceDB to flashcardDB
        # we clone only given kanji and specific tags, and then we add SRS specific info - difficulty and so on
        @app.route("/f-api/v1/clone-static-collection-words", methods=["POST"])
        @token_required
        def clone_static_collection_words():
            """clones static collection from static db calling static api endpoint
            static prod endpoint runs typically on port 8000
            does only JLPT Nx level cloning
            so for JLPT N5-N1 we need to call this endpoint 5 times
            implemented for vocabulary p_tag and s_tag
            best to call just w p_tag, we get more data this way to clone
            """


            logging.info("received POST at /f-api/v1/clone-static-collection-words")

            try:
                data = request.json
                user_id = g.get("user", {}).get("sub", "")
                if not user_id:
                    return jsonify({"error": "Unauthorized"}), 401
                collection_name = data[
                    "collection"
                ]  # The name of the flashcard collection, e.g., -d '{"collection": "words"}'
                if not _validate_collection_name(collection_name):
                    return jsonify({"error": "Invalid collection name"}), 400
                p_tag = data.get(
                    "p_tag", None
                )  # Assuming primary tag is part of the request
                s_tag = data.get(
                    "s_tag", None
                )  # Assuming secondary tag is part of the request

                flashcard_collection = mongo_flaskFlashcardDB.db[
                    collection_name
                ]  # collections should have the same name for simplicity

                # Construct the URL for the GET request
                params = {"p_tag": p_tag}
                if s_tag:
                    params["s_tag"] = s_tag
                source_path, card_lang = _static_words_source(p_tag)
                url = f"http://{host}:{port}{source_path}?{urlencode(params)}"

                # Make the GET request to the static data source API
                response = requests.get(url, timeout=10)
                if response.status_code == 200:
                    # documents = response.json()  # This should be a list of dictionaries
                    # response comes under "words" key
                    documents = response.json().get(
                        "words", []
                    )  # Adjust based on the actual JSON structure
                else:
                    return (
                        jsonify(
                            {"error": "Failed to fetch data from static data source"}
                        ),
                        response.status_code,
                    )

                # Batch check: Find all existing vocabulary for this user and tags.
                # When s_tag is None (frontend calls with only p_tag), omit s_tag from
                # the query - otherwise {s_tag: None} never matches docs with real s_tags
                # and every clone call re-inserts all words.
                existing_vocab = set()
                existing_query = {"userId": user_id, "p_tag": p_tag}
                if s_tag is not None:
                    existing_query["s_tag"] = s_tag
                existing_docs = flashcard_collection.find(existing_query, {"vocabulary_original": 1, "_id": 0})
                for doc in existing_docs:
                    # Normalized so a legacy underscored card (無くす_) blocks
                    # re-cloning the same word in bare form.
                    existing_vocab.add(normalize_word(doc.get("vocabulary_original")))

                new_documents = []  # To hold documents that need to be cloned
                for doc in documents:
                    # Clones store the bare form - the legacy "_" deck
                    # namespace (無くす_) is retired; joins normalize both sides.
                    vocab_original = normalize_word(doc.get("vocabulary_original"))

                    # Guard against duplicates both from DB and within this batch
                    if vocab_original not in existing_vocab:
                        new_doc = {
                            "userId": user_id,
                            "difficulty": "unknown",
                            "vocabulary_original": vocab_original,
                            "p_tag": doc.get("p_tag", ""),
                            "s_tag": doc.get("s_tag", ""),
                        }
                        if card_lang:
                            new_doc["lang"] = card_lang
                        new_documents.append(new_doc)
                        existing_vocab.add(vocab_original)

                if not new_documents:
                    return jsonify({"message": "No new documents to clone"}), 200

                # Insert the new documents into the flashcard collection
                result = flashcard_collection.insert_many(new_documents)

                return (
                    jsonify(
                        {
                            "message": f"Successfully cloned {len(result.inserted_ids)} new documents."
                        }
                    ),
                    200,
                )

            except Exception:
                logging.exception("Error cloning static collection words")
                return jsonify({"error": "Internal server error"}), 500

        # --------------------------------------------- grammar endpoints for flashcards ----------------------------- #


        ###########################################################
        # 1) Clone static grammar collection for a specific user  #
        ###########################################################

        # Example curl calls:
        #   curl -X POST http://localhost:5100/f-api/v1/clone-static-collection-grammars \
        #       -H "Content-Type: application/json" \
        #       -d '{"userId": "testUser", "collection": "grammars", "p_tag": "JLPT_N3", "s_tag": "10"}'
        #
        #   curl -X POST http://localhost:5100/f-api/v1/clone-static-collection-grammars \
        #       -H "Content-Type: application/json" \
        #       -d '{"userId": "testUser", "collection": "grammars", "p_tag": "JLPT_N3"}'  # only p_tag

        @app.route("/f-api/v1/clone-static-collection-grammars", methods=["POST"])
        @token_required
        def clone_static_collection_grammars():
            """
            Clones static grammar collection from the static DB into the user's flashcard DB.
            p_tag (primary tag) is required; s_tag (secondary tag) is optional.
            Example usage:
            -d '{"userId": "testUser", "collection": "grammars", "p_tag": "JLPT_N3"}'
            -d '{"userId": "testUser", "collection": "grammars", "p_tag": "JLPT_N3", "s_tag": "10"}'
            """

            logging.info("received POST at /f-api/v1/clone-static-collection-grammars")

            try:
                data = request.json
                user_id = g.get("user", {}).get("sub", "")
                if not user_id:
                    return jsonify({"error": "Unauthorized"}), 401
                collection_name = data["collection"]  # e.g. "grammars"
                if not _validate_collection_name(collection_name):
                    return jsonify({"error": "Invalid collection name"}), 400
                p_tag = data.get("p_tag", None)
                s_tag = data.get("s_tag", None)

                # Use the same name for the flashcard collection, for simplicity
                flashcard_collection = mongo_flaskFlashcardDB.db[collection_name]

                # Construct the URL to fetch static grammar data
                params = {"p_tag": p_tag}
                if s_tag:
                    params["s_tag"] = s_tag
                url = f"http://{host}:{port}/e-api/v1/grammars?{urlencode(params)}"

                # Make the GET request to the static data source API
                response = requests.get(url, timeout=10)
                if response.status_code == 200:
                    # Static grammar data is typically in {"grammars": [...]}
                    documents = response.json().get("grammars", [])
                else:
                    return jsonify({"error": "Failed to fetch data from static data source"}), response.status_code

                # Batch check: Find all existing grammar titles for this user and tags.
                # When s_tag is None (frontend calls with only p_tag), omit s_tag from
                # the query - otherwise {s_tag: None} never matches docs with real s_tags
                # and every clone call re-inserts all grammars.
                existing_titles = set()
                existing_query = {"userId": user_id, "p_tag": p_tag}
                if s_tag is not None:
                    existing_query["s_tag"] = s_tag
                existing_docs = flashcard_collection.find(existing_query, {"title": 1, "_id": 0})
                for doc in existing_docs:
                    existing_titles.add(doc.get("title"))

                new_documents = []
                for doc in documents:
                    title = doc.get("title")

                    # Guard against duplicates both from DB and within this batch
                    if title not in existing_titles:
                        new_doc = {
                            "userId": user_id,
                            "difficulty": "unknown",
                            "title": title,
                            "p_tag": doc.get("p_tag", ""),
                            "s_tag": doc.get("s_tag", ""),
                        }
                        new_documents.append(new_doc)
                        existing_titles.add(title)

                if not new_documents:
                    return jsonify({"message": "No new grammar items to clone"}), 200

                # Insert the new documents into the flashcard collection
                result = flashcard_collection.insert_many(new_documents)

                return jsonify({"message": f"Successfully cloned {len(result.inserted_ids)} new grammar items."}), 200

            except Exception:
                logging.exception("Error cloning static collection grammars")
                return jsonify({"error": "Internal server error"}), 500

        # ###########################################################
        # # 2) Combine dynamic flashcard data with static grammar   #
        # ###########################################################

        # # Example curl calls:
        # #   POST:
        # #       curl -X POST http://localhost:5100/f-api/v1/combine-flashcard-data-grammars \
        # #           -H "Content-Type: application/json" \
        # #           -d '{"userId": "testUser", "collectionName": "grammars", "p_tag": "JLPT_N3", "s_tag": "10"}'
        # #
        # #   GET:
        # #       curl -X GET -H "Content-Type: application/json" \
        # #           "http://localhost:5100/f-api/v1/combine-flashcard-data-grammars?userId=testUser&collectionName=grammars&p_tag=JLPT_N3&s_tag=10"


        @app.route("/f-api/v1/combine-flashcard-data-grammars", methods=["GET", "POST"])
        @token_required
        def combine_flashcard_data_grammars():
            """
            Merges the user's dynamic flashcard info (e.g., difficulty, userId, etc.)
            with the full static grammar data fetched from the static DB.
            Required parameters: userId, collectionName, p_tag, and s_tag.
            - If s_tag == "all", we ignore the s_tag filter and return everything under that p_tag.
            """

            try:
                # Handle both GET and POST
                if request.method == "POST":
                    data = request.json
                else:  # GET
                    data = request.args.to_dict()

                # Enforce authenticated user identity (ignore client-supplied userId)
                user_id = g.get("user", {}).get("sub", "")
                if not user_id:
                    return jsonify({"error": "Unauthorized"}), 401
                collection_name = data.get("collectionName")
                p_tag = data.get("p_tag")
                s_tag = data.get("s_tag")

                # Validate required parameters
                if not all([user_id, collection_name, p_tag, s_tag]):
                    return jsonify({"error": "Missing required parameters"}), 400
                if not _validate_collection_name(collection_name):
                    return jsonify({"error": "Invalid collection name"}), 400

                flashcard_collection = mongo_flaskFlashcardDB.db[collection_name]

                # ------------------------------
                #  A) Determine dynamic DB query
                # ------------------------------
                if s_tag == "all":
                    # For s_tag=all, fetch all flashcards for user + p_tag
                    user_flashcards = list(
                        flashcard_collection.find(
                            {"userId": user_id, "p_tag": p_tag}
                        )
                    )
                else:
                    # Otherwise, filter by user + p_tag + s_tag
                    user_flashcards = list(
                        flashcard_collection.find(
                            {"userId": user_id, "p_tag": p_tag, "s_tag": s_tag}
                        )
                    )

                # ------------------------------
                #  B) Construct static API URL
                # ------------------------------
                # Base URL always includes p_tag
                params = {"p_tag": p_tag}
                if s_tag != "all":
                    # Only add s_tag to query if it's not "all"
                    params["s_tag"] = s_tag
                url = f"http://{host}:{port}/e-api/v1/grammars?{urlencode(params)}"

                logging.info(f"calling static api at {url}")
                response = requests.get(url, timeout=10)
                if response.status_code != 200:
                    return jsonify({"error": "Failed to fetch data from static data source"}), response.status_code

                source_data = response.json().get("grammars", [])

                # ------------------------------
                #  C) Merge user + static data
                # ------------------------------
                combined_data = []
                for flashcard in user_flashcards:
                    for source in source_data:
                        # We'll match based on:
                        #   - "title" (unique grammar name)
                        #   - "p_tag"
                        #   - optionally "s_tag" if s_tag != "all"
                        if s_tag == "all":
                            # If "all", match only on title + p_tag
                            if (
                                flashcard.get("title") == source.get("title")
                                and flashcard.get("p_tag") == source.get("p_tag")
                            ):
                                combined_data.append(
                                    merge_grammar_docs(flashcard, source)
                                )
                        else:
                            # Normal case: match on title + p_tag + s_tag
                            if (
                                flashcard.get("title") == source.get("title")
                                and flashcard.get("p_tag") == source.get("p_tag")
                                and flashcard.get("s_tag") == source.get("s_tag")
                            ):
                                combined_data.append(
                                    merge_grammar_docs(flashcard, source)
                                )


                # If you have a frequency/shuffle helper, call it here:
                new_combined_data = f_prioritize_and_shuffle(combined_data)
                # Limit the data to only the first 30 items
                new_combined_data = new_combined_data[:30]

                return jsonify(new_combined_data), 200
                #return jsonify(combined_data), 200

            except Exception:
                logging.exception("Error combining flashcard data grammars")
                return jsonify({"error": "Internal server error"}), 500


        def merge_grammar_docs(flashcard: dict, source: dict) -> dict:
            """
            Helper function to merge user-specific flashcard info with the static grammar fields.
            Converts _id to string to avoid JSON serialization issues.
            """
            # Convert IDs to strings
            if "_id" in source:
                source["_id"] = str(source["_id"])
            if "_id" in flashcard:
                flashcard["_id"] = str(flashcard["_id"])

            # Merge user-specific fields with the static grammar fields
            combined = {**source, **flashcard}
            return combined


        # ------------------------------- JUST FOR DEV TESTING ----------------------------------------------

        # -------------------------------------------------------------------------------
        # flashcard progress analysis for given user

        @app.route("/f-api/v1/flashcard/<userId>", methods=["GET"])
        @token_required
        def get_flashcard_states(userId):
            try:
                # Enforce authenticated user identity - ignore the URL param
                auth_user_id = g.get("user", {}).get("sub", "")
                if not auth_user_id:
                    return jsonify({"error": "Unauthorized"}), 401

                data = request.args.to_dict()  # Convert ImmutableMultiDict to dict

                collection_name = data.get("collectionName")
                p_tag = data.get("p_tag")
                s_tag = data.get("s_tag")

                if not collection_name or not _validate_collection_name(collection_name):
                    return jsonify({"error": "Invalid collection name"}), 400

                # If s_tag == "all", fetch all items for user + p_tag
                if s_tag == "all":
                    query = {"userId": auth_user_id, "p_tag": p_tag}
                else:
                    query = {"userId": auth_user_id, "p_tag": p_tag, "s_tag": s_tag}

                flashcard_states = mongo_flaskFlashcardDB.db[collection_name].find(query)

                # Convert cursor to list
                flashcard_states_list = list(flashcard_states)

                if len(flashcard_states_list) == 0:
                    return jsonify({"error": "Flashcard states not found"}), 404

                # Convert each BSON document's _id to a string
                flashcard_states_json = []
                for state in flashcard_states_list:
                    state["_id"] = str(state["_id"])
                    flashcard_states_json.append(state)

                return jsonify(flashcard_states_json), 200

            except Exception:
                logging.exception("Failed to retrieve flashcard states")
                return (
                    jsonify({"error": "Failed to retrieve flashcard states"}),
                    500,
                )


        # ----------------------------------- Actually production ---------------------------------------------------------------


        # posts flashcard state to user dynamic database
        # for given collection and given element
        # (kanji collection and specific kanji, kanji can be duplicate,
        # hence we need tags and of course user to localise specific kanji to update)
        # example
        #{"userId":"testUserId","difficulty":"hard","collectionName":"grammars","title":"～から～にかけて (〜kara 〜ni kakete)","p_tag":"JLPT_N3","s_tag":"10"}
        @app.route("/f-api/v1/flashcard", methods=["POST"])
        @token_required
        def store_flashcard_state():
            data = request.json
            logging.debug("received flashcard update POST payload")

            # Enforce authenticated user identity (ignore client-supplied userId)
            user_id = g.get("user", {}).get("sub", "")
            if not user_id:
                return jsonify({"error": "Unauthorized"}), 401

            # Override any client-supplied userId with the authenticated identity
            data["userId"] = user_id
            collection_name = data.get("collectionName")

            if not collection_name or not _validate_collection_name(collection_name):
                return jsonify({"error": "Invalid collection name"}), 400

            p_tag = data.get("p_tag")
            s_tag = data.get("s_tag")

            bad = non_string_filter_value(
                data, ("p_tag", "s_tag", "kanji", "vocabulary_original", "title"))
            if bad:
                return jsonify({"error": f"{bad} must be a string"}), 400

            try:
                # =======================================
                # Handling Kanji flashcard updates
                # =======================================
                if collection_name == "kanji":
                    kanji = data.get("kanji")

                    # Attempt to find an existing flashcard state
                    flashcard_state = mongo_flaskFlashcardDB.db[collection_name].find_one(
                        {
                            "userId": user_id,
                            "kanji": kanji,
                            "p_tag": p_tag,
                            "s_tag": s_tag,
                        }
                    )

                    if not flashcard_state:
                        # Create a new document if it doesn't exist
                        # New card: initialize SRS schedule from this first rating
                        data.update(srs_fields_for_rating(None, data.get("difficulty")))
                        result = mongo_flaskFlashcardDB.db[collection_name].insert_one(data)
                        inserted_id = result.inserted_id
                        return (
                            jsonify(
                                {
                                    "message": "Flashcard state stored successfully",
                                    "id": str(inserted_id),
                                }
                            ),
                            201,
                        )
                    else:
                        # Update the existing document
                        updated_data = {
                            "$set": {
                                "difficulty": data.get("difficulty"),
                                "last_reviewed": datetime.utcnow(),
                                # SRS stage scheduling on top of the legacy difficulty
                                **srs_fields_for_rating(
                                    flashcard_state, data.get("difficulty")
                                ),
                            }
                        }
                        mongo_flaskFlashcardDB.db[collection_name].update_one(
                            {"_id": flashcard_state["_id"]}, updated_data
                        )
                        return (
                            jsonify({"message": "Flashcard state updated successfully"}),
                            200,
                        )

                # =======================================
                # Handling Words flashcard updates
                # =======================================
                elif collection_name == "words":
                    # Match both key forms: an un-migrated client rating a
                    # legacy underscored card (無くす_) must update that doc,
                    # not mint a bare duplicate - and vice versa.
                    vocabulary_original = normalize_word(data.get("vocabulary_original"))
                    data["vocabulary_original"] = vocabulary_original

                    # Attempt to find an existing flashcard state
                    flashcard_state = mongo_flaskFlashcardDB.db[collection_name].find_one(
                        {
                            "userId": user_id,
                            "vocabulary_original": {
                                "$in": [vocabulary_original, vocabulary_original + "_"]
                            },
                            "p_tag": p_tag,
                            "s_tag": s_tag,
                        }
                    )

                    if not flashcard_state:
                        # Create a new document if it doesn't exist
                        # New card: initialize SRS schedule from this first rating
                        data.update(srs_fields_for_rating(None, data.get("difficulty")))
                        result = mongo_flaskFlashcardDB.db[collection_name].insert_one(data)
                        inserted_id = result.inserted_id
                        return (
                            jsonify(
                                {
                                    "message": "Flashcard state stored successfully",
                                    "id": str(inserted_id),
                                }
                            ),
                            201,
                        )
                    else:
                        # Update the existing document
                        updated_data = {
                            "$set": {
                                "difficulty": data.get("difficulty"),
                                "last_reviewed": datetime.utcnow(),
                                # Lazy migration: reviewing a legacy 無くす_
                                # card renames it to the bare form in place.
                                "vocabulary_original": vocabulary_original,
                                # SRS stage scheduling on top of the legacy difficulty
                                **srs_fields_for_rating(
                                    flashcard_state, data.get("difficulty")
                                ),
                            }
                        }
                        mongo_flaskFlashcardDB.db[collection_name].update_one(
                            {"_id": flashcard_state["_id"]}, updated_data
                        )
                        return (
                            jsonify({"message": "Flashcard state updated successfully"}),
                            200,
                        )

                # =======================================
                # Handling Grammars flashcard updates
                # =======================================
                elif collection_name == "grammars":
                    title = data.get("title")

                    # addOnly ("Add to review" buttons): put the point in the
                    # deck as a new, unrated card - never re-rate a card the
                    # learner already has, in any set of the level.
                    if data.get("addOnly") is True:
                        if not title or not p_tag:
                            return jsonify({"error": "title and p_tag are required"}), 400
                        coll = mongo_flaskFlashcardDB.db[collection_name]
                        if coll.find_one({"userId": user_id, "title": title, "p_tag": p_tag}, {"_id": 1}):
                            return jsonify({"message": "Grammar point already in deck", "added": False}), 200
                        if not s_tag or s_tag == "all":
                            s_tag = _grammar_s_tag(host, port, title, p_tag)
                        result = coll.insert_one({
                            "userId": user_id,
                            "difficulty": "unknown",
                            "title": title,
                            "p_tag": p_tag,
                            "s_tag": s_tag or "",
                        })
                        return jsonify({
                            "message": "Grammar point added to deck",
                            "added": True,
                            "id": str(result.inserted_id),
                        }), 201

                    # Attempt to find an existing flashcard state. "all" (and
                    # an empty s_tag) is a whole-level deck view, never a real
                    # set: match the card by title within the level (titles
                    # are unique there).
                    state_query = {"userId": user_id, "title": title, "p_tag": p_tag}
                    if s_tag not in ("all", "", None):
                        state_query["s_tag"] = s_tag
                    flashcard_state = mongo_flaskFlashcardDB.db[collection_name].find_one(state_query)

                    if not flashcard_state:
                        # Create a new grammar document if it doesn't exist
                        # New card: initialize SRS schedule from this first rating
                        data.update(srs_fields_for_rating(None, data.get("difficulty")))
                        result = mongo_flaskFlashcardDB.db[collection_name].insert_one(data)
                        inserted_id = result.inserted_id
                        return (
                            jsonify(
                                {
                                    "message": "Grammar flashcard state stored successfully",
                                    "id": str(inserted_id),
                                }
                            ),
                            201,
                        )
                    else:
                        # Update the existing grammar document
                        updated_data = {
                            "$set": {
                                "difficulty": data.get("difficulty"),
                                "last_reviewed": datetime.utcnow(),
                                # SRS stage scheduling on top of the legacy difficulty
                                **srs_fields_for_rating(
                                    flashcard_state, data.get("difficulty")
                                ),
                            }
                        }
                        mongo_flaskFlashcardDB.db[collection_name].update_one(
                            {"_id": flashcard_state["_id"]}, updated_data
                        )
                        return (
                            jsonify({"message": "Grammar flashcard state updated successfully"}),
                            200,
                        )

                else:
                    return jsonify({"error": "Unknown collection name"}), 404

            except Exception:
                logging.exception("Failed to store flashcard state")
                return (
                    jsonify({"error": "Failed to store flashcard state"}),
                    500,
                )

        # ------------------------------------------------------------------ #
        # Cross-deck review queue: due cards joined with static content       #
        # ------------------------------------------------------------------ #
        # curl \
        #   "http://localhost:5100/f-api/v1/srs-review-queue?limit=50"
        @app.route("/f-api/v1/srs-review-queue", methods=["GET"])
        @token_required
        def srs_review_queue():
            """
            Return the user's due cards across kanji/words/grammars, each
            joined with its full static content (same merge as the
            combine-flashcard-data endpoints, but filtered to due cards).

            Due = next_review_at <= now, or no schedule yet and legacy
            difficulty in (unknown/hard/None). Most-overdue cards first.

            With ?leeches=true, return leech cards instead (lapse_count >= 4,
            not burned), most-lapsed first - used by the leech trainer.

            With ?lang=ja|ko|zh, only cards of that study language (rules at
            study_lang_filter); without it, every card as before.

            With ?deck=&p_tag=[&s_tag=][&deck_lang=], only one flashcards-page
            tile's cards (srs_tile_scope_filter), and the answer gains
            dueWaiting: that tile's due cards left beyond this session.
            """
            user_id = g.get("user", {}).get("sub", "")
            if not user_id:
                return jsonify({"error": "Unauthorized"}), 401

            try:
                limit = min(max(int(request.args.get("limit", 50)), 1), 100)
            except (TypeError, ValueError):
                limit = 50
            deck_filter = request.args.get("deck")  # optional: kanji|words|grammars|mining
            leeches_mode = request.args.get("leeches") == "true"
            # ?new=true → learning session: only never-studied cards, in
            # curriculum order, up to the requested limit.
            new_only = request.args.get("new") == "true" and not leeches_mode

            # collection → (identifier field, e-api path, e-api response key)
            deck_meta = {
                "kanji": ("kanji", "kanji", None),
                "words": ("vocabulary_original", "words", "words"),
                "grammars": ("title", "grammars", "grammars"),
            }
            # Mining cards are self-contained (no e-api join needed)
            valid_decks = list(deck_meta.keys()) + ["mining"]
            if deck_filter and deck_filter not in valid_decks:
                return jsonify({"error": "Invalid deck"}), 400
            collections = [deck_filter] if deck_filter else valid_decks

            # Community Edition is Japanese-only: the queue always serves
            # Japanese cards (a Korean/Chinese card left in a shared database
            # never comes up), with or without ?lang=.
            lang_param = request.args.get("lang")
            study_lang = normalize_study_lang(lang_param) if lang_param else "ja"
            if not study_lang:
                return jsonify({"error": "Invalid lang"}), 400
            collections = [
                c for c in collections if study_lang_filter(c, study_lang) is not None
            ]

            # ?p_tag=&s_tag= (+ deck_lang= for a mined deck) scope the queue
            # to one flashcards-page tile, so the tile's "N due" badge and its
            # Study session are the same cards (s_tag "all" = the whole level).
            tile_p_tag = request.args.get("p_tag") or None
            tile_scope = None
            if tile_p_tag:
                if not deck_filter or leeches_mode:
                    return jsonify({"error": "p_tag needs deck and no leeches"}), 400
                tile_scope = srs_tile_scope_filter(
                    deck_filter,
                    tile_p_tag,
                    request.args.get("s_tag") or "all",
                    request.args.get("deck_lang"),
                )

            def scoped(coll_name, query):
                """`query` narrowed to the study language and tile. A tile
                carries its own language scope (deck_lang, the same filter
                its summary counts with), so it replaces the default one."""
                lang_query = (
                    None if tile_scope and not lang_param
                    else study_lang_filter(coll_name, study_lang)
                )
                parts = [query] + [q for q in (lang_query, tile_scope) if q]
                return {"$and": parts} if len(parts) > 1 else query

            now = datetime.utcnow()
            try:
                # 1) Gather user-cards: due cards (oldest schedule first,
                #    legacy last) or leeches (most-lapsed first)
                card_filter = (
                    {"userId": user_id, "lapse_count": {"$gte": LEECH_LAPSE_THRESHOLD}, "srs_stage": {"$lt": SRS_MAX_STAGE}}
                    if leeches_mode
                    else srs_due_filter(user_id, now)
                )
                def queue_coll(name):
                    return (
                        mining_collection
                        if name == "mining"
                        else flashcard_db[name]
                    )

                def gather_new(cap):
                    """New cards in curriculum order: queued kanji first
                    (oldest first - the kanji of words the learner saved or
                    asked for, modules/kanji_queue.py), then mined words, then
                    beginner → advanced levels (NEW_CARD_TAG_ORDER). Fetch is
                    unlimited (small projected docs) so the curriculum sort
                    sees ALL candidates - a natural-order .limit() sample used
                    to let N3 cards jump the queue ahead of unfinished N5."""
                    if cap <= 0:
                        return []
                    new_filter = srs_new_filter(user_id)
                    new_docs = []
                    for coll_name in collections:
                        docs = list(queue_coll(coll_name).find(scoped(coll_name, new_filter)))
                        for doc in docs:
                            doc["_collection"] = coll_name
                        new_docs.extend(docs)
                    new_docs.sort(
                        key=lambda d: (
                            0 if d.get("queued_at") else 1,
                            d.get("queued_at") or datetime.max,
                            NEW_CARD_TAG_ORDER.get(d.get("p_tag"), 99),
                            d.get("s_tag") or "",
                        )
                    )
                    return new_docs[:cap]

                if new_only:
                    due_docs = gather_new(limit)
                else:
                    due_docs = []
                    for coll_name in collections:
                        # DB-side sort BEFORE limit - otherwise a natural-order
                        # window can permanently starve the oldest due cards
                        # whenever a deck has more due than `limit`. Scheduled
                        # and legacy cards are fetched separately because Mongo
                        # sorts nulls first, which would invert "legacy last".
                        if leeches_mode:
                            docs = list(queue_coll(coll_name).find(scoped(coll_name, card_filter))
                                        .sort([("lapse_count", -1)]).limit(limit))
                        else:
                            docs = list(queue_coll(coll_name).find(scoped(coll_name,
                                {"userId": user_id, "next_review_at": {"$lte": now}}))
                                .sort([("next_review_at", 1)]).limit(limit))
                            if len(docs) < limit:
                                docs += list(queue_coll(coll_name).find(scoped(coll_name,
                                    {"userId": user_id, "next_review_at": None,
                                     "difficulty": {"$in": LEGACY_DUE_DIFFICULTIES}}))
                                    .limit(limit - len(docs)))
                        for doc in docs:
                            doc["_collection"] = coll_name
                        due_docs.extend(docs)

                    if leeches_mode:
                        due_docs.sort(key=lambda d: -(d.get("lapse_count") or 0))
                    else:
                        due_docs.sort(
                            key=lambda d: d.get("next_review_at") or datetime.max
                        )
                    due_docs = due_docs[:limit]

                    # Reviews always come first; a small capped tail of NEW
                    # cards joins the session (Anki-style pacing) so daily
                    # reviewing steadily teaches without building tomorrow's
                    # debt wall.
                    served_due = len(due_docs)
                    if not leeches_mode and len(due_docs) < limit:
                        room = min(NEW_FILL_PER_SESSION, limit - len(due_docs))
                        due_docs.extend(gather_new(room))

                # 2) Join with static content, one e-api call per tag group.
                #    Mining docs are self-contained - emit them directly in
                #    the same shape the text-parser-words GET endpoint uses.
                static_cache = {}
                cards = []
                for doc in due_docs:
                    coll_name = doc["_collection"]
                    if coll_name == "mining":
                        card = {
                            "id": str(doc["_id"]),
                            "vocabulary_original": doc.get("vocabulary_original", ""),
                            "vocabulary_simplified": doc.get("vocabulary_simplified", ""),
                            "vocabulary_english": doc.get("vocabulary_english", ""),
                            "vocabulary_audio": doc.get("vocabulary_audio", ""),
                            "word_type": doc.get("word_type", ""),
                            "notes": doc.get("notes", ""),
                            "difficulty": doc.get("difficulty", "unknown"),
                            "srs_stage": doc.get("srs_stage"),
                            "p_tag": doc.get("p_tag", ""),
                            "s_tag": doc.get("s_tag", ""),
                            "lang": doc.get("lang", ""),
                            "sentences": [
                                {
                                    "sentence_original": s.get("sentence_original", ""),
                                    "sentence_simplified": s.get("sentence_simplified", ""),
                                    "sentence_romaji": s.get("sentence_romaji", ""),
                                    "sentence_english": s.get("sentence_english", ""),
                                    "sentence_audio": s.get("sentence_audio", ""),
                                    "sentence_picture": s.get("sentence_picture", ""),
                                    **({key: s[key] for key in ("source_url", "source_title") if key in s}),
                                    "videoUrl": s.get("videoUrl", ""),
                                    "startTime": s.get("startTime", 0),
                                }
                                for s in doc.get("sentences", [])
                            ],
                        }
                        cards.append({"collection": "vocabulary", "card": card})
                        continue
                    id_field, api_path, response_key = deck_meta[coll_name]
                    p_tag, s_tag = doc.get("p_tag"), doc.get("s_tag")
                    cache_key = (coll_name, p_tag, s_tag)

                    if cache_key not in static_cache:
                        params = {"p_tag": p_tag}
                        if s_tag:
                            params["s_tag"] = s_tag
                        url = f"http://{host}:{port}/e-api/v1/{api_path}?{urlencode(params)}"
                        try:
                            resp = requests.get(url, timeout=10)
                            payload = resp.json() if resp.status_code == 200 else None
                        except requests.RequestException:
                            payload = None
                        items = (
                            payload.get(response_key, [])
                            if response_key and isinstance(payload, dict)
                            else payload if isinstance(payload, list) else []
                        )
                        # /e-api/v1/words ignores its query params and returns
                        # every deck in the collection - filter to the card's
                        # own (p_tag, s_tag) or the normalized keys below would
                        # collide across cohabiting decks (essential 咲く_ vs
                        # JLPT_N3 咲く).
                        if coll_name == "words":
                            items = [
                                item for item in items
                                if item.get("p_tag") == p_tag
                                and (not s_tag or item.get("s_tag") == s_tag)
                            ]
                        # Word keys normalized on both sides of the join so
                        # legacy underscored cards (無くす_) still find their
                        # static row and vice versa.
                        static_cache[cache_key] = {
                            (normalize_word(item.get(id_field)) if coll_name == "words" else item.get(id_field)): item
                            for item in items
                        }

                    doc_key = (
                        normalize_word(doc.get(id_field))
                        if coll_name == "words"
                        else doc.get(id_field)
                    )
                    static_item = static_cache[cache_key].get(doc_key)
                    if not static_item and coll_name == "words":
                        # Tanos fallback: vocab-quiz cards reference JLPT
                        # tanos_words content, which the rich words
                        # collection doesn't cover (N5/N4 especially).
                        tanos_key = ("tanos_words", p_tag, s_tag)
                        if tanos_key not in static_cache:
                            params = {"p_tag": p_tag}
                            if s_tag:
                                params["s_tag"] = s_tag
                            url = f"http://{host}:{port}/e-api/v1/tanos_words?{urlencode(params)}"
                            try:
                                resp = requests.get(url, timeout=10)
                                payload = resp.json() if resp.status_code == 200 else None
                            except requests.RequestException:
                                payload = None
                            items = (
                                payload.get("words", [])
                                if isinstance(payload, dict)
                                else []
                            )
                            static_cache[tanos_key] = {
                                normalize_word(item.get("vocabulary_original")): item
                                for item in items
                            }
                        static_item = static_cache[tanos_key].get(
                            normalize_word(doc.get(id_field))
                        )
                    if not static_item:
                        continue  # static content missing → skip silently

                    static_item = dict(static_item)
                    static_item["_id"] = str(static_item.get("_id", ""))
                    doc = dict(doc)
                    doc["_id"] = str(doc["_id"])
                    doc.pop("_collection", None)
                    merged = {**static_item, **doc}
                    if coll_name == "words":
                        # Display/log the bare form even while the user card
                        # still carries the retired "_" suffix.
                        merged["vocabulary_original"] = normalize_word(
                            merged.get("vocabulary_original")
                        )
                    cards.append({"collection": coll_name, "card": merged})

                body = {"due": len(cards), "cards": cards}
                if tile_scope is not None and not new_only:
                    # Due cards of this tile left beyond the session - the
                    # completion screen's "N more waiting".
                    tile_due = queue_coll(deck_filter).count_documents(
                        scoped(deck_filter, srs_due_filter(user_id, now))
                    )
                    body["dueWaiting"] = max(0, tile_due - served_due)
                return jsonify(body), 200

            except Exception:
                logging.exception("Failed to build SRS review queue")
                return jsonify({"error": "Failed to build review queue"}), 500

        # ------------------------------------------------------------------ #
        # Rebalance: spread overdue reviews over the next N days              #
        # ------------------------------------------------------------------ #
        # curl -X POST \
        #   -H "Content-Type: application/json" -d '{"days": 7}' \
        #   http://localhost:5100/f-api/v1/srs-rebalance
        @app.route("/f-api/v1/srs-rebalance", methods=["POST"])
        @token_required
        def srs_rebalance():
            """
            Spread every overdue card (next_review_at < now) across the next
            `days` days (clamped 2-14, default 7) without touching srs_stage,
            difficulty, or lapse_count - this reschedules review debt, it
            does not forgive it.

            Each card's new slot is now + (hash(_id) % days*24) hours: the
            spread is uniform and deterministic per card, so repeat calls
            keep the same relative order. Legacy cards with no schedule at
            all are left untouched. Allowed once per 7 days per user
            (429 + nextAllowedAt otherwise).
            """
            user_id = g.get("user", {}).get("sub", "")
            if not user_id:
                return jsonify({"error": "Unauthorized"}), 401

            data = request.json or {}
            try:
                days = int(data.get("days", 7))
            except (TypeError, ValueError):
                days = 7
            days = max(2, min(14, days))

            now = datetime.utcnow()
            try:
                # Once-per-7-days guard: one tiny doc per user in a dedicated
                # collection (same pattern quiz_progress uses), keyed by
                # userId in the flashcard DB this module already owns.
                meta_coll = flashcard_db["srs_rebalance"]
                meta = meta_coll.find_one({"userId": user_id})
                last = meta.get("lastRebalanceAt") if meta else None
                if last:
                    next_allowed = last + timedelta(days=7)
                    if now < next_allowed:
                        return (
                            jsonify(
                                {
                                    "error": "Rebalance is available once every 7 days",
                                    "nextAllowedAt": next_allowed.isoformat() + "Z",
                                }
                            ),
                            429,
                        )

                window_hours = days * 24
                rescheduled = 0
                legacy = 0
                rebalance_colls = [
                    flashcard_db[c] for c in sorted(ALLOWED_COLLECTIONS)
                ] + [mining_collection]
                for coll in rebalance_colls:
                    # $lt only matches real BSON dates - null and missing
                    # next_review_at (legacy + burned cards) are excluded by
                    # type bracketing, so this can't resurrect burned cards.
                    overdue = coll.find(
                        {"userId": user_id, "next_review_at": {"$lt": now}},
                        {"_id": 1},
                    )
                    ops = []
                    for doc in overdue:
                        digest = hashlib.md5(str(doc["_id"]).encode("utf-8")).hexdigest()
                        offset_hours = int(digest, 16) % window_hours
                        ops.append(
                            UpdateOne(
                                {"_id": doc["_id"]},
                                {
                                    "$set": {
                                        "next_review_at": now
                                        + timedelta(hours=offset_hours)
                                    }
                                },
                            )
                        )
                    if ops:
                        result = coll.bulk_write(ops, ordered=False)
                        rescheduled += result.modified_count
                    # Cards the SRS never scheduled (pre-SRS data: no
                    # srs_stage, no next_review_at) stay untouched - report
                    # how many exist so the caller can see them.
                    legacy += coll.count_documents(
                        {"userId": user_id, "srs_stage": {"$exists": False}}
                    )

                meta_coll.update_one(
                    {"userId": user_id},
                    {"$set": {"lastRebalanceAt": now}},
                    upsert=True,
                )
                return (
                    jsonify({"rescheduled": rescheduled, "days": days, "legacy": legacy}),
                    200,
                )

            except Exception:
                logging.exception("Failed to rebalance SRS schedule")
                return jsonify({"error": "Failed to rebalance reviews"}), 500

        # curl "http://localhost:5100/f-api/v1/collection-progress?collection=kanji"
        @app.route("/f-api/v1/collection-progress", methods=["GET"])
        @token_required
        def collection_progress():
            """
            Collection-identity counts (W5.3): how much of each JLPT level the
            user has collected. known = srs_stage >= 5 or difficulty "easy"
            (same maturity rule as known_words.py); learning = the user's
            remaining cards. Denominators come from JLPT_KANJI_TOTALS; cards
            whose p_tag is not a JLPT level still count toward the top-level
            known/learning sums.
            """
            user_id = g.get("user", {}).get("sub", "")
            if not user_id:
                return jsonify({"error": "Unauthorized"}), 401

            collection = request.args.get("collection", "kanji")
            if collection != "kanji":
                return jsonify({"error": "Unsupported collection"}), 400

            try:
                by_ptag = {
                    level: {"total": total, "known": 0, "learning": 0}
                    for level, total in JLPT_KANJI_TOTALS.items()
                }
                known_sum = 0
                learning_sum = 0
                for doc in flashcard_db["kanji"].find(
                    {"userId": user_id},
                    {"p_tag": 1, "srs_stage": 1, "difficulty": 1},
                ):
                    stage = int(doc.get("srs_stage") or 0)
                    is_known = stage >= 5 or doc.get("difficulty") == "easy"
                    bucket = by_ptag.get(doc.get("p_tag") or "")
                    if is_known:
                        known_sum += 1
                        if bucket:
                            bucket["known"] += 1
                    else:
                        learning_sum += 1
                        if bucket:
                            bucket["learning"] += 1

                return (
                    jsonify(
                        {
                            "collection": collection,
                            "byPtag": by_ptag,
                            "known": known_sum,
                            "learning": learning_sum,
                        }
                    ),
                    200,
                )

            except Exception:
                logging.exception("Failed to compute collection progress")
                return jsonify({"error": "Failed to compute collection progress"}), 500

        # ------------------------------------------------------------------ #
        # Leech list: the user's most-lapsed cards across all decks           #
        # ------------------------------------------------------------------ #
        # curl "http://localhost:5100/f-api/v1/my-leeches?limit=30"
        @app.route("/f-api/v1/my-leeches", methods=["GET"])
        @token_required
        def my_leeches():
            """
            The user's leech cards across kanji/words/grammars - lapse_count
            >= LEECH_LAPSE_THRESHOLD and not burned - most-lapsed first.
            Lightweight projection only (no static-content join); consumed by
            the "Your Japanese Brain" leech-cluster card. `total` is the full
            leech count, `leeches` is capped at `limit`.
            """
            user_id = g.get("user", {}).get("sub", "")
            if not user_id:
                return jsonify({"error": "Unauthorized"}), 401

            try:
                limit = min(max(int(request.args.get("limit", 30)), 1), 100)
            except (TypeError, ValueError):
                limit = 30

            id_fields = {
                "kanji": "kanji",
                "words": "vocabulary_original",
                "grammars": "title",
                "mining": "vocabulary_original",
            }
            # ?collection=kanji narrows to one deck (unknown values ignored).
            only = request.args.get("collection")
            if only in id_fields:
                id_fields = {only: id_fields[only]}
            leech_filter = {
                "userId": user_id,
                "lapse_count": {"$gte": LEECH_LAPSE_THRESHOLD},
                "srs_stage": {"$lt": SRS_MAX_STAGE},
            }

            try:
                leeches = []
                total = 0
                for coll_name, id_field in id_fields.items():
                    # mining lives in its own DB (matches the review queue,
                    # which already drills mining leeches)
                    coll = mining_collection if coll_name == "mining" else flashcard_db[coll_name]
                    total += coll.count_documents(leech_filter)
                    cursor = (
                        coll.find(
                            leech_filter,
                            {id_field: 1, "lapse_count": 1, "srs_stage": 1, "p_tag": 1},
                        )
                        .sort("lapse_count", -1)
                        .limit(limit)
                    )
                    for doc in cursor:
                        # Bare form out - consumers join dictionaries/audio.
                        word = normalize_word(doc.get(id_field))
                        if not word:
                            continue
                        leeches.append(
                            {
                                "word": word,
                                "collection": coll_name,
                                "lapses": int(doc.get("lapse_count") or 0),
                                "stage": int(doc.get("srs_stage") or 0),
                                "p_tag": doc.get("p_tag"),
                            }
                        )

                leeches.sort(key=lambda l: -l["lapses"])
                leeches = leeches[:limit]
                return jsonify({"leeches": leeches, "total": total}), 200

            except Exception:
                logging.exception("Failed to fetch leeches")
                return jsonify({"error": "Failed to fetch leeches"}), 500


