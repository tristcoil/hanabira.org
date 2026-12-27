"use client";

/**
 * Progress › Your streak (#habit, #achievements). Every number is the
 * server's (useStreak, the StreakChip's own source): the streak, the best,
 * weeks in a row and active days, which never go down. Below them this
 * week as shapes, then the calendar (Days) or the weekly bars (Weeks), both
 * on UTC days with freeze, repair and vacation marks, then freezes, the
 * achievements line and the cards line.
 */

import { useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { FireIcon } from "@heroicons/react/24/outline";
import StudyCalendarHeatmap from "@/components/StudyCalendarHeatmap";
import WeeklyStreakGraph from "@/components/WeeklyStreakGraph";
import { refreshStreak, useStreak } from "@/hooks/useStreak";
import { useLevel } from "@/hooks/useLevel";
import { dashboardHref } from "../shell/tabs";
import { langTables } from "../shared/langTables";
import { useStudyLang } from "../shared/useStudyLang";
import { useRemembered } from "../shared/useRemembered";
import { card, cardBody, hashTarget, muted, primaryText, sectionHeaderCompact, sectionTitle, selected, skeleton, textLink } from "../shared/ui";
import AchievementsLine from "./AchievementsLine";
import ShareStreakButton from "./ShareStreakButton";
import { RetryLine } from "./states";
import WeekStrip, { creditedThisWeek } from "./WeekStrip";
import { buildMarks, dayState, formatDay, isCredited, todayKey } from "./localDate";
import { useLoginDays } from "./useLoginDays";

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

const viewButton = (active: boolean) =>
  `h-10 px-4 text-sm rounded transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0] ${
    active ? selected : "text-gray-600 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#434c5e]"
  }`;

export default function StreakCard() {
  const { data: streak, loading: streakLoading } = useStreak();
  const { data: level } = useLevel();
  // The Level card shares the Japanese Level: Japanese learners only.
  const { lang } = useStudyLang();
  const shareLevel = langTables.level[lang] ? (level?.level ?? null) : null;
  const { data: days, error: daysError, refresh } = useLoginDays();
  const [showWeeks, setShowWeeks] = useRemembered("progress-streak-weeks", false);
  const today = todayKey();
  const marks = useMemo(() => (days ? buildMarks(days, today) : null), [days, today]);

  // The server says today is kept, but the cached days predate it (the learner
  // studied elsewhere since): read them again, once.
  const reconciled = useRef(false);
  useEffect(() => {
    if (reconciled.current || !marks || !streak?.todayCredited) return;
    if (isCredited(dayState(today, marks, today))) return;
    reconciled.current = true;
    void refresh();
  }, [marks, streak?.todayCredited, today, refresh]);

  const current = streak?.currentStreak ?? 0;
  const best = streak?.longestStreak ?? 0;
  const weeks = streak?.currentWeeklyStreak ?? 0;
  const bestWeeks = streak?.longestWeeklyStreak ?? 0;
  const activeDays = streak?.totalLogins ?? 0;
  const firstActive = days?.logins.reduce<string | null>((first, l) => (first === null || l.date < first ? l.date : first), null) ?? null;
  // a new account: the strip says what this week holds; the calendar would be empty
  const dayOne = streak !== null && activeDays <= 1;
  const freezes = streak?.freezesRemaining;

  const details = [
    best > 0 ? `best ${best.toLocaleString("en-US")}` : null,
    weeks > 0 ? `${count(weeks, "week")} in a row${bestWeeks > weeks ? ` (best ${bestWeeks})` : ""}` : null,
  ].filter(Boolean);

  return (
    <section id="habit" aria-labelledby="streak-title" className={`${card} ${hashTarget}`}>
      <div className={sectionHeaderCompact}>
        <h2 id="streak-title" className={sectionTitle}>
          <FireIcon className="h-5 w-5 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />
          Your streak
        </h2>
        {streak && (
          <ShareStreakButton currentStreak={current} longestStreak={best} level={shareLevel} provenWords={level?.provenWords ?? 0} />
        )}
      </div>

      <div className={`${cardBody} space-y-5`}>
        {/* The numbers */}
        <div className="min-h-[4.5rem]">
          {streak ? (
            <>
              <p className={primaryText}>
                {current > 0 ? (
                  <>
                    <span className="text-3xl font-bold tabular-nums">{current.toLocaleString("en-US")}</span>
                    <span className="text-base font-medium">-day streak</span>
                  </>
                ) : (
                  <span className="text-base font-medium">No streak right now</span>
                )}
              </p>
              {details.length > 0 && <p className={`text-sm ${muted}`}>{details.join(" · ")}</p>}
              {activeDays > 0 && (
                <p className={`text-sm ${muted}`}>
                  {count(activeDays, "active day")}
                  {firstActive ? ` since ${formatDay(firstActive, "month")}` : ""}
                </p>
              )}
            </>
          ) : streakLoading ? (
            <div aria-hidden="true" className="space-y-2">
              <div className={`${skeleton} h-8 w-40`} />
              <div className={`${skeleton} h-3 w-56`} />
            </div>
          ) : (
            <RetryLine onRetry={() => void refreshStreak()}>Couldn&apos;t load your streak</RetryLine>
          )}
        </div>

        {/* This week */}
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <WeekStrip marks={marks} today={today} />
          {marks && <p className={`text-xs ${muted}`}>{creditedThisWeek(marks, today)} of 7 days this week</p>}
        </div>

        {/* The calendar */}
        {dayOne ? (
          <p className={`text-sm italic ${muted}`}>Your calendar fills in as you study.</p>
        ) : (
          <div>
            <div role="group" aria-label="Calendar view" className="inline-flex gap-0.5 rounded-md border border-gray-200 p-0.5 dark:border-[#4c566a]">
              <button type="button" aria-pressed={!showWeeks} onClick={() => setShowWeeks(false)} className={viewButton(!showWeeks)}>
                Days
              </button>
              <button type="button" aria-pressed={showWeeks} onClick={() => setShowWeeks(true)} className={viewButton(showWeeks)}>
                Weeks
              </button>
            </div>
            <div className="mt-3 min-h-[10rem]">
              {marks ? (
                showWeeks ? (
                  <WeeklyStreakGraph marks={marks} today={today} />
                ) : (
                  <StudyCalendarHeatmap marks={marks} today={today} />
                )
              ) : daysError ? (
                <RetryLine onRetry={() => void refresh()}>Couldn&apos;t load your calendar</RetryLine>
              ) : (
                <div aria-hidden="true" className={`${skeleton} h-36 w-full`} />
              )}
            </div>
          </div>
        )}

        {/* Freezes, then achievements */}
        {typeof freezes === "number" && (
          <p className="text-sm text-gray-700 dark:text-[#d8dee9]">
            {freezes > 0 ? `${count(freezes, "freeze")} left` : "No freezes left"}
            <span aria-hidden="true"> · </span>
            <Link href={dashboardHref("account", "streak")} className={textLink}>
              Freezes and vacation →
            </Link>
          </p>
        )}
        <AchievementsLine />
      </div>
    </section>
  );
}
