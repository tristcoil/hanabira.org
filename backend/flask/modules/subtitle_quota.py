"""
Subtitle download log: which videos were downloaded, and whether they came
from the cache. There are no download limits.
"""

import logging
import os
from datetime import datetime, timedelta
from typing import Dict, Optional
from flask import Flask
from pymongo import MongoClient, ASCENDING, DESCENDING
from pymongo.errors import PyMongoError


logger = logging.getLogger(__name__)


class SubtitleQuotaManager:
    """Per-user subtitle download log and statistics."""
    
    def __init__(self, mongo_client: MongoClient, db_name: str = "library"):
        """
        Initialize the quota manager.
        
        Args:
            mongo_client: MongoDB client instance
            db_name: Database name (default: "library")
        """
        self.db = mongo_client[db_name]
        self.collection = self.db["subtitle_downloads"]
        self._ensure_indexes()
    
    def _ensure_indexes(self):
        """Create necessary indexes for efficient queries.

        Each index is created on its own, so one conflict (e.g. an index that
        an older build created under another name) cannot skip the others.
        """
        specs = [
            # user + timestamp (quota checking)
            ([("userId", ASCENDING), ("timestamp", DESCENDING)], {}),
            # user + video + timestamp (duplicate detection, history dedup)
            ([("userId", ASCENDING), ("videoId", ASCENDING), ("timestamp", DESCENDING)], {}),
            # TTL: auto-delete records after 90 days
            ("timestamp", {"expireAfterSeconds": 90 * 24 * 60 * 60}),
        ]
        for keys, opts in specs:
            try:
                self.collection.create_index(keys, **opts)
            except PyMongoError as e:
                # IndexOptionsConflict: the same keys exist under another
                # name (history_dedup_idx in older databases) - that serves too.
                if getattr(e, "code", None) != 85:
                    logger.error(f"Failed to create subtitle quota index {keys}: {e}")
        logger.info("Subtitle quota indexes ensured")

    def log_download(
        self,
        user_id: str,
        video_id: str,
        video_url: str,
        cached: bool,
        languages: list,
        user_email: str = None,
        metadata: Optional[Dict] = None,
    ) -> bool:
        """
        Log a subtitle download request.
        
        Args:
            user_id: User identifier
            video_id: YouTube video ID
            video_url: Full YouTube URL
            cached: Whether subtitles were served from cache
            languages: List of languages downloaded (e.g., ['ja', 'en'])
            user_email: User's email address
            metadata: Optional telemetry dict (retry counts, target language, thumbnail, etc.)
            
        Returns:
            True if logged successfully, False otherwise
        """
        try:
            document = {
                "userId": user_id,
                "videoId": video_id,
                "videoUrl": video_url,
                "cached": cached,
                "languages": languages,
                "timestamp": datetime.utcnow()
            }
            if metadata and isinstance(metadata, dict):
                document.update(metadata)
            
            self.collection.insert_one(document)
            
            log_type = "CACHED" if cached else "DOWNLOADED"
            logger.info(
                f"[{log_type}] User {user_id} requested subtitles for video {video_id} "
                f"(languages: {languages})"
            )
            
            
            
            return True
            
        except PyMongoError as e:
            logger.error(f"Failed to log download for user {user_id}, video {video_id}: {e}")
            return False
    

    def get_user_stats(self, user_id: str, days: int = 30) -> Dict:
        """
        Get download statistics for a user.
        
        Args:
            user_id: User identifier
            days: Number of days to look back
            
        Returns:
            Dictionary with user statistics
        """
        try:
            cutoff_date = datetime.utcnow() - timedelta(days=days)
            
            # Total downloads (non-cached)
            total_downloads = self.collection.count_documents({
                "userId": user_id,
                "timestamp": {"$gte": cutoff_date},
                "cached": False
            })
            
            # Total cached hits
            total_cached = self.collection.count_documents({
                "userId": user_id,
                "timestamp": {"$gte": cutoff_date},
                "cached": True
            })
            
            # Today's downloads (non-cached)
            today_start = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
            today_downloads = self.collection.count_documents({
                "userId": user_id,
                "timestamp": {"$gte": today_start},
                "cached": False
            })
            
            # Unique videos
            unique_videos = len(self.collection.distinct("videoId", {
                "userId": user_id,
                "timestamp": {"$gte": cutoff_date}
            }))
            
            return {
                "userId": user_id,
                "period_days": days,
                "total_downloads": total_downloads,
                "total_cached": total_cached,
                "today_downloads": today_downloads,
                "unique_videos": unique_videos,
                "cache_hit_rate": round(total_cached / (total_downloads + total_cached) * 100, 2) if (total_downloads + total_cached) > 0 else 0
            }
            
        except PyMongoError as e:
            logger.error(f"Error getting stats for user {user_id}: {e}")
            return {}


def init_subtitle_quota_manager(app: Flask) -> SubtitleQuotaManager:
    """
    Initialize and return a SubtitleQuotaManager instance.
    
    Args:
        app: Flask application instance
        
    Returns:
        Configured SubtitleQuotaManager
    """
    try:
        mongo_uri = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
        mongo_client = MongoClient(mongo_uri)
        manager = SubtitleQuotaManager(mongo_client, db_name="library")
        logger.info("SubtitleQuotaManager initialized successfully")
        return manager
    except Exception as e:
        logger.error(f"Failed to initialize SubtitleQuotaManager: {e}")
        raise
