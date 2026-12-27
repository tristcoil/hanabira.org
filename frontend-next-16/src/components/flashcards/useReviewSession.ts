"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { useUser } from "@/lib/localUser";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";
import { refreshSrsDue, useSrsDue, type SrsDueData } from "@/hooks/useSrsDue";
import { refreshStreak } from "@/hooks/useStreak";
import type { StudyLang } from "@/lib/studyLang";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";
import { invalidateGrammarStatus } from "@/features/knowledge/grammarStatus";
import { vocabularyActivityLogger, type ActivityOpts } from "@/utils/vocabularyActivityLogger";
import { prefetchFurigana } from "./useFurigana";
import { getPitch } from "@/features/pitch/pitchClient";
import { cleanReading } from "@/components/WordPitch";
import { grammarCloze } from "./grammarCloze";
import { splitGrammarTitle } from "./grammarTitle";
import {
  AnyCardData,
  DeckDescriptor,
  DeckType,
  GrammarCardData,
  KanjiCardData,
  NEW_CARD_SIDE_STORAGE_KEY,
  NewCardSide,
  Rating,
  STUDY_MODE_STORAGE_KEY,
  StudyMode,
  VocabCardData,
} from "./types";

/** One reviewable card, self-describing so cross-deck queues work. */
export interface SessionCard {
  deckType: DeckType;
  collectionName: string;
  p_tag: string;
  s_tag: string;
  lang?: string;
  data: AnyCardData;
}

/** srs-review-queue's deck names. */
export type QueueDeck = "kanji" | "words" | "grammars" | "mining";

/**
 * One flashcards-page tile: the cards its "N due" badge counts (srs-due-cards
 * tags, or mining-deck-summary for a mined deck). A tile's Study session is
 * the review queue narrowed to this scope, so it serves exactly those cards.
 */
export interface TileScope {
  deck: QueueDeck;
  p_tag: string;
  /** "all" = the whole level. */
  s_tag: string;
  /** A mined deck's language (jp), as its summary counts it. */
  deckLang?: string;
}

export type DeckSource =
  | {
      kind: "deck";
      deck: DeckDescriptor;
      /**
       * Practice the whole deck, due or not. Ratings are not saved: reviewing
       * a card before it is due must not move its schedule.
       */
      practice?: boolean;
    }
  | {
      kind: "queue";
      userId: string;
      limit?: number;
      leeches?: boolean;
      /** Learning session: only never-studied cards, curriculum-ordered. */
      newOnly?: boolean;
      /** Only this study language's cards (srs-review-queue?lang=). */
      lang?: StudyLang;
      /** Only one tile's cards (srs-review-queue?deck=&p_tag=&s_tag=). */
      scope?: TileScope;
    };

export interface SessionOptions {
  /** Hard cap on cards queued in one session (re-drills excluded). */
  maxPerSession?: number;
}

/** No session ever starts with more cards than this (review-debt cap). */
const DEFAULT_MAX_PER_SESSION = 100;

export interface SessionSummaryData {
  total: number;
  rated: Record<Rating, number>;
  skipped: number;
}


/** A session's fetch URL. A queue gains &lang only when one is set. */
export function buildApiUrl(source: DeckSource): string {
  if (source.kind === "queue") {
    const leechParam = source.leeches ? "&leeches=true" : "";
    const newParam = source.newOnly ? "&new=true" : "";
    const langParam = source.lang ? `&lang=${source.lang}` : "";
    const { scope } = source;
    const scopeParam = scope
      ? `&deck=${scope.deck}&p_tag=${encodeURIComponent(scope.p_tag)}&s_tag=${encodeURIComponent(scope.s_tag)}` +
        (scope.deckLang ? `&deck_lang=${encodeURIComponent(scope.deckLang)}` : "")
      : "";
    return `/f-api/v1/srs-review-queue?limit=${source.limit ?? 50}${leechParam}${newParam}${langParam}${scopeParam}`;
  }
  const { deck } = source;
  const langParam = deck.lang ? `&lang=${deck.lang}` : "";
  if (deck.deckType === "mining") {
    return `/f-api/v1/text-parser-words?userId=${deck.userId}&collectionName=${deck.collectionName}&p_tag=${deck.p_tag}&s_tag=${deck.s_tag}${langParam}&limit=30`;
  }
  const suffix =
    deck.deckType === "kanji" ? "kanji" : deck.deckType === "vocab" ? "words" : "grammars";
  return `/f-api/v1/combine-flashcard-data-${suffix}?userId=${deck.userId}&collectionName=${deck.collectionName}&p_tag=${deck.p_tag}&s_tag=${deck.s_tag}`;
}

