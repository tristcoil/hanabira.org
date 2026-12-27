"use client";

import { useCallback, useEffect, useState } from "react";

import type { StudyLang } from "@/lib/studyLang";
import { vocabularyActivityLogger, type ActivityOpts } from "@/utils/vocabularyActivityLogger";
import { quizItemEvidence } from "./quizEvidence";

// Persistent, anonymous quiz progress. One store for all quiz pages;
// mastery is keyed by content-addressed item keys ("kanji:政", "word:政治")
// so it survives content-pipeline changes and can later feed SRS.

const STORE_KEY = "hanabira_quiz_v1";
const MASTERED_AT = 3; // net first-try corrects (correct - wrong) needed to count as mastered

/** One item's record. `correct` and `attempts` keep their original meaning
 *  (first-try corrects; every answer incl. re-queues) for existing readers;
 *  `seen`/`wrong` count first tries only. All counters only grow, so the
 *  max-per-key sync merge stays valid. */
export interface MasteryEntry {
  correct: number;
  attempts: number;
  seen?: number;
  wrong?: number;
}

/** First-try numbers, derived for entries written before `seen`/`wrong` existed. */
export function firstTry(m: MasteryEntry | undefined): { seen: number; correct: number; wrong: number } {
  if (!m) return { seen: 0, correct: 0, wrong: 0 };
  if (m.seen !== undefined) return { seen: m.seen, correct: m.correct, wrong: m.wrong ?? 0 };
  // Legacy: every first-try miss also produced a re-queued answer, so the
  // non-correct attempts are about two per miss.
  const wrong = Math.round(Math.max(0, m.attempts - m.correct) / 2);
  return { seen: m.correct + wrong, correct: m.correct, wrong };
}

/** Mastered = 3 more first-try rights than first-try misses: a miss costs one. */
export const isMasteredEntry = (m: MasteryEntry | undefined) =>
  !!m && m.correct - (m.seen !== undefined ? m.wrong ?? 0 : 0) >= MASTERED_AT;

export interface QuizStats {
  totalXP: number;
  bestStreak: number;
  dailyStreak: number;
  lastPlayedDay: string; // set on round completion, not page load
  mastery: Record<string, MasteryEntry>;
  /** "<answer>→<picked>" wrong-pick counts - the local half of the personal
   *  Mix-ups card (the server keeps its own via quiz_wrong.confusedWith). */
  confusions: Record<string, number>;
}

const emptyStats: QuizStats = {
  totalXP: 0,
  bestStreak: 0,
  dailyStreak: 0,
  lastPlayedDay: "",
  mastery: {},
  confusions: {},
};

// The learner's local calendar day (a JST evening is not "tomorrow" in UTC).
const dayStr = (d: Date) => d.toLocaleDateString("sv");

const MAX_CONFUSIONS = 200;

export type QuizSlice = Pick<Partial<QuizStats>, "mastery" | "confusions">;

/**
 * Fold a server copy into local stats. Mastery and confusion counts only ever
 * grow, so the merge takes the max per key - never a sum, which would double
 * every answer made on this device before the last sync.
 */
export function mergeQuizSlice(s: QuizStats, remote: QuizSlice): QuizStats {
  const mastery = { ...s.mastery };
  for (const [k, v] of Object.entries(remote.mastery ?? {})) {
    if (!v || typeof v !== "object") continue;
    const m = mastery[k] ?? { correct: 0, attempts: 0 };
    const next: MasteryEntry = {
      correct: Math.max(m.correct, Number(v.correct) || 0),
      attempts: Math.max(m.attempts, Number(v.attempts) || 0),
    };
    const seen = Math.max(m.seen ?? -1, v.seen === undefined ? -1 : Number(v.seen) || 0);
    if (seen >= 0) {
      next.seen = seen;
      next.wrong = Math.max(m.wrong ?? 0, Number(v.wrong) || 0);
    }
    mastery[k] = next;
  }
  const confusions = { ...(s.confusions ?? {}) };
  for (const [k, v] of Object.entries(remote.confusions ?? {})) {
    const n = Number(v) || 0;
    if (n > (confusions[k] ?? 0)) confusions[k] = n;
  }
  return { ...s, mastery, confusions };
}

function addConfusion(s: QuizStats, target: string, picked: string): QuizStats {
  const key = `${target}→${picked}`;
  let confusions: Record<string, number> = { ...(s.confusions || {}), [key]: ((s.confusions || {})[key] || 0) + 1 };
  const keys = Object.keys(confusions);
  if (keys.length > MAX_CONFUSIONS) {
    // Forget the rarest slips first.
    keys.sort((a, b) => confusions[b] - confusions[a]);
    confusions = Object.fromEntries(keys.slice(0, MAX_CONFUSIONS).map((k) => [k, confusions[k]]));
  }
  return { ...s, confusions };
}

/** The persisted stats as they are right now (sync pushes read this, not React state). */
export const readQuizStats = (): QuizStats => load();

function load(): QuizStats {
  if (typeof window === "undefined") return emptyStats;
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return emptyStats;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return emptyStats;
    // Shape-guard: a corrupted field must not crash recordAnswer.
    const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
    const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : 0);
    return {
      ...emptyStats,
      totalXP: num(parsed.totalXP),
      bestStreak: num(parsed.bestStreak),
      dailyStreak: num(parsed.dailyStreak),
      lastPlayedDay: typeof parsed.lastPlayedDay === "string" ? parsed.lastPlayedDay : "",
      mastery: obj(parsed.mastery) as QuizStats["mastery"],
      confusions: obj(parsed.confusions) as QuizStats["confusions"],
    };
  } catch {
    return emptyStats;
  }
}

