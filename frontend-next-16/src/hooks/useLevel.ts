"use client";

/**
 * The learner's Hanabira level, from the server (IDENTITY_AND_COVERAGE plan A5).
 *
 * Before this the level was computed client-side from the known-word cache and
 * only inside the streak popover, so it could never be shown to anyone else
 * and the level-up moment fired only if you happened to click. The server
 * writes `level` and a `peakLevel` ratchet onto the nightly coverage snapshot
 * (modules/coverage_history.py); this hook reads them once per session and
 * shares the result across every mounted consumer, same shape as useSrsDue.
 *
 * Latency is deliberate: the level is up to a day old, because it is computed
 * from the proven-word bar on the same pass that feeds the growth chart, and
 * a public number that can flicker intra-day is worse than one that is a
 * morning late. Knowledge writers that already call
 * /f-api/v1/coverage-history/refresh (the gap panel's harvest) pull it forward.
 *
 * The same response carries the week at a glance (the dashboard's Today):
 * video coverage, its weekly change and the weekly change in known words,
 * so every number on screen comes from one newest snapshot. The request
 * asks for 8 days of snapshots: enough to find the one a week back.
 *
 * Shared browsers: the localStorage mirror is stamped with the account it
 * belongs to. A consumer that passes its `sub` (the dashboard) only ever
 * sees data of that account and fetches with that account's token.
 */

import { useEffect, useState } from "react";
import { fetchTokenForPrincipal, fetchTokensCached, pickBestToken, makeAuthenticatedRequest } from "@/utils/api";
import { isStamped, readRaw, writeOwned } from "@/lib/userScopedStorage";

export interface LevelData {
  /** Today's level on the proven-word bar. */
  level: number;
  /** Highest level ever reached - the ratchet the celebration keys off. */
  peakLevel: number;
  /** Words proven on Hanabira (excludes bulk declarations). */
  provenWords: number;
  /** Private known-word count (includes imports) - shown, never public. */
  knownWords: number | null;
  /** Proven words still needed for the next level; null at the cap. */
  toNextLevel: number | null;
  /** Share of what's said in our Japanese videos that is in words the learner knows (%, newest snapshot). */
  coveragePct?: number | null;
  /** Coverage points gained over the last 7 days (the server's delta7d); null without a week of history. */
  coverageDelta7d?: number | null;
  /** Known words gained over the last 7 days; null without a snapshot from a week ago. */
  knownDelta7d?: number | null;
}

const TTL_MS = 60 * 60 * 1000;
const LS_KEY = "hanabiraLevelData";
const DAYS = 8;
export const LEVEL_ENDPOINT = `/f-api/v1/coverage-history?days=${DAYS}`;

const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

/** UTC calendar day `offset` days from `now`, as the server's snapshot dates spell it (YYYY-MM-DD). */
export function utcDay(now: Date, offset: number): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset)).toISOString().slice(0, 10);
}

/**
 * The change in `field` over the last week: `newest` minus the value on the
 * newest snapshot dated 7 or 8 UTC days ago (the 8-day window this hook asks
 * for). null when there is no such snapshot. One rule for every weekly
 * delta the dashboard shows, whatever window a caller fetched.
 */
export function weeklyDelta(rows: unknown, field: string, newest: number | null, now: Date = new Date()): number | null {
  if (newest === null || !Array.isArray(rows)) return null;
  const cutoff = utcDay(now, -7);
  const floor = utcDay(now, -DAYS);
  let earlier: { date: string; value: number } | null = null;
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const date = (row as Record<string, unknown>).date;
    const value = num((row as Record<string, unknown>)[field]);
    if (typeof date !== "string" || value === null || date > cutoff || date < floor) continue;
    if (!earlier || date > earlier.date) earlier = { date, value };
  }
  return earlier ? newest - earlier.value : null;
}

