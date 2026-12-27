"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PlayIcon } from "@heroicons/react/24/solid";
import { TOTAL_LESSONS } from "@/data/courseCatalog";
import {
  completedCount,
  getLastVisited,
  type LastVisited,
  PROGRESS_EVENT,
} from "@/utils/contentProgress";

/** "Continue where you left off" banner on /content. Hidden until the
 *  visitor has opened at least one lesson on this device. */
export default function ContinueStrip() {
  const [last, setLast] = useState<LastVisited | undefined>();
  const [done, setDone] = useState(0);

  useEffect(() => {
    const refresh = () => {
      setLast(getLastVisited());
      setDone(completedCount());
    };
    refresh();
    window.addEventListener(PROGRESS_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(PROGRESS_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  if (!last) return null;

  const pct = Math.min(100, Math.round((done / TOTAL_LESSONS) * 100));

  return (
    <Link
      href={last.lessonHref}
      className="group block rounded-lg border border-indigo-200 dark:border-[#5e81ac]/40 bg-gradient-to-r from-indigo-50 to-white dark:from-[#5e81ac]/15 dark:to-[#3b4252] px-4 py-4 sm:px-6 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="flex-shrink-0 flex items-center justify-center w-10 h-10 rounded-full bg-indigo-100 dark:bg-[#5e81ac]/30 text-indigo-600 dark:text-[#88c0d0]">
            <PlayIcon className="w-4 h-4 ml-0.5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-900 dark:text-[#eceff4] truncate">
              Continue: {last.lessonTitle}
            </p>
            <p className="text-xs text-gray-500 dark:text-[#81a1c1] truncate">
              {last.seriesTitle}
              {done > 0 &&
                ` · ${done} of ${TOTAL_LESSONS} lessons completed (${pct}%)`}
            </p>
          </div>
        </div>
        <span className="hidden sm:inline text-sm text-indigo-600 dark:text-[#88c0d0] shrink-0 group-hover:translate-x-0.5 transition-transform">
          Resume →
        </span>
      </div>
    </Link>
  );
}