const QUEUE_COLLECTION_TO_DECK: Record<string, DeckType> = {
  kanji: "kanji",
  words: "vocab",
  grammars: "grammar",
  vocabulary: "mining",
};

const span = (from: number, to: number) => `${String.fromCharCode(from)}-${String.fromCharCode(to)}`;
/** Hangul Jamo, Compatibility Jamo and Syllables. */
const HANGUL = new RegExp(`[${span(0x1100, 0x11ff)}${span(0x3130, 0x318f)}${span(0xac00, 0xd7a3)}]`);
const FOREIGN_CARD_LANGS = ["ko", "kr", "korean", "zh", "chinese"];

type QueueCardFields = { p_tag?: unknown; lang?: unknown; vocabulary_original?: unknown };

/**
 * The study language of a review-queue card, or null for a Korean or
 * Chinese card (an HSK_ / KOREAN_ deck, lang ko/kr/zh, or a mined card whose
 * headword has Hangul) - a database shared with a server build can still
 * hold those; this Japanese-only build leaves them out of every session.
 * Every kanji card is Japanese.
 */
export function queueCardLang(collection: string, card: QueueCardFields | null | undefined): StudyLang | null {
  if (collection === "kanji") return "ja";
  const pTag = typeof card?.p_tag === "string" ? card.p_tag : "";
  const lang = typeof card?.lang === "string" ? card.lang : "";
  if (FOREIGN_CARD_LANGS.includes(lang) || pTag.startsWith("HSK_") || pTag.startsWith("KOREAN_")) return null;
  const head = card?.vocabulary_original;
  if (collection === "vocabulary" && typeof head === "string" && HANGUL.test(head)) return null;
  return "ja";
}

/** The due / new counts flask reports for one study language (srs-due byLang), or null. */
function srsDueForLang(data: unknown, lang: StudyLang): { due: number; new: number } | null {
  if (!data || typeof data !== "object") return null;
  const byLang = (data as { byLang?: unknown }).byLang;
  if (!byLang || typeof byLang !== "object") return null;
  const counts = (byLang as Partial<Record<StudyLang, unknown>>)[lang];
  if (!counts || typeof counts !== "object") return null;
  const { due, new: fresh } = counts as { due?: unknown; new?: unknown };
  const isCount = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;
  return isCount(due) && isCount(fresh) ? { due, new: fresh } : null;
}

export function normalizeResponse(source: DeckSource, raw: any): SessionCard[] {
  return normalizeCards(source, raw);
}

function normalizeCards(source: DeckSource, raw: any): SessionCard[] {
  if (source.kind === "queue") {
    const items: any[] = raw?.cards ?? [];
    return items
      .filter((item) => QUEUE_COLLECTION_TO_DECK[item.collection])
      // Korean / Chinese cards from a server-build database are not reviewed here.
      .filter((item) => queueCardLang(item.collection, item.card) !== null)
      .map((item) => ({
        deckType: QUEUE_COLLECTION_TO_DECK[item.collection],
        collectionName: item.collection,
        p_tag: item.card?.p_tag ?? "",
        s_tag: item.card?.s_tag ?? "",
        lang: (item.card?.lang as string | undefined) || undefined,
        data: item.card as AnyCardData,
      }));
  }
  const { deck } = source;
  const list: any[] =
    deck.deckType === "vocab" || deck.deckType === "mining"
      ? raw?.words ?? []
      : Array.isArray(raw)
        ? raw
        : [];
  return list.map((data) => ({
    deckType: deck.deckType,
    collectionName: deck.collectionName,
    p_tag: deck.p_tag,
    // A whole-level deck (s_tag "all") still rates each card under its own
    // set - rating under "all" minted a duplicate card and left the real one
    // new forever.
    s_tag: deck.s_tag === "all" && data?.s_tag ? String(data.s_tag) : deck.s_tag,
    lang: deck.lang,
    data: data as AnyCardData,
  }));
}

