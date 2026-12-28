"use client";

/**
 * Your streak › Weeks: one bar per ISO week (Monday to Sunday, UTC days, as
 * the server's weekly streak counts them). The bar's lower part is days with
 * study, the upper part days the streak kept without study (a repair, a
 * freeze, a vacation), separated by a gap so they never read as one. Weeks
 * are labelled by date ("Oct 13"), counted back from the current week, and
 * every bar can be tapped or reached with the arrow keys to name its days.
 */

import React, { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { addDays, formatDay, recentWeeks, weekTally, type StreakMarks, type WeekTally } from "@/features/dashboard/progress/localDate";

interface WeeklyStreakGraphProps {
  marks: StreakMarks;
  /** UTC day key of today. */
  today: string;
  weeksToShow?: number;
}

const LABEL_EVERY = 4;

function describe(week: WeekTally): string {
  const parts = [`${week.active} ${week.active === 1 ? "day" : "days"} active`];
  if (week.protectedDays > 0) parts.push(`${week.protectedDays} kept by a repair, freeze or vacation`);
  return `${formatDay(week.monday, "short")} - ${formatDay(addDays(week.monday, 6), "short")} · ${parts.join(", ")}`;
}

const WeeklyStreakGraph: React.FC<WeeklyStreakGraphProps> = ({ marks, today, weeksToShow = 26 }) => {
  const weeks = useMemo(() => recentWeeks(today, weeksToShow).map((monday) => weekTally(monday, marks, today)), [marks, today, weeksToShow]);
  const [selected, setSelected] = useState<number | null>(null);
  const barsRef = useRef<HTMLDivElement>(null);
  const current = weeks.length - 1;
  const focusIndex = selected ?? current;
  const anyProtected = weeks.some((w) => w.protectedDays > 0);

  const moveTo = (index: number) => {
    const clamped = Math.max(0, Math.min(current, index));
    barsRef.current?.querySelectorAll<HTMLButtonElement>("button")[clamped]?.focus();
    setSelected(clamped);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity };
    if (!(event.key in step)) return;
    event.preventDefault();
    const delta = step[event.key];
    moveTo(Number.isFinite(delta) ? index + delta : delta < 0 ? 0 : current);
  };

  return (
    <div>
      <div ref={barsRef} role="group" aria-label={`Study days per week, last ${weeksToShow} weeks`} className="flex h-32 items-end gap-[2px]">
        {weeks.map((week, i) => {
          const activeHeight = (week.active / 7) * 100;
          const protectedHeight = (week.protectedDays / 7) * 100;
          const isSelected = i === selected;
          return (
            <button
              key={week.monday}
              type="button"
              tabIndex={i === focusIndex ? 0 : -1}
              aria-label={`${i === current ? "This week, " : ""}${describe(week)}`}
              onClick={() => setSelected(i)}
              onFocus={() => setSelected(i)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={`flex h-full min-w-0 flex-1 flex-col justify-end gap-[2px] rounded-t-sm focus:outline-none ${
                isSelected ? "bg-gray-100 dark:bg-[#434c5e]" : ""
              }`}
            >
              {week.protectedDays > 0 && (
                <span className="block w-full rounded-t-sm bg-blue-500 dark:bg-[#88c0d0]" style={{ height: `${protectedHeight}%` }} />
              )}
              {week.active > 0 ? (
                <span
                  className={`block w-full bg-green-500 dark:bg-[#a3be8c] ${week.protectedDays > 0 ? "" : "rounded-t-sm"}`}
                  style={{ height: `${activeHeight}%` }}
                />
              ) : week.protectedDays === 0 ? (
                // an empty week keeps a stub, so the axis reads as weeks and not as missing data
                <span className={`block h-1 w-full rounded-t-sm ${i === current ? "bg-indigo-300 dark:bg-[#5e81ac]" : "bg-gray-200 dark:bg-[#4c566a]"}`} />
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Labels: the current week and every 4th week back, by its Monday. */}
      <div className="mt-1 flex gap-[2px]" aria-hidden="true">
        {weeks.map((week, i) => (
          <div key={week.monday} className="relative h-4 min-w-0 flex-1">
            {/* ends under its bar; the first bars have no room for a label inside the card */}
            {(current - i) % LABEL_EVERY === 0 && i >= 3 && (
              <span className="absolute right-0 top-0 whitespace-nowrap text-xs leading-none text-gray-500 dark:text-[#81a1c1]">
                {formatDay(week.monday, "short")}
              </span>
            )}
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600 dark:text-[#d8dee9]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-green-500 dark:bg-[#a3be8c]" aria-hidden="true" />
          Days active
        </span>
        {anyProtected && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-blue-500 dark:bg-[#88c0d0]" aria-hidden="true" />
            Kept by a repair, freeze or vacation
          </span>
        )}
      </div>
      <p aria-live="polite" className="mt-1 min-h-[1rem] text-xs text-gray-700 dark:text-[#d8dee9]">
        {selected !== null && weeks[selected] ? describe(weeks[selected]) : ""}
      </p>
    </div>
  );
};

export default WeeklyStreakGraph;
