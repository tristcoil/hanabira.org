"use client";

import { useEffect, useState } from "react";
import { useUser } from "@/lib/localUser";
import { useSrsDue } from "@/hooks/useSrsDue";
import { getProfile, getProgress } from "@/lib/path-progress";
import { STUDY_LANGS } from "@/lib/studyLang";
import { fetchTokensCached, pickBestToken } from "@/utils/api";
import { getAllReadingStats, statDate } from "@/features/epub/db";
import { readLastWatched } from "@/features/today/watchEntry";
import { useCached } from "@/features/dashboard/shared/cachedRequest";
import { useOptionalDashboardSession, type DashboardSession } from "@/features/dashboard/shared/session";

export interface QuestItem {
  id: "reviews" | "path" | "immersion" | "vocab";
  done: boolean;
  label: string;
  href: string;
}

export interface DailyQuest {
  items: QuestItem[];
  complete: boolean;
  /** False until the underlying sources resolved, and always for anonymous visitors. */
  ready: boolean;
  /**
   * Distinct words the account met in videos and books today, on any device
   * (lexeme encounters since the UTC day start). null while unknown or when
   * the request failed.
   */
  immersionWords: number | null;
}

/** Today's flip-card activity from the server (the dashboard). */
export interface FlipCounts {
  /** Cards flipped today. */
  flips: number;
  /** Words marked known today. */
  known: number;
  /** Flipped recently enough to get the chip. */
  active: boolean;
}

export interface DailyQuestOptions {
  /**
   * The flip-card chip's counts from the account (the dashboard reads no
   * device counters: on a shared browser they can be another learner's).
   * Omitted: the device's quick_vocab counters, as TodayHero on / reads
   * them. null: not known yet (the quest is not ready).
   */
  flipCounts?: FlipCounts | null;
}

/** Local calendar day (YYYY-MM-DD) used by every quest-related localStorage key. */
export function questDayKey(): string {
  return statDate();
}

const REVIEWS_TARGET = 20;
const IMMERSION_TARGET_MS = 10 * 60 * 1000;
/** A video resumed today counts once it plays past this point (seconds). */
const IMMERSION_VIDEO_S = 2 * 60;
const VOCAB_FLIPS_TARGET = 30;
const VOCAB_KNOWN_TARGET = 5;
/** Words met today on any device (lexeme encounters) that complete Immersion. */
export const IMMERSION_WORDS_TARGET = 50;
const ENCOUNTERS_TODAY = "/f-api/v1/lexeme-encounters/today";
/** Encounters arrive in batches during the day; re-read at most every 5 min. */
const ENCOUNTERS_MAX_AGE_MS = 5 * 60 * 1000;

/** The distinct-word count of /lexeme-encounters/today, or null for any other body. */
export function parseEncountersToday(raw: unknown): number | null {
  const r = raw as { count?: unknown; words?: unknown } | null;
  if (!r || typeof r !== "object") return null;
  if (typeof r.count === "number" && Number.isFinite(r.count)) return Math.max(0, r.count);
  return Array.isArray(r.words) ? r.words.length : null;
}

/** Immersion is done by the device signal OR enough words met today on any device. */
export function immersionDone(deviceDone: boolean, wordsToday: number | null): boolean {
  return deviceDone || (wordsToday ?? 0) >= IMMERSION_WORDS_TARGET;
}

/**
 * The account session for the encounter read: the dashboard shell's inside
 * it, otherwise the visitor's own token (TodayHero on /). null while signed
 * out, so guests send no authenticated request. `pending` while the token
 * is still being fetched.
 */
function useQuestSession(sub: string): { session: DashboardSession | null; pending: boolean } {
  const shell = useOptionalDashboardSession();
  // The token lookup's answer for `sub`: a session, or null when none came.
  const [own, setOwn] = useState<{ sub: string; session: DashboardSession | null } | null>(null);
  useEffect(() => {
    if (shell || !sub) return;
    let alive = true;
    const settle = (idToken: string) => {
      if (alive) setOwn({ sub, session: idToken ? { sub, idToken } : null });
    };
    fetchTokensCached()
      .then((tokens) => settle(pickBestToken(tokens)))
      .catch(() => settle(""));
    return () => {
      alive = false;
    };
  }, [shell, sub]);
  if (shell) return { session: shell, pending: false };
  if (!sub) return { session: null, pending: false };
  if (!own || own.sub !== sub) return { session: null, pending: true };
  return { session: own.session, pending: false };
}