/** Japanese strings on a card, used for furigana prefetching of the next card. */
export function cardJapaneseTexts(card: SessionCard): (string | undefined)[] {
  switch (card.deckType) {
    case "kanji": {
      const d = card.data as KanjiCardData;
      return [d.reading, d.exampleWord, d.exampleReading];
    }
    case "grammar": {
      const d = card.data as GrammarCardData;
      const cloze = grammarCloze(d);
      // Gap furigana yields its kana reading for typed answers; pre/post
      // furigana keeps the cloze front readable on kanji-heavy sentences.
      // The title is annotated without its bracketed romanization - that's
      // what the card renders, and d-api has no business rubying romaji.
      return [
        splitGrammarTitle(d.title).core,
        ...(d.examples ?? []).map((e) => e.jp),
        cloze?.gap,
        cloze?.pre,
        cloze?.post,
      ];
    }
    default: {
      const d = card.data as VocabCardData;
      return [
        d.vocabulary_original,
        ...(d.sentences ?? []).map((s) => s.sentence_original),
      ];
    }
  }
}

/**
 * Acceptable kana readings for typed recall, or null when the card has no
 * typing target (grammar patterns, missing reading data).
 */
export function typingTargets(card: SessionCard): string[] | null {
  if (card.deckType === "grammar") return null;
  const raw =
    card.deckType === "kanji"
      ? (card.data as KanjiCardData).reading
      : (card.data as VocabCardData).vocabulary_simplified;
  if (!raw) return null;
  const targets = raw.split(/[、,・/\s]+/).filter(Boolean);
  return targets.length > 0 ? targets : null;
}

/**
 * Cards still waiting after a finished session (the completion screen's
 * "N more"). A due queue reads the shared due count, its own language's when
 * the queue is scoped (none when flask reports no byLang); a learning session
 * reads the new-card count; a deck session counts what its cap left out. A
 * tile's queue reads its own due cards left beyond the session (flask's
 * dueWaiting) - never the whole account's due count.
 */
export function cardsStillWaiting(
  source: DeckSource,
  srsDue: SrsDueData | null | undefined,
  overflow: number,
  dueWaiting?: number
): number {
  if (source.kind !== "queue" || source.leeches) return overflow;
  if (source.scope) return source.newOnly ? 0 : Math.max(0, dueWaiting ?? 0);
  if (source.lang) {
    const counts = srsDueForLang(srsDue, source.lang);
    return Math.max(0, (source.newOnly ? counts?.new : counts?.due) ?? 0);
  }
  return Math.max(0, (source.newOnly ? srsDue?.newCards : srsDue?.due) ?? 0);
}

/** Stable identity for a card within a session (used by the re-drill cap). */
function cardIdentity(card: SessionCard): string {
  const id =
    card.deckType === "kanji"
      ? (card.data as KanjiCardData).kanji
      : card.deckType === "grammar"
        ? (card.data as GrammarCardData).title
        : ((card.data as VocabCardData).id ??
          (card.data as VocabCardData).vocabulary_original);
  return `${card.deckType}|${card.collectionName}|${card.p_tag}|${card.s_tag}|${id}`;
}

/**
 * Never rated under the SRS: no stage and no legacy difficulty rating.
 * These cards get lesson treatment - first exposure shows the answer side.
 */
function isNewCard(card: SessionCard | undefined): boolean {
  if (!card) return false;
  const d = card.data as { srs_stage?: number | null; difficulty?: string | null };
  return (
    (d.srs_stage === undefined || d.srs_stage === null) &&
    (!d.difficulty || d.difficulty === "unknown")
  );
}

/** The card's headword, used for vocabulary-activity events. */
function cardWord(card: SessionCard): string {
  return card.deckType === "kanji"
    ? (card.data as KanjiCardData).kanji
    : card.deckType === "grammar"
      ? (card.data as GrammarCardData).title
      : (card.data as VocabCardData).vocabulary_original;
}

