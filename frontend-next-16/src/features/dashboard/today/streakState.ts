/**
 * The Today card's streak status line, as data. The tone mirrors
 * StreakChip.tsx (credited / vacation / at risk = not credited after 18:00
 * local), so the line and the top bar's chip always agree; a parity test in
 * streakState.test.ts renders the chip to pin it. The words are calm on
 * purpose: amber only in the chip's at-risk window, no guilt after a break.
 */

/** The useStreak fields the line reads (all optional: older servers send fewer). */
export interface StreakFacts {
  currentStreak?: number;
  longestStreak?: number;
  todayCredited?: boolean;
  onVacationToday?: boolean;
  freezesRemaining?: number;
}

/** StreakChip's states; null where the chip renders nothing (no streak and nothing today). */
export type StreakTone = "credited" | "vacation" | "atRisk" | "pending";

/** From this local hour an uncredited streak is at risk (StreakChip: getHours() >= 18). */
export const AT_RISK_HOUR = 18;

export function streakTone(data: StreakFacts, hour: number): StreakTone | null {
  const streak = data.currentStreak ?? 0;
  const credited = Boolean(data.todayCredited);
  if (streak === 0 && !credited) return null;
  const onVacation = Boolean(data.onVacationToday) && !credited;
  if (credited) return "credited";
  if (onVacation) return "vacation";
  return hour >= AT_RISK_HOUR ? "atRisk" : "pending";
}

export type StreakStatus =
  /** A freshly broken streak a free repair reconnects (the deriveGap rule). */
  | { kind: "broken"; daysAgo: number }
  | { kind: "vacation" }
  /** Today counts. */
  | { kind: "safe"; streak: number; freezes: number | null }
  /** Day one again after a break (best is longer). */
  | { kind: "restarted"; best: number }
  /** Not credited yet; `atRisk` from 18:00 local. */
  | { kind: "keep"; streak: number; atRisk: boolean }
  /** No streak running and nothing to repair. */
  | { kind: "start"; best: number };

/**
 * What the line says. `gapDays`: the length of a freshly broken streak that
 * a repair reconnects (useStreakGap), else null.
 */
export function streakStatus(data: StreakFacts, hour: number, gapDays: number | null): StreakStatus {
  const tone = streakTone(data, hour);
  const streak = data.currentStreak ?? 0;
  const best = data.longestStreak ?? 0;
  // the chip hides a zero streak, but a vacation still pauses whatever comes next
  if (tone === "vacation" || (data.onVacationToday && !data.todayCredited)) return { kind: "vacation" };
  if (gapDays !== null && gapDays > 0) return { kind: "broken", daysAgo: gapDays };
  if (tone === "credited") {
    if (streak <= 1 && best > 1) return { kind: "restarted", best };
    return { kind: "safe", streak: Math.max(streak, 1), freezes: typeof data.freezesRemaining === "number" ? data.freezesRemaining : null };
  }
  if (tone === "atRisk" || tone === "pending") return { kind: "keep", streak, atRisk: tone === "atRisk" };
  return { kind: "start", best };
}

const days = (n: number) => `${n.toLocaleString("en-US")}-day streak`;

/** The sentence for a status (the vacation line also needs its end date, `until`). */
export function streakSentence(status: StreakStatus, until?: string | null): string {
  switch (status.kind) {
    case "broken":
      return `Your streak broke ${status.daysAgo === 1 ? "yesterday" : `${status.daysAgo} days ago`}.`;
    case "vacation":
      return until ? `On vacation until ${until} · your streak is paused` : "On vacation · your streak is paused";
    case "safe":
      return `${days(status.streak)} · safe today`;
    case "restarted":
      return `New streak: day 1 · best ${status.best.toLocaleString("en-US")}`;
    case "keep":
      return `${days(status.streak)} · study anything today to keep it`;
    case "start":
      return status.best > 0
        ? `Study anything today to start a new streak · best ${status.best.toLocaleString("en-US")}`
        : "Study anything today to start your streak";
  }
}

/** "2 freezes left" (shown with a safe streak), or null when there are none. */
export function freezesLabel(freezes: number | null): string | null {
  if (!freezes || freezes <= 0) return null;
  return `${freezes} ${freezes === 1 ? "freeze" : "freezes"} left`;
}

interface VacationPeriod {
  startDate: string;
  endDate: string;
  /** upcoming / active / past, on the server's UTC day (absent on older servers). */
  status?: unknown;
}

/**
 * The running vacation's end ("30 Oct") from GET /f-api/v1/vacation-mode (a
 * bare list, or { periods }), joining back-to-back periods; null when none
 * runs today. `today`: the UTC day ("2026-10-23"), the server's calendar.
 */
export function vacationUntil(raw: unknown, today: string): string | null {
  const list = Array.isArray(raw) ? raw : (raw as { periods?: unknown } | null)?.periods;
  if (!Array.isArray(list)) return null;
  const periods = list
    .filter((p): p is VacationPeriod => typeof p?.startDate === "string" && typeof p?.endDate === "string")
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const current =
    periods.find((p) => p.status === "active") ?? periods.find((p) => p.startDate <= today && today <= p.endDate);
  if (!current) return null;
  let end = current.endDate;
  for (const p of periods) if (p.startDate <= nextDay(end) && p.endDate > end) end = p.endDate;
  return shortDate(end);
}

function nextDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return next.toISOString().slice(0, 10);
}

/** "2026-10-30" -> "30 Oct" (a calendar day: no timezone shift). */
function shortDate(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}
