/**
 * Recent activity, read honestly. /f-api/v1/recent-activity mixes rows with
 * a real time (word statuses, subtitle downloads) and rows that only know
 * their UTC day (flip counts, words marked known): a day row says "Today" or
 * "Oct 21", never "13 h ago" measured from UTC midnight. Login rows are page
 * loads, not learning, so the timeline leaves them out.
 *
 * activity-breakdown sums mixed units: listening and reading carry minutes,
 * the rest count cards or exercises. Each kind keeps its own unit.
 */

import { dayKeyOf, addDays, formatDay, parseServerTime, todayKey } from "../localDate";

// 29 days back plus today = the last 30 UTC days (the server's window is inclusive)
export const ACTIVITY_BREAKDOWN_ENDPOINT = "/f-api/v1/activity-breakdown?days=29";

export interface Activity {
  type: string;
  icon: string;
  title: string;
  description: string;
  timestamp: string;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Shape guard; rows without a title are dropped. */
export function parseActivities(raw: unknown): Activity[] | null {
  const list = (raw as { activities?: unknown } | null)?.activities;
  if (!Array.isArray(list)) return null;
  const out: Activity[] = [];
  for (const item of list) {
    const a = item as Record<string, unknown> | null;
    if (!a || !str(a.title)) continue;
    out.push({ type: str(a.type), icon: str(a.icon), title: str(a.title), description: str(a.description), timestamp: str(a.timestamp) });
  }
  return out;
}

const DAY_ROWS = new Set(["login", "card_flip", "vocab_known"]);

/** The rows a learning timeline shows (no login rows). */
export function learningActivities(list: readonly Activity[]): Activity[] {
  return list.filter((a) => a.type !== "login");
}

/** "Reviewed 40 cards" counts every flip surface: it reads "40 cards flipped". */
export function activityTitle(a: Activity): string {
  if (a.type === "card_flip") {
    const m = /^Reviewed ([\d,]+) cards?$/.exec(a.title);
    if (m) return `${m[1]} card${m[1] === "1" ? "" : "s"} flipped`;
  }
  return a.title;
}

/** When it happened, in the unit the row actually has. */
export function activityWhen(a: Activity, now: Date = new Date()): string {
  const at = parseServerTime(a.timestamp);
  if (!at) return "";
  if (DAY_ROWS.has(a.type)) {
    const day = dayKeyOf(at);
    const today = todayKey(now);
    if (day === today) return "Today";
    if (day === addDays(today, -1)) return "Yesterday";
    return formatDay(day, "short");
  }
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  if (hours < 48) return "Yesterday";
  return at.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export type ActivityKind = "listening" | "reading" | "vocabulary" | "grammar" | "srs";

export type Breakdown = Record<ActivityKind, { count: number; duration: number }>;

const KINDS: readonly ActivityKind[] = ["listening", "reading", "vocabulary", "grammar", "srs"];

export function parseBreakdown(raw: unknown): Breakdown | null {
  const body = (raw as { breakdown?: unknown } | null)?.breakdown;
  if (!body || typeof body !== "object") return null;
  const out = {} as Breakdown;
  for (const kind of KINDS) {
    const entry = (body as Record<string, { count?: unknown; duration?: unknown } | undefined>)[kind];
    const count = typeof entry?.count === "number" && entry.count > 0 ? entry.count : 0;
    const duration = typeof entry?.duration === "number" && entry.duration > 0 ? entry.duration : 0;
    out[kind] = { count, duration };
  }
  return out;
}

/** "45 min", "2 h", "2 h 10 min". */
export function formatMinutes(total: number): string {
  const minutes = Math.round(total);
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

const KIND_LABEL: Record<ActivityKind, string> = {
  listening: "Listening",
  reading: "Reading",
  vocabulary: "Vocabulary",
  grammar: "Grammar",
  srs: "Kanji SRS",
};

/** Listening and reading are timed; the rest count items (cards, exercises, lessons). */
const TIMED: Record<ActivityKind, boolean> = { listening: true, reading: true, vocabulary: false, grammar: false, srs: false };

export interface KindTotal {
  kind: ActivityKind;
  label: string;
  value: string;
}

export function kindTotals(breakdown: Breakdown): KindTotal[] {
  const out: KindTotal[] = [];
  for (const kind of KINDS) {
    const { count, duration } = breakdown[kind];
    let value = "";
    if (TIMED[kind] && duration > 0) value = formatMinutes(duration);
    else if (count > 0) value = TIMED[kind] ? `${count.toLocaleString("en-US")} day${count === 1 ? "" : "s"}` : `${count.toLocaleString("en-US")} item${count === 1 ? "" : "s"}`;
    if (value) out.push({ kind, label: KIND_LABEL[kind], value });
  }
  return out;
}
