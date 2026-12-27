"use client";

import { useState, useEffect } from "react";
import { makeAuthenticatedRequest } from "@/utils/api";
import Link from "next/link";
import { 
  VideoCameraIcon, 
  ClockIcon, 
  TrashIcon, 
  ExclamationTriangleIcon,
  CheckIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline';

interface YouTubeDownload {
  videoId: string;
  videoUrl: string;
  title: string;
  channel: string;
  thumbnail: string;
  cached: boolean;
  languages: string[];
  timestamp: string;
  watchUrl: string;
  immersionUrl: string;
}

interface YouTubeStatsProps {
  idToken: string;
}

interface SegmentationStats {
  today_segmentations: number;
  total_requests: number;
  total_segmentations: number;
  total_cache_hits: number;
  cache_hit_rate: number;
  unique_videos: number;
  by_language?: Record<string, number>;
  by_status?: Record<string, number>;
}

interface TranslationStats {
  today_translations: number;
  total_requests: number;
  total_translations: number;
  total_cache_hits: number;
  cache_hit_rate: number;
  unique_videos: number;
  by_language?: Record<string, number>;
  by_status?: Record<string, number>;
}

export default function YouTubeStats({ idToken }: YouTubeStatsProps) {
  const [stats, setStats] = useState<any>(null);
  const [segmentationStats, setSegmentationStats] = useState<SegmentationStats | null>(null);
  const [translationStats, setTranslationStats] = useState<TranslationStats | null>(null);
  const [history, setHistory] = useState<YouTubeDownload[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState(7); // days
  const [clearingHistory, setClearingHistory] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [deletingVideoId, setDeletingVideoId] = useState<string | null>(null);
  const [videoToDelete, setVideoToDelete] = useState<YouTubeDownload | null>(null);

  useEffect(() => {
    if (!idToken) return;

    const fetchData = async () => {
      setLoading(true);
      setError(null);

      try {
        const [statsResult, historyResult, segmentationResult, translationResult] = await Promise.allSettled([
          makeAuthenticatedRequest(
            "GET",
            `/f-api/v1/subtitle-stats/user?days=${selectedPeriod}`,
            idToken
          ),
          makeAuthenticatedRequest(
            "GET",
            `/f-api/v1/subtitle-stats/history?limit=20&days=${selectedPeriod}`,
            idToken
          ),
          makeAuthenticatedRequest(
            "GET",
            `/f-api/v1/subtitle-segmentation-stats/user?days=${selectedPeriod}`,
            idToken
          ),
          makeAuthenticatedRequest(
            "GET",
            `/f-api/v1/subtitle-translation-stats/user?days=${selectedPeriod}`,
            idToken
          ),
        ]);

        if (statsResult.status !== "fulfilled") {
          throw statsResult.reason;
        }
        if (historyResult.status !== "fulfilled") {
          throw historyResult.reason;
        }

        setStats(statsResult.value);
        setHistory(historyResult.value.downloads || []);

        if (segmentationResult.status === "fulfilled") {
          setSegmentationStats(segmentationResult.value as SegmentationStats);
        } else {
          console.warn("Failed to load segmentation stats:", segmentationResult.reason);
          setSegmentationStats(null);
        }

        if (translationResult.status === "fulfilled") {
          setTranslationStats(translationResult.value as TranslationStats);
        } else {
          console.warn("Failed to load translation stats:", translationResult.reason);
          setTranslationStats(null);
        }
      } catch (err: any) {
        console.error("Error fetching YouTube stats:", err);
        setError(err.message || "Failed to load YouTube statistics");
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [idToken, selectedPeriod]);

  const handleClearHistory = async () => {
    if (!idToken) return;
    
    setClearingHistory(true);
    try {
      await makeAuthenticatedRequest(
        "DELETE",
        `/f-api/v1/subtitle-stats/history`,
        idToken
      );
      
      // Refresh data after clearing
      setHistory([]);
      setShowClearConfirm(false);
      
      // Refetch stats
      const statsData = await makeAuthenticatedRequest(
        "GET",
        `/f-api/v1/subtitle-stats/user?days=${selectedPeriod}`,
        idToken
      );
      setStats(statsData);

      try {
        const segStatsData = await makeAuthenticatedRequest(
          "GET",
          `/f-api/v1/subtitle-segmentation-stats/user?days=${selectedPeriod}`,
          idToken
        );
        setSegmentationStats(segStatsData as SegmentationStats);
      } catch (segErr) {
        console.warn("Failed to refresh segmentation stats after clear:", segErr);
      }

      try {
        const translationStatsData = await makeAuthenticatedRequest(
          "GET",
          `/f-api/v1/subtitle-translation-stats/user?days=${selectedPeriod}`,
          idToken
        );
        setTranslationStats(translationStatsData as TranslationStats);
      } catch (translationErr) {
        console.warn("Failed to refresh translation stats after clear:", translationErr);
      }
    } catch (err: any) {
      console.error("Error clearing history:", err);
      setError(err.message || "Failed to clear history");
    } finally {
      setClearingHistory(false);
    }
  };

  const handleDeleteVideo = async (videoId: string) => {
    if (!idToken) return;
    
    setDeletingVideoId(videoId);
    try {
      await makeAuthenticatedRequest(
        "DELETE",
        `/f-api/v1/subtitle-stats/video/${videoId}`,
        idToken
      );
      
      // Remove video from local state
      setHistory(prev => prev.filter(v => v.videoId !== videoId));
      setVideoToDelete(null);
      
      // Refetch stats to update counts
      const statsData = await makeAuthenticatedRequest(
        "GET",
        `/f-api/v1/subtitle-stats/user?days=${selectedPeriod}`,
        idToken
      );
      setStats(statsData);

      try {
        const segStatsData = await makeAuthenticatedRequest(
          "GET",
          `/f-api/v1/subtitle-segmentation-stats/user?days=${selectedPeriod}`,
          idToken
        );
        setSegmentationStats(segStatsData as SegmentationStats);
      } catch (segErr) {
        console.warn("Failed to refresh segmentation stats after video delete:", segErr);
      }

      try {
        const translationStatsData = await makeAuthenticatedRequest(
          "GET",
          `/f-api/v1/subtitle-translation-stats/user?days=${selectedPeriod}`,
          idToken
        );
        setTranslationStats(translationStatsData as TranslationStats);
      } catch (translationErr) {
        console.warn("Failed to refresh translation stats after video delete:", translationErr);
      }
    } catch (err: any) {
      console.error("Error deleting video:", err);
      setError(err.message || "Failed to delete video");
    } finally {
      setDeletingVideoId(null);
    }
  };

  if (loading) {
    return (
      <div className="bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a] p-6">
        <div className="h-96 flex items-center justify-center">
          <div className="animate-spin h-8 w-8 border-4 border-blue-600 dark:border-[#88c0d0] border-t-transparent rounded-full"></div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a] p-6">
        <div className="text-center text-red-600 dark:text-[#bf616a]">
          <p className="text-sm">{error}</p>
        </div>
      </div>
    );
  }


  return (
    <div className="space-y-6">
      {/* Stats Overview */}
      <div className="bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a] p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-[#eceff4] flex items-center">
            <VideoCameraIcon className="w-5 h-5 mr-2 text-red-600 dark:text-[#bf616a]" />
            YouTube Immersion
          </h2>
          
          {/* Period Selector */}
          <div className="flex space-x-2">
            {[7, 30].map((days) => (
              <button
                key={days}
                onClick={() => setSelectedPeriod(days)}
                className={`px-3 py-1 text-xs rounded-md transition-colors ${
                  selectedPeriod === days
                    ? 'bg-blue-600 dark:bg-[#5e81ac] text-white'
                    : 'bg-gray-100 dark:bg-[#2e3440] text-gray-600 dark:text-[#d8dee9] hover:bg-gray-200 dark:hover:bg-[#434c5e]'
                }`}
              >
                {days}d
              </button>
            ))}
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
          <div className="bg-gray-50 dark:bg-[#2e3440] rounded-lg p-4">
            <p className="text-xs text-gray-500 dark:text-[#81a1c1] mb-1">Total Requests</p>
            <p className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">
              {(stats?.total_downloads || 0) + (stats?.total_cached || 0)}
            </p>
          </div>
          
          <div className="bg-gray-50 dark:bg-[#2e3440] rounded-lg p-4">
            <p className="text-xs text-gray-500 dark:text-[#81a1c1] mb-1">Downloaded</p>
            <p className="text-2xl font-bold text-orange-600 dark:text-[#d08770]">
              {stats?.total_downloads || 0}
            </p>
          </div>
          
          <div className="bg-gray-50 dark:bg-[#2e3440] rounded-lg p-4">
            <p className="text-xs text-gray-500 dark:text-[#81a1c1] mb-1">From Cache</p>
            <p className="text-2xl font-bold text-green-600 dark:text-[#a3be8c]">
              {stats?.total_cached || 0}
            </p>
          </div>
          
          <div className="bg-gray-50 dark:bg-[#2e3440] rounded-lg p-4">
            <p className="text-xs text-gray-500 dark:text-[#81a1c1] mb-1">Unique Videos</p>
            <p className="text-2xl font-bold text-purple-600 dark:text-[#b48ead]">
              {stats?.unique_videos || 0}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between text-sm">
          <span className="text-gray-600 dark:text-[#81a1c1]">New videos today:</span>
          <span className="font-semibold text-gray-900 dark:text-[#eceff4]">{stats?.today_downloads || 0}</span>
        </div>

        {/* Cache Hit Rate */}
        {stats?.cache_hit_rate !== undefined && (
          <div className="mt-4 flex items-center justify-between text-sm">
            <span className="text-gray-600 dark:text-[#81a1c1]">Cache Hit Rate:</span>
            <span className="font-semibold text-green-600 dark:text-[#a3be8c]">
              {stats.cache_hit_rate}%
            </span>
          </div>
        )}

        {/* AI Segmentation Usage */}
        {segmentationStats && (
          <div className="mt-5 pt-4 border-t border-gray-200 dark:border-[#4c566a]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-[#eceff4] flex items-center">
                <SparklesIcon className="w-4 h-4 mr-1.5 text-sky-600 dark:text-[#88c0d0]" />
                AI Segmentation Usage
              </h3>
              <span className="text-xs text-gray-500 dark:text-[#81a1c1]">{selectedPeriod} day window</span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
              <div className="bg-sky-50 dark:bg-[#88c0d0]/10 rounded-lg p-3 border border-sky-200 dark:border-[#88c0d0]/20">
                <p className="text-[11px] text-sky-700 dark:text-[#88c0d0] mb-1">New Jobs</p>
                <p className="text-xl font-bold text-sky-800 dark:text-[#eceff4]">{segmentationStats.total_segmentations || 0}</p>
              </div>
              <div className="bg-sky-50 dark:bg-[#88c0d0]/10 rounded-lg p-3 border border-sky-200 dark:border-[#88c0d0]/20">
                <p className="text-[11px] text-sky-700 dark:text-[#88c0d0] mb-1">Cache Hits</p>
                <p className="text-xl font-bold text-green-700 dark:text-[#a3be8c]">{segmentationStats.total_cache_hits || 0}</p>
              </div>
              <div className="bg-sky-50 dark:bg-[#88c0d0]/10 rounded-lg p-3 border border-sky-200 dark:border-[#88c0d0]/20">
                <p className="text-[11px] text-sky-700 dark:text-[#88c0d0] mb-1">Total Requests</p>
                <p className="text-xl font-bold text-gray-900 dark:text-[#eceff4]">{segmentationStats.total_requests || 0}</p>
              </div>
              <div className="bg-sky-50 dark:bg-[#88c0d0]/10 rounded-lg p-3 border border-sky-200 dark:border-[#88c0d0]/20">
                <p className="text-[11px] text-sky-700 dark:text-[#88c0d0] mb-1">Unique Videos</p>
                <p className="text-xl font-bold text-purple-700 dark:text-[#b48ead]">{segmentationStats.unique_videos || 0}</p>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-sky-700 dark:text-[#81a1c1]">
              <span>Segmentations today: {segmentationStats.today_segmentations || 0}</span>
              <span>Cache hit rate: {segmentationStats.cache_hit_rate || 0}%</span>
            </div>
          </div>
        )}

        {/* AI Translation Usage */}
        {translationStats && (
          <div className="mt-5 pt-4 border-t border-gray-200 dark:border-[#4c566a]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-[#eceff4] flex items-center">
                <SparklesIcon className="w-4 h-4 mr-1.5 text-indigo-600 dark:text-[#5e81ac]" />
                AI Translation Usage
              </h3>
              <span className="text-xs text-gray-500 dark:text-[#81a1c1]">{selectedPeriod} day window</span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
              <div className="bg-indigo-50 dark:bg-[#5e81ac]/10 rounded-lg p-3 border border-indigo-200 dark:border-[#5e81ac]/20">
                <p className="text-[11px] text-indigo-700 dark:text-[#88c0d0] mb-1">New Jobs</p>
                <p className="text-xl font-bold text-indigo-800 dark:text-[#eceff4]">{translationStats.total_translations || 0}</p>
              </div>
              <div className="bg-indigo-50 dark:bg-[#5e81ac]/10 rounded-lg p-3 border border-indigo-200 dark:border-[#5e81ac]/20">
                <p className="text-[11px] text-indigo-700 dark:text-[#88c0d0] mb-1">Cache Hits</p>
                <p className="text-xl font-bold text-green-700 dark:text-[#a3be8c]">{translationStats.total_cache_hits || 0}</p>
              </div>
              <div className="bg-indigo-50 dark:bg-[#5e81ac]/10 rounded-lg p-3 border border-indigo-200 dark:border-[#5e81ac]/20">
                <p className="text-[11px] text-indigo-700 dark:text-[#88c0d0] mb-1">Total Requests</p>
                <p className="text-xl font-bold text-gray-900 dark:text-[#eceff4]">{translationStats.total_requests || 0}</p>
              </div>
              <div className="bg-indigo-50 dark:bg-[#5e81ac]/10 rounded-lg p-3 border border-indigo-200 dark:border-[#5e81ac]/20">
                <p className="text-[11px] text-indigo-700 dark:text-[#88c0d0] mb-1">Unique Videos</p>
                <p className="text-xl font-bold text-purple-700 dark:text-[#b48ead]">{translationStats.unique_videos || 0}</p>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-indigo-700 dark:text-[#81a1c1]">
              <span>Translations today: {translationStats.today_translations || 0}</span>
              <span>Cache hit rate: {translationStats.cache_hit_rate || 0}%</span>
            </div>
          </div>
        )}
      </div>

      {/* Video History */}
      <div className="bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a] p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-[#eceff4] flex items-center">
            <ClockIcon className="w-5 h-5 mr-2 text-gray-600 dark:text-[#81a1c1]" />
            Recent Videos
          </h3>
          
          {history.length > 0 && (
            <button
              onClick={() => setShowClearConfirm(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-red-600 dark:text-[#bf616a] hover:bg-red-50 dark:hover:bg-[#bf616a]/10 transition-colors border border-red-200 dark:border-[#bf616a]/30"
            >
              <TrashIcon className="w-4 h-4" />
              Clear History
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="text-center py-12 text-gray-500 dark:text-[#81a1c1]">
            <VideoCameraIcon className="w-16 h-16 mx-auto mb-4 opacity-50" />
            <p>No videos watched yet</p>
            <Link href="/text-parser" className="text-blue-600 dark:text-[#88c0d0] text-sm mt-2 inline-block hover:underline">
              Start watching →
            </Link>
          </div>
        ) : (
          <div className="max-h-[600px] overflow-y-auto pr-2">
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3">
              {history.map((download, idx) => (
                <div
                  key={`${download.videoId}-${idx}`}
                  className="flex flex-col p-2 sm:p-3 rounded-lg transition-colors border border-gray-200 dark:border-[#4c566a] hover:border-gray-300 dark:hover:border-[#81a1c1] bg-white dark:bg-[#3b4252] relative group"
                >
                  {/* Delete Button - Top Right */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setVideoToDelete(download);
                    }}
                    disabled={deletingVideoId === download.videoId}
                    className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 z-10 p-1 sm:p-1.5 rounded-md bg-red-500/90 hover:bg-red-600 text-white opacity-0 group-hover:opacity-100 transition-opacity disabled:opacity-50"
                    title="Delete from history"
                  >
                    {deletingVideoId === download.videoId ? (
                      <div className="animate-spin h-3 w-3 sm:h-4 sm:w-4 border-2 border-white border-t-transparent rounded-full" />
                    ) : (
                      <TrashIcon className="w-3 h-3 sm:w-4 sm:h-4" />
                    )}
                  </button>

                  {/* Thumbnail - Clickable */}
                  <Link 
                    href={download.immersionUrl} 
                    className="block"
                    onClick={() => {
                      const today = new Date().toISOString().split('T')[0];
                      const key = `videosWatched_${today}`;
                      const current = parseInt(localStorage.getItem(key) || '0', 10);
                      localStorage.setItem(key, (current + 1).toString());
                    }}
                  >
                    <div className="relative w-full mb-2 cursor-pointer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={download.thumbnail}
                        alt={download.title}
                        loading="lazy"
                        className="w-full h-20 sm:h-28 object-cover rounded hover:opacity-90 transition-opacity"
                      />
                      {/* Cache Badge */}
                      <div className={`absolute top-1 right-1 sm:top-2 sm:right-2 px-1.5 py-0.5 rounded text-[10px] sm:text-xs font-medium ${
                        download.cached 
                          ? 'bg-green-500/90 text-white' 
                          : 'bg-orange-500/90 text-white'
                      }`}>
                        {download.cached ? '✓' : '↓'}
                      </div>
                    </div>
                  </Link>

                  {/* Video Info - Clickable */}
                  <Link 
                    href={download.immersionUrl} 
                    className="flex-1 hover:opacity-80 transition-opacity"
                    onClick={() => {
                      const today = new Date().toISOString().split('T')[0];
                      const key = `videosWatched_${today}`;
                      const current = parseInt(localStorage.getItem(key) || '0', 10);
                      localStorage.setItem(key, (current + 1).toString());
                    }}
                  >
                    <h4 className="text-xs sm:text-sm font-medium text-gray-900 dark:text-[#eceff4] line-clamp-2 mb-1">
                      {download.title}
                    </h4>
                    <p className="text-[10px] sm:text-xs text-gray-500 dark:text-[#81a1c1] mb-1 sm:mb-2 line-clamp-1">
                      {download.channel}
                    </p>
                    <div className="flex items-center justify-between text-[10px] sm:text-xs text-gray-500 dark:text-[#81a1c1]">
                      <span className="flex items-center">
                        <ClockIcon className="w-2.5 h-2.5 sm:w-3 sm:h-3 mr-0.5 sm:mr-1" />
                        <span className="hidden sm:inline">{new Date(download.timestamp).toLocaleDateString()}</span>
                        <span className="sm:hidden">{new Date(download.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                      </span>
                      <span className="flex items-center">
                        <CheckIcon className="w-2.5 h-2.5 sm:w-3 sm:h-3 mr-0.5 sm:mr-1" />
                        {download.languages.join(', ').toUpperCase()}
                      </span>
                    </div>
                  </Link>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Clear History Confirmation Modal */}
      {showClearConfirm && (
        <div className="fixed inset-0 z-50 overflow-y-auto" aria-labelledby="modal-title" role="dialog" aria-modal="true">
          <div className="flex items-center justify-center min-h-screen pt-4 px-4 pb-20 text-center sm:block sm:p-0">
            {/* Background overlay */}
            <div 
              className="fixed inset-0 bg-gray-500 dark:bg-black bg-opacity-75 dark:bg-opacity-80 transition-opacity" 
              aria-hidden="true"
              onClick={() => !clearingHistory && setShowClearConfirm(false)}
            />

            {/* Modal panel */}
            <div className="inline-block align-bottom bg-white dark:bg-[#3b4252] rounded-lg text-left overflow-hidden shadow-xl transform transition-all sm:my-8 sm:align-middle sm:max-w-lg sm:w-full">
              <div className="bg-white dark:bg-[#3b4252] px-4 pt-5 pb-4 sm:p-6 sm:pb-4">
                <div className="sm:flex sm:items-start">
                  <div className="mx-auto flex-shrink-0 flex items-center justify-center h-12 w-12 rounded-full bg-red-100 dark:bg-[#bf616a]/20 sm:mx-0 sm:h-10 sm:w-10">
                    <ExclamationTriangleIcon className="h-6 w-6 text-red-600 dark:text-[#bf616a]" />
                  </div>
                  <div className="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left">
                    <h3 className="text-lg leading-6 font-medium text-gray-900 dark:text-[#eceff4]" id="modal-title">
                      Clear Video History?
                    </h3>
                    <div className="mt-2">
                      <p className="text-sm text-gray-500 dark:text-[#81a1c1]">
                        This will permanently delete all your YouTube video watch history. This action cannot be undone.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              <div className="bg-gray-50 dark:bg-[#2e3440] px-4 py-3 sm:px-6 sm:flex sm:flex-row-reverse gap-2">
                <button
                  type="button"
                  disabled={clearingHistory}
                  onClick={handleClearHistory}
                  className="w-full inline-flex justify-center items-center gap-2 rounded-md border border-transparent shadow-sm px-4 py-2 bg-red-600 dark:bg-[#bf616a] text-base font-medium text-white hover:bg-red-700 dark:hover:bg-[#bf616a]/80 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 dark:focus:ring-[#bf616a] sm:w-auto sm:text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {clearingHistory ? (
                    <>
                      <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full" />
                      Clearing...
                    </>
                  ) : (
                    'Clear History'
                  )}
                </button>
                <button
                  type="button"
                  disabled={clearingHistory}
                  onClick={() => setShowClearConfirm(false)}
                  className="mt-3 w-full inline-flex justify-center rounded-md border border-gray-300 dark:border-[#4c566a] shadow-sm px-4 py-2 bg-white dark:bg-[#434c5e] text-base font-medium text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 dark:focus:ring-[#88c0d0] sm:mt-0 sm:w-auto sm:text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Video Confirmation Modal */}
      {videoToDelete && (
        <div className="fixed inset-0 z-50 overflow-y-auto" aria-labelledby="modal-title" role="dialog" aria-modal="true">
          <div className="flex items-center justify-center min-h-screen pt-4 px-4 pb-20 text-center sm:block sm:p-0">
            {/* Background overlay */}
            <div 
              className="fixed inset-0 bg-gray-500 dark:bg-black bg-opacity-75 dark:bg-opacity-80 transition-opacity" 
              aria-hidden="true"
              onClick={() => !deletingVideoId && setVideoToDelete(null)}
            />

            {/* Modal panel */}
            <div className="inline-block align-bottom bg-white dark:bg-[#3b4252] rounded-lg text-left overflow-hidden shadow-xl transform transition-all sm:my-8 sm:align-middle sm:max-w-lg sm:w-full">
              <div className="bg-white dark:bg-[#3b4252] px-4 pt-5 pb-4 sm:p-6 sm:pb-4">
                <div className="sm:flex sm:items-start">
                  <div className="mx-auto flex-shrink-0 flex items-center justify-center h-12 w-12 rounded-full bg-red-100 dark:bg-[#bf616a]/20 sm:mx-0 sm:h-10 sm:w-10">
                    <TrashIcon className="h-6 w-6 text-red-600 dark:text-[#bf616a]" />
                  </div>
                  <div className="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left flex-1">
                    <h3 className="text-lg leading-6 font-medium text-gray-900 dark:text-[#eceff4]" id="modal-title">
                      Delete Video from History?
                    </h3>
                    <div className="mt-2">
                      <p className="text-sm text-gray-900 dark:text-[#eceff4] font-medium mb-1">
                        {videoToDelete.title}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-[#81a1c1] mb-2">
                        {videoToDelete.channel}
                      </p>
                      <p className="text-sm text-gray-500 dark:text-[#81a1c1]">
                        This will remove this video from your watch history. This action cannot be undone.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              <div className="bg-gray-50 dark:bg-[#2e3440] px-4 py-3 sm:px-6 sm:flex sm:flex-row-reverse gap-2">
                <button
                  type="button"
                  disabled={deletingVideoId === videoToDelete.videoId}
                  onClick={() => handleDeleteVideo(videoToDelete.videoId)}
                  className="w-full inline-flex justify-center items-center gap-2 rounded-md border border-transparent shadow-sm px-4 py-2 bg-red-600 dark:bg-[#bf616a] text-base font-medium text-white hover:bg-red-700 dark:hover:bg-[#bf616a]/80 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 dark:focus:ring-[#bf616a] sm:w-auto sm:text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {deletingVideoId === videoToDelete.videoId ? (
                    <>
                      <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full" />
                      Deleting...
                    </>
                  ) : (
                    'Delete Video'
                  )}
                </button>
                <button
                  type="button"
                  disabled={deletingVideoId === videoToDelete.videoId}
                  onClick={() => setVideoToDelete(null)}
                  className="mt-3 w-full inline-flex justify-center rounded-md border border-gray-300 dark:border-[#4c566a] shadow-sm px-4 py-2 bg-white dark:bg-[#434c5e] text-base font-medium text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 dark:focus:ring-[#88c0d0] sm:mt-0 sm:w-auto sm:text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
