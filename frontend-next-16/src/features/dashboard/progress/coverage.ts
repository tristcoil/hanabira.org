/**
 * Progress › Understanding reads one coverage-history?days=180 response for
 * the headline, the growth chart and the Level line, so the three always
 * describe the same newest snapshot. This is its shape guard, plus the one
 * "this week" rule every weekly number here uses.
 */

import { addDays, parseDayKey } from "./localDate";

export const COVERAGE_ENDPOINT = "/f-api/v1/coverage-history?days=180";
export const COVERAGE_REFRESH_ENDPOINT = "/f-api/v1/coverage-history/refresh";

export interface CoverageSnapshot {
  /** UTC day key. */
  date: string;
  /** Share of the video corpus in known words, 0-100. */
  pct: number;
  knownWords: number | null;
}

export interface CoverageHistory {
  /** Ascending by date. */
  snapshots: CoverageSnapshot[];
  /** Newest pct (null before the first snapshot). */
  latest: number | null;
  /** Change since the snapshot 7 days back (null without one). */
  delta7d: number | null;
  level: number | null;
  peakLevel: number | null;
  knownWords: number | null;
  provenWords: number | null;
  /** Proven words to the next Level; null at the cap. */
  toNextLevel: number | null;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function parseCoverageHistory(raw: unknown): CoverageHistory | null {
  if (!raw || typeof raw !== "object") return null;
  const body = raw as Record<string, unknown>;
  if (!Array.isArray(body.snapshots)) return null;
  const snapshots: CoverageSnapshot[] = [];
  for (const row of body.snapshots) {
    const r = row as Record<string, unknown> | null;
    const date = parseDayKey(r?.date);
    const pct = num(r?.pct);
    if (!date || pct === null) continue;
    snapshots.push({ date, pct, knownWords: num(r?.knownWords) });
  }
  snapshots.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return {
    snapshots,
    latest: num(body.latest),
    delta7d: num(body.delta7d),
    level: num(body.level),
    peakLevel: num(body.peakLevel),
    knownWords: num(body.knownWords),
    provenWords: num(body.provenWords),
    toNextLevel: num(body.toNextLevel),
  };
}

/**
 * Change over the last week, the server's rule (latest_and_delta in
 * coverage_history.py): the newest value minus the newest value recorded on
 * or before the UTC day a week ago. Null when no value is that old.
 */
export function weeklyChange(rows: readonly { date: string; value: number | null }[], today: string): number | null {
  const valued = rows.filter((r): r is { date: string; value: number } => r.value !== null);
  if (valued.length === 0) return null;
  const newest = valued.reduce((a, b) => (b.date > a.date ? b : a));
  const cutoff = addDays(today, -7);
  let earlier: { date: string; value: number } | null = null;
  for (const row of valued) if (row.date <= cutoff && (!earlier || row.date > earlier.date)) earlier = row;
  if (!earlier) return null;
  return Math.round((newest.value - earlier.value) * 10) / 10;
}

export interface KnownSnapshot {
  date: string;
  known: number;
}

/** Shape guard for knowledge-snapshots: {snapshots: [{date, known, learning}]}. */
export function parseKnownSnapshots(raw: unknown): KnownSnapshot[] | null {
  const list = (raw as { snapshots?: unknown } | null)?.snapshots;
  if (!Array.isArray(list)) return null;
  const rows: KnownSnapshot[] = [];
  for (const row of list) {
    const r = row as Record<string, unknown> | null;
    const date = parseDayKey(r?.date);
    const known = num(r?.known);
    if (date && known !== null) rows.push({ date, known });
  }
  return rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
