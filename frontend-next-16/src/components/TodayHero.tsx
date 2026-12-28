"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useUser } from "@/lib/localUser";
import {
  BoltIcon,
  CheckCircleIcon,
  PlayCircleIcon,
  AcademicCapIcon,
  ChevronRightIcon,
  SparklesIcon,
} from "@heroicons/react/24/solid";
import { CheckCircleIcon as CheckCircleOutlineIcon } from "@heroicons/react/24/outline";
import StreakChip from "@/components/StreakChip";
import { useDailyQuest, questDayKey } from "@/features/quest/useDailyQuest";
import { useTodayLoop } from "@/features/today/useTodayLoop";
import { resumeCoverage } from "@/features/today/orderToday";
import { recentItemsOnce } from "@/components/ForYouRow";
import { sfx } from "@/components/quiz/sfx";

const rowClass =
  "flex items-center gap-3 px-4 py-3 hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors group";

/**
 * The returning-user daily loop, shown at the top of the landing hero for
 * logged-in users: due reviews → continue the path → resume watching.
 * Renders nothing for anonymous visitors or when there is nothing to resume.
 * Its facts come from the shared Today loop (the dashboard's Today card reads
 * the same one); / opts into none of the dashboard's extra requests.
 */
export default function TodayHero() {
  const { user } = useUser();
  const loop = useTodayLoop();
  const quest = useDailyQuest();
  // How much of the resume video the learner understands: the same
  // item-coverage/recent read the "For you" row below makes (one request).
  const resumeHref = loop.facts.resume?.href ?? null;
  const [resumeKnown, setResumeKnown] = useState<{ href: string; pct: number } | null>(null);
  useEffect(() => {
    const sub = user?.sub;
    if (!sub || !resumeHref) return;
    let cancelled = false;
    const url = new URLSearchParams(resumeHref.split("?")[1] ?? "").get("url");
    recentItemsOnce(sub).then((items) => {
      const coverage = resumeCoverage(items, url);
      if (!cancelled && coverage) setResumeKnown({ href: resumeHref, pct: coverage.knownPct });
    });
    return () => {
      cancelled = true;
    };
  }, [user?.sub, resumeHref]);

  // One-time daily celebration + measurement (W4.2): the first time today's
  // quest reads complete (transition or first mount of a completed day),
  // chime once, log quest_complete, and set the day flag so neither repeats.
  useEffect(() => {
    if (!quest.ready || !quest.complete) return;
    const flag = `questDone:${questDayKey()}`;
    try {
      if (localStorage.getItem(flag)) return;
      localStorage.setItem(flag, "1");
    } catch {
      return;
    }
    sfx.complete();
  }, [quest.ready, quest.complete]);

  if (!loop.ready || loop.reviewsLoading) return null;

  const due = loop.facts.reviews;
  const unit = loop.facts.path;
  const watch = loop.facts.resume;
  const hasDueRow = Boolean(due && due.total > 0);
  const hasDue = Boolean(due && due.due > 0);
  const videoHref = watch ? watch.href : null;

  // Brand-new account: nothing due, no path, nothing watched. This is the
  // make-or-break moment - hand them the guided path instead of silence.
  if (!hasDueRow && !unit && !watch) {
    // Review counts that failed to load are not an empty account.
    if (loop.reviewsError) return null;
    return (
      <section className="mt-6 max-w-xl rounded-xl border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] shadow dark:shadow-lg overflow-hidden">
        <div className="px-4 py-2.5 border-b border-gray-200 dark:border-[#4c566a]">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-[#eceff4]">
            Welcome{user.given_name ? `, ${user.given_name}` : ""} - let&apos;s get you started
          </h2>
        </div>
        <Link href="/start" className={rowClass}>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 dark:bg-[#5e81ac]/30">
            <SparklesIcon className="h-4 w-4 text-indigo-500 dark:text-[#88c0d0]" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-medium text-gray-900 dark:text-[#eceff4]">
              Start the guided path
            </span>
            <span className="block text-xs text-gray-500 dark:text-[#81a1c1]">
              Japanese from zero to real content, one short lesson at a time
            </span>
          </span>
          <ChevronRightIcon className="h-4 w-4 shrink-0 text-gray-300 dark:text-[#4c566a] group-hover:text-indigo-400 dark:group-hover:text-[#88c0d0]" />
        </Link>
      </section>
    );
  }

  const watchedPct = watch?.pct ?? 0;
  const knownPct = resumeKnown && resumeKnown.href === videoHref ? resumeKnown.pct : null;

  return (
    <section className="mt-6 max-w-xl rounded-xl border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] shadow dark:shadow-lg overflow-hidden">
      <div className="px-4 py-2.5 border-b border-gray-200 dark:border-[#4c566a] flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-900 dark:text-[#eceff4]">
          Welcome back{user.given_name ? `, ${user.given_name}` : ""} - today&apos;s loop
        </h2>
        <span className="flex items-center gap-3">
          <StreakChip />
          <Link
            href="/user-dashboard"
            className="text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
          >
            Dashboard →
          </Link>
        </span>
      </div>
      <ul className="divide-y divide-gray-100 dark:divide-[#4c566a]">
        {hasDueRow && (
          <li>
            <Link href="/japanese/flashcards" className={rowClass}>
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  hasDue ? "bg-yellow-50 dark:bg-[#ebcb8b]/30" : "bg-green-50 dark:bg-[#a3be8c]/30"
                }`}
              >
                {hasDue ? (
                  <BoltIcon className="h-4 w-4 text-yellow-500 dark:text-[#ebcb8b]" />
                ) : (
                  <CheckCircleIcon className="h-4 w-4 text-green-600 dark:text-[#a3be8c]" />
                )}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-medium text-gray-900 dark:text-[#eceff4]">
                  {hasDue ? (
                    <>
                      <span className="font-bold">{due!.due.toLocaleString()}</span> card
                      {due!.due !== 1 ? "s" : ""} due for review
                    </>
                  ) : (
                    "Reviews: all caught up"
                  )}
                </span>
                {due && due.next24h > 0 && (
                  <span className="block text-xs text-gray-500 dark:text-[#81a1c1]">
                    next 24h: {due.next24h}
                  </span>
                )}
              </span>
              <ChevronRightIcon className="h-4 w-4 shrink-0 text-gray-300 dark:text-[#4c566a] group-hover:text-indigo-400 dark:group-hover:text-[#88c0d0]" />
            </Link>
          </li>
        )}
        {unit && (
          <li>
            <Link href={unit.href} className={rowClass}>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 dark:bg-[#5e81ac]/30">
                <AcademicCapIcon className="h-4 w-4 text-indigo-600 dark:text-[#88c0d0]" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-medium text-gray-900 dark:text-[#eceff4] truncate">
                  Continue your path: {unit.title}
                </span>
                <span className="block text-xs text-gray-500 dark:text-[#81a1c1]">
                  ~{unit.minutes} min
                </span>
              </span>
              <ChevronRightIcon className="h-4 w-4 shrink-0 text-gray-300 dark:text-[#4c566a] group-hover:text-indigo-400 dark:group-hover:text-[#88c0d0]" />
            </Link>
          </li>
        )}
        {watch && videoHref && (
          <li>
            <Link href={videoHref} className={rowClass}>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-purple-50 dark:bg-[#b48ead]/30">
                <PlayCircleIcon className="h-4 w-4 text-purple-600 dark:text-[#b48ead]" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-medium text-gray-900 dark:text-[#eceff4] truncate">
                  Resume: {watch.title || "your video"}
                </span>
                <span className="block text-xs text-gray-500 dark:text-[#81a1c1]">
                  {watchedPct}% watched
                  {knownPct !== null && <> · {knownPct}% known</>}
                </span>
              </span>
              <ChevronRightIcon className="h-4 w-4 shrink-0 text-gray-300 dark:text-[#4c566a] group-hover:text-indigo-400 dark:group-hover:text-[#88c0d0]" />
            </Link>
          </li>
        )}
      </ul>
      {quest.ready &&
        (quest.complete ? (
          <div className="px-4 py-2 border-t border-gray-200 dark:border-[#4c566a] bg-green-50 dark:bg-[#a3be8c]/30 flex items-center gap-1.5">
            <CheckCircleIcon className="h-4 w-4 shrink-0 text-green-600 dark:text-[#a3be8c]" />
            <span className="text-xs font-medium text-green-700 dark:text-[#a3be8c]">
              Day complete - see you tomorrow 🌸
            </span>
          </div>
        ) : (
          <div className="px-4 py-2 border-t border-gray-200 dark:border-[#4c566a] bg-gray-50 dark:bg-[#2e3440] flex items-center gap-4">
            {quest.items.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                className="flex items-center gap-1 text-xs transition-colors"
              >
                {item.done ? (
                  <CheckCircleIcon className="h-4 w-4 shrink-0 text-green-600 dark:text-[#a3be8c]" />
                ) : (
                  <CheckCircleOutlineIcon className="h-4 w-4 shrink-0 text-gray-400 dark:text-[#81a1c1]" />
                )}
                <span
                  className={
                    item.done
                      ? "text-green-700 dark:text-[#a3be8c]"
                      : "text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#d8dee9]"
                  }
                >
                  {item.label}
                </span>
              </Link>
            ))}
          </div>
        ))}
    </section>
  );
}
