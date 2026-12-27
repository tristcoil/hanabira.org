"""
Manga Reading Progress Module

Tracks manga pages turned per user per day, for /manga-reader and the public
leaderboard's "Manga Pages" board. Deliberately minimal: a page-turn counter
only, date-bucketed like vocabulary_activity.py - per-volume detail already
lives client-side in IndexedDB (features/manga/db.ts).
"""

import logging
import os
from datetime import datetime

from flask import Blueprint, g, jsonify, request
from pymongo import MongoClient

from auth import token_required

logger = logging.getLogger(__name__)

manga_progress_bp = Blueprint("manga_progress", __name__)

# MONGO_URI like every other module - this one used to hardcode the default,
# so it would have ignored the env var had it ever been pointed elsewhere.
MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
client = MongoClient(MONGO_URI)
manga_reading_collection = client["library"]["manga_reading"]


def create_indexes():
    """Guarded like every other module's: an index call at import time is the
    one thing that can stop flask booting entirely, and this module was the
    only one that let a missing mongod raise straight through the import."""
    try:
        manga_reading_collection.create_index([("userId", 1), ("date", 1)])
    except Exception:
        logger.exception("Error creating manga_reading indexes")


create_indexes()


@manga_progress_bp.route("/f-api/v1/manga/pages-read", methods=["POST"])
@token_required
def log_pages_read():
    """Increment today's page-turn count for the caller. Body: {count: int}."""
    payload = g.get("user", {})
    user_sub = payload.get("sub")
    if not user_sub:
        return jsonify({"error": "Invalid token payload"}), 400

    data = request.get_json(silent=True) or {}
    try:
        count = int(data.get("count", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "count must be an integer"}), 400
    if not (0 < count <= 500):
        return jsonify({"error": "count must be between 1 and 500"}), 400

    today = datetime.utcnow().strftime("%Y-%m-%d")
    try:
        manga_reading_collection.update_one(
            {"userId": user_sub, "date": today},
            {"$inc": {"pagesRead": count}, "$set": {"lastUpdated": datetime.utcnow()}},
            upsert=True,
        )
        return jsonify({"success": True}), 200
    except Exception as e:
        logger.error(f"[MANGA] pages-read error: {e}")
        return jsonify({"error": "Failed to log pages read"}), 500
