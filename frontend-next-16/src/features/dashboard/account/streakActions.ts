"use client";

/**
 * The streak and vacation requests behind Account > Study settings, and the
 * one refresh every change runs: the Sidebar's streak chip (useStreak), the
 * calendar's login days, the freeze allowance, the gap list and the
 * vacation list all read again, so no screen keeps a number the change made
 * wrong.
 */

import { makeAuthenticatedRequest } from "@/utils/api";
import { refreshStreak } from "@/hooks/useStreak";
import { createRequestCache, invalidateCached, useCachedFrom } from "../shared/cachedRequest";
import { refreshLoginDays } from "../progress/useLoginDays";
import { statusCode } from "./requestErrors";
import { parseEligibility, parseRepairResult, type RepairResult } from "./streakRules";
import { parseVacations, utcDayKey } from "./vacationRules";

export const USER_DATA_ENDPOINT = "/f-api/v1/user-data";
export const VACATIONS_ENDPOINT = "/f-api/v1/vacation-mode?include=allowance";
const VACATION_PATH = "/f-api/v1/vacation-mode";
const ELIGIBILITY_ENDPOINT = "/f-api/v1/repair-streak/check-eligibility";
/** StreakRepairBanner's once-per-session mirror of the same check. */
const BANNER_ELIGIBILITY_KEY = "streakRepairElig";

/** The vacation list as of the server's day (UTC); both response shapes. */
export const parseVacationList = (raw: unknown) => parseVacations(raw, utcDayKey());

// check-eligibility only reads, but it is a POST: it gets a session cache of its own.
const eligibilityCache = createRequestCache((endpoint, token) => makeAuthenticatedRequest("POST", endpoint, token, {}));

/** The missed days the server says a repair would reconnect. Fresh for 5 minutes (a day can age out at midnight). */
export function useMissedDays() {
  return useCachedFrom(eligibilityCache, ELIGIBILITY_ENDPOINT, { parse: parseEligibility, maxAgeMs: 5 * 60_000 });
}

/**
 * Repairs these days (free, 1-7 days ago). A 400 that repaired nothing still
 * answers which days were refused and why, so it resolves too.
 */
export async function repairDates(idToken: string, dates: string[]): Promise<RepairResult> {
  try {
    const result = parseRepairResult(await makeAuthenticatedRequest("POST", "/f-api/v1/repair-streak", idToken, { dates }));
    if (!result) throw new Error("Unexpected response from /f-api/v1/repair-streak");
    return result;
  } catch (error) {
    const refused = statusCode(error) === 400 ? parseRepairResult((error as { responseData?: unknown }).responseData) : null;
    if (refused) return refused;
    throw error;
  }
}

/** Spends one freeze on a day. Freezes do not come back: callers confirm first. */
export async function spendFreeze(idToken: string, date: string): Promise<void> {
  await makeAuthenticatedRequest("POST", "/f-api/v1/use-streak-freeze", idToken, { date });
}

/** After a repair, freeze or vacation change: everything that counts streak days reads again. */
export async function afterStreakChange(): Promise<void> {
  eligibilityCache.invalidate(ELIGIBILITY_ENDPOINT);
  invalidateCached((endpoint) => endpoint === USER_DATA_ENDPOINT || endpoint.startsWith(VACATION_PATH));
  try {
    // the home page's repair banner checks once per session: make it ask again
    sessionStorage.removeItem(BANNER_ELIGIBILITY_KEY);
  } catch {
    /* storage blocked: the banner re-checks next session */
  }
  await Promise.allSettled([refreshStreak(), refreshLoginDays()]);
}
