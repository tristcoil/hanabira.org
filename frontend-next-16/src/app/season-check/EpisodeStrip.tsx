"use client";

/**
 * One tile per episode: your coverage when there is a vocabulary to measure
 * against, the account-free difficulty otherwise. Tapping a tile focuses the
 * page on that episode; tapping it again returns to the whole show.
 */

import { approxWords, type DifficultyProfile } from "@/features/readiness/difficulty";

interface Props {
  labels: string[];
  /** Personal coverage per episode, or null in difficulty mode. */
  pcts: number[] | null;
  /** Difficulty per episode (difficulty mode only); null while loading or unknown. */
  difficulties: (DifficultyProfile | null)[];
  targetPct: number;
  selected: number | null;
  onSelect: (index: number | null) => void;
}

/** Text tint by distance from the learner's target - calm, color only. */
function pctTint(pct: number, target: number): string {
  if (pct >= target) return "text-green-700 dark:text-[#a3be8c]";
  if (pct >= target - 8) return "text-blue-700 dark:text-[#88c0d0]";
  if (pct >= target - 20) return "text-yellow-700 dark:text-[#ebcb8b]";
  return "text-orange-700 dark:text-[#d08770]";
}

export default function EpisodeStrip({ labels, pcts, difficulties, targetPct, selected, onSelect }: Props) {
  return (
    <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2">
      {labels.map((label, i) => {
        const isSelected = selected === i;
        const pct = pcts?.[i];
        const need = difficulties[i]?.wordsFor["95"];
        return (
          <button
            key={`${label}-${i}`}
            type="button"
            onClick={() => onSelect(isSelected ? null : i)}
            aria-pressed={isSelected}
            title={pcts ? `${label}: you understand about ${Math.round(pct ?? 0)}%` : `${label}: about ${approxWords(need ?? null)} words cover 95%`}
            className={`rounded-md px-1.5 py-2 text-center border transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] ${
              isSelected
                ? "bg-indigo-50 dark:bg-[#5e81ac]/30 border-blue-300 dark:border-[#5e81ac]"
                : "bg-white dark:bg-[#3b4252] border-gray-200 dark:border-[#4c566a] hover:border-indigo-300 dark:hover:border-[#5e81ac]"
            }`}
          >
            <span className="block text-[11px] text-gray-500 dark:text-[#81a1c1] truncate">{label}</span>
            {pcts ? (
              <span className={`block text-sm font-semibold tabular-nums ${pctTint(pct ?? 0, targetPct)}`}>
                {Math.round(pct ?? 0)}%
              </span>
            ) : (
              <span className="block text-sm font-semibold tabular-nums text-gray-700 dark:text-[#d8dee9]">
                {difficulties[i] ? approxWords(need ?? null).replace("~", "") : "…"}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
