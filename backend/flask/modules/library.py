

import logging
from datetime import datetime
from flask import request, jsonify, g
from pymongo import MongoClient
from pymongo.errors import DuplicateKeyError
from bson import ObjectId

from auth import token_required  # attaches the local user

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO)

# The sample video a new video library starts with - the same free demo
# video as the landing page (frontend src/lib/free-demo-videos.ts), so it is
# known to have working subtitles.
STARTER_VIDEOS = [
    {
        "url": "https://www.youtube.com/watch?v=J7BXhKSqH6o",
        "customTitle": "私のこれまでの人生 Japanese Listening Practice N3・N2レベル【中級】Ep.633",
        "customDescription": "Bite Size Japanese",
        "lang": "jp",
    },
]

class LibraryTexts:
    def __init__(self):
        # Connect to MongoDB and the "library" database
        self.client = MongoClient("mongodb://localhost:27017/")
        self.db = self.client["library"]
        self.texts_collection = self.db["texts"]
        self.videos_collection = self.db["videos"]
        # One row per account: when its starter videos were added.
        self.library_state_collection = self.db["video_library_state"]
        try:
            self.library_state_collection.create_index("userId", unique=True)
        except Exception as err:
            logger.warning(f"video_library_state index not created: {err}")

    def _seed_starter_videos(self, user_sub):
        """Give an empty video library its two sample videos, once per account.

        The marker row is claimed first, so parallel requests seed once and a
        sample the learner removed never comes back. A library that already
        has videos is only marked, never added to.
        """
        try:
            claim = self.library_state_collection.update_one(
                {"userId": user_sub},
                {"$setOnInsert": {"userId": user_sub, "starterSeededAt": datetime.utcnow()}},
                upsert=True,
            )
        except DuplicateKeyError:
            return  # a parallel request claimed it
        if claim.upserted_id is None:
            return
        if self.videos_collection.count_documents({"userId": user_sub}, limit=1):
            return
        now = datetime.utcnow()
        docs = [
            {
                **video,
                "p_tag": "youtube",
                "s_tag": "video",
                "userId": user_sub,
                "categoryTags": ["podcast"],
                "progressTag": "unknown",
                "starter": True,
                "createdAt": now,
            }
            for video in STARTER_VIDEOS
        ]
        try:
            self.videos_collection.insert_many(docs, ordered=True)
        except Exception:
            # Release the claim so the next visit tries again.
            self.library_state_collection.delete_one({"userId": user_sub})
            raise

    def register_routes(self, app):
        # --------------------- Custom texts ------------------------- #

        @app.route("/f-api/v1/japanese-texts/<userId>", methods=["GET", "OPTIONS"])
        @token_required
        def get_texts(userId):
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            payload = g.get("user", {})
            user_sub = payload.get("sub")
            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400

            try:
                cursor = self.texts_collection.find(
                    {"userId": user_sub},
                    {
                        "topic": 1,
                        "sourceLink": 1,
                        "actualText": 1,
                        "p_tag": 1,
                        "s_tag": 1,
                        "userId": 1,
                        "lang": 1,
                    }
                )
                texts = []
                for doc in cursor:
                    doc["_id"] = str(doc["_id"])
                    texts.append(doc)
                return jsonify(texts), 200

            except Exception as err:
                logger.error(f"Error fetching texts for user {user_sub}: {err}")
                return jsonify({"message": "Error fetching texts"}), 500


        @app.route("/f-api/v1/japanese-texts", methods=["POST", "OPTIONS"])
        @token_required
        def create_text():
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            payload = g.get("user", {})
            user_sub = payload.get("sub")
            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400

            data = request.json or {}
            required = ["topic", "sourceLink", "actualText", "p_tag", "s_tag", "lang"]
            if not all(field in data for field in required):
                return jsonify({"message": "All fields are required"}), 400

            new_text = {
                "topic": data["topic"],
                "sourceLink": data["sourceLink"],
                "actualText": data["actualText"],
                "p_tag": data["p_tag"],
                "s_tag": data["s_tag"],
                "lang": data["lang"],
                "userId": user_sub,
            }

            try:
                res = self.texts_collection.insert_one(new_text)
                doc = self.texts_collection.find_one({"_id": res.inserted_id})
                doc["_id"] = str(doc["_id"])
                return jsonify(doc), 201
            except Exception as err:
                logger.error(f"Error saving text: {err}")
                return jsonify({"message": "Error saving text"}), 500


        @app.route("/f-api/v1/japanese-texts/<id>", methods=["DELETE"])
        @token_required
        def delete_text(id):
            try:
                user_id = g.user.get("sub")
                result = self.texts_collection.delete_one({"_id": ObjectId(id), "userId": user_id})
                if result.deleted_count == 0:
                    return jsonify({"message": "Text not found"}), 404
                return jsonify({"message": "Text deleted successfully"}), 200
            except Exception as err:
                logger.error(f"Error deleting text: {err}")
                return jsonify({"message": "Error deleting text"}), 500


        @app.route("/f-api/v1/japanese-texts/<id>", methods=["PUT", "OPTIONS"])
        @token_required
        def update_text(id):
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            payload = g.get("user", {})
            user_sub = payload.get("sub")
            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400

            try:
                data = request.get_json()
                if not data:
                    return jsonify({"message": "No data provided"}), 400

                # Verify the text belongs to the user
                existing_text = self.texts_collection.find_one({"_id": ObjectId(id)})
                if not existing_text:
                    return jsonify({"message": "Text not found"}), 404
                if existing_text.get("userId") != user_sub:
                    return jsonify({"message": "Unauthorized"}), 403

                # Build update document - only include fields that are provided
                update_fields = {}
                if "topic" in data:
                    update_fields["topic"] = data["topic"]
                if "sourceLink" in data:
                    update_fields["sourceLink"] = data["sourceLink"]
                if "actualText" in data:
                    update_fields["actualText"] = data["actualText"]
                if "p_tag" in data:
                    update_fields["p_tag"] = data["p_tag"]
                if "s_tag" in data:
                    update_fields["s_tag"] = data["s_tag"]
                if "lang" in data:
                    update_fields["lang"] = data["lang"]

                if not update_fields:
                    return jsonify({"message": "No valid fields to update"}), 400

                result = self.texts_collection.update_one(
                    {"_id": ObjectId(id)},
                    {"$set": update_fields}
                )

                if result.modified_count == 0 and result.matched_count == 0:
                    return jsonify({"message": "Text not found"}), 404

                # Return the updated document
                updated_doc = self.texts_collection.find_one({"_id": ObjectId(id)})
                updated_doc["_id"] = str(updated_doc["_id"])
                return jsonify(updated_doc), 200

            except Exception as err:
                logger.error(f"Error updating text: {err}")
                return jsonify({"message": "Error updating text"}), 500


        # ------------------------------ Custom Videos ----------------------------- #

        @app.route("/f-api/v1/custom-videos", methods=["GET", "OPTIONS"])
        @token_required
        def get_videos():
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            payload = g.get("user", {})
            user_sub = payload.get("sub")
            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400

            try:
                self._seed_starter_videos(user_sub)
            except Exception as err:
                logger.warning(f"Starter videos not added for {user_sub}: {err}")

            try:
                p_tag = request.args.get("p_tag")
                s_tag = request.args.get("s_tag")
                lang = request.args.get("lang")

                query = {"userId": user_sub}
                if p_tag:
                    query["p_tag"] = p_tag
                if s_tag:
                    query["s_tag"] = s_tag
                if lang:
                    query["lang"] = lang

                # Sort by _id descending (newest first) - ObjectId contains timestamp
                cursor = self.videos_collection.find(query).sort("_id", -1)
                videos = []
                for doc in cursor:
                    doc["_id"] = str(doc["_id"])
                    # ensure backward-compatibility if fields are missing
                    doc.setdefault("categoryTags", [])
                    doc.setdefault("progressTag", "unknown")
                    videos.append(doc)

                return jsonify(videos), 200
            except Exception as err:
                logger.error(f"Error fetching videos: {err}")
                return jsonify({"message": "Error fetching videos"}), 500


        @app.route("/f-api/v1/custom-videos", methods=["POST", "OPTIONS"])
        @token_required
        def create_video():
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            payload = g.get("user", {})
            user_sub = payload.get("sub")
            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400

            data = request.json or {}
            required = ["url", "customTitle", "customDescription", "p_tag", "s_tag", "lang"]
            if not all(field in data for field in required):
                return jsonify({"message": "All fields are required"}), 400

            new_video = {
                "url": data["url"],
                "customTitle": data["customTitle"],
                "customDescription": data["customDescription"],
                "p_tag": data["p_tag"],
                "s_tag": data["s_tag"],
                "lang": data["lang"],
                "userId": user_sub,
                # new fields, optional in payload
                "categoryTags": data.get("categoryTags", []),
                "progressTag": data.get("progressTag", "unknown"),
                "createdAt": datetime.utcnow(),
            }

            try:
                res = self.videos_collection.insert_one(new_video)
                doc = self.videos_collection.find_one({"_id": res.inserted_id})
                doc["_id"] = str(doc["_id"])
                return jsonify(doc), 201
            except Exception as err:
                logger.error(f"Error saving video: {err}")
                return jsonify({"message": "Error saving video"}), 500


        @app.route("/f-api/v1/custom-videos/<id>", methods=["DELETE"])
        @token_required
        def delete_video(id):
            try:
                result = self.videos_collection.delete_one({
                    "_id": ObjectId(id),
                    "userId": g.user.get("sub")
                })
                if result.deleted_count == 0:
                    return jsonify({"message": "Video not found"}), 404
                return jsonify({"message": "Video deleted successfully"}), 200
            except Exception as err:
                logger.error(f"Error deleting video: {err}")
                return jsonify({"message": "Error deleting video"}), 500


        @app.route("/f-api/v1/custom-videos/<id>", methods=["PATCH", "OPTIONS"])
        @token_required
        def update_video(id):
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            payload = g.get("user", {})
            user_sub = payload.get("sub")
            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400

            data = request.json or {}
            update_fields = {}
            
            # Tag fields
            if "categoryTags" in data:
                update_fields["categoryTags"] = data["categoryTags"]
            if "progressTag" in data:
                update_fields["progressTag"] = data["progressTag"]
            
            # Metadata fields
            if "url" in data:
                update_fields["url"] = data["url"]
            if "customTitle" in data:
                update_fields["customTitle"] = data["customTitle"]
            if "customDescription" in data:
                update_fields["customDescription"] = data["customDescription"]
            if "lang" in data:
                update_fields["lang"] = data["lang"]
            if "p_tag" in data:
                update_fields["p_tag"] = data["p_tag"]
            if "s_tag" in data:
                update_fields["s_tag"] = data["s_tag"]

            if not update_fields:
                return jsonify({"message": "Nothing to update"}), 400

            try:
                result = self.videos_collection.update_one(
                    {"_id": ObjectId(id), "userId": user_sub},
                    {"$set": update_fields}
                )
                if result.matched_count == 0:
                    return jsonify({"message": "Video not found"}), 404

                doc = self.videos_collection.find_one({"_id": ObjectId(id)})
                doc["_id"] = str(doc["_id"])
                doc.setdefault("categoryTags", [])
                doc.setdefault("progressTag", "unknown")
                return jsonify(doc), 200

            except Exception as err:
                logger.error(f"Error updating video: {err}")
                return jsonify({"message": "Error updating video"}), 500


        # ------------------------------ Playlists ----------------------------- #

        @app.route("/f-api/v1/playlists", methods=["GET", "OPTIONS"])
        @token_required
        def get_playlists():
            """Get all playlists for the authenticated user."""
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            payload = g.get("user", {})
            user_sub = payload.get("sub")
            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400

            try:
                playlists_collection = self.db["playlists"]
                cursor = playlists_collection.find({"userId": user_sub})
                playlists = []
                for doc in cursor:
                    doc["_id"] = str(doc["_id"])
                    playlists.append(doc)

                return jsonify(playlists), 200
            except Exception as err:
                logger.error(f"Error fetching playlists: {err}")
                return jsonify({"message": "Error fetching playlists"}), 500


        @app.route("/f-api/v1/playlists", methods=["POST", "OPTIONS"])
        @token_required
        def create_playlist():
            """Create a new playlist."""
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            payload = g.get("user", {})
            user_sub = payload.get("sub")
            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400

            data = request.json or {}
            if not data.get("name"):
                return jsonify({"message": "Playlist name is required"}), 400

            new_playlist = {
                "name": data["name"],
                "description": data.get("description", ""),
                "videoIds": data.get("videoIds", []),
                "userId": user_sub,
                "createdAt": data.get("createdAt"),
                "id": data.get("id")  # Accept client-side ID for sync
            }

            try:
                playlists_collection = self.db["playlists"]
                res = playlists_collection.insert_one(new_playlist)
                doc = playlists_collection.find_one({"_id": res.inserted_id})
                doc["_id"] = str(doc["_id"])
                return jsonify(doc), 201
            except Exception as err:
                logger.error(f"Error creating playlist: {err}")
                return jsonify({"message": "Error creating playlist"}), 500


        @app.route("/f-api/v1/playlists/<playlist_id>", methods=["PATCH", "OPTIONS"])
        @token_required
        def update_playlist(playlist_id):
            """Update an existing playlist."""
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            payload = g.get("user", {})
            user_sub = payload.get("sub")
            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400

            data = request.json or {}
            update_fields = {}
            
            if "name" in data:
                update_fields["name"] = data["name"]
            if "description" in data:
                update_fields["description"] = data["description"]
            if "videoIds" in data:
                update_fields["videoIds"] = data["videoIds"]

            if not update_fields:
                return jsonify({"message": "Nothing to update"}), 400

            try:
                playlists_collection = self.db["playlists"]
                
                # Try to find by custom id field first, then by _id
                query = {"userId": user_sub}
                if playlist_id.startswith("60") or len(playlist_id) == 24:  # Looks like MongoDB ObjectId
                    try:
                        query["_id"] = ObjectId(playlist_id)
                    except:
                        query["id"] = playlist_id
                else:
                    query["id"] = playlist_id

                result = playlists_collection.update_one(query, {"$set": update_fields})
                
                if result.matched_count == 0:
                    return jsonify({"message": "Playlist not found"}), 404

                doc = playlists_collection.find_one(query)
                doc["_id"] = str(doc["_id"])
                return jsonify(doc), 200

            except Exception as err:
                logger.error(f"Error updating playlist: {err}")
                return jsonify({"message": "Error updating playlist"}), 500


        @app.route("/f-api/v1/playlists/<playlist_id>", methods=["DELETE", "OPTIONS"])
        @token_required
        def delete_playlist(playlist_id):
            """Delete a playlist."""
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            payload = g.get("user", {})
            user_sub = payload.get("sub")
            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400

            try:
                playlists_collection = self.db["playlists"]
                
                # Try to find by custom id field first, then by _id
                query = {"userId": user_sub}
                if playlist_id.startswith("60") or len(playlist_id) == 24:  # Looks like MongoDB ObjectId
                    try:
                        query["_id"] = ObjectId(playlist_id)
                    except:
                        query["id"] = playlist_id
                else:
                    query["id"] = playlist_id

                result = playlists_collection.delete_one(query)
                
                if result.deleted_count == 0:
                    return jsonify({"message": "Playlist not found"}), 404

                return jsonify({"message": "Playlist deleted successfully"}), 200

            except Exception as err:
                logger.error(f"Error deleting playlist: {err}")
                return jsonify({"message": "Error deleting playlist"}), 500


