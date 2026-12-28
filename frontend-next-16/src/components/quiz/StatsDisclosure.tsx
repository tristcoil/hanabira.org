"use client";

import React from "react";
import { ChartBarIcon } from "@heroicons/react/24/outline";
import { Disclosure } from "./Lobby";
import { firstTry, isMasteredEntry, type QuizStoreApi } from "./useQuizStore";

/**
 * "Your stats" for one item prefix ("kanji:" / "word:"): drilled, mastered,
 * first-try accuracy, and the trouble items with a drill shortcut. All
 * numbers are first-try only - a re-asked miss answered right is not a win.
 */
const StatsDisclosure: React.FC<{
  id: string;
  store: QuizStoreApi;
  prefix: string;
  /** Singular noun for the items, e.g. "kanji" / "word". */
  noun: string;
  onDrillTrouble?: () => void;
  drillLabel?: string;
}> = ({ id, store, prefix, noun, onDrillTrouble, drillLabel }) => {
  if (!store.mounted) return null;
  const entries = Object.entries(store.stats.mastery).filter(([k]) => k.startsWith(prefix));
  if (entries.length === 0) return null;
  let seen = 0;
  let correct = 0;
  let mastered = 0;
  const trouble: { item: string; wrong: number }[] = [];
  for (const [k, m] of entries) {
    const ft = firstTry(m);
    seen += ft.seen;
    correct += ft.correct;
    const isM = isMasteredEntry(m);
    if (isM) mastered++;
    else if (ft.wrong >= 2) trouble.push({ item: k.slice(prefix.length), wrong: ft.wrong });
  }
  trouble.sort((a, b) => b.wrong - a.wrong);
  const accuracy = seen ? Math.round((correct / seen) * 100) : 0;
  const tiles: [string, string | number, string][] = [
    [`${noun === "kanji" ? "Kanji" : "Words"} drilled`, entries.length, "bg-blue-50 dark:bg-[#5e81ac]/30"],
    ["Mastered", mastered, "bg-green-50 dark:bg-[#a3be8c]/30"],
    ["First-try accuracy", `${accuracy}%`, "bg-purple-50 dark:bg-[#b48ead]/30"],
    ["Answers", seen, "bg-yellow-50 dark:bg-[#ebcb8b]/30"],
  ];

  return (
    <Disclosure id={id} icon={ChartBarIcon} title="Your stats" meta={`${accuracy}% first try`}>
      <div className="px-4 py-4 sm:px-6 space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          {tiles.map(([label, value, tint]) => (
            <div key={label} className={`${tint} p-2 rounded`}>
              <span className="block text-gray-600 dark:text-[#d8dee9]">{label}</span>
              <span className="block mt-0.5 text-base font-semibold text-gray-900 dark:text-[#eceff4] tabular-nums">{value}</span>
            </div>
          ))}
        </div>
        {trouble.length > 0 && (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-[#81a1c1] mb-1.5">
              Trouble {noun === "kanji" ? "kanji" : "words"}
            </p>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {trouble.slice(0, 10).map((t) => (
                <span
                  key={t.item}
                  lang="ja"
                  className="inline-flex items-center px-2 py-0.5 rounded-md text-sm bg-red-50 dark:bg-[#bf616a]/20 text-red-600 dark:text-[#bf616a]"
                >
                  {t.item}
                  <span className="ml-1 text-xs opacity-70">×{t.wrong}</span>
                </span>
              ))}
            </div>
            {onDrillTrouble && (
              <button
                type="button"
                onClick={onDrillTrouble}
                className="text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
              >
                {drillLabel ?? "Drill them"} →
              </button>
            )}
          </div>
        )}
        <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
          Saved on this device.
        </p>
      </div>
    </Disclosure>
  );
};

export default StatsDisclosure;
