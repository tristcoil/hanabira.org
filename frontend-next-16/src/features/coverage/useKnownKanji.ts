"use client";

import { useEffect, useState } from "react";
import { fetchTokensCached, pickBestToken } from "@/utils/api";
import { getKnownKanji, type KnownKanji } from "./knownKanji";
import { subscribeKnowledgeChanged } from "@/features/familiarity/statusWrites";

export type { KnownKanji } from "./knownKanji";

/**
 * Client hook for the unified per-kanji knowledge plane (guru+ in
 * kanji flashcard decks, drawing declarations via /f-api/v1/known-kanji).
 * Resolves to null for anonymous visitors or when f-api is unreachable -
 * consumers simply keep their static rendering in that case.
 */
// Negative cache: after a failed token fetch (anonymous visitor), skip
// retrying for a while so public pages with many status consumers don't emit
// a 401 per component mount. Module state resets on full page load (login).
let anonUntil = 0;
const ANON_RETRY_MS = 5 * 60 * 1000;

export function useKnownKanji(): KnownKanji | null {
  const [kk, setKk] = useState<KnownKanji | null>(null);

  useEffect(() => {
    if (Date.now() < anonUntil) return;
    let cancelled = false;
    let signedIn = false;
    const load = async () => {
      try {
        const token = pickBestToken(await fetchTokensCached());
        if (!token) return;
        signedIn = true;
        const res = await getKnownKanji(token);
        if (!cancelled) setKk(res);
      } catch {
        /* anonymous or service down - keep the last plane */
        anonUntil = Date.now() + ANON_RETRY_MS;
      }
    };
    void load();
    // Live: a kanji declared, reviewed or queued anywhere (this tab or
    // another) refetches once per burst of writes. The cache already dropped
    // its copy on the same channel, so every mounted consumer shares one
    // refetch.
    const unsubscribe = subscribeKnowledgeChanged(() => {
      if (signedIn) void load();
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  return kk;
}

export { stageName } from "./kanjiState";
