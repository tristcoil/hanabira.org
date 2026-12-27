/**
 * Vacation periods as Account > Vacation shows them. The server counts UTC
 * days (flask modules/login_streak.py), so status and action are decided on
 * the UTC day, exactly as GET and DELETE /f-api/v1/vacation-mode decide
 * them; only the labels are formatted for the learner. Tolerates the older
 * server: a bare array, no `status`, no `action`, no allowance.
 */

export type VacationStatus = "upcoming" | "active" | "past";

/** What DELETE does today: "end_early" ends a running vacation yesterday, "cancel" removes it. */
export type VacationAction = "end_early" | "cancel";

export interface VacationPeriod {
  id: string;
  /** Zero-padded "YYYY-MM-DD". */
  startDate: string;
  endDate: string;
  /** The UTC day it was planned, when the server sent createdAt. */
  createdDay: string | null;
  status: VacationStatus;
  /** Null once it is over: its days are streak history and cannot be changed. */
  action: VacationAction | null;
}

export interface VacationAllowance {
  maxDaysPerPeriod: number;
  maxDaysPerYear: number;
  windowDays: number;
  daysUsedLastYear: number;
  daysPlanned: number;
}

export interface VacationList {
  /** Oldest first. */
  periods: VacationPeriod[];
  /** Null from a server without `?include=allowance` (only the 30-day rule applies there). */
  allowance: VacationAllowance | null;
}

/** The longest single period the server accepts. */
export const VACATION_MAX_DAYS = 30;

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-9-5" or "2026-09-05" -> "2026-09-05"; null for anything that is not a calendar day. */
export function normalizeDay(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value.trim());
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${match[1]}-${pad(month)}-${pad(day)}`;
}

/** Today as the server counts it (UTC). */
export function utcDayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Today where the learner is. */
export function localDayKey(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * The first day the form offers as a start: never one the server refuses
 * (before its UTC today) and never one already over where the learner is.
 */
export function earliestStart(now: Date = new Date()): string {
  const utc = utcDayKey(now);
  const local = localDayKey(now);
  return utc > local ? utc : local;
}

/** A day key moved by `days` (negative goes back). */
export function addDays(day: string, days: number): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
}

/** Days from `first` through `last`, both included (0 when last is before first). */
export function daysInclusive(first: string, last: string): number {
  const [a, b] = [first, last].map((day) => {
    const [year, month, date] = day.split("-").map(Number);
    return Date.UTC(year, month - 1, date);
  });
  return b < a ? 0 : Math.round((b - a) / 86_400_000) + 1;
}

/** The server's status split, for a server that does not send `status`. */
export function statusOn(startDate: string, endDate: string, today: string): VacationStatus {
  if (endDate < today) return "past";
  if (startDate > today) return "upcoming";
  return "active";
}

/**
 * DELETE's decision, for a server that does not send `action`: over -> none
 * (409); begun before today -> end early; upcoming or starting today -> cancel.
 */
export function actionOn(startDate: string, endDate: string, today: string): VacationAction | null {
  if (endDate < today) return null;
  return startDate < today ? "end_early" : "cancel";
}

function parsePeriod(raw: unknown, today: string): VacationPeriod | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r._id === "string" ? r._id : typeof r.id === "string" ? r.id : null;
  const startDate = normalizeDay(r.startDate);
  const endDate = normalizeDay(r.endDate);
  if (!id || !startDate || !endDate) return null;
  const status: VacationStatus =
    r.status === "upcoming" || r.status === "active" || r.status === "past" ? r.status : statusOn(startDate, endDate, today);
  // null from the server means "over, nothing to do"; a missing field means an older server
  const action: VacationAction | null =
    r.action === "end_early" || r.action === "cancel" ? r.action : r.action === null ? null : actionOn(startDate, endDate, today);
  const createdDay = typeof r.createdAt === "string" ? normalizeDay(r.createdAt.slice(0, 10)) : null;
  return { id, startDate, endDate, createdDay, status, action };
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function parseAllowance(raw: unknown): VacationAllowance | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const values = {
    maxDaysPerPeriod: count(r.maxDaysPerPeriod),
    maxDaysPerYear: count(r.maxDaysPerYear),
    windowDays: count(r.windowDays),
    daysUsedLastYear: count(r.daysUsedLastYear),
    daysPlanned: count(r.daysPlanned),
  };
  return Object.values(values).every((v) => v !== null) ? (values as VacationAllowance) : null;
}

/**
 * GET /f-api/v1/vacation-mode?include=allowance, old shape (a bare array) or
 * new ({ periods, allowance }). Malformed periods are dropped; a body that is
 * neither shape is rejected (null).
 */
export function parseVacations(raw: unknown, today: string): VacationList | null {
  let list: unknown[];
  let allowance: VacationAllowance | null = null;
  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === "object" && Array.isArray((raw as { periods?: unknown }).periods)) {
    list = (raw as { periods: unknown[] }).periods;
    allowance = parseAllowance((raw as { allowance?: unknown }).allowance);
  } else {
    return null;
  }
  const periods = list
    .map((item) => parsePeriod(item, today))
    .filter((p): p is VacationPeriod => p !== null)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  return { periods, allowance };
}

/**
 * The days a period credits toward the streak today (BE1's rule): from the
 * later of its start and the day it was planned, through its end, never
 * past today. Old documents without createdAt count from their start.
 */
export function creditedDays(period: Pick<VacationPeriod, "startDate" | "endDate" | "createdDay">, today: string): string[] {
  const first = period.createdDay && period.createdDay > period.startDate ? period.createdDay : period.startDate;
  const last = period.endDate < today ? period.endDate : today;
  const days: string[] = [];
  for (let day = first; day <= last; day = addDays(day, 1)) days.push(day);
  return days;
}

export type PlanProblem = "missing" | "too-early" | "order" | "too-long";

/** Why the planned dates cannot be sent yet, or null when they can. */
export function planProblem(
  startDate: string,
  endDate: string,
  earliest: string,
  maxDays: number = VACATION_MAX_DAYS,
): PlanProblem | null {
  const start = normalizeDay(startDate);
  const end = normalizeDay(endDate);
  if (!start || !end) return "missing";
  if (start < earliest) return "too-early";
  if (end < start) return "order";
  if (daysInclusive(start, end) > maxDays) return "too-long";
  return null;
}

/** "28 Dec", with the year when it is not this year's. Read as a calendar date: no time zone shift. */
export function formatDay(day: string, now: Date = new Date(), locale?: string): string {
  const [year, month, date] = day.split("-").map(Number);
  const options: Intl.DateTimeFormatOptions =
    year === now.getFullYear() ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" };
  return new Date(year, month - 1, date).toLocaleDateString(locale, options);
}

/** "Tue 20 Oct": a day of the last week, where the weekday is what the learner remembers. */
export function formatWeekday(day: string, locale?: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" });
}

/** "28 Dec - 4 Jan", or one day. */
export function formatRange(startDate: string, endDate: string, now: Date = new Date(), locale?: string): string {
  return startDate === endDate
    ? formatDay(startDate, now, locale)
    : `${formatDay(startDate, now, locale)} - ${formatDay(endDate, now, locale)}`;
}