interface LocalSignals {
  reviewsToday: number;
  /** Started a guided path in any language (a profile or a completed unit). */
  pathLearner: boolean;
  pathToday: boolean;
  watchToday: boolean;
  flipsToday: number;
  knownToday: number;
  /** Any lifetime quick_vocab activity - non-flippers keep the 3-chip quest. */
  hasVocabHistory: boolean;
}

/**
 * Daily quest state (W4.1) - pure client-side derivation over the shared SRS
 * due cache, learn-path completion timestamps, epub reading stats, and the
 * continue-watching entry. All "today" checks use the local calendar day.
 *
 * - reviews: shown to learners who own cards (or reviewed today, or whose
 *   counts are unknown); done when the due queue is cleared, or ≥20 reviews
 *   done today (`reviewsDone:<day>` counter written by useReviewSession at
 *   session end - activity-breakdown only aggregates whole lookback windows,
 *   no per-day split).
 * - path: shown to path learners of any language; done when a unit's ISO
 *   completion stamp in any language's ProgressMap is from today
 *   (markUnitComplete already stores it).
 * - immersion: ≥10 min of tracked epub reading today, the listening credit
 *   (5 min of playback today), a video resumed today and played past 2 min
 *   (this device), or ≥50 distinct words met today in videos and books on
 *   any device (GET /lexeme-encounters/today).
 * - vocab: flippers only; ≥30 flips or ≥5 words marked known today.
 */
