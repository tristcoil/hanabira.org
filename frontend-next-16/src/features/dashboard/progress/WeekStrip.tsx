"use client";

/**
 * This week, Monday to Sunday, one 24px shape per day: active = filled
 * circle, saved by a freeze or repair = ring with a dot, vacation = muted
 * sun, missed = small hollow ring (never red), today still to do = dashed
 * ring. Shape carries the state, so it reads without colour, and every day
 * has its state in words for screen readers.
 */

import { SunIcon } from "@heroicons/react/24/outline";
import { DAY_STATE_LABEL, dayState, formatDay, isCredited, weekDays, weekdayLetter, type DayState, type StreakMarks } from "./localDate";

function Shape({ state }: { state: DayState | null }) {
  switch (state) {
    case "active":
      return <span className="h-5 w-5 rounded-full bg-green-500 dark:bg-[#a3be8c]" />;
    case "repaired":
    case "frozen":
      return (
        <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-blue-500 dark:border-[#88c0d0]">
          <span className="h-1.5 w-1.5 rounded-full bg-blue-500 dark:bg-[#88c0d0]" />
        </span>
      );
    case "vacation":
      return <SunIcon className="h-5 w-5 text-yellow-600 dark:text-[#ebcb8b]" />;
    case "planned":
      return <SunIcon className="h-5 w-5 text-gray-400 dark:text-[#81a1c1]" />;
    case "pending":
      return <span className="h-5 w-5 rounded-full border-2 border-dashed border-indigo-500 dark:border-[#88c0d0]" />;
    case "missed":
      return <span className="h-3 w-3 rounded-full border-2 border-gray-300 dark:border-[#4c566a]" />;
    default:
      // still ahead, before the first day, or loading
      return <span className="h-1.5 w-1.5 rounded-full bg-gray-200 dark:bg-[#4c566a]" />;
  }
}

export interface WeekStripProps {
  /** null while the days load: the strip keeps its height. */
  marks: StreakMarks | null;
  today: string;
}

/** Days this week the streak counts (active, saved or vacation). */
export function creditedThisWeek(marks: StreakMarks, today: string): number {
  return weekDays(today).filter((day) => isCredited(dayState(day, marks, today))).length;
}

export default function WeekStrip({ marks, today }: WeekStripProps) {
  const days = weekDays(today);
  return (
    <ul aria-label="This week" className="grid w-full max-w-xs grid-cols-7 gap-1">
      {days.map((day) => {
        const state = marks ? dayState(day, marks, today) : null;
        return (
          <li key={day} className="flex flex-col items-center gap-1">
            <span className="sr-only">{`${formatDay(day)}${day === today ? " (today)" : ""}, ${state ? DAY_STATE_LABEL[state] : "loading"}`}</span>
            <span
              aria-hidden="true"
              className={`text-xs ${day === today ? "font-semibold text-gray-900 dark:text-[#eceff4]" : "text-gray-500 dark:text-[#81a1c1]"}`}
            >
              {weekdayLetter(day)}
            </span>
            <span aria-hidden="true" className="flex h-6 w-6 items-center justify-center">
              <Shape state={state} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