/** Activity-event tags for a card: its study language and the kanji plane
 *  for kanji cards. */
function cardTags(card: SessionCard): ActivityOpts {
  if (card.deckType === "kanji") return { lang: "ja", subject: "kanji" };
  return { lang: "ja" };
}

/** Primary audio URL for a card (used by the `A` shortcut and auto-audio). */
export function cardAudioUrl(card: SessionCard): string | undefined {
  switch (card.deckType) {
    case "kanji":
      return (card.data as KanjiCardData).k_audio || undefined;
    case "grammar":
      return (card.data as GrammarCardData).examples?.[0]?.grammar_audio || undefined;
    default:
      return (card.data as VocabCardData).vocabulary_audio || undefined;
  }
}

// One shared element so rapid taps replace the playing clip instead of
// stacking overlapping audio.
let sharedAudio: HTMLAudioElement | null = null;

export function playAudio(url?: string) {
  if (!url) return;
  if (sharedAudio) {
    sharedAudio.pause();
    sharedAudio.src = url;
  } else {
    sharedAudio = new Audio(url);
  }
  sharedAudio.currentTime = 0;
  sharedAudio.play().catch(() => {});
}

export function useReviewSession(
  source: DeckSource,
  active: boolean,
  options?: SessionOptions
) {
  const { user } = useUser();
  // Shared due-count cache (single-flight, TTL'd) - read for the
  // "N more waiting" count after a due-queue session ends.
  const { data: srsDue } = useSrsDue();
  const [tokens, setTokens] = useState({ idToken: "", accessToken: "" });
  const [currentIndex, setCurrentIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [ratings, setRatings] = useState<Record<number, Rating>>({});
  const [sessionDone, setSessionDone] = useState(false);
  // Ghost-lite re-drill (BunPro-style): cards rated "hard" come back once at
  // the end of the same session so they aren't left on a failure.
  const [redrillCards, setRedrillCards] = useState<SessionCard[]>([]);
  const redrillCounts = useRef<Record<string, number>>({});
  // Cards already revealed this session - card_flip is logged once per card,
  // not on every re-flip (familiarity signal, blueprint §5.1).
  const revealedCards = useRef<Set<string>>(new Set());
  // Cards rated this session - a just-rated card's data still looks "new"
  // client-side, so its re-drill would wrongly get lesson treatment.
  const ratedIdentities = useRef<Set<string>>(new Set());
  const [studyMode, setStudyModeState] = useState<StudyMode>("recall");
  // Which side a never-rated card opens on in Recall mode: "answer" (lesson -
  // study it first) or "question" (quiz yourself first). Remembered, so the
  // choice holds for every new card instead of reverting card by card.
  const [newCardSide, setNewCardSideState] = useState<NewCardSide>("answer");
  const advanceLock = useRef(false);

  useEffect(() => {
    getTokens(setTokens);
  }, [user]);

  // Study mode preference persists across sessions
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STUDY_MODE_STORAGE_KEY);
      if (stored === "recall" || stored === "type" || stored === "browse")
        setStudyModeState(stored);
    } catch {}
  }, []);

  const setStudyMode = useCallback((mode: StudyMode) => {
    setStudyModeState(mode);
    try {
      localStorage.setItem(STUDY_MODE_STORAGE_KEY, mode);
    } catch {}
  }, []);

  useEffect(() => {
    try {
      if (localStorage.getItem(NEW_CARD_SIDE_STORAGE_KEY) === "question") setNewCardSideState("question");
    } catch {}
  }, []);

  const saveNewCardSide = useCallback((side: NewCardSide) => {
    setNewCardSideState(side);
    try {
      localStorage.setItem(NEW_CARD_SIDE_STORAGE_KEY, side);
    } catch {}
  }, []);

  const apiUrl = buildApiUrl(source);
  const fetcher = useCallback(
    () => makeAuthenticatedRequest("GET", apiUrl, tokens.idToken),
    [apiUrl, tokens.idToken]
  );

  const resetSession = useCallback(() => {
    setCurrentIndex(0);
    setFlipped(false);
    setRatings({});
    setSessionDone(false);
    setRedrillCards([]);
    redrillCounts.current = {};
    revealedCards.current = new Set();
    ratedIdentities.current = new Set();
  }, []);

  // Each open starts a fresh session; each close invalidates the data key so
  // the next open fetches re-prioritized cards instead of resuming a cached
  // deck - otherwise reopening a finished deck showed the stale summary and
  // the old card order. Bumping the epoch on close (not open) keeps it to a
  // single fetch per open.
  const [epoch, setEpoch] = useState(0);
  const wasActive = useRef(false);
  useEffect(() => {
    if (active && !wasActive.current) {
      resetSession();
    } else if (!active && wasActive.current) {
      setEpoch((e) => e + 1);
    }
    wasActive.current = active;
  }, [active, resetSession]);

  /**
   * Start a fresh session without closing: bumps the epoch so the next
   * fetch returns re-prioritized cards (just-reviewed ones drop out of the
   * due queue). Used by the "N more waiting - keep going?" affordance.
   */
  const continueSession = useCallback(() => {
    setEpoch((e) => e + 1);
    resetSession();
  }, [resetSession]);

  const { data: raw, error, mutate, isValidating } = useSWR(
    active && tokens.idToken ? `${apiUrl}#session=${epoch}` : null,
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      refreshInterval: 0,
    }
  );

  const baseCards = useMemo(
    () => raw !== undefined ? normalizeResponse(source, raw) : undefined,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [raw, apiUrl]
  );

  // Session size cap: never queue more than maxPerSession cards at once -
  // a 400-card deck should feel like a 100-card session, not a wall.
  const maxPerSession = options?.maxPerSession ?? DEFAULT_MAX_PER_SESSION;
  const queuedCards = useMemo(
    () => baseCards ? baseCards.slice(0, maxPerSession) : undefined,
    [baseCards, maxPerSession]
  );
  // Cards fetched but left out by the cap (deck fetches return whole decks).
  const overflow = baseCards && queuedCards ? baseCards.length - queuedCards.length : 0;

  const cards = useMemo(
    () => queuedCards ? [...queuedCards, ...redrillCards] : undefined,
    [queuedCards, redrillCards]
  );

  // rate()'s delayed advance must see the queue/index as they are when the
  // timeout fires (a re-drill may have just extended the queue), not as they
  // were captured at call time.
  const cardsRef = useRef(cards);
  useEffect(() => {
    cardsRef.current = cards;
  }, [cards]);
  const indexRef = useRef(currentIndex);
  useEffect(() => {
    indexRef.current = currentIndex;
  }, [currentIndex]);

  const currentCard = cards?.[currentIndex];

  /** Never rated, in the SRS or this session: the card gets lesson treatment. */
  const isLessonCard = useCallback(
    (card: SessionCard | undefined) =>
      Boolean(card && isNewCard(card) && !ratedIdentities.current.has(cardIdentity(card))),
    []
  );

  // Lesson mode: a card the user has never rated opens answer-side up -
  // first exposure is studying, not a cold quiz - unless the learner chose
  // question-first. Recall mode only: Type mode always opens on the question
  // (the answer side shows the very reading the learner is asked to type).
  // Once rated (this session or earlier), it behaves like a normal recall
  // card. Layout effect so the reveal lands before paint, overriding
  // advance()'s setFlipped(false) without a visible flash of the question.
  // newCardSide is deliberately not a dependency: a changed preference is
  // applied to the current card by setNewCardSide itself.
  const newCardSideRef = useRef(newCardSide);
  newCardSideRef.current = newCardSide;
  useLayoutEffect(() => {
    if (isLessonCard(cards?.[currentIndex])) {
      setFlipped(studyMode === "recall" && newCardSideRef.current === "answer");
    }
  }, [cards, currentIndex, studyMode, isLessonCard]);

  // Warm the furigana and pitch caches for the upcoming card, so its answer
  // side mounts complete instead of growing as they arrive.
  useEffect(() => {
    const next = cards?.[currentIndex + 1];
    if (!next) return;
    prefetchFurigana(cardJapaneseTexts(next).filter(Boolean) as string[]);
    if (next.deckType === "vocab" || next.deckType === "mining") {
      const d = next.data as VocabCardData;
      if (d.vocabulary_original) getPitch(d.vocabulary_original, cleanReading(d.vocabulary_original, d.vocabulary_simplified));
    }
  }, [cards, currentIndex]);

  // New deck descriptor (changed props) → new session
  useEffect(() => {
    resetSession();
  }, [apiUrl, resetSession]);

  const practice = source.kind === "deck" && Boolean(source.practice);
  const saveRating = useCallback(
    async (card: SessionCard, rating: Rating) => {
      // Practice leaves the SRS alone: rating a card early would advance
      // its stage and push its real review out.
      if (!tokens.idToken || practice) return;
      // Knowledge-transition events piggyback the rating (batched,
      // fire-and-forget): easy → marked_known, hard → marked_unknown.
      if (rating === "easy") {
        vocabularyActivityLogger.logMarkedKnown(cardWord(card), card.p_tag, cardTags(card));
      } else if (rating === "hard") {
        vocabularyActivityLogger.logMarkedUnknown(cardWord(card), card.p_tag, cardTags(card));
      }
      try {
        if (card.deckType === "mining") {
          const id = (card.data as VocabCardData).id;
          if (!id) {
            // No PATCH target - surface it instead of losing the rating silently
            console.error("Mining card without id - rating not saved:", cardWord(card));
            return;
          }
          await makeAuthenticatedRequest(
            "PATCH",
            `/f-api/v1/text-parser-words/${id}`,
            tokens.idToken,
            { difficulty: rating }
          );
          return;
        }
        const identifier =
          card.deckType === "kanji"
            ? { kanji: (card.data as KanjiCardData).kanji }
            : card.deckType === "grammar"
              ? { title: (card.data as GrammarCardData).title }
              : { vocabulary_original: (card.data as VocabCardData).vocabulary_original };
        await makeAuthenticatedRequest("POST", "/f-api/v1/flashcard", tokens.idToken, {
          userId: user?.sub || "",
          difficulty: rating,
          collectionName: card.collectionName,
          p_tag: card.p_tag,
          s_tag: card.s_tag,
          ...identifier,
        });
      } catch (err) {
        console.error("Failed to store flashcard state:", err);
      }
    },
    [tokens.idToken, user?.sub, practice]
  );

  const advance = useCallback(() => {
    const queue = cardsRef.current;
    if (!queue) return;
    setFlipped(false);
    if (indexRef.current >= queue.length - 1) {
      setSessionDone(true);
    } else {
      setCurrentIndex(indexRef.current + 1);
    }
  }, []);

  /** Rate = save + auto-advance (brief delay so the button pulse is visible). */
  const rate = useCallback(
    (rating: Rating) => {
      if (!currentCard || advanceLock.current) return;
      advanceLock.current = true;
      // Re-rating the same card with the SAME rating (Back → re-click) must
      // not advance the SRS twice; a CHANGED rating is a deliberate
      // correction and does write again.
      const alreadyRated = ratings[currentIndex];
      setRatings((prev) => ({ ...prev, [currentIndex]: rating }));
      ratedIdentities.current.add(cardIdentity(currentCard));
      if (alreadyRated !== rating) saveRating(currentCard, rating);
      // "hard" queues the card for one re-drill at the end of the session
      if (rating === "hard") {
        const key = cardIdentity(currentCard);
        const n = redrillCounts.current[key] ?? 0;
        if (n < 1) {
          redrillCounts.current[key] = n + 1;
          setRedrillCards((prevCards) => [...prevCards, currentCard]);
        }
      }
      setTimeout(() => {
        advance();
        advanceLock.current = false;
      }, 220);
    },
    [currentCard, currentIndex, ratings, saveRating, advance]
  );

  /** Skip = advance without saving. */
  const skip = useCallback(() => {
    if (advanceLock.current || !cards) return;
    advance();
  }, [cards, advance]);

  const prev = useCallback(() => {
    if (advanceLock.current) return;
    setFlipped(false);
    setSessionDone(false);
    setCurrentIndex((i) => Math.max(0, i - 1));
  }, []);

  const flip = useCallback(() => {
    // Hiding the answer of a card that opened answer-side up says "quiz me
    // first" - remember it for the next new cards (the header's New chip
    // shows the choice and switches it back).
    if (flipped && studyMode === "recall" && newCardSide === "answer" && isLessonCard(currentCard)) {
      saveNewCardSide("question");
    }
    // First reveal of a card → card_flip event (fire-and-forget through the
    // logger's batch queue; anonymous-safe). Flipping back and forth doesn't
    // re-log.
    if (!flipped && currentCard) {
      const key = cardIdentity(currentCard);
      if (!revealedCards.current.has(key)) {
        revealedCards.current.add(key);
        vocabularyActivityLogger.logCardFlip(cardWord(currentCard), currentCard.p_tag, cardTags(currentCard));
      }
    }
    setFlipped((f) => !f);
  }, [flipped, currentCard, studyMode, newCardSide, isLessonCard, saveNewCardSide]);

  /** Change the side new cards open on, and show the current lesson card that side. */
  const setNewCardSide = useCallback(
    (side: NewCardSide) => {
      saveNewCardSide(side);
      if (studyMode === "recall" && isLessonCard(currentCard)) setFlipped(side === "answer");
    },
    [saveNewCardSide, studyMode, isLessonCard, currentCard]
  );

  const summary: SessionSummaryData = useMemo(() => {
    const rated: Record<Rating, number> = { easy: 0, medium: 0, hard: 0 };
    Object.values(ratings).forEach((r) => {
      rated[r] += 1;
    });
    const total = cards?.length ?? 0;
    return {
      total,
      rated,
      skipped: Math.max(0, total - rated.easy - rated.medium - rated.hard),
    };
  }, [ratings, cards]);

  // A completed session with at least one rating counts as study activity -
  // this also records today's login for streak purposes (backend upserts it).
  const activityTracked = useRef(false);
  useEffect(() => {
    if (!sessionDone) {
      activityTracked.current = false;
      return;
    }
    const reviewed = summary.rated.easy + summary.rated.medium + summary.rated.hard;
    if (activityTracked.current || reviewed === 0 || !tokens.idToken) return;
    activityTracked.current = true;
    // Daily-quest reviews counter: activity-breakdown has no per-day split,
    // so today's local count lives in localStorage (read by useDailyQuest).
    try {
      const d = new Date();
      const dayKey = `reviewsDone:${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const prevCount = parseInt(localStorage.getItem(dayKey) || "0", 10) || 0;
      localStorage.setItem(dayKey, String(prevCount + reviewed));
    } catch {}
    const activityType =
      (source.kind === "deck" && source.deck.deckType === "grammar") ||
      (source.kind === "queue" && source.scope?.deck === "grammars")
        ? "grammar"
        : "vocabulary";
    makeAuthenticatedRequest("POST", "/f-api/v1/track-activity", tokens.idToken, {
      activityType,
      count: reviewed,
    })
      // Streak credit lands with track-activity - refetch so the recap's
      // "Day N secured" line can confirm it (W6.1).
      .then(() => refreshStreak())
      .catch((err) => console.error("Failed to track review activity:", err));
    // Reviews changed SRS state server-side - refresh due counts and drop
    // the known-words cache so coverage numbers move on next read.
    refreshSrsDue();
    notifyWordStatusWritten();
    // A mixed queue may have rated grammar cards too: drop grammar status.
    invalidateGrammarStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionDone, summary, tokens.idToken]);

  // Cards still waiting beyond this session, shown on the completion
  // screen (the session-end effect above refreshes the shared due count).
  const moreWaiting = sessionDone
    ? cardsStillWaiting(source, srsDue, overflow, typeof raw?.dueWaiting === "number" ? raw.dueWaiting : undefined)
    : 0;

  return {
    cards,
    currentCard,
    currentIndex,
    currentRating: ratings[currentIndex],
    flipped,
    flip,
    setFlipped,
    studyMode,
    setStudyMode,
    newCardSide,
    setNewCardSide,
    /** The current card is a never-rated (lesson) card. */
    currentIsLesson: isLessonCard(currentCard),
    rate,
    skip,
    prev,
    sessionDone,
    summary,
    moreWaiting,
    continueSession,
    resetSession,
    loading: (!cards && !error) || isValidating,
    error,
    retry: () => mutate(),
  };
}
