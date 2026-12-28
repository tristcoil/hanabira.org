"use client";

/**
 * Personal fit for a list of library videos (Knowledge Everywhere P8,
 * READ-4): "% you know", the warming-up share and how many new words, for
 * every card at once.
 *
 * One POST /f-api/v1/comprehensible-content?kinds=video per 150 ids (the
 * server scores its cached word lists against the learner's known words in
 * one pass), memoised for the session per account and language. Videos the
 * server has no cached word list for are scored one by one through
 * scoreVideoFit - only when the caller says a card is in view
 * (scoreInView), so a long shelf never fans out hundreds of requests.
 * Guests: {} and no request.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useUser } from "@/lib/localUser";
import { fetchTokensCached, makeAuthenticatedRequest, pickBestToken } from "@/utils/api";
import { API_LANG, type StudyLang } from "@/lib/studyLang";
import { tokenSubject } from "@/features/today/tokenSubject";
import { subscribeKnowledgeChanged } from "@/features/familiarity/statusWrites";
import { readVideoSeenPct, scoreVideoFit } from "./videoFit";

export interface LibraryFit {
  /** Token-weighted percent of the video's words the learner knows. */
  pct: number;
  /** Additional share already warming up (never counted into pct). */
  seenPct: number;
  /** Distinct unknown words; 0 when only the fallback scorer measured it. */
  newWords: number;
}

const CHUNK = 150;

// sub:lang -> id -> fit (null = scored, no word list on the server)
const memo = new Map<string, Map<string, LibraryFit | null>>();
// sub:lang:id of requests in flight, so two shelves never ask twice
const pending = new Set<string>();

if (typeof window !== "undefined") {
  // A learned word moves every percentage: drop the session memo. In-flight
  // requests answer into the dropped maps, so they no longer block a refetch.
  subscribeKnowledgeChanged(() => {
    memo.clear();
    pending.clear();
  });
}

async function token(): Promise<string> {
  try {
    return pickBestToken(await fetchTokensCached());
  } catch {
    return "";
  }
}

async function fetchChunk(ids: string[], lang: StudyLang, idToken: string): Promise<Map<string, LibraryFit>> {
  const out = new Map<string, LibraryFit>();
  const res = await makeAuthenticatedRequest(
    "POST",
    `/f-api/v1/comprehensible-content?lang=${API_LANG[lang]}&min=0&limit=200&kinds=video`,
    idToken,
    { ids }
  );
  const items: { type?: string; id?: string; pct?: number; seenPct?: number; newWords?: number }[] = Array.isArray(
    res?.items
  )
    ? res.items
    : [];
  for (const it of items) {
    if (it.type !== "video" || typeof it.id !== "string" || typeof it.pct !== "number") continue;
    out.set(it.id, {
      pct: Math.round(it.pct),
      seenPct: Math.round(it.seenPct ?? 0),
      newWords: it.newWords ?? 0,
    });
  }
  return out;
}

export function useLibraryFit(
  ids: readonly string[],
  lang: StudyLang
): { fit: Record<string, LibraryFit>; ready: boolean; scoreInView: (id: string) => void } {
  useUser();
  // version: re-render after the memo changed; epoch: refetch after a knowledge write
  const [version, setVersion] = useState(0);
  const [epoch, setEpoch] = useState(0);
  const [sub, setSub] = useState("");
  const [ready, setReady] = useState(false);
  // ids by value, so a parent re-creating the array does not refetch
  const idsKey = useMemo(() => Array.from(new Set(ids)).sort().join(","), [ids]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const idToken = await token();
      const owner = tokenSubject(idToken);
      if (!idToken || !owner) {
        if (!cancelled) setReady(true);
        return;
      }
      if (!cancelled) setSub(owner);
      const key = `${owner}:${lang}`;
      let known = memo.get(key);
      if (!known) {
        known = new Map();
        memo.set(key, known);
      }
      const todo = idsKey
        .split(",")
        .filter((id) => id && !known!.has(id) && !pending.has(`${key}:${id}`));
      for (let i = 0; i < todo.length && !cancelled; i += CHUNK) {
        const chunk = todo.slice(i, i + CHUNK);
        chunk.forEach((id) => pending.add(`${key}:${id}`));
        try {
          const got = await fetchChunk(chunk, lang, idToken);
          // ids the server could not score stay absent: scoreInView may try them
          for (const [id, f] of Array.from(got)) known.set(id, f);
        } catch {
          /* service down - cards render without a fit */
        } finally {
          chunk.forEach((id) => pending.delete(`${key}:${id}`));
        }
        if (!cancelled) setVersion((v) => v + 1);
      }
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [idsKey, lang, epoch]);

  // Refetch after a knowledge write (the module dropped its memo).
  useEffect(() => {
    return subscribeKnowledgeChanged(() => setEpoch((e) => e + 1));
  }, []);

  const scoreInView = useCallback(
    (id: string) => {
      if (!sub || !id) return;
      const key = `${sub}:${lang}`;
      const known = memo.get(key);
      if (!known || known.has(id) || pending.has(`${key}:${id}`)) return;
      pending.add(`${key}:${id}`);
      (async () => {
        const idToken = await token();
        if (!idToken || tokenSubject(idToken) !== sub) return;
        const pct = await scoreVideoFit(id, idToken, lang);
        known.set(id, pct === null ? null : { pct, seenPct: readVideoSeenPct(id, lang), newWords: 0 });
        setVersion((v) => v + 1);
      })().finally(() => pending.delete(`${key}:${id}`));
    },
    [sub, lang]
  );

  const fit = useMemo(() => {
    const out: Record<string, LibraryFit> = {};
    const known = sub ? memo.get(`${sub}:${lang}`) : undefined;
    if (!known) return out;
    for (const id of idsKey.split(",")) {
      const f = known.get(id);
      if (f) out[id] = f;
    }
    return out;
    // version: the memo is mutated in place
  }, [sub, lang, idsKey, version]); // eslint-disable-line react-hooks/exhaustive-deps

  return { fit, ready, scoreInView };
}
