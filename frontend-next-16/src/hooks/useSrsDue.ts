"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useUser } from "@/lib/localUser";
import { fetchTokensCached, pickBestToken, makeAuthenticatedRequest } from "@/utils/api";
import { readOwned, writeOwned } from "@/lib/userScopedStorage";
import { tokenSubject } from "@/features/today/tokenSubject";

export interface SrsDeckInfo {
  total: number;
  due: number;
  /** Never-studied cards - to learn, not review debt. */
  new?: number;
  unknown: number;
  hard: number;
  medium: number;
  easy: number;
}

/** Per (collection, p_tag, s_tag) stats - section headers and deck tiles. */
export interface SrsTagStat {
  collection: string;
  p_tag: string;
  s_tag: string;
  total: number;
  due: number;
  /** Never-studied cards - to learn, not review debt. */
  new?: number;
  unknown: number;
  hard: number;
  medium: number;
  easy: number;
}

export interface SrsDueData {
  total: number;
  due: number;
  /** Never-studied cards across all decks - to learn, not review debt. */
  newCards?: number;
  byDeck: Record<string, SrsDeckInfo>;
  byDifficulty: { unknown: number; hard: number; medium: number; easy: number };
  forecast?: { next24h: number; next7d: number };
  /** Scheduled reviews per day for the next 7 days (index 0 = next 24h). */
  forecastDaily?: number[];
  tags?: SrsTagStat[];
  leeches?: number;
}

/**
 * The one review number every surface shows (top bar, phone nav, SRS page
 * hero, the daily push): flashcard reviews due.
 */
export function reviewDebt(data: SrsDueData | null | undefined): { cards: number; total: number } {
  const cards = data?.due ?? 0;
  return { cards, total: cards };
}

/** Where "go review" leads. */
export const REVIEW_HREF = "/japanese/flashcards";

const TTL_MS = 5 * 60 * 1000;
/**
 * Returning to the app (tab shown again, phone app resumed) refetches counts
 * older than this. The always-mounted badges otherwise kept the number from
 * when the app was opened, while reviews kept coming due.
 */
const RESUME_STALE_MS = 60 * 1000;
const LS_KEY = "srsDue";

interface Mirror {
  data: SrsDueData;
  at: number;
}

// Module-level store shared by every mounted consumer.
let cache: SrsDueData | null = null;
let owner: string | null = null; // the account (token sub) `cache` belongs to; null = none yet
let fetchedAt = 0; // 0 = no result yet (mirror or network)
let failed = false; // the last request failed or answered "degraded"
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((l) => l());

/**
 * A usable payload. An error body, a partial shape or a 200 that says
 * `degraded: true` must never reach consumers (or the localStorage mirror):
 * zeros would read as "no decks, nothing due".
 */
function isDueData(value: unknown): value is SrsDueData {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<SrsDueData> & { degraded?: unknown };
  return (
    typeof v.total === "number" &&
    typeof v.due === "number" &&
    Boolean(v.byDeck) &&
    typeof v.byDeck === "object" &&
    v.degraded !== true
  );
}

function isMirror(value: unknown): value is Mirror {
  const m = value as Partial<Mirror> | null;
  return Boolean(m) && typeof m?.at === "number" && isDueData(m?.data);
}

async function fetchNow(force: boolean): Promise<void> {
  try {
    const token = pickBestToken(await fetchTokensCached());
    if (!token) {
      // Anonymous: no data, no error - and drop any stale mirror.
      cache = null;
      owner = null;
      failed = false;
      localStorage.removeItem(LS_KEY);
    } else {
      // The mirror is device-local and stamped with its account: on a shared
      // browser it is read only by the account that wrote it.
      const sub = tokenSubject(token);
      if (sub !== owner) {
        owner = sub;
        cache = null;
        fetchedAt = 0;
        failed = false;
        const mirrored = sub ? readOwned<unknown>(LS_KEY, sub) : null;
        if (isMirror(mirrored)) {
          cache = mirrored.data;
          fetchedAt = mirrored.at;
          notify();
          if (!force && Date.now() - mirrored.at < TTL_MS) return;
        }
      }
      const result = await makeAuthenticatedRequest("GET", "/f-api/v1/srs-due-cards", token);
      if (isDueData(result)) {
        cache = result;
        failed = false;
        if (sub) writeOwned<Mirror>(LS_KEY, sub, { data: result, at: Date.now() });
      } else {
        failed = true;
      }
    }
  } catch {
    // Keep last known data; retry after the TTL (or on refresh).
    failed = true;
  }
  fetchedAt = Date.now();
}

