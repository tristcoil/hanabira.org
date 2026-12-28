
/**
 * Guided-path progress: device-first (localStorage), merged with the account
 * when signed in (syncPathWithAccount).
 */

import {
  CURRICULUM,
  allUnitsFor,
  langOfUnit,
  type PathLang,
} from "@/content/curriculum/registry";
import { type Stage } from "@/content/curriculum/ja";

/** The signed-in account id, or null for a guest (see components/AccountBoundary). */
export type Owner = string | null;

const PROGRESS_KEYS: Record<PathLang, string> = {
  ja: "hanabira-path-progress",
};
const PROFILE_KEYS: Record<PathLang, string> = {
  ja: "hanabira-path-profile",
};

export interface PathProfile {
  /** 0 = absolute beginner, 1 = knows kana, 2 = basic grammar, 3 = can follow slow speech */
  level: 0 | 1 | 2 | 3;
  goal?: string;
  minutesPerDay?: number;
  startedAt: string;
}

export type ProgressMap = Record<string, string>; // unitId -> ISO completion time

function safeRead<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function safeWrite(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export const getProfile = (lang: PathLang = "ja", owner?: Owner): PathProfile | null =>
  safeRead<PathProfile>(PROFILE_KEYS[lang]);

export function setProfile(
  profile: Omit<PathProfile, "startedAt">,
  lang: PathLang = "ja",
  owner?: Owner
): PathProfile {
  const existing = getProfile(lang, owner);
  const full: PathProfile = { ...profile, startedAt: existing?.startedAt ?? new Date().toISOString() };
  
  safeWrite(PROFILE_KEYS[lang], full);
  schedulePathPush(lang);
  return full;
}

export const getProgress = (lang: PathLang = "ja", owner?: Owner): ProgressMap =>
  safeRead<ProgressMap>(PROGRESS_KEYS[lang]) ?? {};

export const isUnitComplete = (unitId: string, owner?: Owner): boolean =>
  Boolean(getProgress(langOfUnit(unitId), owner)[unitId]);

export function markUnitComplete(unitId: string, owner?: Owner): void {
  const lang = langOfUnit(unitId);
  const progress = { ...getProgress(lang, owner) };
  if (progress[unitId]) return; // idempotent
  progress[unitId] = new Date().toISOString();
  writeProgress(lang, progress, owner);
  recordPathActivity(lang, owner);
  schedulePathPush(lang);
  const stage = CURRICULUM[lang].find((s) => s.units.some((u) => u.id === unitId));
  if (stage && stageComplete(stage, progress)) {
  }
}

function writeProgress(lang: PathLang, progress: ProgressMap, owner?: Owner) {
  safeWrite(PROGRESS_KEYS[lang], progress);
}

function stageComplete(stage: Stage, progress: ProgressMap): boolean {
  return stage.units.every((u) => Boolean(progress[u.id]));
}

/** A stage's language is derivable from any of its unit ids. */
const stageLang = (stage: Stage): PathLang => langOfUnit(stage.units[0]?.id ?? "");

export function stageProgress(stage: Stage, owner?: Owner): { done: number; total: number } {
  const progress = getProgress(stageLang(stage), owner);
  return {
    done: stage.units.filter((u) => progress[u.id]).length,
    total: stage.units.length,
  };
}

/** First not-yet-completed unit - the "Continue" target. */
export function nextUnit(lang: PathLang = "ja", owner?: Owner) {
  const progress = getProgress(lang, owner);
  return allUnitsFor(lang).find((u) => !progress[u.id]);
}

/**
 * Units a profile level lets the learner skip (e.g. "I can read kana"
 * fast-forwards Stage 0). Skips the curriculum's first stage at level 1 and
 * first two stages at level 2+. Marked without analytics noise.
 */
export function applyLevelSkips(level: PathProfile["level"], lang: PathLang = "ja", owner?: Owner): void {
  if (level < 1) return;
  const progress = { ...getProgress(lang, owner) };
  const skipStages = CURRICULUM[lang].slice(0, level >= 2 ? 2 : 1).map((s) => s.id);
  const now = new Date().toISOString();
  for (const stage of CURRICULUM[lang]) {
    if (!skipStages.includes(stage.id)) continue;
    for (const u of stage.units) progress[u.id] ??= now;
  }
  writeProgress(lang, progress, owner);
  schedulePathPush(lang);
}

// ---------------------------------------------------------------------------
// Day-2 mechanics: activity days, streak, rescue queue
// (docs/BEGINNER_RETENTION_ANALYSIS.md - all local-only by design: a streak
// must never depend on a service being up, and the dashboard's f-api streak
// calc is known-buggy for older gaps.)
// ---------------------------------------------------------------------------

const ACTIVITY_KEY = "learn-activity-days";
const RESCUE_KEYS: Record<PathLang, string> = {
  ja: "learn-rescue",
};
/** Enough for a year-long streak; beyond that we cap rather than grow forever. */
const MAX_ACTIVITY_DAYS = 400;
const MAX_RESCUE_ITEMS = 40;

/** Local calendar day - streaks follow the learner's clock, not UTC. */
function localDay(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function activityDays(lang?: PathLang, owner?: Owner): string[] {
  
  const stored = safeRead<string[]>(ACTIVITY_KEY);
  if (stored?.length) return stored;
  // Learners from before this feature shipped: seed from completion
  // timestamps so their history counts and day one isn't a cold start.
  const days = new Set<string>();
  for (const lang of Object.keys(PROGRESS_KEYS) as PathLang[]) {
    for (const iso of Object.values(getProgress(lang))) {
      const t = new Date(iso);
      if (!Number.isNaN(t.getTime())) days.add(localDay(t));
    }
  }
  return [...days].sort();
}

/** Any path work counts: a lesson, a rescue round, a warm-up. */
export function recordPathActivity(lang?: PathLang, owner?: Owner): void {
  const today = localDay();
  const days = activityDays(lang, owner);
  if (days[days.length - 1] === today) return;
  days.push(today);
  safeWrite(ACTIVITY_KEY, days.slice(-MAX_ACTIVITY_DAYS));
}

/**
 * Consecutive-day run ending today, or ending yesterday (the streak is still
 * alive - today just hasn't happened yet). A gap of 2+ days resets to 0; the
 * UI shows nothing rather than a loss.
 */
export function getPathStreak(lang?: PathLang, owner?: Owner): { days: number; activeToday: boolean } {
  const days = activityDays(lang, owner);
  if (!days.length) return { days: 0, activeToday: false };
  const today = localDay();
  const yesterday = localDay(new Date(Date.now() - 86400000));
  const last = days[days.length - 1];
  const activeToday = last === today;
  if (!activeToday && last !== yesterday) return { days: 0, activeToday: false };
  const set = new Set(days);
  let run = 0;
  let cursor = new Date(activeToday ? Date.now() : Date.now() - 86400000);
  while (set.has(localDay(cursor))) {
    run++;
    cursor = new Date(cursor.getTime() - 86400000);
  }
  return { days: run, activeToday };
}

/** Whole days since the last path activity; null = never active. */
export function daysSinceLastActivity(lang?: PathLang, owner?: Owner): number | null {
  const days = activityDays(lang, owner);
  if (!days.length) return null;
  const last = days[days.length - 1];
  const [y, m, d] = last.split("-").map(Number);
  const lastMidnight = new Date(y, m - 1, d).getTime();
  const [ty, tm, td] = localDay().split("-").map(Number);
  const todayMidnight = new Date(ty, tm - 1, td).getTime();
  return Math.round((todayMidnight - lastMidnight) / 86400000);
}

/** What each wizard goal is really about - milestone copy on /learn + wrap. */
export const GOAL_PHRASES: Record<PathLang, Record<string, string>> = {
  ja: {
    "Anime & manga": "anime without subtitles",
    JLPT: "the JLPT exam",
    Travel: "your trip to Japan",
    Conversation: "your first real conversation",
  },
};

/** A drill item the learner got wrong on first try, waiting to be re-won. */
export interface RescueItem {
  unitId: string;
  /** Content-addressed key from the quiz engine, e.g. "word:学生". */
  itemKey: string;
}

export const getRescueItems = (lang: PathLang, owner?: Owner): RescueItem[] =>
  safeRead<RescueItem[]>(RESCUE_KEYS[lang]) ?? [];

/** Queue missed items; newest kept on overflow, one entry per itemKey. */
export function addRescueItems(lang: PathLang, items: RescueItem[], owner?: Owner): void {
  if (!items.length) return;
  const existing = getRescueItems(lang, owner);
  const byKey = new Map(existing.map((r) => [r.itemKey, r]));
  for (const item of items) byKey.set(item.itemKey, item);
  writeRescue(lang, [...byKey.values()].slice(-MAX_RESCUE_ITEMS), owner);
}

export function removeRescueItems(lang: PathLang, itemKeys: string[], owner?: Owner): void {
  const keep = getRescueItems(lang, owner).filter((r) => !itemKeys.includes(r.itemKey));
  writeRescue(lang, keep, owner);
}

function writeRescue(lang: PathLang, rescue: RescueItem[], owner?: Owner) {
  safeWrite(RESCUE_KEYS[lang], rescue);
}


// ---------------------------------------------------------------------------
// Account sync (f-api quiz-progress blob store)
// ---------------------------------------------------------------------------

const SYNC_QUIZ_IDS: Record<PathLang, string> = {
  ja: "learn-path-ja",
};

export type PathSyncState = "synced" | "anonymous";

interface PathBlob {
  progress?: ProgressMap;
  profile?: PathProfile;
}

// Anonymous visitors get one failed /api/token probe per page load, then we
// stop trying - sync silently degrades to local-only.
let authUnavailable = false;
const pushTimers: Partial<Record<PathLang, ReturnType<typeof setTimeout>>> = {};

// Loaded lazily: this module sits in the app-wide layout graph (PathRibbon),
// so a static @/utils/api import would reshuffle shared chunks for every page.
const loadApi = () => import("@/utils/api");

async function getSyncToken(): Promise<string | null> {
  if (authUnavailable || typeof window === "undefined") return null;
  try {
    const { fetchTokensCached, pickBestToken } = await loadApi();
    const token = pickBestToken(await fetchTokensCached());
    if (!token) authUnavailable = true;
    return token || null;
  } catch {
    authUnavailable = true;
    return null;
  }
}

/** Union of unit completions; a unit's first completion time wins. */
function mergeProgress(a: ProgressMap, b: ProgressMap): ProgressMap {
  const merged: ProgressMap = { ...b, ...a };
  for (const [unitId, time] of Object.entries(b)) {
    if (a[unitId] && time < a[unitId]) merged[unitId] = time;
  }
  return merged;
}

async function pushToAccount(token: string, lang: PathLang): Promise<void> {
  const { makeAuthenticatedRequest } = await loadApi();
  const data: PathBlob = { progress: getProgress(lang), profile: getProfile(lang) ?? undefined };
  await makeAuthenticatedRequest("POST", "/f-api/v1/quiz-progress", token, {
    quizId: SYNC_QUIZ_IDS[lang],
    data,
  });
}

/**
 * Pull the account copy, merge it into localStorage, and push back anything
 * the account is missing. Resolves "anonymous" (or on any failure) so callers
 * can fall back to local-only behavior without error handling.
 */
export async function syncPathWithAccount(lang: PathLang = "ja", owner?: Owner): Promise<PathSyncState> {
  const state = await syncPath(lang, owner);
  if (state === "synced") flushGuestWordsOnce(lang);
  return state;
}

/**
 * Lesson words a learner met as a guest sit in this device's flip store
 * until something pushes it. The first successful account sync of a session
 * pushes it once (and tells every knowledge cache), so those words count on
 * the account right after sign-in.
 */
function flushGuestWordsOnce(lang: PathLang): void {
  if (typeof window === "undefined") return;
  const key = `pathBlobFlushed:${lang}`;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {
    return;
  }
  void import("@/features/familiarity/blobSync")
    .then((m) => m.flushBlobPush(lang))
    .catch(() => {});
}

async function syncPath(lang: PathLang, owner?: Owner): Promise<PathSyncState> {
  
  const token = await getSyncToken();
  if (!token) return "anonymous";
  try {
    const { makeAuthenticatedRequest } = await loadApi();
    const res = await makeAuthenticatedRequest(
      "GET",
      `/f-api/v1/quiz-progress?quizId=${SYNC_QUIZ_IDS[lang]}`,
      token
    );
    const remote: PathBlob = res?.data ?? {};
    const remoteProgress = remote.progress ?? {};
    const localProgress = getProgress(lang);
    const merged = mergeProgress(localProgress, remoteProgress);
    safeWrite(PROGRESS_KEYS[lang], merged);
    if (!getProfile(lang) && remote.profile) safeWrite(PROFILE_KEYS[lang], remote.profile);

    const accountMissesUnits = Object.keys(merged).some((id) => !remoteProgress[id]);
    const accountMissesProfile = !remote.profile && Boolean(getProfile(lang));
    if (accountMissesUnits || accountMissesProfile) await pushToAccount(token, lang);
    return "synced";
  } catch {
    return "anonymous";
  }
}

/** Debounced fire-and-forget push after local writes (no-op for anonymous). */
export function schedulePathPush(lang: PathLang = "ja"): void {
  if (typeof window === "undefined" || authUnavailable) return;
  const existing = pushTimers[lang];
  if (existing) clearTimeout(existing);
  pushTimers[lang] = setTimeout(async () => {
    delete pushTimers[lang];
    const token = await getSyncToken();
    if (!token) return;
    try {
      await pushToAccount(token, lang);
    } catch {}
  }, 1500);
}

/**
 * The return warm-up's words: the learner's weak words (leeches, low quiz
 * accuracy) among the path words they have completed come first, then a
 * random fill from the most recent unit. Words due in the SRS are left out:
 * a match round would review them without moving their schedule. Fewer than
 * two words is no round at all.
 */
export function pickWarmupWords<T extends { word: string }>(
  completedVocab: readonly T[],
  recentVocab: readonly T[],
  opts: { weak?: ReadonlySet<string> | null; isDue?: (word: string) => boolean; n?: number; random?: () => number } = {}
): T[] {
  const n = opts.n ?? 5;
  const isDue = opts.isDue ?? (() => false);
  const random = opts.random ?? Math.random;
  const picked: T[] = [];
  const seen = new Set<string>();
  const take = (v: T) => {
    if (picked.length >= n || seen.has(v.word) || isDue(v.word)) return;
    seen.add(v.word);
    picked.push(v);
  };
  if (opts.weak?.size) for (const v of completedVocab) if (opts.weak.has(v.word)) take(v);
  const fill = recentVocab
    .map((v) => ({ v, k: random() }))
    .sort((a, b) => a.k - b.k)
    .map(({ v }) => v);
  for (const v of fill) take(v);
  return picked.length >= 2 ? picked : [];
}
