"use client";

/**
 * Personal context on flashcards (blueprint §5.3 / §6.1, P2.3).
 *
 * useLexemeData loads the Unified Lexeme Profile for a card's headword, plus
 * the i+1 bank sentence when the user has no mined sentence of their own -
 * one load per word per session, never in the flip path, silent for
 * anonymous users. It loads the current card once its answer is revealed and
 * prefetches the next card, so a card normally arrives with its personal
 * context already in place and nothing pops in (or shifts) after the flip.
 * The small presentational pieces (state dot, personal sentence) read it
 * through LexemeCardContext so the card back renderers stay prop-free; with
 * no provider / no evidence they render nothing and cards look as before.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useUser } from "@/lib/localUser";
import { fetchTokensCached, pickBestToken } from "@/utils/api";
import {
  getLexemeProfile,
  type LexemeProfile,
} from "@/features/knowledge/lexemeStates";
import {
  fetchBestSentences,
  type BankSentence,
} from "@/features/knowledge/sentenceBank";
import AudioButton from "./AudioButton";
import { API_LANG, htmlLang, type StudyLang } from "@/lib/studyLang";
import { LEX_STATE_META } from "@/features/knowledge/stateStyles";
import type { SessionCard } from "./useReviewSession";
import { GrammarCardData, KanjiCardData, VocabCardData } from "./types";

/**
 * Same headword mapping as useReviewSession's cardWord - the join key the
 * activity logger uses, so profile evidence lines up with logged flips.
 */
export function cardHeadword(card: SessionCard): string {
  return card.deckType === "kanji"
    ? (card.data as KanjiCardData).kanji
    : card.deckType === "grammar"
      ? (card.data as GrammarCardData).title
      : (card.data as VocabCardData).vocabulary_original;
}

/** Progressive-disclosure guard: no srs, no flips, no encounters, no mined → show nothing. */
export function hasLexemeEvidence(
  profile: LexemeProfile | null
): profile is LexemeProfile {
  // Guard evidence too - a malformed profile response must degrade to
  // "no evidence", not crash the whole review page.
  if (!profile || !profile.evidence) return false;
  const { srs, flips, mined, encounters } = profile.evidence;
  return Boolean(srs) || flips > 0 || (encounters?.total ?? 0) > 0 || Boolean(mined && mined.count > 0);
}

/** A card's study language (Japanese-only build; review sessions leave out
 *  foreign cards, see queueCardLang). */
export function cardStudyLang(_card: SessionCard | undefined): StudyLang {
  return "ja";
}

// Languages whose profile request failed lately: their cards stay
// context-free for a few minutes instead of failing on every card, then the
// next card tries again (a transient failure must not cost the session).
const unprofiledUntil = new Map<StudyLang, number>();
const PROFILE_RETRY_MS = 5 * 60 * 1000;

/** The headword to load personal context for, profiled in the card's own
 *  language. */
function lexemeWord(card: SessionCard | undefined): string | undefined {
  return card && Date.now() >= (unprofiledUntil.get(cardStudyLang(card)) ?? 0) ? cardHeadword(card) : undefined;
}

const entryKey = (card: SessionCard | undefined, word: string | undefined) =>
  word ? `${cardStudyLang(card)}:${word}` : undefined;

interface LexemeEntry {
  profile: LexemeProfile | null;
  /** i+1 bank sentences, fetched only when there is no mined sentence. */
  bank: BankSentence[];
}

/** Profile, then (no personal sentence) the bank sentences - one entry, so
 *  the dot and the example sentence land in the same render. The sentence
 *  bank is Japanese, so other languages get the profile only. */
async function loadLexemeEntry(word: string, lang: StudyLang): Promise<LexemeEntry> {
  let profile: LexemeProfile | null = null;
  let bank: BankSentence[] = [];
  try {
    const token = pickBestToken(await fetchTokensCached());
    if (token) {
      try {
        profile = (await getLexemeProfile(word, token, API_LANG[lang])) ?? null;
      } catch (e) {
        if (lang !== "ja") unprofiledUntil.set(lang, Date.now() + PROFILE_RETRY_MS);
        throw e;
      }
      const personal = hasLexemeEvidence(profile) ? profile.evidence.mined?.sentence : null;
      if (profile && !personal && lang === "ja") bank = await fetchBestSentences(token, { word: profile.word, limit: 5 });
    }
  } catch {
    // No token or fetch failed → cache the empty entry; cards render as before.
  }
  return { profile, bank };
}

export interface LexemeData {
  profile: LexemeProfile | null;
  bank: BankSentence[] | null;
  /** The current card's study language (what the dossier opens in). */
  lang: StudyLang;
}

export function useLexemeData(
  card: SessionCard | undefined,
  revealed: boolean,
  nextCard?: SessionCard
): LexemeData {
  const { user } = useUser();
  const word = lexemeWord(card);
  const nextWord = lexemeWord(nextCard);
  const lang = cardStudyLang(card);
  const nextLang = cardStudyLang(nextCard);
  const key = entryKey(card, word);
  const nextKey = entryKey(nextCard, nextWord);
  // Kept for the modal's lifetime (as the per-word profile cache was): a
  // session never loads a word twice.
  const entries = useRef(new Map<string, LexemeEntry>());
  const pending = useRef(new Set<string>());
  const [, settled] = useState(0);

  const load = useCallback((k: string, w: string, l: StudyLang) => {
    if (entries.current.has(k) || pending.current.has(k)) return;
    pending.current.add(k);
    loadLexemeEntry(w, l).then((entry) => {
      pending.current.delete(k);
      entries.current.set(k, entry);
      settled((n) => n + 1);
    });
  }, []);

  useEffect(() => {
    if (key && word && revealed) load(key, word, lang);
    // Warm the next card while this one is studied - it then mounts with its
    // dot and sentences in place instead of growing after the flip.
    if (nextKey && nextWord) load(nextKey, nextWord, nextLang);
  }, [user, key, word, lang, nextKey, nextWord, nextLang, revealed, load]);

  const entry = key ? entries.current.get(key) : undefined;
  return { profile: entry?.profile ?? null, bank: entry ? entry.bank : null, lang };
}

