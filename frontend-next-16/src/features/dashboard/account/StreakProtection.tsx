"use client";

/**
 * Account > Study settings > Streak protection (#streak). The freeze
 * allowance with an honest countdown (days of the current run still
 * needed), then the server's real gaps: each run of missed days offers the
 * repair first. A freeze is offered for a day the repair refuses, after a
 * confirmation, because freezes do not come back.
 */

import { useMemo, useState } from "react";
import { ShieldCheckIcon } from "@heroicons/react/24/outline";
import { useToast } from "@/components/ui/ToastProvider";
import { useStreak } from "@/hooks/useStreak";
import { useCached } from "../shared/cachedRequest";
import { useDashboardSession } from "../shared/session";
import { hashTarget, inset, muted, primaryText, secondaryBtn, secondaryText, skeleton, textLink } from "../shared/ui";
import { useLoginDays } from "../progress/useLoginDays";
import ConfirmDialog from "./ConfirmDialog";
import { serverReason } from "./requestErrors";
import {
  afterStreakChange,
  parseVacationList,
  repairDates,
  spendFreeze,
  useMissedDays,
  USER_DATA_ENDPOINT,
  VACATIONS_ENDPOINT,
} from "./streakActions";
import {
  creditedDaySet,
  daysToNextFreeze,
  groupGapRuns,
  parseUserData,
  reconnectedRun,
  refusalKind,
  type GapRun,
} from "./streakRules";
import { formatWeekday, utcDayKey } from "./vacationRules";

const count = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

const runLabel = (run: GapRun) =>
  run.dates.length === 1 ? formatWeekday(run.first) : `${formatWeekday(run.first)} - ${formatWeekday(run.last)}`;