export function useDailyQuest(options: DailyQuestOptions = {}): DailyQuest {
  const { flipCounts } = options;
  const deviceFlips = flipCounts === undefined;
  const { user } = useUser();
  const sub = user?.sub ?? "";
  const { data: due, loading: dueLoading } = useSrsDue();
  const { session, pending: sessionPending } = useQuestSession(sub);
  const met = useCached<number>(ENCOUNTERS_TODAY, {
    session,
    parse: parseEncountersToday,
    maxAgeMs: ENCOUNTERS_MAX_AGE_MS,
  });
  const [local, setLocal] = useState<LocalSignals | null>(null);
  const [readingMs, setReadingMs] = useState<number | null>(null);
  // Same-tab liveness for the vocab chip: quick_vocab dispatches this on
  // every flip (helpers.bumpGlobalClicks) - re-read the counters so the chip
  // completes live while TodayHero is open.
  const [vocabTick, setVocabTick] = useState(0);
  useEffect(() => {
    if (!deviceFlips) return;
    const bump = () => setVocabTick((t) => t + 1);
    window.addEventListener("globalClicksUpdated", bump);
    return () => window.removeEventListener("globalClicksUpdated", bump);
  }, [deviceFlips]);

  useEffect(() => {
    const today = statDate();

    let reviewsToday = 0;
    try {
      reviewsToday = parseInt(localStorage.getItem(`reviewsDone:${today}`) || "0", 10) || 0;
    } catch {}

    // quick_vocab's daily counters key by UTC date while the quest uses the
    // local calendar day - read both keys and take the max so the chip never
    // blanks around the UTC/local date boundary.
    const utcDay = new Date().toISOString().slice(0, 10);
    const readVocabCounter = (prefix: string) => {
      try {
        return Math.max(
          parseInt(localStorage.getItem(`${prefix}_${utcDay}`) || "0", 10) || 0,
          parseInt(localStorage.getItem(`${prefix}_${today}`) || "0", 10) || 0
        );
      } catch {
        return 0;
      }
    };
    let flipsToday = 0;
    let knownToday = 0;
    let hasVocabHistory = false;
    if (deviceFlips) {
      flipsToday = readVocabCounter("dailyFlipCount");
      knownToday = readVocabCounter("dailyKnownCount");
      try {
        hasVocabHistory =
          (parseInt(localStorage.getItem("globalTotalClicks") || "0", 10) || 0) > 0;
      } catch {}
    }

    // Every path: a lesson completes the quest too.
    const pathLearner = STUDY_LANGS.some(
      (lang) => Boolean(getProfile(lang, sub || null)) || Object.keys(getProgress(lang, sub || null)).length > 0
    );
    const pathToday = STUDY_LANGS.some((lang) =>
      Object.values(getProgress(lang, sub || null)).some((iso) => statDate(new Date(iso)) === today)
    );

    // Opening a video for a second does not count: it has to play past 2 min
    // today, or earn the player's listening credit (5 min of playback).
    let watchToday = false;
    const last = readLastWatched(sub);
    if (last && statDate(new Date(last.updatedAt)) === today && last.position >= IMMERSION_VIDEO_S) {
      watchToday = true;
    }
    try {
      if (localStorage.getItem(`actCredit:listening:${today}`)) watchToday = true;
    } catch {}

    setLocal({ reviewsToday, pathLearner, pathToday, watchToday, flipsToday, knownToday, hasVocabHistory });

    let cancelled = false;
    getAllReadingStats()
      .then((stats) => {
        if (cancelled) return;
        setReadingMs(
          stats.filter((s) => s.date === today).reduce((sum, s) => sum + (s.ms || 0), 0)
        );
      })
      .catch(() => {
        if (!cancelled) setReadingMs(0);
      });
    return () => {
      cancelled = true;
    };
    // `due` in the deps: a finished review session refreshes the shared due
    // cache, which re-reads the local signals here without a remount.
    // `vocabTick`: same-tab flips re-read the vocab counters live.
  }, [user, sub, due, vocabTick, deviceFlips]);

  const reviewsToday = local?.reviewsToday ?? 0;
  // Learners without cards never get a chip they cannot complete; unknown counts keep it.
  const showReviews = !due || due.total > 0 || reviewsToday > 0;
  const reviewsDone =
    Boolean(due && due.total > 0 && due.due === 0) || reviewsToday >= REVIEWS_TARGET;
  const pathDone = Boolean(local?.pathToday);
  const immersionWords = met.data ?? null;
  const immersionComplete = immersionDone(
    (readingMs ?? 0) >= IMMERSION_TARGET_MS || Boolean(local?.watchToday),
    immersionWords
  );

  const flips = deviceFlips ? local?.flipsToday ?? 0 : flipCounts?.flips ?? 0;
  const known = deviceFlips ? local?.knownToday ?? 0 : flipCounts?.known ?? 0;
  const flipper = deviceFlips ? Boolean(local?.hasVocabHistory) || flips > 0 : Boolean(flipCounts?.active) || flips > 0;
  const vocabDone = flips >= VOCAB_FLIPS_TARGET || known >= VOCAB_KNOWN_TARGET;

  const items: QuestItem[] = [
    ...(showReviews ? [{ id: "reviews" as const, done: reviewsDone, label: "Reviews", href: "/japanese/flashcards" }] : []),
    ...(local?.pathLearner ? [{ id: "path" as const, done: pathDone, label: "Lesson", href: "/learn" }] : []),
    { id: "immersion", done: immersionComplete, label: "Immersion", href: "/epub-reader" },
    // Only flippers get the fourth chip - non-vocab users keep the 3-chip quest.
    ...(flipper ? [{ id: "vocab" as const, done: vocabDone, label: "Vocab", href: "/japanese/quick_vocab" }] : []),
  ];

  return {
    items,
    complete: items.every((i) => i.done),
    // The encounter read joins the wait (a failure ends it), so Immersion
    // never flips to done after the checklist painted.
    ready:
      local !== null &&
      readingMs !== null &&
      !dueLoading &&
      flipCounts !== null &&
      !sessionPending &&
      !met.loading,
    immersionWords,
  };
}
