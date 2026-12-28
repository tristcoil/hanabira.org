"use client";

/**
 * The streak in words under the Today header: "23-day streak · safe today ·
 * 2 freezes left". Amber only in StreakChip's at-risk window; a fresh break
 * offers the free repair in one tap; an older one just starts again. Reads
 * the shared useStreak cache, so it paints with the top bar's chip.
 */

import { useState } from "react";
import Link from "next/link";
import { FireIcon, PauseCircleIcon } from "@heroicons/react/24/outline";
import { useStreak } from "@/hooks/useStreak";
import { repairGap, useStreakGap } from "@/components/StreakRepairBanner";
import { useToast } from "@/components/ui/ToastProvider";
import { useCached } from "../shared/cachedRequest";
import { useDashboardSession } from "../shared/session";
import { secondaryBtn, textLink } from "../shared/ui";
import { dashboardHref } from "../shell/tabs";
import { refreshLoginDays } from "../progress/useLoginDays";
import { freezesLabel, streakSentence, streakStatus, vacationUntil } from "./streakState";

const VACATIONS = "/f-api/v1/vacation-mode";

const parseVacations = (raw: unknown): unknown =>
  Array.isArray(raw) || Array.isArray((raw as { periods?: unknown } | null)?.periods) ? raw : null;

export default function TodayStatusLine() {
  const { data } = useStreak();
  const { gap } = useStreakGap();
  const { idToken } = useDashboardSession();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const onVacation = Boolean(data?.onVacationToday && !data?.todayCredited);
  // the end date is only worth a request while a vacation runs
  const vacations = useCached(onVacation ? VACATIONS : null, { parse: parseVacations });

  if (!data) return null;
  const status = streakStatus(data, new Date().getHours(), gap?.length ?? null);
  const until = status.kind === "vacation" ? vacationUntil(vacations.data, new Date().toISOString().slice(0, 10)) : null;
  const freezes = status.kind === "safe" ? freezesLabel(status.freezes) : null;
  const atRisk = status.kind === "keep" && status.atRisk;
  const Icon = status.kind === "vacation" ? PauseCircleIcon : FireIcon;

  const repair = async () => {
    if (!gap) return;
    setBusy(true);
    try {
      await repairGap(gap, idToken);
      void refreshLoginDays();
      showToast({
        type: "success",
        message: "Streak repaired",
        description: "Your streak is reconnected - keep going.",
        duration: 7000,
      });
    } catch {
      showToast({
        type: "error",
        message: "Couldn't repair your streak",
        description: "Please try again in a moment.",
        duration: 10000,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 border-b border-gray-200 px-4 py-2 dark:border-[#4c566a] sm:px-6">
      <p
        className={`flex min-w-0 items-center gap-2 text-sm ${
          atRisk ? "text-yellow-700 dark:text-[#ebcb8b]" : "text-gray-500 dark:text-[#81a1c1]"
        }`}
      >
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          {streakSentence(status, until)}
          {freezes && (
            <>
              {" · "}
              <Link href={dashboardHref("account", "streak")} className={textLink}>
                {freezes}
              </Link>
            </>
          )}
        </span>
      </p>
      {status.kind === "broken" && gap && (
        <button type="button" onClick={repair} disabled={busy} className={secondaryBtn}>
          {busy ? "Repairing…" : "Repair"}
        </button>
      )}
    </div>
  );
}