/** The runs of missed days, each with what repairing it reconnects (the login days load only when there are gaps). */
function GapList({ runs, repairing, onRepair }: { runs: GapRun[]; repairing: string | null; onRepair: (run: GapRun) => void }) {
  const logins = useLoginDays();
  const vacations = useCached(VACATIONS_ENDPOINT, { parse: parseVacationList });
  const today = utcDayKey();
  const credited = useMemo(
    () => logins.data && vacations.data ? creditedDaySet(logins.data, vacations.data.periods, today) : null,
    [logins.data, vacations.data, today],
  );

  return (
    <>
      <p className={`text-sm font-medium ${primaryText}`}>Missed days you can still repair</p>
      <ul className="mt-1 divide-y divide-gray-100 dark:divide-[#4c566a]">
        {runs.map((run) => {
          const joined = credited ? reconnectedRun(run, credited, today) : null;
          const effect = !joined
            ? "Repairing reconnects your streak"
            : joined.current
              ? `Repairing reconnects your ${joined.length}-day streak`
              : `Repairing rejoins a ${joined.length}-day run`;
          const label = runLabel(run);
          return (
            <li key={run.first} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className={`text-sm ${primaryText}`}>{label}</p>
                <p className={`text-xs ${muted}`}>{effect}</p>
              </div>
              <button
                type="button"
                onClick={() => onRepair(run)}
                disabled={repairing !== null}
                aria-label={`Repair ${label}`}
                className={`${secondaryBtn} shrink-0`}
              >
                {repairing === run.first ? "Repairing…" : "Repair"}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export default function StreakProtection() {
  const { idToken } = useDashboardSession();
  const { showToast } = useToast();
  const { data: streak } = useStreak();
  const allowance = useCached(USER_DATA_ENDPOINT, { parse: parseUserData });
  const missed = useMissedDays();
  const runs = useMemo(() => missed.data ? groupGapRuns(missed.data) : [], [missed.data]);
  const [repairing, setRepairing] = useState<string | null>(null);
  const [refused, setRefused] = useState<{ date: string; reason: string }[]>([]);
  const [freezeDay, setFreezeDay] = useState<string | null>(null);
  const [freezing, setFreezing] = useState(false);

  const info = allowance.data;
  // "freezes left" is the streak chip's number (useStreak); the allowance's own copy covers a slow chip
  const left = info ? Math.min(info.max, typeof streak?.freezesRemaining === "number" ? streak.freezesRemaining : info.remaining) : null;

  const repair = async (run: GapRun) => {
    setRepairing(run.first);
    try {
      const result = await repairDates(idToken, run.dates);
      const freezable = result.refused.filter((r) => refusalKind(r.reason) === "freezable");
      setRefused(freezable);
      if (result.repaired.length > 0) {
        showToast({
          type: "success",
          message: "Streak repaired",
          description:
            result.repaired.length === 1
              ? `${formatWeekday(result.repaired[0])} now counts toward your streak.`
              : `${count(result.repaired.length, "day", "days")} now count toward your streak.`,
          duration: 7000,
        });
      } else if (freezable.length === 0) {
        const covered = result.refused.every((r) => refusalKind(r.reason) === "covered");
        showToast({
          type: "info",
          message: "Nothing to repair",
          description: covered ? "Those days already count toward your streak." : result.refused[0]?.reason || "Those days can't be repaired.",
          duration: 10000,
        });
      }
      await afterStreakChange();
    } catch (error) {
      showToast({
        type: "error",
        message: "Couldn't repair your streak",
        description: serverReason(error) ?? "Please try again in a moment.",
        duration: 10000,
      });
    } finally {
      setRepairing(null);
    }
  };

  const confirmFreeze = async () => {
    if (!freezeDay) return;
    const day = freezeDay;
    setFreezing(true);
    try {
      await spendFreeze(idToken, day);
      setRefused((prev) => prev.filter((r) => r.date !== day));
      setFreezeDay(null);
      showToast({ type: "success", message: "Freeze used", description: `${formatWeekday(day)} now counts toward your streak.`, duration: 7000 });
      await afterStreakChange();
    } catch (error) {
      showToast({
        type: "error",
        message: "Couldn't use a freeze",
        description: serverReason(error) ?? "Please try again in a moment.",
        duration: 10000,
      });
    } finally {
      setFreezing(false);
    }
  };

  let allowanceLine;
  if (info && left !== null) {
    const days = daysToNextFreeze(info, streak?.currentStreak);
    allowanceLine = (
      <p className={`mt-1 text-sm ${secondaryText}`}>
        {left > 0 ? `${left} of ${info.max} freezes left` : "No freezes left"}
        <span aria-hidden="true"> · </span>
        next freeze at a {info.nextMilestone}-day streak
        <span aria-hidden="true"> · </span>
        {count(days, "day", "days")} to go
      </p>
    );
  } else if (allowance.error && !allowance.loading) {
    allowanceLine = (
      <p className={`mt-1 text-sm ${muted}`}>
        Couldn&apos;t load your freezes
        <span aria-hidden="true"> · </span>
        <button type="button" onClick={() => void allowance.reload()} className={textLink}>
          Retry
        </button>
      </p>
    );
  } else {
    allowanceLine = <div className={`mt-2 h-4 w-64 max-w-full ${skeleton}`} aria-hidden="true" />;
  }

  let gaps;
  if (missed.data) {
    gaps = runs.length ? (
      <GapList runs={runs} repairing={repairing} onRepair={(run) => void repair(run)} />
    ) : (
      <p className={`text-sm ${muted}`}>No missed days to repair</p>
    );
  } else if (missed.error && !missed.loading) {
    gaps = (
      <p className={`text-sm ${muted}`}>
        Couldn&apos;t check for missed days
        <span aria-hidden="true"> · </span>
        <button type="button" onClick={() => void missed.reload()} className={textLink}>
          Retry
        </button>
      </p>
    );
  } else {
    gaps = <div className={`h-4 w-48 ${skeleton}`} aria-hidden="true" />;
  }

  return (
    <div id="streak" className={`px-4 py-4 sm:px-6 ${hashTarget}`}>
      <h3 className={`flex items-center gap-2 text-base font-semibold ${primaryText}`}>
        <ShieldCheckIcon className="h-5 w-5 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />
        Streak protection
      </h3>
      {allowanceLine}
      <div className="mt-3">{gaps}</div>

      {refused.length > 0 && (
        <ul className="mt-3 space-y-2">
          {refused.map((r) => {
            const why = r.reason ? ` (${r.reason.charAt(0).toLowerCase()}${r.reason.slice(1)})` : "";
            return (
              <li key={r.date} className={`${inset} flex flex-wrap items-center justify-between gap-2 p-3`}>
                <p className={`min-w-0 text-sm ${secondaryText}`}>
                  Repair can&apos;t cover {formatWeekday(r.date)}{why}.
                </p>
                {left ? (
                  <button type="button" onClick={() => setFreezeDay(r.date)} className={`${secondaryBtn} shrink-0`}>
                    Use a freeze instead
                  </button>
                ) : (
                  <span className={`text-xs ${muted}`}>No freezes left for it</span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {freezeDay && (
        <ConfirmDialog
          title={`Use a freeze for ${formatWeekday(freezeDay)}?`}
          confirmLabel="Use a freeze"
          busyLabel="Using…"
          cancelLabel="Not now"
          busy={freezing}
          onConfirm={() => void confirmFreeze()}
          onCancel={() => setFreezeDay(null)}
        >
          <p>
            {left !== null && left > 1
              ? `Freezes don't come back: you'll have ${left - 1} left.`
              : "Freezes don't come back, and this is your last one."}
          </p>
          {info && <p>You earn the next one at a {info.nextMilestone}-day streak.</p>}
        </ConfirmDialog>
      )}
    </div>
  );
}
