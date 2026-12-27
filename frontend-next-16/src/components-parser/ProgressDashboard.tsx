"use client";

import React, { useCallback } from "react";
import { ChartBarIcon, TrashIcon } from "@heroicons/react/24/outline";
import { makeAuthenticatedRequest } from "@/utils/api";
import { extractYouTubeVideoId } from "@/lib/youtube-utils";

/* ────────────────────────────────────────────────────────────
 * ProgressDashboard
 * ─────────────────
 * Extracted from the inline IIFE in YouTubeComponent (~200 lines).
 * Renders the progress tracking dashboard panel with total stats,
 * current video stats, recent videos list, and reset functionality.
 * ──────────────────────────────────────────────────────────── */

interface ProgressDashboardProps {
  videoUrl: string;
  user: any;
  idToken: string;
  getVideoProgressData: () => { videos: Record<string, any>; totalTimeSpent: number };
  formatTime: (seconds: number) => string;
  videoMetadata: Record<string, any>;
  /** Refs to reset when progress is cleared */
  accumulatedTimeRef: React.MutableRefObject<number>;
  lastBackendSyncTimeRef: React.MutableRefObject<number>;
  lastUpdateTimeRef: React.MutableRefObject<number>;
  /** Callback to close + re-open for forced refresh */
  onForceRefresh: () => void;
}