function save(s: QuizStats) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export function useQuizStore() {
  const [stats, setStats] = useState<QuizStats>(emptyStats);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setStats(load());
    setMounted(true);
  }, []);

  const persist = useCallback((updater: (s: QuizStats) => QuizStats) => {
    setStats((prev) => {
      const next = updater(prev);
      save(next);
      return next;
    });
  }, []);

  const addXP = useCallback(
    (n: number) => persist((s) => ({ ...s, totalXP: s.totalXP + n })),
    [persist]
  );

  const reportStreak = useCallback(
    (streak: number) =>
      persist((s) =>
        streak > s.bestStreak ? { ...s, bestStreak: streak } : s
      ),
    [persist]
  );

  /** Mastery bookkeeping. Only first-try corrects advance mastery.
   *  `confusedWith` (§7 confusion pairs, optional): the distractor word the
   *  user picked on a wrong answer - pages pass it when they can observe the
   *  selection; it rides the quiz_wrong event and is otherwise ignored. */
  const recordAnswer = useCallback(
    (
      itemKey: string,
      correct: boolean,
      isFirstTry: boolean,
      confusedWith?: string,
      /** `production` = the learner typed the answer; `jlptLevel` e.g. "JLPT_N5";
       *  `lang` the study language; `word` the word an item tests when its
       *  key does not name it (the word behind a kanji item);
       *  `title` the grammar point of a grammar:/listen: item; `source`
       *  "game:<name>" / "lesson" keeps it off the leaderboard counters. */
      opts?: {
        production?: boolean;
        jlptLevel?: string;
        lang?: StudyLang;
        word?: string;
        title?: string;
        source?: string;
      }
    ) => {
      // Quiz accuracy -> vocabulary-activity events (batched, fire-and-forget,
      // anonymous-safe), first try only; quizItemEvidence maps the
      // content-addressed key ("word:政治", "kanji:政") to its plane.
      quizItemEvidence(itemKey, correct, {
        firstTry: isFirstTry,
        lang: opts?.lang,
        level: opts?.jlptLevel,
        confusedWith,
        word: opts?.word,
        production: opts?.production,
        source: opts?.source,
        title: opts?.title,
      });
      // The local Mix-ups half keys confusions by the tested word.
      const word =
        itemKey.startsWith("word:") || itemKey.startsWith("kanji:")
          ? itemKey.slice(itemKey.indexOf(":") + 1)
          : "";
      persist((s) => {
        const m = s.mastery[itemKey] || { correct: 0, attempts: 0 };
        const ft = firstTry(m);
        const base = word && !correct && confusedWith && confusedWith !== word ? addConfusion(s, word, confusedWith) : s;
        return {
          ...base,
          mastery: {
            ...base.mastery,
            [itemKey]: {
              correct: m.correct + (correct && isFirstTry ? 1 : 0),
              attempts: m.attempts + 1,
              seen: ft.seen + (isFirstTry ? 1 : 0),
              wrong: ft.wrong + (!correct && isFirstTry ? 1 : 0),
            },
          },
        };
      });
    },
    [persist]
  );

  /** A wrong pick between look-alikes on a non-vocabulary item (Mix-ups
   *  drill, key "mixup:<slug>"): logged as a confusion pair locally on every
   *  pick, and to the server only on the item's first try (a retry after a
   *  miss is not fresh evidence), without touching the item's own mastery. */
  const recordConfusion = useCallback(
    /** `opts` tags the wrong answer like any other evidence (lang; subject
     *  "kanji" when the look-alikes are characters, not words). */
    (target: string, picked: string, firstTry: boolean, opts?: ActivityOpts) => {
      if (!target || !picked || target === picked) return;
      if (firstTry) vocabularyActivityLogger.logQuizWrong(target, "", undefined, picked, opts);
      persist((s) => addConfusion(s, target, picked));
    },
    [persist]
  );

  /** Daily-streak bookkeeping - a "played day" is a completed round. */
  const recordRoundComplete = useCallback(
    () =>
      persist((s) => {
        const today = dayStr(new Date());
        if (s.lastPlayedDay === today) return s;
        const yesterday = dayStr(new Date(Date.now() - 86400000));
        return {
          ...s,
          lastPlayedDay: today,
          dailyStreak: s.lastPlayedDay === yesterday ? s.dailyStreak + 1 : 1,
        };
      }),
    [persist]
  );

  /** Merge a server copy (cross-device sync) into the local store. */
  const mergeRemote = useCallback((remote: QuizSlice) => persist((s) => mergeQuizSlice(s, remote)), [persist]);

  const isMastered = useCallback(
    (itemKey: string) => isMasteredEntry(stats.mastery[itemKey]),
    [stats.mastery]
  );

  const masteredCount = useCallback(
    (itemKeys: string[]) => itemKeys.filter(isMastered).length,
    [isMastered]
  );

  return {
    stats,
    mounted,
    addXP,
    reportStreak,
    recordAnswer,
    recordConfusion,
    recordRoundComplete,
    mergeRemote,
    isMastered,
    masteredCount,
  };
}

export type QuizStoreApi = ReturnType<typeof useQuizStore>;
