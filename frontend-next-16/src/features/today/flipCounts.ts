/**
 * The Flip cards chip of the dashboard's checklist, from the account's own
 * per-day activity (GET /f-api/v1/vocabulary-activity/stats) instead of the
 * device counters (dailyFlipCount_*, globalTotalClicks), which on a shared
 * browser can be another learner's. The server keys days in UTC and the
 * checklist in local time, so today is the larger of the two days, the same
 * leniency the device counters had.
 */

import type { FlipCounts } from "@/features/quest/useDailyQuest";

/** A week of days: whoever flipped in it is a flipper and gets the chip. */
export const FLIP_STATS_ENDPOINT = "/f-api/v1/vocabulary-activity/stats?days=7";

export interface FlipDay {
  /** "YYYY-MM-DD", UTC. */
  date: string;
  flips: number;
  known: number;
}

const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/** { data: [{ date, totalFlips, newKnownWords }] } -> days; null when the body is not that shape. */
export function parseFlipDays(raw: unknown): FlipDay[] | null {
  const data = (raw as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return null;
  const days: FlipDay[] = [];
  for (const row of data) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    if (typeof r.date !== "string") continue;
    days.push({ date: r.date, flips: count(r.totalFlips), known: count(r.newKnownWords) });
  }
  return days;
}

const dayKey = (d: Date, utc: boolean) =>
  utc
    ? d.toISOString().slice(0, 10)
    : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Today's counts (local day or UTC day, whichever is larger) and whether the week had any flips. */
export function flipCountsFor(days: FlipDay[], now: Date = new Date()): FlipCounts {
  const today = new Set([dayKey(now, false), dayKey(now, true)]);
  let flips = 0;
  let known = 0;
  for (const day of days) {
    if (!today.has(day.date)) continue;
    flips = Math.max(flips, day.flips);
    known = Math.max(known, day.known);
  }
  return { flips, known, active: days.some((day) => day.flips > 0) };
}
