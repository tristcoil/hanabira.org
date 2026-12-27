"""
Quiz Progress Module
Stores per-user quiz progress blobs (completed exercises, bookmarks, accuracy)
keyed by quizId, so quiz state syncs across devices. Generic on purpose:
the grammar quiz uses quizId "grammar-quiz-jp"; other quizzes can reuse it.
"""

import json
import logging
from datetime import datetime
from pymongo import MongoClient
from pymongo.errors import DuplicateKeyError
from flask import request, jsonify, g
from auth import token_required

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO)

# Progress payloads are small dictionaries; anything bigger is abuse.
MAX_PAYLOAD_BYTES = 100_000


class QuizProgress:
    def __init__(self):
        # Connect to MongoDB and the "library" database
        self.client = MongoClient("mongodb://localhost:27017/")
        self.db = self.client["library"]
        self.quiz_progress_collection = self.db["quiz_progress"]

        self.quiz_progress_collection.create_index(
            [("userId", 1), ("quizId", 1)], unique=True
        )

    def register_routes(self, app):
        """Register quiz progress routes"""

        @app.route("/f-api/v1/quiz-progress", methods=["GET", "OPTIONS"])
        @token_required
        def get_quiz_progress():
            """Get the authenticated user's progress for one quiz"""
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            payload = g.get("user", {})
            user_sub = payload.get("sub")
            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400

            quiz_id = request.args.get("quizId", "")
            if not quiz_id:
                return jsonify({"message": "quizId is required"}), 400

            try:
                doc = self.quiz_progress_collection.find_one(
                    {"userId": user_sub, "quizId": quiz_id}
                )
                if not doc:
                    return jsonify({"data": None, "updatedAt": None, "revision": 0}), 200
                return jsonify({
                    "data": doc.get("data", {}),
                    "updatedAt": doc.get("updatedAt"),
                    "revision": doc.get("revision", 0),
                }), 200
            except Exception as err:
                logger.error(f"Error fetching quiz progress: {err}")
                return jsonify({"message": "Error fetching quiz progress"}), 500

        @app.route("/f-api/v1/quiz-progress", methods=["POST", "OPTIONS"])
        @token_required
        def update_quiz_progress():
            """Upsert the authenticated user's progress blob for one quiz"""
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            payload = g.get("user", {})
            user_sub = payload.get("sub")
            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400

            body = request.json or {}
            quiz_id = body.get("quizId")
            data = body.get("data")
            if not quiz_id or not isinstance(data, dict):
                return jsonify({"message": "quizId and data (object) are required"}), 400

            if len(json.dumps(data)) > MAX_PAYLOAD_BYTES:
                return jsonify({"message": "Progress payload too large"}), 413

            expected = body.get("expectedRevision")
            if "expectedRevision" in body and (type(expected) is not int or expected < 0):
                return jsonify({"message": "expectedRevision must be a non-negative integer"}), 400

            try:
                current_time = int(datetime.utcnow().timestamp() * 1000)
                owner_filter = {"userId": user_sub, "quizId": quiz_id}
                if expected is not None:
                    # A stale device must reload and merge, never replace newer work.
                    revision_filter = {"revision": expected} if expected else {
                        "$or": [{"revision": 0}, {"revision": {"$exists": False}}]
                    }
                    result = self.quiz_progress_collection.update_one(
                        {**owner_filter, **revision_filter},
                        {"$set": {"data": data, "updatedAt": current_time}, "$inc": {"revision": 1}},
                    )
                    if not result.matched_count:
                        if expected or self.quiz_progress_collection.find_one(owner_filter):
                            return jsonify({"message": "Progress changed; reload and merge"}), 409
                        try:
                            self.quiz_progress_collection.insert_one({
                                **owner_filter, "data": data, "updatedAt": current_time,
                                "createdAt": current_time, "revision": 1,
                            })
                        except DuplicateKeyError:
                            return jsonify({"message": "Progress changed; reload and merge"}), 409
                    return jsonify({"message": "Quiz progress saved", "updatedAt": current_time, "revision": expected + 1}), 200
                self.quiz_progress_collection.update_one(
                    owner_filter,
                    {
                        "$set": {"data": data, "updatedAt": current_time},
                        "$setOnInsert": {"createdAt": current_time},
                        "$inc": {"revision": 1},
                    },
                    upsert=True,
                )
                return jsonify({"message": "Quiz progress saved", "updatedAt": current_time}), 200
            except Exception as err:
                logger.error(f"Error saving quiz progress: {err}")
                return jsonify({"message": "Error saving quiz progress"}), 500
