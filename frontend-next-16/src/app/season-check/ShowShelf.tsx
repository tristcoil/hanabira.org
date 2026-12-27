"use client";

/**
 * Shows checked before, from this browser's IndexedDB, re-measured against
 * today's vocabulary - "81% when you first checked, 87% now" is the progress
 * a learner can feel. A calm list under the drop zone, never the hero.
 */

import { XMarkIcon } from "@heroicons/react/24/outline";
import { JapaneseFlagIcon } from "@/components/ui/FlagIcons";
import type { SavedShow } from "@/features/readiness/savedShows";
import type { StudyLang } from "@/lib/studyLang";

const FLAG: Record<StudyLang, React.ReactNode> = {
  ja: <JapaneseFlagIcon size={16} />,
};

interface Props {
  shows: SavedShow[];
  /** Coverage now, per show id - absent when there is no vocabulary to measure. */
  nowPct: Record<string, number>;
  onOpen: (show: SavedShow) => void;
  onDelete: (id: string) => void;
}

export default function ShowShelf({ shows, nowPct, onOpen, onDelete }: Props) {
  if (shows.length === 0) return null;
  return (
    <section className="mt-10">
      <h2 className="text-sm font-semibold text-gray-700 dark:text-[#d8dee9] mb-2">Your shows</h2>
      <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden divide-y divide-gray-200 dark:divide-[#4c566a]">
        {shows.map((show) => {
          const now = nowPct[show.id];
          const first = show.firstPct;
          const rose = now !== undefined && first !== null && Math.round(now) > Math.round(first);
          return (
            <div key={show.id} className="flex items-center hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors">
              <button
                type="button"
                onClick={() => onOpen(show)}
                className="flex-1 min-w-0 px-4 py-3 flex items-center justify-between gap-3 text-left"
              >
                <span className="min-w-0 flex items-center gap-2">
                  <span className="shrink-0">{FLAG[show.lang]}</span>
                  <span className="min-w-0">
                    <span className="block text-sm text-gray-900 dark:text-[#eceff4] truncate">{show.name}</span>
                    <span className="block text-xs text-gray-500 dark:text-[#81a1c1]">
                      {show.episodes.length} episode{show.episodes.length === 1 ? "" : "s"}
                    </span>
                  </span>
                </span>
                {now !== undefined && (
                  <span className="shrink-0 text-xs tabular-nums text-gray-500 dark:text-[#81a1c1]">
                    {rose && <span>{Math.round(first as number)}% → </span>}
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-md font-medium bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0]">
                      {Math.round(now)}%
                    </span>
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => onDelete(show.id)}
                aria-label={`Forget ${show.name}`}
                className="px-3 py-3 text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
              >
                <XMarkIcon className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
