"use client";

/**
 * What the learner has watched, by YouTube id (Knowledge Everywhere P8):
 * minutes and sessions from the account's history (GET /f-api/v1/video-progress,
 * through the shared request cache), merged with this device's resume entry
 * for the exact position. Video libraries show a quiet "watched" state from
 * it. Guests get an empty map and no request.
 */
import { useEffect, useMemo, useState } from "react";
import { useUser } from "@/lib/localUser";
import { fetchTokensCached, pickBestToken } from "@/utils/api";
import { extractYouTubeVideoId } from "@/lib/youtube-utils";
import { useCached } from "@/features/dashboard/shared/cachedRequest";
import type { DashboardSession } from "@/features/dashboard/shared/session";
import { useOptionalDashboardSession } from "@/features/dashboard/shared/session";
import { tokenSubject } from "./tokenSubject";
import { readWatchEntry } from "./watchEntry";

export interface WatchedVideoState {
  /** Rounded minutes watched across every session. */
  minutes: number;
  sessions: number;
  /** Epoch ms of the last watch. */
  lastWatched: number;
  /** Seconds, from this device's resume entry. */
  pos?: number;
  /** Seconds, from this device's resume entry. */
  dur?: number;
}

type History = Map<string, WatchedVideoState>;

/** GET /f-api/v1/video-progress -> watched state by YouTube id; null when the body is not that shape. */
export function parseWatchedVideos(raw: unknown): History | null {
  const videos = (raw as { videos?: unknown } | null)?.videos;
  if (!videos || typeof videos !== "object" || Array.isArray(videos)) return null;
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : 0;
  const out: History = new Map();
  for (const [key, value] of Object.entries(videos as Record<string, unknown>)) {
    if (!value || typeof value !== "object") continue;
    const v = value as Record<string, unknown>;
    const url = typeof v.url === "string" && v.url ? v.url : key;
    const id = extractYouTubeVideoId(url);
    if (!id) continue;
    const prev = out.get(id);
    const seconds = num(v.totalTimeWatched) + (prev ? prev.minutes * 60 : 0);
    out.set(id, {
      minutes: Math.round(seconds / 60),
      sessions: num(v.sessionsCount) + (prev?.sessions ?? 0),
      lastWatched: Math.max(num(v.lastWatched), prev?.lastWatched ?? 0),
    });
  }
  return out;
}

/** The session for useCached outside the dashboard shell: the signed-in account's token. */
function useStandaloneSession(enabled: boolean): DashboardSession | null {
  const [session, setSession] = useState<DashboardSession | null>(null);
  useEffect(() => {
    if (!enabled) {
      setSession(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const idToken = pickBestToken(await fetchTokensCached());
        const sub = tokenSubject(idToken);
        if (!cancelled && idToken && sub) setSession({ sub, idToken });
      } catch {
        /* signed out or token service down - no history */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled]);
  return session;
}

export function useWatchedVideos(): Map<string, WatchedVideoState> {
  useUser();
  const shell = useOptionalDashboardSession();
  const standalone = useStandaloneSession(!shell);
  const session = shell ?? standalone;
  const { data } = useCached<History>(session ? "/f-api/v1/video-progress" : null, {
    parse: parseWatchedVideos,
    session,
  });

  return useMemo(() => {
    const out: History = new Map(data ?? []);
    if (!session) return out;
    const entry = readWatchEntry(session.sub);
    const id = entry ? extractYouTubeVideoId(entry.url) : null;
    if (entry && id) {
      const prev = out.get(id);
      out.set(id, {
        minutes: prev?.minutes ?? 0,
        sessions: prev?.sessions ?? 0,
        lastWatched: Math.max(prev?.lastWatched ?? 0, entry.updatedAt),
        pos: entry.position,
        dur: entry.duration || undefined,
      });
    }
    return out;
  }, [data, session]);
}