/** Single-flight fetch, skipped while the cache (or this account's mirror) is within TTL. */
function ensureFresh(force = false): Promise<void> | void {
  if (inflight) return inflight;
  if (!force && fetchedAt !== 0 && Date.now() - fetchedAt < TTL_MS) {
    notify();
    return;
  }
  inflight = fetchNow(force).finally(() => {
    inflight = null;
    notify();
  });
  notify(); // reflect the loading state
  return inflight;
}

/**
 * Adopt this account's mirror before any request. The signed-in user is known
 * from the session well before a token arrives, and waiting for the token kept
 * every consumer on its skeleton for that long (the flashcards hero then
 * popped in and pushed the page down). Same rules as fetchNow's adoption: only
 * while nothing is loaded, only the account's own stamped mirror; fetchNow
 * still checks the token's subject and resets on a mismatch.
 */
function adoptMirror(sub: string) {
  if (!sub || cache || owner !== null) return;
  const mirrored = readOwned<unknown>(LS_KEY, sub);
  if (!isMirror(mirrored)) return;
  owner = sub;
  cache = mirrored.data;
  fetchedAt = mirrored.at;
}

/** Refetch unless the counts are younger than `maxAgeMs` - the resume check. */
export function refreshIfStale(maxAgeMs = RESUME_STALE_MS): Promise<void> {
  if (fetchedAt !== 0 && Date.now() - fetchedAt < maxAgeMs) return Promise.resolve();
  return refreshSrsDue();
}

let resumeListening = false;

/** Once per page: refetch stale counts when the app comes back into view. */
function listenForResume() {
  if (resumeListening || typeof document === "undefined") return;
  resumeListening = true;
  const onResume = () => {
    if (document.visibilityState === "visible") void refreshIfStale();
  };
  document.addEventListener("visibilitychange", onResume);
  // A page restored from the back/forward cache fires pageshow, not visibilitychange.
  window.addEventListener("pageshow", (e) => {
    if ((e as PageTransitionEvent).persisted) onResume();
  });
}

/** Force a network refetch (e.g. after a review session) and update every mounted consumer. */
export function refreshSrsDue(): Promise<void> {
  return Promise.resolve(ensureFresh(true));
}

const subscribeNever = () => () => {};

export function useSrsDue() {
  const [, bump] = useState(0);
  const { user } = useUser();
  // The server knows no counts, so the hydration render must not show any
  // either: the local user is known at once, and adopting the mirror right
  // there made every page's first render differ from the server's HTML (React
  // error #418, the whole page rendered again). React re-renders with
  // hydrated = true straight after; components mounted later start with true.
  const hydrated = useSyncExternalStore(subscribeNever, () => true, () => false);
  // Idempotent: a no-op once anything is loaded.
  if (hydrated) adoptMirror(user?.sub ?? "");

  useEffect(() => {
    const listener = () => bump((n) => n + 1);
    listeners.add(listener);
    listenForResume();
    ensureFresh();
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return {
    data: hydrated ? cache : null,
    loading: !hydrated || inflight !== null || fetchedAt === 0,
    /**
     * The last request failed (network, non-2xx, or a 200 marked degraded).
     * `data` keeps the last good counts (null when there never were any):
     * show "Couldn't load your reviews", never "nothing due".
     */
    error: hydrated && failed,
    refresh: refreshSrsDue,
  };
}