const ProgressDashboard: React.FC<ProgressDashboardProps> = ({
  videoUrl,
  user,
  idToken,
  getVideoProgressData,
  formatTime,
  videoMetadata,
  accumulatedTimeRef,
  lastBackendSyncTimeRef,
  lastUpdateTimeRef,
  onForceRefresh,
}) => {
  const progressData = getVideoProgressData();
  const currentVideoProgress = progressData.videos[videoUrl];
  const videoList = Object.values(progressData.videos).sort(
    (a: any, b: any) => b.lastWatched - a.lastWatched
  );

  const handleResetProgress = useCallback(async () => {
    if (!confirm("Reset ALL progress (local + backend)? This cannot be undone.")) return;
    try {
      if (user && idToken) {
        try {
          await makeAuthenticatedRequest("DELETE", "/f-api/v1/video-progress", idToken, undefined);
        } catch (err) {
          console.warn("Backend reset failed or unavailable, proceeding with local reset.", err);
        }
      }
      localStorage.removeItem("videoProgressData");
      accumulatedTimeRef.current = 0;
      lastBackendSyncTimeRef.current = Date.now();
      lastUpdateTimeRef.current = Date.now();
      onForceRefresh();
      alert("Progress reset completed.");
    } catch (e) {
      alert("Failed to reset progress. See console for details.");
      console.error(e);
    }
  }, [user, idToken, accumulatedTimeRef, lastBackendSyncTimeRef, lastUpdateTimeRef, onForceRefresh]);

  return (
    <div className="mx-2 sm:mx-4 my-2 bg-white dark:bg-nord1 rounded-lg shadow-sm border border-gray-200 dark:border-nord3 p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-gray-800 dark:text-nord6 flex items-center gap-2">
          <ChartBarIcon className="h-5 w-5 text-blue-600 dark:text-[#88c0d0]" />
          Progress Tracking Dashboard
        </h3>
        <button
          onClick={handleResetProgress}
          className="flex items-center gap-1 px-2 py-1 text-xs bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 hover:bg-red-200 dark:hover:bg-red-900/50 rounded border border-red-300 dark:border-red-700"
          title="Reset all progress data"
        >
          <TrashIcon className="h-4 w-4" />
          Reset
        </button>
      </div>

      <div className="space-y-4">
        {/* Total Stats */}
        <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-[#5e81ac]/20 dark:to-[#5e81ac]/20 rounded-lg p-3 border border-blue-200 dark:border-[#5e81ac]">
          <div className="text-center">
            <div className="text-2xl font-bold text-blue-600 dark:text-[#88c0d0]">
              {formatTime(progressData.totalTimeSpent || 0)}
            </div>
            <div className="text-xs text-gray-600 dark:text-nord4 mt-1">Total Time Spent Learning</div>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-3 text-xs">
            <div className="bg-white dark:bg-nord2 rounded p-2 text-center">
              <div className="font-bold text-gray-800 dark:text-nord6">{videoList.length}</div>
              <div className="text-gray-500 dark:text-nord4">Videos Watched</div>
            </div>
            <div className="bg-white dark:bg-nord2 rounded p-2 text-center">
              <div className="font-bold text-gray-800 dark:text-nord6">
                {videoList.reduce((sum: number, v: any) => sum + (v.sessionsCount || 0), 0) as number}
              </div>
              <div className="text-gray-500 dark:text-nord4">Total Sessions</div>
            </div>
          </div>
        </div>

        {/* Current Video Stats */}
        {currentVideoProgress && (
          <div className="bg-green-50 dark:bg-green-900/20 rounded-lg p-3 border border-green-200 dark:border-green-800">
            <h4 className="text-xs font-bold text-green-800 dark:text-green-400 mb-2">📹 Current Video</h4>
            <div className="text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-gray-600 dark:text-nord4">Time watched:</span>
                <span className="font-semibold text-gray-800 dark:text-nord6">
                  {formatTime(currentVideoProgress.totalTimeWatched)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600 dark:text-nord4">Sessions:</span>
                <span className="font-semibold text-gray-800 dark:text-nord6">
                  {currentVideoProgress.sessionsCount}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Recent Videos */}
        {videoList.length > 0 && (
          <div>
            <h4 className="text-xs font-bold text-gray-700 dark:text-nord6 mb-2">Recent Videos</h4>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {videoList.slice(0, 10).map((video: any, index: number) => {
                const meta = videoMetadata[video.url];
                const extractedVideoId = extractYouTubeVideoId(video.url);
                const thumbnailUrl =
                  meta?.thumbnail ||
                  (extractedVideoId ? `https://i.ytimg.com/vi/${extractedVideoId}/mqdefault.jpg` : null);

                return (
                  <a
                    key={index}
                    href={`/text-parser?type=youtube&url=${encodeURIComponent(video.url)}`}
                    className="block bg-gray-50 dark:bg-nord2 rounded-lg overflow-hidden border border-gray-200 dark:border-nord3 hover:border-indigo-400 dark:hover:border-[#5e81ac] hover:shadow-md transition-all cursor-pointer"
                  >
                    <div className="flex gap-2 p-2">
                      {thumbnailUrl && (
                        <div className="flex-shrink-0">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={thumbnailUrl} alt="Video thumbnail" className="w-24 h-16 object-cover rounded" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-medium text-gray-800 dark:text-nord6 line-clamp-2 mb-1">
                          {meta?.title || video.title}
                        </div>
                        {meta?.author && (
                          <div className="text-xs text-gray-500 dark:text-nord4 truncate mb-1">{meta.author}</div>
                        )}
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-xs text-gray-500 dark:text-nord4">
                            {formatTime(video.totalTimeWatched)} • {video.sessionsCount} session
                            {video.sessionsCount !== 1 ? "s" : ""}
                          </div>
                          <div className="text-xs text-gray-400 dark:text-nord4 whitespace-nowrap">
                            {new Date(video.lastWatched).toLocaleDateString()}
                          </div>
                        </div>
                      </div>
                    </div>
                  </a>
                );
              })}
            </div>
          </div>
        )}

        {videoList.length === 0 && (
          <div className="text-center py-8 text-gray-500 dark:text-nord4 text-sm">
            <ChartBarIcon className="w-7 h-7 mx-auto mb-2 text-gray-300 dark:text-[#4c566a]" aria-hidden="true" />
            <div className="italic">No progress yet.</div>
            <div className="text-xs mt-1">Watch a few minutes and it shows up here.</div>
          </div>
        )}
      </div>
    </div>
  );
};

export default React.memo(ProgressDashboard);
