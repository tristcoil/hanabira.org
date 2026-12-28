from flask import request, jsonify
from pymongo import MongoClient
import logging

from auth import token_required  # Import the decorator from auth.py
from flask import g


class MecabUserVocabulary:
    def __init__(self):
        # Initialize MongoDB connection
        self.client = MongoClient("mongodb://localhost:27017/")
        self.db = self.client["mecabWords"]
        self.collection = self.db["mecab_words"]  # Make sure this line exists
        # enhance-vocabulary resolves statuses with one $or query over both
        # identity fields; keep it indexed - Anki imports can push a user's
        # declarations to 150k docs (idempotent, no-op when already present)
        try:
            self.collection.create_index([("userId", 1), ("original", 1)])
            self.collection.create_index([("userId", 1), ("dictionary", 1)])
        except Exception as e:
            logging.warning(f"mecab_words index creation skipped: {e}")


    def register_routes(self, app):

        # --- #

        # API endpoint to receive POST calls w vocab knowledge status
        # curl -X POST \
        #   http://localhost:5100/f-api/v1/user-vocabulary \
        #   -H 'Content-Type: application/json' \
        #   -d '{
        #     "userId": "example_user",
        #     "original": "行き",
        #     "dictionary": "行く",
        #     "furigana": "いき",
        #     "status": "seen"
        # }'
        @app.route("/f-api/v1/user-vocabulary", methods=["POST"])
        @token_required
        def add_user_vocabulary():
            data = request.json
            logging.debug(f"Incoming payload for add_user_vocabulary")

            if "userId" not in data:
                logging.error("userId is missing in the payload")
                return jsonify({"error": "userId is missing"}), 400


            # ---
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            # Access user information from the g object
            payload = g.get("user", {})
            user_sub = payload.get("sub")

            if not user_sub:
                logging.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400
            # ---

            #userId = data["userId"]
            userId = user_sub


            # Prepare word data
            word_data = {
                "userId": userId,
                "original": data.get("original"),
                "dictionary": data.get("dictionary"),
                "furigana": data.get("furigana"),
                "status": data.get("status", "unknown"),
            }

            # Update or insert data into the single "mecab_words" collection
            self.collection.update_one(
                {"userId": userId, "original": word_data["original"]},
                {"$set": word_data},
                upsert=True,
            )

            return (
                jsonify({"message": "User vocabulary data added/updated successfully"}),
                201,
            )

        @app.route("/f-api/v1/enhance-vocabulary", methods=["POST"])
        @token_required
        def enhance_vocabulary():
            data = request.json
            logging.info(f"Incoming POST request to /f-api/v1/enhance-vocabulary")
            logging.debug(f"Incoming payload for enhance_vocabulary")


            # ---
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            # Access user information from the g object
            payload = g.get("user", {})
            user_sub = payload.get("sub")

            if not user_sub:
                logging.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400
            # ---


            #userId = data.get("userId")
            userId = user_sub


            if not userId:
                return jsonify({"error": "userId is missing in the payload"}), 400

            enhanced_data = []

            # Collect every surface + dictionary form in the payload so all
            # statuses resolve with ONE query instead of a find_one per token
            # (the epub reader re-enhances whole chapters on every render).
            surfaces = set()
            dictionaries = set()
            for sentence in data.get("data", []):
                for word in sentence:
                    if not isinstance(word, dict):
                        continue
                    if word.get("original"):
                        surfaces.add(word["original"])
                    if word.get("dictionary"):
                        dictionaries.add(word["dictionary"])

            # Several rows can share one dictionary form (行き/行った → 行く);
            # keep the strongest status so the fallback is deterministic.
            status_rank = {"known": 3, "seen": 2, "unknown": 1}

            def keep_best(mapping, key, status):
                if status_rank.get(status, 0) > status_rank.get(mapping.get(key), 0):
                    mapping[key] = status

            status_by_original = {}
            status_by_dictionary = {}
            if surfaces or dictionaries:
                for db_word in self.collection.find(
                    {
                        "userId": userId,
                        "$or": [
                            {"original": {"$in": list(surfaces)}},
                            {"dictionary": {"$in": list(dictionaries)}},
                        ],
                    },
                    {"original": 1, "dictionary": 1, "status": 1},
                ):
                    status = db_word.get("status", "unknown")
                    if db_word.get("original"):
                        keep_best(status_by_original, db_word["original"], status)
                    if db_word.get("dictionary"):
                        keep_best(status_by_dictionary, db_word["dictionary"], status)

            # Iterate through the input data
            for sentence in data.get("data", []):
                enhanced_sentence = []
                for word in sentence:
                    # Skip non-dict entries (e.g. plain strings from unexpected input)
                    if not isinstance(word, dict):
                        enhanced_sentence.append(word)
                        continue
                    # Exact surface match wins (previous behavior); the
                    # dictionary-form fallback lets a word declared in base
                    # form (e.g. quick_vocab's 行く) color conjugated tokens
                    # (original=行き, dictionary=行く).
                    word["status"] = (
                        status_by_original.get(word.get("original"))
                        or status_by_dictionary.get(word.get("dictionary"))
                        or "unknown"
                    )
                    enhanced_sentence.append(word)
                enhanced_data.append(enhanced_sentence)

            return jsonify(enhanced_data), 200
