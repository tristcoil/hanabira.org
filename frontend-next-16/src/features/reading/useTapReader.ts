"use client";

/**
 * Tap-reader kit (Knowledge Everywhere P3): what a page that renders
 * tappable text needs to know and do about its words, in about ten lines of
 * host code.
 *
 *   const reader = useTapReader({ lang: "ja", source: "reading", sTag: "reading",
 *     contentId: `reading:${slug}`, contentTitle: title, contentDicts });
 *   <ReadingParagraph isNew={reader.isNewWord} onTap={(t) => { reader.onWordOpen(t); setTok(t); }} />
 *   <WordLookupPopover token={tok} lang="ja" knowledge={reader.chipFor(tok)} leech={reader.isLeech(tok)}
 *     onAddWord={() => reader.actions.add(tok)} onKnown={() => reader.actions.markKnown(tok)}
 *     onMine={() => reader.actions.mine(tok, sentence)} />
 *
 * Knowledge is the shared union (useWordKnowledge: server when signed in,
 * local marks when signed out). Words are keyed by dictionary form (WRITE-4).
 * Leech flags come from the one batched lexeme-status read (useLexemeStates)
 * over contentDicts. A content's words are sent once per session as an
 * encounter batch (words and counts only), after the reader has stayed a
 * moment. Actions reject when they cannot complete - signed out they reject
 * with LOGIN_REQUIRED so the host shows its login toast - keeping the
 * popover's buttons retryable.
 */
import { useCallback, useEffect, useMemo, useRef } from "react";
import { fetchTokensCached, pickBestToken } from "@/utils/api";
import type { SegToken } from "@/utils/readingSegmentation";
import type { KnownWords } from "@/features/coverage/knownWords";
import {
  isJpContentToken,
  segTokenKnowledge,
  type WordKnowledge,
} from "@/features/coverage/tokenKnowledge";
import { useWordKnowledge } from "@/features/parser/wordKnowledge";
import { useLexemeStates } from "@/features/knowledge/useLexemeStates";
import { writeWordStatus } from "@/features/familiarity/statusWrites";
import { mineWords, type MineItem } from "@/features/knowledge/mineWords";
import { sendLexemeEncounters, type EncounterSource } from "@/features/knowledge/encounterSync";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";
import { dictKana } from "@/features/reading/dictKana";
import { API_LANG, type StudyLang } from "@/lib/studyLang";

/** A tappable segment (ichiran SegToken). */
export type TapToken = SegToken;

export const LOGIN_REQUIRED = "login-required";

interface LangRules {
  /** The key the word is known, logged and saved under (WRITE-4). */
  key: (tok: TapToken) => string;
  /** Vocabulary, not grammar glue - the only tokens tinted as new. */
  isContent: (tok: TapToken) => boolean;
  tier: (tok: TapToken, kw: KnownWords | null) => WordKnowledge | null;
  reading: (tok: TapToken) => string;
  meaning: (tok: TapToken) => string;
}

const seg = (tok: TapToken) => tok as SegToken;
const segGloss = (tok: TapToken) => (seg(tok).gloss ?? []).map((g) => g.gloss).join("; ");

const RULES: Record<StudyLang, LangRules> = {
  ja: {
    key: (tok) => seg(tok).dict || seg(tok).text,
    isContent: (tok) => isJpContentToken(seg(tok)),
    tier: (tok, kw) => segTokenKnowledge(seg(tok), kw),
    reading: (tok) => dictKana(seg(tok)),
    meaning: segGloss,
  },
};

/** The key a tapped word is known, logged and saved under in `lang`. */
export function tapWordKey(tok: TapToken, lang: StudyLang): string {
  return RULES[lang].key(tok);
}

/** Dictionary forms already logged as lookups this session (WRITE-2). */
const lookedUp = new Set<string>();
/** Seconds on a content before its words count as met (WRITE-3). */
const ENCOUNTER_DWELL_MS = 15_000;

/** Word -> occurrences, the encounter batch shape. */
export function countWords(words: readonly string[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const w of words) if (w) counts.set(w, (counts.get(w) ?? 0) + 1);
  return [...counts.entries()];
}

async function signedInToken(): Promise<string> {
  const token = pickBestToken(await fetchTokensCached());
  if (!token) throw new Error(LOGIN_REQUIRED);
  return token;
}

