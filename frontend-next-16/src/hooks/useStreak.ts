"use client";

import { useEffect, useState } from "react";
import { useUser } from "@/lib/localUser";
import { fetchTokensCached, pickBestToken, makeAuthenticatedRequest } from "@/utils/api";

export interface StreakData {
  currentStreak: number;
  longestStreak: number;
  currentWeeklyStreak?: number;
  longestWeeklyStreak?: number;
  totalLogins?: number;
  vacationDays?: number;
  repairedDays?: number;
  freezeDays?: number;
  /** True when today already counts toward the streak (login/activity/freeze/vacation/repair). */
  todayCredited?: boolean;
  onVacationToday?: boolean;
  freezesRemaining?: number;
  /** ISO timestamp of the most recent streak-freeze use, if any. */
  lastFreezeUsedAt?: string | null;
}

const TTL_MS = 10 * 60 * 1000;
const LS_KEY = "streak";

// Module-level store shared by every mounted consumer (same pattern as useSrsDue).
let cache: StreakData | null = null;
let fetchedAt = 0; // 0 = no result yet (mirror or network)
let hydrated = false;
let inflight: Promise<void> | null = null;
// The backend derives the user from the JWT and ignores the path param, so a
// placeholder is safe before the first hook mount records the real sub.
let knownUserId: string | null = null;
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((l) => l());

function hydrateFromMirror() {
  hydrated = true;
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return;
    const { data, at } = JSON.parse(raw);
    if (data && typeof at === "number") {
      cache = data;
      fetchedAt = at;
    }
  } catch {
    // Corrupt mirror - ignore, the network fetch will rebuild it.
  }
}

async function fetchNow(): Promise<void> {
  try {
    const token = pickBestToken(await fetchTokensCached());
    if (!token) {
      // Anonymous: no data, no error - and drop any stale mirror.
      cache = null;
      localStorage.removeItem(LS_KEY);
    } else {
      const result = await makeAuthenticatedRequest(
        "GET",
        `/f-api/v1/streak-with-vacation/${encodeURIComponent(knownUserId ?? "me")}`,
        token
      );
      if (result) {
        cache = result;
        localStorage.setItem(LS_KEY, JSON.stringify({ data: result, at: Date.now() }));
      }
    }
  } catch {
    // Keep last known data; retry after the TTL.
  }
  fetchedAt = Date.now();
}

/** Single-flight fetch, skipped while the cache (or localStorage mirror) is within TTL. */
function ensureFresh(force = false): Promise<void> | void {
  if (!hydrated) hydrateFromMirror();
  if (inflight) return inflight;
  if (!force && fetchedAt !== 0 && Date.now() - fetchedAt < TTL_MS) {
    notify();
    return;
  }
  inflight = fetchNow().finally(() => {
    inflight = null;
    notify();
  });
  notify(); // reflect the loading state
  return inflight;
}

/** Force a network refetch (e.g. after notify-login or an activity credit). */
export function refreshStreak(): Promise<void> {
  return Promise.resolve(ensureFresh(true));
}

export function useStreak() {
  const { user } = useUser();
  const userId = user?.sub ?? null;
  const [, bump] = useState(0);

  useEffect(() => {
    const listener = () => bump((n) => n + 1);
    listeners.add(listener);
    if (userId) {
      knownUserId = userId;
      ensureFresh();
    }
    return () => {
      listeners.delete(listener);
    };
  }, [userId]);

  return {
    data: userId ? cache : null,
    loading: Boolean(userId) && (inflight !== null || fetchedAt === 0),
    refresh: refreshStreak,
  };
}
