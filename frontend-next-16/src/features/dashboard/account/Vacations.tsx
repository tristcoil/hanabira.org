"use client";

/**
 * Account > Study settings > Vacation (#vacation). Running and upcoming
 * vacations with the one change the server will make (End early keeps the
 * days already taken; Cancel removes one that has not begun), past ones
 * folded and read-only, a labelled From / To form that offers only days the
 * server accepts, and the allowance. Every change refreshes the streak
 * wherever it is shown.
 */

import { useId, useState, type FormEvent } from "react";
import { ChevronDownIcon, SunIcon } from "@heroicons/react/24/outline";
import { makeAuthenticatedRequest } from "@/utils/api";
import { useToast } from "@/components/ui/ToastProvider";
import { useCached } from "../shared/cachedRequest";
import { useDisclosure } from "../shared/Disclosure";
import { useDashboardSession } from "../shared/session";
import { focusRing, hashTarget, input, muted, primaryText, secondaryBtn, skeleton, textLink } from "../shared/ui";
import ConfirmDialog from "./ConfirmDialog";
import { serverReason, statusCode } from "./requestErrors";
import { afterStreakChange, parseVacationList, VACATIONS_ENDPOINT } from "./streakActions";
import {
  addDays,
  daysInclusive,
  earliestStart,
  formatDay,
  formatRange,
  planProblem,
  VACATION_MAX_DAYS,
  type VacationAllowance,
  type VacationPeriod,
} from "./vacationRules";

function allowanceLine(allowance: VacationAllowance | null): string {
  // an older server enforces only the 30-day rule
  if (!allowance) return `Up to ${VACATION_MAX_DAYS} days at a time`;
  const parts = [
    `Up to ${allowance.maxDaysPerPeriod} days at a time and ${allowance.maxDaysPerYear} a year`,
    `${allowance.daysUsedLastYear} used in the last year`,
  ];
  if (allowance.daysPlanned > 0) parts.push(`${allowance.daysPlanned} planned`);
  return parts.join(" · ");
}

const labelClass = "block text-xs font-medium text-gray-700 dark:text-[#d8dee9]";