/** GET /f-api/v1/coverage-history (any `days`) -> LevelData, or null before the first snapshot. */
export function parseLevelResponse(raw: unknown, now: Date = new Date()): LevelData | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const level = num(r.level);
  if (level === null) return null;
  const knownWords = num(r.knownWords);
  const delta = num(r.delta7d);
  return {
    level,
    peakLevel: num(r.peakLevel) ?? level,
    provenWords: num(r.provenWords) ?? 0,
    knownWords,
    toNextLevel: num(r.toNextLevel),
    coveragePct: num(r.latest),
    coverageDelta7d: delta === null ? null : Math.round(delta * 10) / 10,
    knownDelta7d: weeklyDelta(r.snapshots, "knownWords", knownWords, now),
  };
}

/** The subject a token was issued to, or null. */
function subjectOf(token: string): string | null {
  try {
    const payload = token.split(".")[1];
    const parsed = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    return typeof parsed.sub === "string" ? parsed.sub : null;
  } catch {
    return null;
  }
}

let cache: LevelData | null = null;
/** The account `cache` belongs to; null when unknown (a mirror written before stamping). */
let owner: string | null = null;
let fetchedAt = 0;
let hydrated = false;
let inflight: Promise<void> | null = null;
let inflightFor: string | null = null;
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((l) => l());

function readMirror(raw: unknown): { data: LevelData; at: number } | null {
  if (!raw || typeof raw !== "object") return null;
  const { data, at } = raw as { data?: unknown; at?: unknown };
  if (!data || typeof (data as LevelData).level !== "number" || typeof at !== "number") return null;
  return { data: data as LevelData, at };
}

function hydrateFromMirror() {
  hydrated = true;
  const raw = readRaw(LS_KEY);
  const stamped = isStamped(raw);
  const mirror = readMirror(stamped ? raw.value : raw);
  if (!mirror) return;
  cache = mirror.data;
  owner = stamped ? raw.owner : null;
  fetchedAt = mirror.at;
}

function clearMirror() {
  try {
    localStorage.removeItem(LS_KEY);
  } catch {
    /* storage unavailable */
  }
}

async function fetchNow(sub?: string): Promise<void> {
  try {
    const token = sub ? await fetchTokenForPrincipal(sub) : pickBestToken(await fetchTokensCached());
    if (!token) {
      cache = null;
      owner = null;
      clearMirror();
    } else {
      const account = subjectOf(token);
      const data = parseLevelResponse(await makeAuthenticatedRequest("GET", LEVEL_ENDPOINT, token));
      cache = data;
      owner = account;
      if (!data) {
        // No snapshot yet (new account, before the first nightly pass).
        clearMirror();
      } else if (!account || !writeOwned(LS_KEY, account, { data, at: Date.now() })) {
        clearMirror();
      }
    }
  } catch {
    /* keep the last known data; retry after the TTL */
  }
  fetchedAt = Date.now();
}

function ensureFresh(force = false, sub?: string): Promise<void> | void {
  if (!hydrated) hydrateFromMirror();
  const mismatch = Boolean(sub) && owner !== sub;
  if (inflight) {
    if (!mismatch || inflightFor === sub) return inflight;
    // another account's request is running: ask again for this one afterwards
    return inflight.then(() => ensureFresh(false, sub));
  }
  if (!force && !mismatch && fetchedAt !== 0 && Date.now() - fetchedAt < TTL_MS) {
    notify();
    return;
  }
  inflightFor = sub ?? null;
  inflight = fetchNow(sub).finally(() => {
    inflight = null;
    inflightFor = null;
    notify();
  });
  notify();
  return inflight;
}

export function refreshLevel(): Promise<void> {
  return Promise.resolve(ensureFresh(true));
}

/**
 * `sub` (optional): the signed-in account. With it the hook returns only that
 * account's data and fetches with its token; without it (the chrome) it
 * returns whatever was loaded last, as before.
 */
export function useLevel(sub?: string) {
  const [, bump] = useState(0);

  useEffect(() => {
    const listener = () => bump((n) => n + 1);
    listeners.add(listener);
    ensureFresh(false, sub);
    return () => {
      listeners.delete(listener);
    };
  }, [sub]);

  const data = sub && owner !== sub ? null : cache;
  return { data, loading: inflight !== null || fetchedAt === 0, refresh: refreshLevel };
}
