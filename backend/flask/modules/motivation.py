"""
Motivation Form Module

Persists the "Learning Journey" motivation form (goals, habits, reflection)
per user. Data is stored in MongoDB collection: motivation_forms (in login_db),
one document per user, upserted on save.

Endpoints:
1. GET  /f-api/v1/motivation-form  - the user's saved fields
2. POST /f-api/v1/motivation-form  - upsert fields {"fields": {key: text}}
"""

from flask import Blueprint, request, jsonify, g
from datetime import datetime, timezone
from pymongo import MongoClient
import os
import logging

motivation_bp = Blueprint("motivation", __name__)

logger = logging.getLogger(__name__)

MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
client = MongoClient(MONGO_URI)
db = client["login_db"]
motivation_collection = db["motivation_forms"]

from auth import token_required

# Abuse caps - the form has ~14 fields today; leave headroom for new ones
MAX_FIELDS = 32
MAX_KEY_LENGTH = 64
MAX_VALUE_LENGTH = 5000


@motivation_bp.route("/f-api/v1/motivation-form", methods=["GET"])
@token_required
def get_motivation_form():
    payload = g.get("user", {})
    user_id = payload.get("sub")
    if not user_id:
        return jsonify({"error": "User ID not found in token"}), 401

    doc = motivation_collection.find_one({"user_id": user_id})
    if not doc:
        return jsonify({"fields": {}, "updated_at": None}), 200

    updated_at = doc.get("updated_at")
    return jsonify({
        "fields": doc.get("fields", {}),
        "updated_at": updated_at.isoformat() if updated_at else None,
    }), 200


@motivation_bp.route("/f-api/v1/motivation-form", methods=["POST"])
@token_required
def save_motivation_form():
    payload = g.get("user", {})
    user_id = payload.get("sub")
    if not user_id:
        return jsonify({"error": "User ID not found in token"}), 401

    data = request.get_json(silent=True) or {}
    fields = data.get("fields")
    if not isinstance(fields, dict):
        return jsonify({"error": "Body must contain a 'fields' object"}), 400

    sanitized = {}
    for key, value in list(fields.items())[:MAX_FIELDS]:
        if not isinstance(key, str) or not isinstance(value, str):
            continue
        key = key.strip()[:MAX_KEY_LENGTH]
        if not key:
            continue
        sanitized[key] = value[:MAX_VALUE_LENGTH]

    now = datetime.now(timezone.utc)
    motivation_collection.update_one(
        {"user_id": user_id},
        {
            "$set": {"fields": sanitized, "updated_at": now},
            "$setOnInsert": {"user_id": user_id, "created_at": now},
        },
        upsert=True,
    )
    return jsonify({"message": "Motivation form saved", "updated_at": now.isoformat()}), 200
