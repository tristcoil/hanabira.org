"use client";

/**
 * The one read path for a word's state (Knowledge Everywhere P1).
 *
 * The tier (new / seen / learning / known) comes instantly from the shared
 * known-words union (useWordKnowledge - the server union when signed in, the
 * local quick vocab / parser marks when signed out). With `flags`, a
 * signed-in learner's words are upgraded to the 6-state level plus due and
 * leech through POST /f-api/v1/lexeme-status: every mounted caller's words
 * are coalesced into one request per language, and the account-scoped
 * lexemeStates cache answers repeats. A status written anywhere (the
 * "hanabira-word-status" channel) refetches.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchTokensCached, pickBestToken } from "@/utils/api";
import { subscribeKnowledgeChanged } from "@/features/familiarity/statusWrites";
import type { KnownWords } from "@/features/coverage/knownWords";
import { lookupKnowledge } from "@/features/coverage/tokenKnowledge";
import { useWordKnowledge } from "@/features/parser/wordKnowledge";
import {
  createBatcher,
  getLexemeStates,
  type LexemeStatus,
  type LexState,
} from "@/features/knowledge/lexemeStates";
import { TIER_STATE, type WordTier } from "@/features/knowledge/stateStyles";
import { API_LANG, type StudyLang } from "@/lib/studyLang";

export interface WordState {
  tier: WordTier;
  /** 6-state level: the server's with flags, else the tier's own level. */
  s: LexState;
  due: boolean;
  leech: boolean;
}

export interface LexemeCounts {
  known: number;
  learning: number;
  seen: number;
  new: number;
  total: number;
}

/** Headword match against the union. */
const TIER_LOOKUP: Record<StudyLang, (word: string, kw: KnownWords | null) => WordTier | null> = {
  ja: (word, kw) => lookupKnowledge([word], kw),
};

export function wordTier(word: string, lang: StudyLang, kw: KnownWords | null): WordTier | null {
  return TIER_LOOKUP[lang](word, kw);
}

const EMPTY_COUNTS: LexemeCounts = { known: 0, learning: 0, seen: 0, new: 0, total: 0 };

/** Unique non-empty words, in first-seen order. */
export function uniqueWords(words: readonly string[]): string[] {
  return Array.from(new Set(words.filter((w) => typeof w === "string" && w)));
}

/**
 * Pure: the states and tier counts of `words`. No knowledge yet -> no
 * states (callers render their empty slot). A flag record refines s, due
 * and leech; the tier stays the union's so captions and coverage agree.
 */
export function buildWordStates(
  words: readonly string[],
  lang: StudyLang,
  kw: KnownWords | null,
  flags: Record<string, LexemeStatus> | null
): { states: Map<string, WordState>; counts: LexemeCounts } {
  const states = new Map<string, WordState>();
  if (!kw) return { states, counts: EMPTY_COUNTS };
  const counts: LexemeCounts = { ...EMPTY_COUNTS };
  for (const word of uniqueWords(words)) {
    const tier = wordTier(word, lang, kw) ?? "new";
    const flag = flags?.[word];
    states.set(word, {
      tier,
      s: flag ? flag.s : TIER_STATE[tier],
      due: Boolean(flag?.due),
      leech: Boolean(flag?.leech),
    });
    counts[tier] += 1;
    counts.total += 1;
  }
  return { states, counts };
}

// --- flags: one batched lexeme-status call per language ---------------------

const batchers = new Map<StudyLang, (keys: string[]) => Promise<Record<string, LexemeStatus>>>();
// Languages whose flag request failed lately: tiers only for a few minutes
// (no request per mount), then flags are asked for again - a transient
// failure must not cost the rest of the session.
const unflaggedUntil = new Map<StudyLang, number>();
const FLAG_RETRY_MS = 5 * 60 * 1000;

function flagBatcher(lang: StudyLang) {
  let batch = batchers.get(lang);
  if (!batch) {
    batch = createBatcher(async (keys) => {
      if (Date.now() < (unflaggedUntil.get(lang) ?? 0)) return {};
      const token = pickBestToken(await fetchTokensCached());
      // Signed out: tiers only, no request.
      if (!token || keys.length === 0) return {};
      try {
        return await getLexemeStates(keys, token, API_LANG[lang]);
      } catch (e) {
        unflaggedUntil.set(lang, Date.now() + FLAG_RETRY_MS);
        throw e;
      }
    });
    batchers.set(lang, batch);
  }
  return batch;
}

/** Calls `cb` (debounced 1.2s) after a knowledge write in this tab or
 *  another one - statusWrites' subscribeKnowledgeChanged, kept under this
 *  name for its callers. */
export function onWordStatusChanged(cb: () => void): () => void {
  return subscribeKnowledgeChanged(cb);
}

/**
 * States of `words` in `lang`. `get` is undefined until knowledge has
 * loaded (and stays so for a guest with no local data); `ready` says the
 * tiers are in. Pass `flags: true` where due / leech / the 6-state level are
 * shown (dots); captions only need tiers.
 */
export function useLexemeStates(
  words: readonly string[],
  lang: StudyLang,
  opts?: { flags?: boolean }
): { get: (word: string) => WordState | undefined; counts: LexemeCounts; ready: boolean } {
  const kw = useWordKnowledge(lang);
  const wantFlags = Boolean(opts?.flags);
  // A stable key: callers usually pass a fresh array every render.
  const key = uniqueWords(words).join("\n");
  const [flags, setFlags] = useState<{ key: string; lang: StudyLang; map: Record<string, LexemeStatus> } | null>(null);
  const [epoch, setEpoch] = useState(0);

  useEffect(() => {
    if (!wantFlags) return;
    return onWordStatusChanged(() => setEpoch((n) => n + 1));
  }, [wantFlags]);

  useEffect(() => {
    if (!wantFlags || !key) return;
    let cancelled = false;
    flagBatcher(lang)(key.split("\n"))
      .then((map) => {
        if (!cancelled) setFlags({ key, lang, map });
      })
      .catch(() => {
        /* server or network failure: tiers only until the retry window passes */
      });
    return () => {
      cancelled = true;
    };
  }, [wantFlags, key, lang, epoch]);

  const built = useMemo(
    () =>
      buildWordStates(
        key ? key.split("\n") : [],
        lang,
        kw,
        // Flags of an older word list still apply word by word.
        wantFlags && flags && flags.lang === lang ? flags.map : null
      ),
    [key, lang, kw, wantFlags, flags]
  );
  const get = useCallback((word: string) => built.states.get(word), [built]);
  return { get, counts: built.counts, ready: kw !== null };
}
