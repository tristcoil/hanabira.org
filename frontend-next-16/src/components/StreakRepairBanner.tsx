"use client";

import { useEffect, useState } from "react";
import { useUser } from "@/lib/localUser";
import { ExclamationTriangleIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { fetchTokensCached, pickBestToken, makeAuthenticatedRequest } from "@/utils/api";
import { useToast } from "@/components/ui/ToastProvider";
import { useStreak, refreshStreak } from "@/hooks/useStreak";
import { tokenSubject } from "@/features/today/tokenSubject";

interface RepairableDate {
  date: string;
  daysAgo: number;
}

interface EligibilityResult {
  eligible: boolean;
  repairableDates: RepairableDate[];
}

const ELIG_SS_KEY = "streakRepairElig";
const DISMISS_LS_KEY = "streakRepairDismissed";
const FREEZE_SEEN_LS_KEY = "streakFreezeUsedSeen";
const REWARD_SS_KEY = "streakFreezeRewardChecked";

/** A freshly broken streak: the missed days, newest first, that a repair reconnects. */
export interface StreakGap {
  dates: string[];
  length: number;
}

// Once-per-session eligibility check, shared by the banner, the dashboard's
// status line and the headless session effects (module single-flight +
// sessionStorage mirror). Both are stamped with the account they belong to:
// sessionStorage survives signing out and in again in the same tab, and a
// repair of another learner's dates would credit days they never missed.
let eligCache: { owner: string; result: EligibilityResult } | undefined;
let eligInflight: Promise<EligibilityResult | null> | null = null;
const gapListeners = new Set<() => void>();

function readEligMirror(owner: string): EligibilityResult | undefined {
  try {
    const raw = JSON.parse(sessionStorage.getItem(ELIG_SS_KEY) || "null");
    if (raw?.owner === owner && typeof raw.value?.eligible === "boolean") return raw.value;
  } catch {
    // Corrupt mirror - fall through to the network check.
  }
  return undefined;
}

function rememberEligibility(owner: string, result: EligibilityResult): void {
  eligCache = { owner, result };
  try {
    sessionStorage.setItem(ELIG_SS_KEY, JSON.stringify({ owner, value: result }));
  } catch {
    // sessionStorage unavailable - session dedupe falls back to module state.
  }
  gapListeners.forEach((listener) => listener());
}

async function checkEligibilityOnce(): Promise<EligibilityResult | null> {
  let token = "";
  try {
    token = pickBestToken(await fetchTokensCached());
  } catch {
    return null;
  }
  if (!token) return null;
  const owner = tokenSubject(token);
  if (eligCache?.owner === owner) return eligCache.result;
  const mirrored = owner ? readEligMirror(owner) : undefined;
  if (mirrored) {
    eligCache = { owner, result: mirrored };
    return mirrored;
  }
  if (eligInflight) return eligInflight;
  eligInflight = (async () => {
    try {
      const res = await makeAuthenticatedRequest(
        "POST",
        "/f-api/v1/repair-streak/check-eligibility",
        token,
        {}
      );
      if (res && typeof res.eligible === "boolean") {
        const result: EligibilityResult = { eligible: res.eligible, repairableDates: res.repairableDates ?? [] };
        rememberEligibility(owner, result);
        return result;
      }
    } catch {
      // Network/auth failure - treat as not eligible this session.
    }
    return null;
  })().finally(() => {
    eligInflight = null;
  });
  return eligInflight;
}

/**
 * Forget the session's eligibility check, so the next reader asks again:
 * after a repair, freeze or vacation change made elsewhere (Account).
 */
export function invalidateStreakGap(): void {
  eligCache = undefined;
  try {
    sessionStorage.removeItem(ELIG_SS_KEY);
  } catch {
    // Best effort.
  }
  gapListeners.forEach((listener) => listener());
}

/**
 * A streak is "freshly broken" when yesterday is repairable but some earlier
 * day within the window has credit (so repairing reconnects a real streak).
 * A brand-new or long-absent user has all 7 days repairable - no banner.
 */
function deriveGap(res: EligibilityResult | null): StreakGap | null {
  if (!res?.eligible) return null;
  const byDay = new Map(res.repairableDates.map((d) => [d.daysAgo, d.date]));
  if (!byDay.has(1)) return null; // yesterday credited - streak intact
  const dates: string[] = [];
  let k = 1;
  while (byDay.has(k)) {
    dates.push(byDay.get(k)!);
    k++;
  }
  if (k > 7) return null; // whole window empty - nothing to reconnect
  return { dates, length: k - 1 };
}

/**
 * The signed-in learner's freshly broken streak (deriveGap over the
 * session's eligibility check), or null. `ready` once the check answered.
 * Re-reads after a repair or invalidateStreakGap().
 */
export function useStreakGap(): { gap: StreakGap | null; ready: boolean } {
  const { user } = useUser();
  const [state, setState] = useState<{ gap: StreakGap | null; ready: boolean }>({ gap: null, ready: false });

  useEffect(() => {
    let cancelled = false;
    const check = () => {
      checkEligibilityOnce().then((res) => {
        if (!cancelled) setState({ gap: deriveGap(res), ready: true });
      });
    };
    check();
    gapListeners.add(check);
    return () => {
      cancelled = true;
      gapListeners.delete(check);
    };
  }, [user]);

  return state;
}

/**
 * Repairs the gap's days (1-7 days ago) and refreshes the streak.
 * Throws when nothing was repaired; callers show their own outcome.
 * `idToken`: the dashboard's verified session token, else the cached one.
 */
export async function repairGap(gap: StreakGap, idToken?: string): Promise<void> {
  const token = idToken || pickBestToken(await fetchTokensCached());
  if (!token) throw new Error("no token");
  const res = await makeAuthenticatedRequest("POST", "/f-api/v1/repair-streak", token, {
    dates: gap.dates,
  });
  if (!res?.repairedDates?.length) throw new Error("no dates repaired");
  rememberEligibility(tokenSubject(token), { eligible: false, repairableDates: [] });
  void refreshStreak();
}

/**
 * Dismissible "repair your broken streak" banner (W3.3). Renders nothing
 * unless the logged-in user has a freshly broken streak that a repair would
 * reconnect. Dismissal is stored per break date, so it reappears only for a
 * new break.
 */
export default function StreakRepairBanner({ className = "" }: { className?: string }) {
  const { user } = useUser();
  const { showToast } = useToast();
  const [gap, setGap] = useState<StreakGap | null>(null);
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let cancelled = false;
    checkEligibilityOnce().then((res) => {
      if (cancelled) return;
      const g = deriveGap(res);
      if (!g) return;
      try {
        if (localStorage.getItem(DISMISS_LS_KEY) === g.dates[0]) return; // this break was dismissed
      } catch {
        // localStorage unavailable - show the banner.
      }
      setGap(g);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (!gap || hidden) return null;

  const when = gap.length === 1 ? "yesterday" : `${gap.length} days ago`;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_LS_KEY, gap.dates[0]);
    } catch {
      // Best effort - the banner still hides for this render.
    }
    setHidden(true);
  };

  const repair = async () => {
    setBusy(true);
    try {
      await repairGap(gap);
      showToast({
        type: "success",
        message: "Streak repaired",
        description: "Your streak is reconnected - keep going.",
        duration: 7000,
      });
      dismiss();
    } catch {
      showToast({
        type: "error",
        message: "Could not repair the streak",
        description: "Please try again from the dashboard.",
        duration: 10000,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    // Solid surface under the tint: the /30 Nord tint assumes a dark page
    // beneath it, but the landing page stays bg-white in dark mode, where the
    // bare tint washed out to pale peach behind near-white text.
    <div
      className={`rounded-lg dark:bg-[#3b4252] dark:border dark:border-[#4c566a] ${className}`}
    >
    <div className="rounded-lg bg-yellow-50 dark:bg-[#ebcb8b]/30 p-4 flex items-start gap-3">
      <ExclamationTriangleIcon
        className="h-5 w-5 shrink-0 mt-0.5 text-yellow-500 dark:text-[#ebcb8b]"
        aria-hidden="true"
      />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">
          Your streak broke {when}.
        </p>
        <p className="mt-0.5 text-sm text-gray-700 dark:text-[#d8dee9]">
          Repair it and keep going.
        </p>
        <button
          type="button"
          onClick={repair}
          disabled={busy}
          className={`mt-2 inline-flex items-center px-3 py-1 text-xs font-medium rounded shadow-sm focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] ${
            busy
              ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
              : "text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]"
          }`}
        >
          {busy ? "Repairing…" : "Repair streak"}
        </button>
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss"
        className="shrink-0 text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
      >
        <XMarkIcon className="h-5 w-5" aria-hidden="true" />
      </button>
    </div>
    </div>
  );
}

/**
 * Headless once-per-session streak side effects (W3.3), mounted next to the
 * notify-login lifecycle in the Sidebar:
 * - warms the repair-eligibility check so the banner renders instantly,
 * - toasts when a streak freeze was spent since the last visit,
 * - checks freeze milestone rewards once today's credit has landed.
 */
export function StreakSessionEffects() {
  const { user } = useUser();
  const { showToast } = useToast();
  const { data } = useStreak();

  // Warm the eligibility check for the banner (once per session).
  useEffect(() => {
    checkEligibilityOnce();
  }, [user]);

  // Freeze-consumed toast, gated on a localStorage last-seen marker.
  useEffect(() => {
    if (!data?.lastFreezeUsedAt) return;
    try {
      if (localStorage.getItem(FREEZE_SEEN_LS_KEY) === data.lastFreezeUsedAt) return;
      const usedAt = Date.parse(data.lastFreezeUsedAt);
      localStorage.setItem(FREEZE_SEEN_LS_KEY, data.lastFreezeUsedAt);
      if (Number.isNaN(usedAt) || Date.now() - usedAt > 7 * 24 * 60 * 60 * 1000) return;
      showToast({
        type: "info",
        message: `🧊 A streak freeze saved your ${data.currentStreak ?? 0}-day streak`,
        description:
          typeof data.freezesRemaining === "number"
            ? `${data.freezesRemaining} left`
            : undefined,
        duration: 10000,
      });
    } catch {
      // localStorage unavailable - skip rather than risk toast spam.
    }
  }, [user, data?.lastFreezeUsedAt, data?.currentStreak, data?.freezesRemaining, showToast]);

  // Freeze-earned check: once per session, after today's credit has landed
  // (todayCredited implies notify-login → refreshStreak completed).
  useEffect(() => {
    if (!data?.todayCredited) return;
    try {
      if (sessionStorage.getItem(REWARD_SS_KEY)) return;
      sessionStorage.setItem(REWARD_SS_KEY, "1");
    } catch {
      return; // no session dedupe available - skip rather than risk toast spam
    }
    (async () => {
      try {
        const token = pickBestToken(await fetchTokensCached());
        if (!token) return;
        const res = await makeAuthenticatedRequest(
          "POST",
          "/f-api/v1/check-freeze-rewards",
          token,
          {}
        );
        // rewardAwarded is true exactly once per milestone (server-side gate).
        if (res?.rewardAwarded) {
          showToast({
            type: "success",
            message: `You earned a streak freeze (milestone: ${res.milestone} days)`,
            duration: 7000,
          });
          refreshStreak();
        }
      } catch {
        // Best effort - retried next session.
      }
    })();
  }, [user, data?.todayCredited, showToast]);

  return null;
}
