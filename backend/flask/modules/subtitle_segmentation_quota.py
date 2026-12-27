"""
Subtitle AI segmentation usage module.

Tracks per-user AI subtitle segmentation usage with:
- MongoDB-backed usage records
- User-facing usage statistics for dashboard display
"""

import logging
from datetime import datetime, timedelta
from typing import Dict, Optional

from flask import Flask
from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.errors import PyMongoError


logger = logging.getLogger(__name__)


class SubtitleSegmentationQuotaManager:
    """Per-user AI segmentation usage log (the self-hosted build enforces no quota)."""

    def __init__(self, mongo_client: MongoClient, db_name: str = "library"):
        self.db = mongo_client[db_name]
        self.collection = self.db["subtitle_segmentation_usage"]
        self._ensure_indexes()

    def _ensure_indexes(self):
        try:
            self.collection.create_index([("userId", ASCENDING), ("timestamp", DESCENDING)])
            self.collection.create_index([("userId", ASCENDING), ("videoId", ASCENDING), ("timestamp", DESCENDING)])
            self.collection.create_index([("userId", ASCENDING), ("jobId", ASCENDING), ("timestamp", DESCENDING)])
            self.collection.create_index([("status", ASCENDING), ("timestamp", DESCENDING)])
            self.collection.create_index("timestamp", expireAfterSeconds=90 * 24 * 60 * 60)
            logger.info("Subtitle segmentation quota indexes created successfully")
        except PyMongoError as e:
            logger.error(f"Failed to create segmentation quota indexes: {e}")

    def log_event(
        self,
        user_id: str,
        user_email: Optional[str],
        video_id: str,
        video_url: str,
        source_lang: str,
        status: str,
        billable: bool,
        cached: bool,
        job_id: Optional[str] = None,
        error: Optional[str] = None,
    ) -> bool:
        """Persist a segmentation event."""
        now = datetime.utcnow()
        document = {
            "userId": user_id,
            "userEmail": user_email,
            "videoId": video_id,
            "videoUrl": video_url,
            "sourceLang": source_lang,
            "status": status,
            "billable": billable,
            "cached": cached,
            "jobId": job_id,
            "error": error,
            "timestamp": now,
        }

        try:
            self.collection.insert_one(document)
            return True
        except PyMongoError as e:
            logger.error(
                "Failed to log segmentation event for user %s video %s: %s",
                user_id,
                video_id,
                e,
            )
            return False


    def get_user_stats(self, user_id: str, days: int = 30) -> Dict:
        """Return segmentation usage stats for user dashboard."""
        try:
            cutoff_date = datetime.utcnow() - timedelta(days=days)
            today_start = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)

            base_filter = {"userId": user_id, "timestamp": {"$gte": cutoff_date}}

            total_requests = self.collection.count_documents(base_filter)
            total_segmentations = self.collection.count_documents({**base_filter, "billable": True})
            total_cache_hits = self.collection.count_documents({**base_filter, "cached": True})
            today_segmentations = self.collection.count_documents(
                {
                    "userId": user_id,
                    "timestamp": {"$gte": today_start},
                    "billable": True,
                }
            )
            unique_videos = len(self.collection.distinct("videoId", base_filter))

            by_language_pipeline = [
                {"$match": base_filter},
                {"$group": {"_id": "$sourceLang", "count": {"$sum": 1}}},
            ]
            by_status_pipeline = [
                {"$match": base_filter},
                {"$group": {"_id": "$status", "count": {"$sum": 1}}},
            ]

            by_language = {
                str(item.get("_id") or "unknown"): item.get("count", 0)
                for item in self.collection.aggregate(by_language_pipeline)
            }
            by_status = {
                str(item.get("_id") or "unknown"): item.get("count", 0)
                for item in self.collection.aggregate(by_status_pipeline)
            }

            cache_hit_rate = (
                round((total_cache_hits / total_requests) * 100, 2) if total_requests > 0 else 0
            )

            return {
                "userId": user_id,
                "period_days": days,
                "today_segmentations": today_segmentations,
                "total_requests": total_requests,
                "total_segmentations": total_segmentations,
                "total_cache_hits": total_cache_hits,
                "cache_hit_rate": cache_hit_rate,
                "unique_videos": unique_videos,
                "by_language": by_language,
                "by_status": by_status,
            }
        except PyMongoError as e:
            logger.error(f"Error getting segmentation stats for user {user_id}: {e}")
            return {
                "userId": user_id,
                "period_days": days,
                "today_segmentations": 0,
                "total_requests": 0,
                "total_segmentations": 0,
                "total_cache_hits": 0,
                "cache_hit_rate": 0,
                "unique_videos": 0,
                "by_language": {},
                "by_status": {},
            }


def init_subtitle_segmentation_quota_manager(app: Flask) -> SubtitleSegmentationQuotaManager:
    """Initialize and return a SubtitleSegmentationQuotaManager instance."""
    try:
        mongo_client = MongoClient("mongodb://localhost:27017/")
        manager = SubtitleSegmentationQuotaManager(mongo_client, db_name="library")
        logger.info("SubtitleSegmentationQuotaManager initialized successfully")
        return manager
    except Exception as e:
        logger.error(f"Failed to initialize SubtitleSegmentationQuotaManager: {e}")
        raise
