"use client";

/**
 * The account's study days for Your streak: GET /f-api/v1/get-logins (login
 * days, repaired and frozen dates) plus GET /f-api/v1/vacation-mode, through
 * the dashboard's session cache. Every key is a UTC day, as the server
 * credits it.
 *
 * After a streak change (repair, freeze, vacation) call
 * `await refreshLoginDays()`: the cached copy is dropped, mounted consumers
 * refetch, and the promise settles once they have the new days.
 */

import { useEffect, useMemo } from "react";
import { cachedRequest, invalidateCached, useCached } from "../shared/cachedRequest";
import { useDashboardSession, type DashboardSession } from "../shared/session";
import { parseDayKey, type VacationSpan } from "./localDate";

export type { VacationSpan } from "./localDate";

export interface LoginDay {
  /** UTC day key, "2026-10-23", as the server credits it. */
  date: string;
  count: number;
}

export interface LoginDays {
  logins: LoginDay[];
  repairedDates: string[];
  freezeDates: string[];
  /** Active vacation periods (cancelled ones are not listed). Empty when they could not be read. */
  vacations: VacationSpan[];
}

export interface LoginDaysState {
  data: LoginDays | null;
  loading: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
}

const LOGINS_PREFIX = "/f-api/v1/get-logins/";
export const VACATIONS_ENDPOINT = "/f-api/v1/vacation-mode";

/** The server reads the account from the token; the path carries the sub only for parity with the old page. */
export const loginsEndpoint = (sub: string) => `${LOGINS_PREFIX}${encodeURIComponent(sub)}`;

type LoginsPayload = Omit<LoginDays, "vacations">;

const dayList = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(parseDayKey).filter((d): d is string => d !== null) : [];

/** Shape guard for get-logins: {logins, repairedDates, freezeDates}, or the older bare array of logins. */
export function parseLogins(raw: unknown): LoginsPayload | null {
  const body = raw as { logins?: unknown; repairedDates?: unknown; freezeDates?: unknown } | null;
  const list = Array.isArray(raw) ? raw : Array.isArray(body?.logins) ? body.logins : null;
  if (!list) return null;
  const logins: LoginDay[] = [];
  for (const item of list) {
    const date = parseDayKey((item as { date?: unknown } | null)?.date);
    if (!date) continue;
    const count = (item as { count?: unknown }).count;
    logins.push({ date, count: typeof count === "number" && Number.isFinite(count) ? count : 1 });
  }
  return {
    logins,
    repairedDates: Array.isArray(raw) ? [] : dayList(body?.repairedDates),
    freezeDates: Array.isArray(raw) ? [] : dayList(body?.freezeDates),
  };
}

/** Shape guard for vacation-mode: a bare array of periods, or {periods, allowance} (?include=allowance). */
export function parseVacations(raw: unknown): VacationSpan[] | null {
  const list = Array.isArray(raw) ? raw : Array.isArray((raw as { periods?: unknown } | null)?.periods) ? (raw as { periods: unknown[] }).periods : null;
  if (!list) return null;
  const spans: VacationSpan[] = [];
  for (const item of list) {
    const period = item as { startDate?: unknown; endDate?: unknown; createdAt?: unknown } | null;
    const start = parseDayKey(period?.startDate);
    const end = parseDayKey(period?.endDate);
    if (!start || !end || end < start) continue;
    // createdAt is a naive UTC datetime: its first ten characters are the UTC day
    const created = typeof period?.createdAt === "string" ? parseDayKey(period.createdAt.slice(0, 10)) : null;
    spans.push({ start, end, created });
  }
  return spans;
}

// Mounted consumers and the session they use, so refreshLoginDays() can wait for their refetch.
const mounted = new Set<symbol>();
let lastSession: DashboardSession | null = null;

const isOurs = (endpoint: string) => endpoint.startsWith(LOGINS_PREFIX) || endpoint === VACATIONS_ENDPOINT;

/** Refetches the login days for every mounted consumer (and drops the cached copy for the next one). */
export async function refreshLoginDays(): Promise<void> {
  invalidateCached(isOurs);
  const session = lastSession;
  if (!session || mounted.size === 0) return;
  // the invalidation made the mounted hooks start their requests; these share them
  await Promise.allSettled([
    cachedRequest(session.sub, session.idToken, loginsEndpoint(session.sub), { parse: parseLogins }),
    cachedRequest(session.sub, session.idToken, VACATIONS_ENDPOINT, { parse: parseVacations }),
  ]);
}

// Days change as the learner studies elsewhere; a returning visit after this long refetches.
const MAX_AGE_MS = 10 * 60 * 1000;

export function useLoginDays(): LoginDaysState {
  const session = useDashboardSession();
  const logins = useCached<LoginsPayload>(loginsEndpoint(session.sub), { parse: parseLogins, maxAgeMs: MAX_AGE_MS });
  const vacations = useCached<VacationSpan[]>(VACATIONS_ENDPOINT, { parse: parseVacations, maxAgeMs: MAX_AGE_MS });

  useEffect(() => {
    const id = Symbol("useLoginDays");
    mounted.add(id);
    lastSession = session;
    return () => {
      mounted.delete(id);
    };
  }, [session]);

  // Vacations only add marks: a failed read shows the calendar without them rather than no calendar.
  const vacationsSettled = vacations.data !== null || vacations.error !== null;
  const data = useMemo(
    () => (logins.data && vacationsSettled ? { ...logins.data, vacations: vacations.data ?? [] } : null),
    [logins.data, vacations.data, vacationsSettled],
  );
  return {
    data,
    loading: data === null && logins.error === null,
    error: logins.error,
    refresh: refreshLoginDays,
  };
}
