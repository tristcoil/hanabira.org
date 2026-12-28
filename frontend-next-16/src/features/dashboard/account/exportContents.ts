/**
 * What "Download my data" holds. The server half follows account deletion's
 * own manifest (flask modules/data_export.py walks
 * modules/account_deletion.py's lists, so the file holds what "delete my
 * account" would erase); EXPORT_GROUPS describes it for the "What's
 * included" fold in the deletion screen's areas. The browser half is the
 * device-local study data no server call can reach: collected here from
 * localStorage, and never a value another account wrote on a shared
 * browser.
 */

import { isOwnedBy, isStamped } from "@/lib/userScopedStorage";
import { journalDraftKey } from "./journalSync";

export interface ExportGroup {
  title: string;
  detail: string;
}

/** The file's server sections, grouped as account deletion groups them. */
export const EXPORT_GROUPS: readonly ExportGroup[] = [
  {
    title: "Streaks and activity",
    detail: "login days, streak repairs, freezes and vacations, achievements, your activity log, game scores",
  },
  {
    title: "Words",
    detail:
      "saved and mined words, word statuses, flip-card history, knowledge snapshots, video coverage history and plans, word encounters",
  },
  { title: "Flashcards", detail: "your kanji, word and grammar cards with their review state" },
  {
    title: "Library and videos",
    detail:
      "library texts, custom videos and playlists, video progress, YouTube downloads (including ones cleared from your history list), manga shelf and reading, quizzes, poem cards, Interview Dojo",
  },
  {
    title: "Classes",
    detail: "memberships, what you wrote in class, speaking homework transcripts (the audio as links), award cards, nudges and reports about you",
  },
  { title: "Forum", detail: "threads, posts, reactions, subscriptions, reports you filed, notifications, images as links" },
  {
    title: "Plan and payments",
    detail: "membership, grant and payment records carried over from an older Hanabira server, if any (never card details)",
  },
  { title: "Profile and settings", detail: "profile and leaderboard name, learning journal, reminder and email preferences" },
  { title: "Usage", detail: "how much of each AI and text-recognition limit you used, and which features you used when" },
];

/** The browser half, in words. */
export const LOCAL_EXPORT_SUMMARY =
  "From this browser: your guided path and study language, the last video you watched, review and flip counts, reading time, your journal draft, transcript notes, saved sentences and words, drawing practice.";

/** What stays out, in words (the file's exportCoverage section lists each collection and why). */
export const EXPORT_LEFT_OUT =
  "Left out: caches rebuilt from your data, records that belong to a class or school, and the AI service's own usage log. Codes and push keys read [redacted]; the file's exportCoverage section lists everything.";

/** Device-local keys worth carrying to a new device. jlptStats is gone: nothing writes it any more. */
export const LOCAL_EXPORT_KEYS: readonly string[] = [
  "hanabira-path-progress",
  "hanabira-path-progress-ko",
  "hanabira-path-progress-zh",
  "hanabira-path-profile",
  "hanabira-path-profile-ko",
  "hanabira-path-profile-zh",
  "hanabira-path-lang",
  "continueWatching",
  "globalTotalClicks",
  "pageTime",
  "pageTimeToday",
  "pageTimeDate",
  "knownWordCounts",
  "knownWordCountsKo",
  "knownWordCountsZh",
  "mySentences",
  "myWords",
];

/** Families of device-local keys (one per day, video or setting). */
export const LOCAL_EXPORT_PREFIXES: readonly string[] = [
  "reviewsDone:",
  "dailyFlipCount_",
  "dailyKnownCount_",
  "transcript-notes-",
  "drawing-",
];

/** The journal draft's name in the file (its storage key carries the account id). */
export const JOURNAL_EXPORT_NAME = "learningJournalDraft";

export type StorageLike = Pick<Storage, "length" | "key" | "getItem">;

function decode(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

/**
 * This browser's study data for the export. A stamped value counts only
 * when this account wrote it (and is exported unwrapped); one stamped by
 * another account is left out. Unstamped values have no known owner and are
 * device data, exported as they are.
 */
export function collectLocalData(storage: StorageLike | null, sub: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!storage) return out;
  const journalKey = sub ? journalDraftKey(sub) : null;
  let keys: string[] = [];
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key !== null) keys.push(key);
    }
  } catch {
    keys = [];
  }
  for (const key of keys.sort()) {
    const wanted =
      key === journalKey || LOCAL_EXPORT_KEYS.includes(key) || LOCAL_EXPORT_PREFIXES.some((prefix) => key.startsWith(prefix));
    if (!wanted) continue;
    let raw: string | null = null;
    try {
      raw = storage.getItem(key);
    } catch {
      raw = null;
    }
    if (raw === null) continue;
    const value = decode(raw);
    const owned = isOwnedBy(value, sub);
    if (owned === false) continue;
    const name = key === journalKey ? JOURNAL_EXPORT_NAME : key;
    out[name] = owned === true && isStamped(value) ? value.value : value;
  }
  return out;
}