export function useTapReader(opts: {
  lang: StudyLang;
  source: EncounterSource;
  sTag: string;
  contentId?: string;
  contentTitle?: string;
  /** Dictionary forms of the words on screen (one per occurrence). */
  contentDicts?: string[];
}) {
  const { lang, source, sTag, contentId, contentTitle, contentDicts } = opts;
  const rules = RULES[lang];
  const knowledge = useWordKnowledge(lang);
  const dicts = contentDicts ?? [];
  const { get } = useLexemeStates(dicts, lang, { flags: dicts.length > 0 });

  // One encounter batch per content per session, after a short dwell.
  const latest = useRef({ dicts, contentTitle });
  useEffect(() => {
    latest.current = { dicts, contentTitle };
  });
  const hasWords = dicts.length > 0;
  useEffect(() => {
    if (!contentId || !hasWords) return;
    const guard = `hanabira-encounters:${contentId}`;
    try {
      if (window.sessionStorage.getItem(guard)) return;
    } catch {
      /* storage blocked - the server upsert is idempotent per content */
    }
    const timer = setTimeout(() => {
      const { dicts: words, contentTitle: title } = latest.current;
      sendLexemeEncounters({
        source,
        contentId,
        contentTitle: title || contentId,
        words: countWords(words),
        lang: API_LANG[lang],
      }).then((sent) => {
        if (!sent) return;
        try {
          window.sessionStorage.setItem(guard, "1");
        } catch {
          /* see above */
        }
      });
    }, ENCOUNTER_DWELL_MS);
    return () => clearTimeout(timer);
  }, [contentId, hasWords, source, lang]);

  const isNewWord = useCallback(
    (tok: TapToken) => Boolean(knowledge) && rules.isContent(tok) && rules.tier(tok, knowledge) === "new",
    [knowledge, rules]
  );

  const chipFor = useCallback(
    (tok: TapToken | null | undefined): WordKnowledge | null =>
      tok && rules.isContent(tok) ? rules.tier(tok, knowledge) : null,
    [knowledge, rules]
  );

  const isLeech = useCallback((tok: TapToken | null | undefined) => Boolean(tok && get(rules.key(tok))?.leech), [get, rules]);

  const onWordOpen = useCallback(
    (tok: TapToken) => {
      const key = rules.key(tok);
      const once = `${lang}:${key}`;
      if (!key || lookedUp.has(once)) return;
      lookedUp.add(once);
      vocabularyActivityLogger.logLookup(key, { lang });
    },
    [lang, rules]
  );

  const actions = useMemo(
    () => ({
      /** Track the word as learning (a declared "seen"), by dictionary form. */
      add: async (tok: TapToken) => {
        const idToken = await signedInToken();
        await writeWordStatus({ idToken, words: [rules.key(tok)], status: "seen", lang: API_LANG[lang], source: "manage" });
      },
      markKnown: async (tok: TapToken) => {
        const idToken = await signedInToken();
        const key = rules.key(tok);
        await writeWordStatus({ idToken, words: [key], status: "known", lang: API_LANG[lang], source: "manage" });
        vocabularyActivityLogger.logMarkedKnown(key, "", { lang });
      },
      /** Save the word with its sentence to the mining deck (SRS). `extras`
       *  carries optional card fields the reader holds (sentence romaji/audio). */
      mine: async (
        tok: TapToken,
        sentence: string,
        translation?: string,
        meaning?: string,
        extras?: Pick<MineItem, "sentenceRomaji" | "sentenceAudio" | "vocabularyAudio">
      ) => {
        const idToken = await signedInToken();
        // The mining door: same deck, lang tag and card kind everywhere,
        // and every knowledge cache hears about it.
        const res = await mineWords(
          [{ word: rules.key(tok), reading: rules.reading(tok), meaning: meaning ?? rules.meaning(tok), sentence, sentenceTranslation: translation, ...extras }],
          { lang, sTag, idToken }
        );
        if (res.login) throw new Error(LOGIN_REQUIRED);
        if (res.failed.length) throw new Error("mine-failed");
      },
    }),
    [lang, rules, sTag]
  );

  return { knowledge, isNewWord, chipFor, isLeech, onWordOpen, actions };
}