interface LexemeCardContextValue {
  profile: LexemeProfile | null;
  /** The card's study language; absent means Japanese. */
  lang?: StudyLang;
  /** i+1 bank sentences for the word (null until loaded). */
  bank: BankSentence[] | null;
  openDossier: (word: string) => void;
  /** Peek at a single kanji without leaving the review session. */
  openKanji: (character: string) => void;
}

const LexemeCardContext = createContext<LexemeCardContextValue>({
  profile: null,
  bank: null,
  openDossier: () => {},
  openKanji: () => {},
});

export const LexemeCardProvider = LexemeCardContext.Provider;

/** Opens the in-session kanji peek; no-op outside the review modal. */
export function useOpenKanji() {
  return useContext(LexemeCardContext).openKanji;
}

/** "Learning · practiced on 3 days · mined 1× · leech" - the evidence the
 *  card used to print as a strip under the card, now the dot's tooltip (the
 *  dossier it opens has the full picture). */
function evidenceSummary(profile: LexemeProfile): string {
  const { flips, mined } = profile.evidence;
  const parts = [LEX_STATE_META[profile.state].label];
  if (flips > 0) parts.push(`practiced on ${flips} ${flips === 1 ? "day" : "days"}`);
  if (mined && mined.count > 0) parts.push(`mined ${mined.count}×`);
  if (profile.leech) parts.push("leech");
  return parts.join(" · ");
}

/**
 * Small knowledge-state dot next to the headword on the answer side - the
 * unified color language (stateStyles). Clicking it opens the word dossier.
 *
 * It hangs off a zero-width anchor, so it takes no room in the line: the
 * profile arrives after the card renders, and an in-flow dot pushed the
 * centered headword 14px sideways when it appeared.
 */
export function LexemeStateDot() {
  const { profile, openDossier } = useContext(LexemeCardContext);
  if (!hasLexemeEvidence(profile)) return null;
  const meta = LEX_STATE_META[profile.state];
  const summary = evidenceSummary(profile);
  return (
    <span className="relative inline-block w-0 align-middle" data-no-flip>
      <button
        type="button"
        onClick={() => openDossier(profile.word)}
        title={summary}
        aria-label={`Word details: ${summary}`}
        className="absolute left-0.5 top-0 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full transition-colors hover:bg-gray-100 dark:hover:bg-[#4c566a]"
      >
        <span className={`h-2.5 w-2.5 rounded-full ${meta.dot}`} aria-hidden />
      </button>
    </span>
  );
}

/**
 * The user's own mined sentence for this word (§5.3) - takes visual
 * precedence over canned examples. `hideIfIn` skips rendering when the card
 * already shows the same sentence (mining decks).
 */
export function PersonalSentence({
  hideIfIn,
}: {
  hideIfIn?: (string | undefined)[];
}) {
  const { profile, lang = "ja" } = useContext(LexemeCardContext);
  if (!hasLexemeEvidence(profile)) return null;
  const sentence = profile.evidence.mined?.sentence;
  if (!sentence || hideIfIn?.includes(sentence)) return null;
  return (
    <div className="w-full border-l-2 border-gray-300 pl-3 text-left dark:border-[#4c566a]">
      <div className="text-[10px] uppercase tracking-wide text-gray-400 dark:text-[#81a1c1]">
        Your sentence
      </div>
      <p
        className="font-jp break-words text-sm leading-relaxed text-gray-700 dark:text-[#d8dee9]"
        lang={htmlLang(lang)}
      >
        {sentence}
      </p>
    </div>
  );
}

/**
 * "In context" example from the tokenized sentence bank - rendered only when
 * the user has NO mined personal sentence for the word (PersonalSentence
 * outranks it). The endpoint ranks by other-unknown-words ascending, so
 * fully-comprehensible (i+1) sentences surface first. `hideIfIn` skips
 * candidates the card already shows as canned examples.
 */
export function InContextSentence({
  hideIfIn,
}: {
  hideIfIn?: (string | undefined)[];
}) {
  const { profile, bank } = useContext(LexemeCardContext);
  const personal = hasLexemeEvidence(profile)
    ? profile.evidence.mined?.sentence
    : null;
  // profile !== null ⇒ signed in; anonymous stays null. The bank arrives in
  // the same entry as the profile (useLexemeData), so no second pop-in.
  if (!profile || personal) return null;
  const pick = bank?.find(
    (s) => s.original && !hideIfIn?.includes(s.original)
  );
  if (!pick) return null;
  return (
    <div className="w-full border-l-2 border-gray-300 pl-3 text-left dark:border-[#4c566a]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[10px] uppercase tracking-wide text-gray-400 dark:text-[#81a1c1]">
            In context
          </div>
          <p
            className="font-jp break-words text-sm leading-relaxed text-gray-700 dark:text-[#d8dee9]"
            lang="ja"
          >
            {pick.original}
          </p>
          {pick.english && (
            <p className="break-words text-xs italic text-gray-500 dark:text-[#81a1c1]">
              {pick.english}
            </p>
          )}
        </div>
        {pick.audio && (
          <AudioButton src={pick.audio} label="Play sentence audio" size="sm" />
        )}
      </div>
    </div>
  );
}
