"""
Video Progress Tracking Module
Tracks user's video watching progress, time spent, and statistics.
"""

import logging
import re
from datetime import datetime
from pymongo import MongoClient
from flask import request, jsonify, g
from auth import token_required

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO)

_YOUTUBE_ID_RE = re.compile(r"(?:v=|youtu\.be/|/shorts/|/embed/|/live/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])")


def _youtube_id(url):
    """The 11-character YouTube id inside a watch/share/shorts URL, or None."""
    match = _YOUTUBE_ID_RE.search(url or "")
    return match.group(1) if match else None


class VideoProgress:
    def __init__(self):
        # Connect to MongoDB and the "library" database
        self.client = MongoClient("mongodb://localhost:27017/")
        self.db = self.client["library"]
        self.video_progress_collection = self.db["video_progress"]
        
        # Create indexes for better query performance
        self.video_progress_collection.create_index([("userId", 1), ("videoUrl", 1)])
        self.video_progress_collection.create_index([("userId", 1), ("lastWatched", -1)])
        # The admin "what are people watching" window scans by lastWatched alone.
        self.video_progress_collection.create_index([("lastWatched", -1)])

    def register_routes(self, app):
        """Register all video progress related routes"""

        @app.route("/f-api/v1/video-progress", methods=["GET", "OPTIONS"])
        @token_required
        def get_video_progress():
            """Get all video progress data for the authenticated user"""
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            payload = g.get("user", {})
            user_sub = payload.get("sub")
            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400

            try:
                # Get all video progress for this user
                cursor = self.video_progress_collection.find({"userId": user_sub})
                
                videos = {}
                total_time_spent = 0
                
                for doc in cursor:
                    video_url = doc["videoUrl"]
                    videos[video_url] = {
                        "url": doc["videoUrl"],
                        "title": doc.get("title", video_url),
                        "totalTimeWatched": doc.get("totalTimeWatched", 0),
                        "lastWatched": doc.get("lastWatched", 0),
                        "sessionsCount": doc.get("sessionsCount", 0)
                    }
                    total_time_spent += doc.get("totalTimeWatched", 0)
                
                return jsonify({
                    "videos": videos,
                    "totalTimeSpent": total_time_spent
                }), 200
                
            except Exception as err:
                logger.error(f"Error fetching video progress: {err}")
                return jsonify({"message": "Error fetching video progress"}), 500


        @app.route("/f-api/v1/video-progress", methods=["POST", "OPTIONS"])
        @token_required
        def update_video_progress():
            """Update video progress (add watch time)"""
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            payload = g.get("user", {})
            user_sub = payload.get("sub")
            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400

            data = request.json or {}
            
            # Validate required fields
            if "videoUrl" not in data or "timeWatched" not in data:
                return jsonify({"message": "videoUrl and timeWatched are required"}), 400
            
            video_url = data["videoUrl"]
            try:
                time_watched = float(data["timeWatched"])
            except (ValueError, TypeError):
                return jsonify({"message": "Invalid timeWatched value (must be numeric)"}), 400
            placeholder_title = video_url.split("/")[-1] or video_url
            raw_title = data.get("title")
            video_title = raw_title.strip()[:300] if isinstance(raw_title, str) and raw_title.strip() else placeholder_title
            # Until the player reports metadata the client sends the URL tail
            # ("watch?v=<id>"); that must never overwrite a real title.
            has_real_title = video_title not in (placeholder_title, video_url)
            raw_channel = data.get("channel")
            channel = raw_channel.strip()[:200] if isinstance(raw_channel, str) and raw_channel.strip() else None
            video_id = _youtube_id(video_url)
            
            # Validate time_watched is reasonable (between 0.1 and 3600 seconds - up to 1 hour of accumulated time)
            # This allows for cases where user watches for a while before sync triggers
            if time_watched < 0.1 or time_watched > 3600:
                return jsonify({"message": f"Invalid time_watched value: {time_watched}s (must be between 0.1 and 3600)"}), 400

            try:
                # Find existing progress document
                existing = self.video_progress_collection.find_one({
                    "userId": user_sub,
                    "videoUrl": video_url
                })
                
                current_time = int(datetime.utcnow().timestamp() * 1000)
                # Watch time per UTC day, beside the running total, so the admin
                # Watching tab can report time inside a window. trackedSince is
                # the first day this doc was counted this way (older time has no day).
                today = datetime.utcnow().strftime("%Y-%m-%d")
                day_key = f"daily.{today}"
                
                if existing:
                    # Update existing document
                    to_set = {"lastWatched": current_time}
                    if has_real_title or not existing.get("title"):
                        to_set["title"] = video_title
                    if channel:
                        to_set["channel"] = channel
                    if video_id and not existing.get("videoId"):
                        to_set["videoId"] = video_id
                    result = self.video_progress_collection.update_one(
                        {"userId": user_sub, "videoUrl": video_url},
                        {
                            "$inc": {
                                "totalTimeWatched": time_watched,
                                "sessionsCount": 1,
                                day_key: time_watched
                            },
                            "$set": to_set,
                            "$min": {"trackedSince": today}
                        }
                    )
                    
                    if result.modified_count == 0:
                        logger.warning(f"No document modified for user {user_sub}, video {video_url}")
                        return jsonify({"message": "Failed to update progress"}), 500
                    
                else:
                    # Create new progress document
                    new_progress = {
                        "userId": user_sub,
                        "videoUrl": video_url,
                        "title": video_title,
                        "totalTimeWatched": time_watched,
                        "lastWatched": current_time,
                        "sessionsCount": 1,
                        "createdAt": current_time,
                        "daily": {today: time_watched},
                        "trackedSince": today
                    }
                    if channel:
                        new_progress["channel"] = channel
                    if video_id:
                        new_progress["videoId"] = video_id

                    self.video_progress_collection.insert_one(new_progress)
                
                # Return updated progress
                updated_doc = self.video_progress_collection.find_one({
                    "userId": user_sub,
                    "videoUrl": video_url
                })
                
                if updated_doc:
                    updated_doc["_id"] = str(updated_doc["_id"])
                    return jsonify(updated_doc), 200
                else:
                    return jsonify({"message": "Progress saved"}), 200
                    
            except Exception as err:
                logger.error(f"Error updating video progress: {err}")
                return jsonify({"message": "Error updating video progress"}), 500


        @app.route("/f-api/v1/video-progress/<path:video_url>", methods=["GET", "OPTIONS"])
        @token_required
        def get_single_video_progress(video_url):
            """Get progress for a specific video"""
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            payload = g.get("user", {})
            user_sub = payload.get("sub")
            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400

            try:
                doc = self.video_progress_collection.find_one({
                    "userId": user_sub,
                    "videoUrl": video_url
                })
                
                if not doc:
                    return jsonify({
                        "url": video_url,
                        "title": video_url,
                        "totalTimeWatched": 0,
                        "lastWatched": 0,
                        "sessionsCount": 0
                    }), 200
                
                doc["_id"] = str(doc["_id"])
                return jsonify({
                    "url": doc["videoUrl"],
                    "title": doc.get("title", video_url),
                    "totalTimeWatched": doc.get("totalTimeWatched", 0),
                    "lastWatched": doc.get("lastWatched", 0),
                    "sessionsCount": doc.get("sessionsCount", 0)
                }), 200
                
            except Exception as err:
                logger.error(f"Error fetching single video progress: {err}")
                return jsonify({"message": "Error fetching video progress"}), 500


        @app.route("/f-api/v1/video-progress/stats", methods=["GET", "OPTIONS"])
        @token_required
        def get_progress_stats():
            """Get aggregate statistics for user's video watching"""
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            payload = g.get("user", {})
            user_sub = payload.get("sub")
            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400

            try:
                # Aggregate statistics
                pipeline = [
                    {"$match": {"userId": user_sub}},
                    {"$group": {
                        "_id": None,
                        "totalTimeSpent": {"$sum": "$totalTimeWatched"},
                        "totalVideos": {"$sum": 1},
                        "totalSessions": {"$sum": "$sessionsCount"}
                    }}
                ]
                
                result = list(self.video_progress_collection.aggregate(pipeline))
                
                if result:
                    stats = result[0]
                    return jsonify({
                        "totalTimeSpent": stats.get("totalTimeSpent", 0),
                        "totalVideos": stats.get("totalVideos", 0),
                        "totalSessions": stats.get("totalSessions", 0)
                    }), 200
                else:
                    return jsonify({
                        "totalTimeSpent": 0,
                        "totalVideos": 0,
                        "totalSessions": 0
                    }), 200
                    
            except Exception as err:
                logger.error(f"Error fetching progress stats: {err}")
                return jsonify({"message": "Error fetching stats"}), 500


        @app.route("/f-api/v1/video-progress", methods=["DELETE", "OPTIONS"])
        @token_required
        def delete_all_progress():
            """Delete all video progress data for the user (for testing/reset)"""
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            payload = g.get("user", {})
            user_sub = payload.get("sub")
            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400

            try:
                result = self.video_progress_collection.delete_many({"userId": user_sub})
                return jsonify({
                    "message": "Progress data deleted",
                    "deletedCount": result.deleted_count
                }), 200
                
            except Exception as err:
                logger.error(f"Error deleting progress data: {err}")
                return jsonify({"message": "Error deleting progress data"}), 500
