"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { makeAuthenticatedRequest } from "@/utils/api";

/* ────────────────────────────────────────────────────────────
 * useVideoProgress
 * –––––––––––––––––
 * Encapsulates all video-progress-tracking logic that was
 * previously inline in YouTubeComponent (~220 lines).
 *
 * Responsibilities:
 *  • Per-second localStorage updates while video plays
 *  • 60-second batched backend sync (POST /f-api/v1/video-progress)
 *  • Flush-on-pause + flush-on-unmount
 *  • Merge-on-login (GET /f-api/v1/video-progress)
 *  • formatTime utility
 * ──────────────────────────────────────────────────────────── */

interface UseVideoProgressParams {
  videoUrl: string;
  isPlaying: boolean;
  user: any; // user object | undefined
  idToken: string;
  videoMetadata: Record<string, any>;
}

export function useVideoProgress({
  videoUrl,
  isPlaying,
  user,
  idToken,
  videoMetadata,
}: UseVideoProgressParams) {
  /* ── state ─────────────────────────────────────────────── */
  const [sessionStartTime, setSessionStartTime] = useState<number>(Date.now());
  const [accumulatedTimeForBackend, setAccumulatedTimeForBackend] = useState<number>(0);

  /* ── refs (avoid stale closures / extra renders) ─────── */
  const lastUpdateTimeRef   = useRef<number>(Date.now());
  const accumulatedTimeRef  = useRef<number>(0);
  const lastBackendSyncTimeRef = useRef<number>(Date.now());
  /** Guard: only track after explicit video start */
  const hasStartedRef = useRef<boolean>(false);
  // Keep auth info in refs so callbacks stay stable
  const userRef  = useRef(user);
  const tokenRef = useRef(idToken);
  // The player reports the real title/channel once it is ready; without them
  // every synced row was titled "watch?v=<id>" and the admin view could not
  // say which videos people actually watch.
  const metadataRef = useRef(videoMetadata);

  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => { tokenRef.current = idToken; }, [idToken]);
  useEffect(() => { metadataRef.current = videoMetadata; }, [videoMetadata]);

  /* ── getVideoProgressData (localStorage) ───────────────── */
  const getVideoProgressData = useCallback(() => {
    try {
      const data = localStorage.getItem("videoProgressData");
      return data ? JSON.parse(data) : { videos: {}, totalTimeSpent: 0 };
    } catch {
      return { videos: {}, totalTimeSpent: 0 };
    }
  }, []);

  /* ── syncProgressFromBackend ───────────────────────────── */
  const syncProgressFromBackend = useCallback(async () => {
    if (!user || !idToken) return;

    try {
      const response = await makeAuthenticatedRequest(
        "GET",
        "/f-api/v1/video-progress",
        idToken
      );

      if (response && typeof response === "object") {
        const backendData = response as { videos: Record<string, any>; totalTimeSpent: number };
        const localData = getVideoProgressData();

        // MERGE: backend is source-of-truth when an entry exists.
        const mergedVideos: Record<string, any> = {};
        Object.keys(backendData.videos || {}).forEach((url) => {
          mergedVideos[url] = backendData.videos[url];
        });
        Object.keys(localData.videos || {}).forEach((url) => {
          if (!mergedVideos[url]) {
            mergedVideos[url] = localData.videos[url];
          }
        });

        const mergedTotalTime = Object.values(mergedVideos).reduce(
          (sum: number, v: any) => sum + (v.totalTimeWatched || 0),
          0
        );

        const mergedData = {
          videos: mergedVideos,
          totalTimeSpent: backendData.totalTimeSpent ?? mergedTotalTime,
        };

        localStorage.setItem("videoProgressData", JSON.stringify(mergedData));
      }
    } catch (error) {
      console.error("Error syncing progress from backend:", error);
    }
  }, [user, idToken, getVideoProgressData]);

  /* ── updateVideoProgress ───────────────────────────────── */
  const updateVideoProgress = useCallback(
    async (
      url: string,
      timeWatched: number,
      syncToBackend = false,
      skipLocalStorage = false
    ) => {
      try {
        const progressData = getVideoProgressData();
        const meta = metadataRef.current?.[url];
        const realTitle = meta?.title && meta.title !== "Unknown Title" ? meta.title : undefined;
        const channel = meta?.author && meta.author !== "Unknown Channel" ? meta.author : undefined;

        if (!progressData.videos[url]) {
          progressData.videos[url] = {
            url,
            title: realTitle || url.split("/").pop() || url,
            totalTimeWatched: 0,
            lastWatched: Date.now(),
            sessionsCount: 0,
          };
        } else if (realTitle) {
          progressData.videos[url].title = realTitle;
        }

        if (!skipLocalStorage) {
          progressData.videos[url].totalTimeWatched += timeWatched;
          progressData.videos[url].lastWatched = Date.now();
          progressData.totalTimeSpent = (progressData.totalTimeSpent || 0) + timeWatched;
          localStorage.setItem("videoProgressData", JSON.stringify(progressData));
        }

        if (syncToBackend && !skipLocalStorage) {
          progressData.videos[url].sessionsCount += 1;
          localStorage.setItem("videoProgressData", JSON.stringify(progressData));
        }

        // Backend sync (use refs for stable callback)
        if (syncToBackend && userRef.current && tokenRef.current) {
          try {
            const cappedTime = Math.min(timeWatched, 600);
            await makeAuthenticatedRequest("POST", "/f-api/v1/video-progress", tokenRef.current, {
              videoUrl: url,
              timeWatched: cappedTime,
              title: progressData.videos[url].title,
              ...(channel ? { channel } : {}),
            });
            if (timeWatched > cappedTime) {
              console.warn(
                `Capped sync from ${timeWatched.toFixed(1)}s to ${cappedTime}s.`
              );
            }
          } catch (backendError) {
            console.error("Failed to sync progress with backend:", backendError);
          }
        }
      } catch (error) {
        console.error("Error updating progress:", error);
      }
    },
    [getVideoProgressData]
  );

  /* ── formatTime ────────────────────────────────────────── */
  const formatTime = useCallback((seconds: number): string => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    if (h > 0) return `${h}h ${m}m ${s}s`;
    if (m > 0) return `${m}m ${s}s`;
    return `${s}s`;
  }, []);

  /* ── flushBackendSync ──────────────────────────────────── */
  const flushBackendSync = useCallback(async () => {
    const acc = accumulatedTimeRef.current;
    if (!videoUrl || !user || !idToken) return;
    if (acc < 1) return;
    try {
      await updateVideoProgress(videoUrl, acc, true, true);
      accumulatedTimeRef.current = 0;
      lastBackendSyncTimeRef.current = Date.now();
    } catch {
      // logged inside updateVideoProgress
    }
  }, [updateVideoProgress, videoUrl, user, idToken]);

  /* ── effects ───────────────────────────────────────────── */

  // Reset tick baseline on play to avoid counting paused time
  useEffect(() => {
    if (isPlaying) {
      lastUpdateTimeRef.current = Date.now();
    }
  }, [isPlaying]);

  // Per-second localStorage update
  useEffect(() => {
    if (!isPlaying || !videoUrl) return;

    const interval = setInterval(() => {
      if (!hasStartedRef.current) return;
      const now = Date.now();
      const elapsed = (now - lastUpdateTimeRef.current) / 1000;

      if (elapsed >= 0.8 && elapsed <= 1.5) {
        updateVideoProgress(videoUrl, elapsed, false);
        accumulatedTimeRef.current += elapsed;
      } else if (elapsed > 1.5) {
        console.warn(`Skipping time update: elapsed ${elapsed.toFixed(2)}s (tab inactive?)`);
      }
      lastUpdateTimeRef.current = now;
    }, 1000);

    return () => clearInterval(interval);
  }, [isPlaying, videoUrl, updateVideoProgress]);

  // Flush on pause
  useEffect(() => {
    if (!isPlaying) flushBackendSync();
  }, [isPlaying, flushBackendSync]);

  // 60-second backend sync interval
  useEffect(() => {
    if (!videoUrl || !isPlaying) return;
    const interval = setInterval(() => {
      if (!hasStartedRef.current) return;
      const elapsed = (Date.now() - lastBackendSyncTimeRef.current) / 1000;
      if ((elapsed >= 60 && accumulatedTimeRef.current >= 1) || accumulatedTimeRef.current >= 300) {
        flushBackendSync();
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [videoUrl, isPlaying, flushBackendSync]);

  // Reset session timer when video changes
  useEffect(() => {
    setSessionStartTime(Date.now());
    setAccumulatedTimeForBackend(0);
    lastUpdateTimeRef.current = Date.now();
    lastBackendSyncTimeRef.current = Date.now();
    accumulatedTimeRef.current = 0;
  }, [videoUrl]);

  // Unmount / video-change cleanup flush
  useEffect(() => {
    return () => {
      const acc = accumulatedTimeRef.current;
      if (acc > 0 && videoUrl && userRef.current && tokenRef.current) {
        (async () => {
          try {
            await updateVideoProgress(videoUrl, acc, true, true);
            accumulatedTimeRef.current = 0;
          } catch {
            // best-effort
          }
        })();
      }
    };
  }, [videoUrl, updateVideoProgress]);

  // Sync from backend when user logs in
  useEffect(() => {
    if (user && idToken) syncProgressFromBackend();
  }, [user, idToken, syncProgressFromBackend]);

  /* ── public API ────────────────────────────────────────── */
  return {
    formatTime,
    getVideoProgressData,
    updateVideoProgress,
    syncProgressFromBackend,
    /** Refs exposed so the component can set hasStartedRef / read accumulatedTimeRef */
    hasStartedRef,
    accumulatedTimeRef,
    lastBackendSyncTimeRef,
    lastUpdateTimeRef,
    sessionStartTime,
  };
}
