/**
 * Day keys for Progress. The server credits study days in UTC ("2026-10-23"
 * is a UTC day, login_streak.py), so the calendar, the week strip and the
 * weekly bars are keyed exactly the same way: keys are built from UTC dates
 * and formatted with UTC parts. Local midnight passed through toISOString()
 * shifted every day by one east of UTC and lost today's study.
 *
 * Also here: parsing date-only strings and naive server datetimes, and the
 * state of each day (active, saved by a freeze or repair, vacation, missed).
 */

const DAY_MS = 86_400_000;
const KEY_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

const pad = (n: number) => String(n).padStart(2, "0");

/** The UTC day key of an instant. */
export function dayKeyOf(date: Date): string {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Today as the server counts it (the UTC day). */
export function todayKey(now: Date = new Date()): string {
  return dayKeyOf(now);
}

/**
 * A "YYYY-MM-DD" value as a canonical, zero-padded key, or null. Old server
 * documents can be unpadded ("2026-9-5"); anything that is not a real
 * calendar day is rejected, never guessed.
 */
export function parseDayKey(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const m = KEY_RE.exec(raw.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return dayKeyOf(date);
}

function keyToMs(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDays(key: string, days: number): string {
  return dayKeyOf(new Date(keyToMs(key) + days * DAY_MS));
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((keyToMs(to) - keyToMs(from)) / DAY_MS);
}

/** 0 = Monday ... 6 = Sunday (ISO weeks, as the server's weekly streak). */
export function isoWeekday(key: string): number {
  return (new Date(keyToMs(key)).getUTCDay() + 6) % 7;
}

/** The Monday of the week holding `key`. */
export function weekStart(key: string): string {
  return addDays(key, -isoWeekday(key));
}

/** The seven keys of the week holding `key`, Monday first. */
export function weekDays(key: string): string[] {
  const monday = weekStart(key);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function yearOf(key: string): number {
  return Number(key.slice(0, 4));
}

/**
 * A day key for people: "Thu 22 Oct" (weekday), "Oct 22" (short),
 * "22 Oct 2026" (long) or "May 2024" (month). Built from fixed English
 * names in UTC, so it never shifts with the viewer's timezone.
 */
export function formatDay(key: string, style: "weekday" | "short" | "long" | "month" = "weekday"): string {
  const date = new Date(keyToMs(key));
  const day = date.getUTCDate();
  const month = MONTHS[date.getUTCMonth()];
  switch (style) {
    case "weekday":
      return `${WEEKDAYS[isoWeekday(key)]} ${day} ${month}`;
    case "short":
      return `${month} ${day}`;
    case "long":
      return `${day} ${month} ${date.getUTCFullYear()}`;
    case "month":
      return `${month} ${date.getUTCFullYear()}`;
  }
}

export function weekdayLetter(key: string): string {
  return WEEKDAYS[isoWeekday(key)].charAt(0);
}

/**
 * A server timestamp as a Date, or null. Date-only strings are that UTC
 * day's midnight; datetimes without an offset are UTC (flask serializes
 * naive utcnow() values), never the viewer's local time.
 */
export function parseServerTime(raw: unknown): Date | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const value = raw.trim();
  const dayOnly = parseDayKey(value);
  if (dayOnly) return new Date(keyToMs(dayOnly));
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return null;
  const hasOffset = /(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(value);
  const date = new Date(hasOffset ? value : `${value}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

// ---------------------------------------------------------------------------
// Day states
// ---------------------------------------------------------------------------

export interface LoginDayInput {
  date: string;
  count: number;
}

/** A vacation period as the server stores it (all keys canonical). */
export interface VacationSpan {
  start: string;
  end: string;
  /** UTC day the vacation was planned: it never covers a day before that. */
  created: string | null;
}

export interface StreakInput {
  logins: LoginDayInput[];
  repairedDates: string[];
  freezeDates: string[];
  vacations?: VacationSpan[];
}

/** Every day that means something on the calendar, split by why. */
export interface StreakMarks {
  /** Days with study activity (a login day on the server). */
  active: Set<string>;
  repaired: Set<string>;
  frozen: Set<string>;
  /** Vacation days that have arrived (the streak counts them). */
  vacation: Set<string>;
  /** Vacation days still ahead. */
  planned: Set<string>;
  /** The first day with any mark, or null for a new account. */
  first: string | null;
}

// a vacation is at most 30 days; a corrupt document must not loop for years
const MAX_SPAN_DAYS = 400;

/** The days of a vacation from `from` through `to` (both clipped to the period). */
function spanDays(span: VacationSpan, from: string | null, to: string | null): string[] {
  let first = span.start;
  if (span.created && span.created > first) first = span.created;
  if (from && from > first) first = from;
  let last = span.end;
  if (to && to < last) last = to;
  const out: string[] = [];
  for (let day = first; day <= last && out.length < MAX_SPAN_DAYS; day = addDays(day, 1)) out.push(day);
  return out;
}

/**
 * The calendar's marks, with the server's crediting rules: a vacation counts
 * from the later of its start and the day it was planned, and only once its
 * days have arrived (vacation_credit_days in login_streak.py).
 */
export function buildMarks(input: StreakInput, today: string): StreakMarks {
  const keys = (list: unknown[]) => list.map(parseDayKey).filter((k): k is string => k !== null);
  const active = new Set(keys(input.logins.map((l) => l.date)));
  const repaired = new Set(keys(input.repairedDates));
  const frozen = new Set(keys(input.freezeDates));
  const vacation = new Set<string>();
  const planned = new Set<string>();
  for (const span of input.vacations ?? []) {
    spanDays(span, null, today).forEach((d) => vacation.add(d));
    spanDays(span, addDays(today, 1), null).forEach((d) => planned.add(d));
  }
  let first: string | null = null;
  for (const set of [active, repaired, frozen, vacation]) {
    for (const day of set) if (first === null || day < first) first = day;
  }
  return { active, repaired, frozen, vacation, planned, first };
}

export type DayState =
  | "active"
  | "repaired"
  | "frozen"
  | "vacation"
  /** today, not credited yet */
  | "pending"
  | "missed"
  /** before the account's first day */
  | "before"
  | "planned"
  | "future";

export function dayState(key: string, marks: StreakMarks, today: string): DayState {
  if (key > today) return marks.planned.has(key) ? "planned" : "future";
  if (marks.active.has(key)) return "active";
  if (marks.repaired.has(key)) return "repaired";
  if (marks.frozen.has(key)) return "frozen";
  if (marks.vacation.has(key)) return "vacation";
  if (key === today) return "pending";
  if (marks.first === null || key < marks.first) return "before";
  return "missed";
}

/** States the streak counts as a day kept. */
export function isCredited(state: DayState): boolean {
  return state === "active" || state === "repaired" || state === "frozen" || state === "vacation";
}


/** What a day was, in words ("active", "saved by a freeze"...). */
export const DAY_STATE_LABEL: Record<DayState, string> = {
  active: "active",
  repaired: "saved by a repair",
  frozen: "saved by a freeze",
  vacation: "vacation",
  pending: "today, not studied yet",
  missed: "no study",
  before: "before you started",
  planned: "vacation planned",
  future: "not yet",
};

export interface WeekTally {
  monday: string;
  active: number;
  /** Repaired, frozen or vacation days. */
  protectedDays: number;
  /** Days up to today in this week. */
  elapsed: number;
}

export function weekTally(monday: string, marks: StreakMarks, today: string): WeekTally {
  let active = 0;
  let protectedDays = 0;
  let elapsed = 0;
  for (let i = 0; i < 7; i++) {
    const day = addDays(monday, i);
    if (day > today) break;
    elapsed += 1;
    const state = dayState(day, marks, today);
    if (state === "active") active += 1;
    else if (isCredited(state)) protectedDays += 1;
  }
  return { monday, active, protectedDays, elapsed };
}

/**
 * Week columns for a calendar: `count` Mondays ending with the week of
 * `today` (oldest first), so the newest week sits at the right edge.
 */
export function recentWeeks(today: string, count: number): string[] {
  const current = weekStart(today);
  return Array.from({ length: count }, (_, i) => addDays(current, (i - count + 1) * 7));
}

/** Mondays of every week that touches `from`..`to`. */
export function weeksBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let monday = weekStart(from); monday <= to; monday = addDays(monday, 7)) out.push(monday);
  return out;
}
