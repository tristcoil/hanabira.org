/**
 * Account > Streak protection, as pure rules: the freeze allowance from
 * /f-api/v1/user-data, the missed days /repair-streak/check-eligibility
 * reports (real gaps only since BE1), grouped into runs, what repairing one
 * run reconnects, and how to read a refused repair. Day keys are UTC, as the
 * server counts them.
 */

import { addDays, creditedDays, normalizeDay, type VacationPeriod } from "./vacationRules";

export interface FreezeAllowance {
  used: number;
  max: number;
  remaining: number;
  /** Null from a server older than BE1, whose countdown ran from the best streak. */
  currentStreak: number | null;
  nextMilestone: number;
  daysToNextMilestone: number;
}

const whole = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;

/** GET /f-api/v1/user-data: the freeze allowance, or null for a body without one. */
export function parseUserData(raw: unknown): FreezeAllowance | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const max = whole(r.maxFreezes);
  const nextMilestone = whole(r.nextMilestone);
  if (max === null || nextMilestone === null) return null;
  // `streakFreezes` is the number USED, not left (login_streak.py user-data)
  const used = whole(r.streakFreezes) ?? 0;
  return {
    used,
    max,
    remaining: whole(r.remainingFreezes) ?? Math.max(0, max - used),
    currentStreak: whole(r.currentStreak),
    nextMilestone,
    daysToNextMilestone: whole(r.daysToNextMilestone) ?? nextMilestone,
  };
}

/**
 * Days of the current run still needed for the next freeze. BE1 counts them
 * from the current streak; an older server counted from the best streak,
 * which promised a freeze the learner was nowhere near, so its number is
 * recomputed from the current streak.
 */
export function daysToNextFreeze(allowance: FreezeAllowance, currentStreak: number | undefined): number {
  if (allowance.currentStreak !== null) return allowance.daysToNextMilestone;
  return Math.max(1, allowance.nextMilestone - (currentStreak ?? 0));
}

export interface MissedDay {
  date: string;
  daysAgo: number;
}

/** POST /f-api/v1/repair-streak/check-eligibility: the repairable days, or null for a malformed body. */
export function parseEligibility(raw: unknown): MissedDay[] | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { eligible?: unknown; repairableDates?: unknown };
  if (typeof r.eligible !== "boolean") return null;
  const list = Array.isArray(r.repairableDates) ? r.repairableDates : [];
  const days: MissedDay[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const date = normalizeDay((item as { date?: unknown }).date);
    const daysAgo = whole((item as { daysAgo?: unknown }).daysAgo);
    if (date && daysAgo !== null) days.push({ date, daysAgo });
  }
  return days;
}

/** Missed days in a row. */
export interface GapRun {
  /** Oldest first. */
  dates: string[];
  first: string;
  last: string;
}

/** Consecutive missed days grouped into runs, newest run first. */
export function groupGapRuns(days: readonly MissedDay[]): GapRun[] {
  const sorted = Array.from(new Set(days.map((d) => d.date))).sort();
  const runs: GapRun[] = [];
  for (const date of sorted) {
    const run = runs[runs.length - 1];
    if (run && addDays(run.last, 1) === date) {
      run.dates.push(date);
      run.last = date;
    } else {
      runs.push({ dates: [date], first: date, last: date });
    }
  }
  return runs.reverse();
}

/** Login, repair, freeze and vacation days: everything the server credits toward a streak. */
export function creditedDaySet(
  logins: { logins: readonly { date: string }[]; repairedDates: readonly string[]; freezeDates: readonly string[] },
  vacations: readonly VacationPeriod[],
  today: string,
): Set<string> {
  const days = new Set<string>();
  const add = (value: unknown) => {
    const day = normalizeDay(value);
    if (day) days.add(day);
  };
  logins.logins.forEach((l) => add(l.date));
  logins.repairedDates.forEach(add);
  logins.freezeDates.forEach(add);
  for (const period of vacations) creditedDays(period, today).forEach((day) => days.add(day));
  return days;
}

/**
 * The run of credited days that repairing `run` (and nothing else) would
 * make, and whether that run is the current streak: it reaches yesterday or
 * today, the server's grace for a day not studied yet.
 */
export function reconnectedRun(run: GapRun, credited: ReadonlySet<string>, today: string): { length: number; current: boolean } {
  let after = 0;
  for (let day = addDays(run.last, 1); day <= today && credited.has(day); day = addDays(day, 1)) after += 1;
  let before = 0;
  for (let day = addDays(run.first, -1); credited.has(day); day = addDays(day, -1)) before += 1;
  const end = addDays(run.last, after);
  return { length: before + run.dates.length + after, current: end >= addDays(today, -1) };
}

export interface RepairResult {
  repaired: string[];
  refused: { date: string; reason: string }[];
}

function refusals(list: unknown): RepairResult["refused"] {
  if (!Array.isArray(list)) return [];
  const out: RepairResult["refused"] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const date = normalizeDay((item as { date?: unknown }).date);
    const reason = (item as { error?: unknown }).error;
    if (date) out.push({ date, reason: typeof reason === "string" ? reason : "" });
  }
  return out;
}

/**
 * POST /f-api/v1/repair-streak, from a 200 ({ repairedDates, errors }) or
 * the body of its 400 ({ error, details }) when no day could be repaired.
 */
export function parseRepairResult(raw: unknown): RepairResult | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { repairedDates?: unknown; errors?: unknown; details?: unknown };
  if (Array.isArray(r.repairedDates)) {
    const repaired = r.repairedDates.map(normalizeDay).filter((d): d is string => d !== null);
    return { repaired, refused: refusals(r.errors) };
  }
  if (Array.isArray(r.details)) return { repaired: [], refused: refusals(r.details) };
  return null;
}

/**
 * What a refused repair means for the learner: "covered" (the day already
 * counts: nothing to do), "never" (before the first login, never part of a
 * streak) or "freezable" (outside repair's 7-day window, or anything else a
 * freeze can still cover).
 */
export function refusalKind(reason: string): "covered" | "never" | "freezable" {
  if (/already|covered/i.test(reason)) return "covered";
  if (/first login|invalid/i.test(reason)) return "never";
  return "freezable";
}
