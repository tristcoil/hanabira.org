"use client";

import { useEffect, useState } from "react";
import { fetchFurigana } from "@/utils/api";

// Session-wide cache so revisiting a card (or going back) is instant and we
// never re-hit d-api for the same string.
const furiganaCache = new Map<string, string>();

async function getFurigana(text: string): Promise<string> {
  const cached = furiganaCache.get(text);
  if (cached !== undefined) return cached;
  const result = await fetchFurigana(text);
  furiganaCache.set(text, result);
  return result;
}

/**
 * Batch-fetch furigana for a list of Japanese strings (in parallel, cached).
 * Returns a map original → ruby-HTML. Pass `enabled: false` for non-Japanese
 * decks.
 */
export function useFurigana(
  texts: (string | undefined | null)[],
  enabled: boolean = true
): Record<string, string> {
  const [map, setMap] = useState<Record<string, string>>({});
  // Stable key so the effect only re-runs when the actual texts change.
  // Newline never appears inside a single sentence string, so it is a safe separator.
  const key = (texts.filter(Boolean) as string[]).join("\n");

  useEffect(() => {
    if (!enabled || !key) return;
    let cancelled = false;
    const unique = Array.from(new Set(key.split("\n")));
    Promise.all(
      unique.map(async (text) => [text, await getFurigana(text)] as const)
    ).then((entries) => {
      if (cancelled) return;
      setMap((prev) => {
        const next = { ...prev };
        for (const [text, ruby] of entries) next[text] = ruby;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [key, enabled]);

  return map;
}

/** Fire-and-forget cache warm-up for the next card's strings. */
export function prefetchFurigana(texts: (string | undefined | null)[]) {
  for (const text of texts) {
    if (text && !furiganaCache.has(text)) {
      getFurigana(text).catch(() => {});
    }
  }
}
