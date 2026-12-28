"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { useUser } from "@/lib/localUser";
import { fetchTokensCached, pickBestToken, makeAuthenticatedRequest } from "@/utils/api";
import { readOwned, writeOwned } from "@/lib/userScopedStorage";

export interface MiningDeckSummary {
  total: number;
  due: number;
  /** Never-studied cards - to learn, not review debt. */
  new?: number;
  recentWords: string[];
  thumbs: string[];
}

/** Zero summary for decks the backend has no cards for. */
export const EMPTY_MINING_SUMMARY: MiningDeckSummary = {
  total: 0,
  due: 0,
  new: 0,
  recentWords: [],
  thumbs: [],
};

/** Sum several buckets into one deck summary (merged Text Parser deck). */
export function mergeMiningSummaries(
  decks: Record<string, MiningDeckSummary> | null,
  sTags: string[]
): MiningDeckSummary | null {
  if (!decks) return null;
  const merged: MiningDeckSummary = {
    total: 0,
    due: 0,
    new: 0,
    recentWords: [],
    thumbs: [],
  };
  for (const tag of sTags) {
    const d = decks[tag];
    if (!d) continue;
    merged.total += d.total;
    merged.due += d.due;
    merged.new = (merged.new ?? 0) + (d.new ?? 0);
    merged.recentWords.push(...d.recentWords);
    merged.thumbs.push(...d.thumbs);
  }
  merged.recentWords = merged.recentWords.slice(0, 3);
  merged.thumbs = merged.thumbs.slice(0, 3);
  return merged;
}

function isDeckMap(value: unknown): value is Record<string, MiningDeckSummary> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value).every(
    (d) => d && typeof d === "object" && typeof (d as MiningDeckSummary).total === "number"
  );
}

/** The device copy keeps URL thumbnails only - an inline (base64) manga
 *  picture can be 500KB, too much for localStorage. */
function forStorage(decks: Record<string, MiningDeckSummary>): Record<string, MiningDeckSummary> {
  return Object.fromEntries(
    Object.entries(decks).map(([tag, d]) => [tag, { ...d, thumbs: d.thumbs.filter((t) => t.startsWith("http")) }])
  );
}

export interface MiningSummaryState {
  /** Per-s_tag summaries; null until the device copy or the network answers. */
  decks: Record<string, MiningDeckSummary> | null;
  /** The last request failed: tiles keep the stored summary, or render count-less without one. */
  failed: boolean;
  /** Refetch, e.g. after a session changed due counts. */
  refresh: () => void;
}

/**
 * Per-s_tag summary of the user's mining decks (count, due, recent words,
 * backdrop thumbnails) in a single request - replaces the previous
 * one-count-fetch-per-tile pattern.
 *
 * The last answer is kept on the device, stamped with its account: a repeat
 * visit renders the final tile layout (order, empty decks) on first paint
 * instead of re-sorting and shrinking tiles when the request lands, and the
 * fresh answer then only nudges counts.
 */
export function useMiningSummary(lang: "jp", enabled: boolean): MiningSummaryState {
  const { user } = useUser();
  const sub = user?.sub ?? "";
  const storageKey = `miningDeckSummary:${lang}`;
  const [decks, setDecks] = useState<Record<string, MiningDeckSummary> | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);

  // Before paint, so the first frame already has the stored layout.
  useLayoutEffect(() => {
    if (!sub) return;
    const stored = readOwned<unknown>(storageKey, sub);
    if (isDeckMap(stored)) setDecks((prev) => prev ?? stored);
  }, [sub, storageKey]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    (async () => {
      try {
        const token = pickBestToken(await fetchTokensCached());
        if (!token) return;
        const res = await makeAuthenticatedRequest(
          "GET",
          `/f-api/v1/mining-deck-summary?lang=${lang}`,
          token
        );
        if (cancelled) return;
        if (isDeckMap(res?.decks)) {
          setDecks(res.decks);
          setFailed(false);
          if (sub) writeOwned(storageKey, sub, forStorage(res.decks));
        } else {
          setFailed(true);
        }
      } catch {
        // Tiles keep the stored summary, or fall back to count-less rendering.
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [lang, enabled, version, sub, storageKey]);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  return { decks, failed, refresh };
}
