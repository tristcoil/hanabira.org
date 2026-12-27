"use client";

/**
 * The kanji worth practising now (Knowledge Everywhere P7): weak (under 60%
 * over 3+ drill attempts), due and leech, from the live known-kanji plane.
 * Before the server reports those flags it falls back to the kanji rows of
 * GET /f-api/v1/my-leeches. Guests get three empty lists and no request.
 */
import { useEffect, useMemo, useState } from "react";
import { fetchTokensCached, makeAuthenticatedRequest, pickBestToken } from "@/utils/api";
import { kanjiJlptLevel } from "@/data/kanjiJlptLevels";
import { useKnownKanji } from "./useKnownKanji";

export interface WeakKanji {
  weak: string[];
  due: string[];
  leech: string[];
}

const EMPTY: WeakKanji = { weak: [], due: [], leech: [] };

// One fallback fetch per page load, shared by every consumer.
let fallback: Promise<string[]> | null = null;

function fetchLeechKanji(): Promise<string[]> {
  if (!fallback) {
    fallback = (async () => {
      try {
        const token = pickBestToken(await fetchTokensCached());
        if (!token) return [];
        const res = await makeAuthenticatedRequest(
          "GET",
          "/f-api/v1/my-leeches?collection=kanji&limit=100",
          token
        );
        const rows: { word?: string; collection?: string }[] = Array.isArray(res?.leeches) ? res.leeches : [];
        return rows
          .filter((r) => r.collection === "kanji" && typeof r.word === "string" && r.word.length === 1)
          .map((r) => r.word as string);
      } catch {
        fallback = null;
        return [];
      }
    })();
  }
  return fallback;
}

/**
 * @param level JLPT level 1-5 to keep only that level's kanji; omit for all.
 */
export function useWeakKanji(level?: number): WeakKanji {
  const kk = useKnownKanji();
  const [fallbackLeech, setFallbackLeech] = useState<string[] | null>(null);
  const needsFallback = !!kk && !kk.hasFlags;

  useEffect(() => {
    if (!needsFallback) return;
    let cancelled = false;
    fetchLeechKanji().then((list) => {
      if (!cancelled) setFallbackLeech(list);
    });
    return () => {
      cancelled = true;
    };
  }, [needsFallback]);

  return useMemo(() => {
    if (!kk) return EMPTY;
    const keep = (chars: Iterable<string>) => {
      const list = Array.from(chars);
      return level ? list.filter((c) => kanjiJlptLevel(c) === level) : list;
    };
    return {
      weak: keep(kk.weak),
      due: keep(kk.due),
      leech: keep(needsFallback ? fallbackLeech ?? [] : kk.leech),
    };
  }, [kk, level, needsFallback, fallbackLeech]);
}