export default function Vacations() {
  const { idToken } = useDashboardSession();
  const { showToast } = useToast();
  const list = useCached(VACATIONS_ENDPOINT, { parse: parseVacationList });
  const ids = useId();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [planning, setPlanning] = useState(false);
  const [pending, setPending] = useState<VacationPeriod | null>(null);
  const [changing, setChanging] = useState(false);
  const past = useDisclosure({ id: "past-vacations" });

  const earliest = earliestStart();
  const maxDays = list.data?.allowance?.maxDaysPerPeriod ?? VACATION_MAX_DAYS;
  const problem = planProblem(from, to, earliest, maxDays);
  const hint =
    problem === "too-early"
      ? `A vacation can start ${formatDay(earliest)} at the earliest.`
      : problem === "order"
        ? "The last day comes before the first."
        : problem === "too-long"
          ? `Up to ${maxDays} days at a time.`
          : null;

  const periods = list.data?.periods ?? [];
  const current = periods.filter((p) => p.status !== "past");
  const done = periods.filter((p) => p.status === "past").reverse();

  const plan = async (event: FormEvent) => {
    event.preventDefault();
    if (problem || planning) return;
    setPlanning(true);
    try {
      await makeAuthenticatedRequest("POST", "/f-api/v1/vacation-mode", idToken, { startDate: from, endDate: to });
      showToast({
        type: "success",
        message: "Vacation planned",
        description: `${formatRange(from, to)}: your streak is paused on those days.`,
        duration: 7000,
      });
      setFrom("");
      setTo("");
      await afterStreakChange();
    } catch (error) {
      showToast({
        type: "error",
        message: "Couldn't plan the vacation",
        description: serverReason(error) ?? "Please try again in a moment.",
        duration: 10000,
      });
    } finally {
      setPlanning(false);
    }
  };

  const change = async () => {
    if (!pending) return;
    const period = pending;
    setChanging(true);
    try {
      const result = await makeAuthenticatedRequest("DELETE", `/f-api/v1/vacation-mode/${encodeURIComponent(period.id)}`, idToken);
      const outcome = result && typeof result === "object" ? (result as { outcome?: unknown }).outcome : undefined;
      setPending(null);
      showToast(
        outcome === "ended_early"
          ? { type: "success", message: "Vacation ended", description: "The days you already took stay part of your streak.", duration: 7000 }
          : {
              type: "success",
              message: "Vacation cancelled",
              description: `${formatRange(period.startDate, period.endDate)} no longer pauses your streak.`,
              duration: 7000,
            },
      );
      await afterStreakChange();
    } catch (error) {
      const code = statusCode(error);
      setPending(null);
      showToast({
        type: "error",
        message: "Couldn't change the vacation",
        description:
          serverReason(error) ??
          (code === 409 ? "This vacation is already over - its days stay part of your streak." : "Please try again in a moment."),
        duration: 10000,
      });
      // over or gone since the list loaded: show what is true now
      if (code === 404 || code === 409) await afterStreakChange();
    } finally {
      setChanging(false);
    }
  };

  let rows;
  if (list.data) {
    rows = current.length ? (
      <ul className="mt-2 divide-y divide-gray-100 dark:divide-[#4c566a]">
        {current.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 py-2">
            <p className={`min-w-0 text-sm ${primaryText}`}>
              {formatRange(p.startDate, p.endDate)}
              <span className={muted}> · {p.status === "upcoming" ? "upcoming" : "on now"}</span>
            </p>
            {p.action && (
              <button type="button" onClick={() => setPending(p)} className={`${secondaryBtn} shrink-0`}>
                {p.action === "end_early" ? "End early" : "Cancel"}
              </button>
            )}
          </li>
        ))}
      </ul>
    ) : null;
  } else if (list.error && !list.loading) {
    rows = (
      <p className={`mt-2 text-sm ${muted}`}>
        Couldn&apos;t load your vacations
        <span aria-hidden="true"> · </span>
        <button type="button" onClick={() => void list.reload()} className={textLink}>
          Retry
        </button>
      </p>
    );
  } else {
    rows = <div className={`mt-3 h-4 w-48 ${skeleton}`} aria-hidden="true" />;
  }

  return (
    <div id="vacation" className={`px-4 py-4 sm:px-6 ${hashTarget}`}>
      <h3 className={`flex items-center gap-2 text-base font-semibold ${primaryText}`}>
        <SunIcon className="h-5 w-5 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />
        Vacation
      </h3>
      <p className={`mt-1 text-sm ${muted}`}>Days off that keep your streak safe.</p>
      {rows}

      <form onSubmit={(event) => void plan(event)} className="mt-3" aria-label="Plan a vacation">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor={`${ids}-from`} className={labelClass}>
              From
            </label>
            <input
              id={`${ids}-from`}
              type="date"
              min={earliest}
              value={from}
              onChange={(event) => {
                setFrom(event.target.value);
                if (to && event.target.value > to) setTo("");
              }}
              className={`${input} mt-1`}
            />
          </div>
          <div>
            <label htmlFor={`${ids}-to`} className={labelClass}>
              To
            </label>
            <input
              id={`${ids}-to`}
              type="date"
              min={from || earliest}
              max={from ? addDays(from, maxDays - 1) : undefined}
              value={to}
              onChange={(event) => setTo(event.target.value)}
              className={`${input} mt-1`}
            />
          </div>
        </div>
        {hint && (
          <p className="mt-2 text-xs text-red-600 dark:text-[#bf616a]" role="status">
            {hint}
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className={`text-xs ${muted}`}>{allowanceLine(list.data?.allowance ?? null)}</p>
          <button type="submit" disabled={problem !== null || planning} className={secondaryBtn}>
            {planning ? "Planning…" : "Plan a vacation"}
          </button>
        </div>
      </form>

      {done.length > 0 && (
        <div className="mt-2">
          <button
            {...past.buttonProps}
            className={`inline-flex min-h-10 items-center gap-1 rounded text-sm text-gray-500 hover:text-gray-700 dark:text-[#81a1c1] dark:hover:text-[#88c0d0] transition-colors ${focusRing}`}
          >
            Past vacations ({done.length})
            <ChevronDownIcon className={`h-4 w-4 transition-transform ${past.open ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>
          {past.open && (
            <ul id={past.panelId} className="space-y-1 pb-1">
              {done.map((p) => {
                const length = daysInclusive(p.startDate, p.endDate);
                return (
                  <li key={p.id} className={`text-sm ${muted}`}>
                    {formatRange(p.startDate, p.endDate)} · {length} {length === 1 ? "day" : "days"}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {pending && (
        <ConfirmDialog
          title={pending.action === "end_early" ? "End this vacation early?" : "Cancel this vacation?"}
          confirmLabel={pending.action === "end_early" ? "End early" : "Cancel vacation"}
          busyLabel={pending.action === "end_early" ? "Ending…" : "Cancelling…"}
          busy={changing}
          onConfirm={() => void change()}
          onCancel={() => setPending(null)}
        >
          {pending.action === "end_early" ? (
            <p>It ends yesterday. The days you already took stay part of your streak; from today, studying keeps it going.</p>
          ) : pending.status === "active" ? (
            <p>It starts today, so it hasn&apos;t covered a day yet. Today counts once you study.</p>
          ) : (
            <p>{formatRange(pending.startDate, pending.endDate)} will no longer pause your streak.</p>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
