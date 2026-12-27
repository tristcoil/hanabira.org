"use client";

import React, { useEffect, useState } from "react";
import { ChartBarIcon } from "@heroicons/react/24/solid";
import { QuizStats } from "@/components/quiz/useQuizStore";
import {
  AxisScore,
  CategoryScore,
  ExamHistoryEntry,
  MIN_AXIS_ATTEMPTS,
  MIN_TOTAL_ATTEMPTS,
  axisScores,
  grammarCategoryScores,
  lastExam,
  overallReadiness,
} from "./readiness";

// Readiness panel (D6): per-section Wilson-lower-bound accuracy, overall
// estimate with confidence band, grammar-category weakness heatmap (tap a
// category to drill it), and the latest mock-exam result.

const EXAM_HISTORY_KEY = "hanabira_jlpt_exams_v1";

const catTint = (pct: number): string =>
  pct >= 80
    ? "bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]"
    : pct >= 50
    ? "bg-yellow-50 dark:bg-[#ebcb8b]/30 text-amber-700 dark:text-[#ebcb8b]"
    : "bg-red-50 dark:bg-[#bf616a]/20 text-red-600 dark:text-[#bf616a]";

const ReadinessPanel: React.FC<{
  stats: QuizStats;
  onDrillCategory: (category: string) => void;
}> = ({ stats, onDrillCategory }) => {
  const [last, setLast] = useState<ExamHistoryEntry | null>(null);
  useEffect(() => setLast(lastExam(EXAM_HISTORY_KEY)), [stats]);

  const axes: AxisScore[] = axisScores(stats.mastery);
  const totalAttempts = axes.reduce((s, a) => s + a.attempts, 0);
  const overall = overallReadiness(axes);
  const categories: CategoryScore[] = grammarCategoryScores(stats.mastery);

  return (
    <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-gray-800 dark:text-[#eceff4]">
        <ChartBarIcon className="w-4 h-4 text-indigo-500 dark:text-[#88c0d0]" />
        Readiness
        {overall && (
          <span className="ml-auto text-base font-bold text-gray-900 dark:text-[#eceff4]">
            {overall.pct}%
            <span className="text-xs font-medium text-gray-400 dark:text-[#81a1c1]">
              {" "}
              ±{overall.band}
            </span>
          </span>
        )}
      </p>

      {totalAttempts < MIN_TOTAL_ATTEMPTS ? (
        <p className="mt-2 text-xs text-gray-400 dark:text-[#81a1c1] italic">
          Answer {MIN_TOTAL_ATTEMPTS - totalAttempts} more drill questions to
          unlock your readiness estimate.
        </p>
      ) : (
        <>
          <div className="mt-3 space-y-2">
            {axes.map((a) => (
              <div key={a.id} className="flex items-center gap-3">
                <span lang="ja" className="w-20 text-xs font-medium text-gray-600 dark:text-[#d8dee9]">
                  {a.label}
                </span>
                <div className="flex-1 h-2 bg-gray-100 dark:bg-[#2e3440] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-indigo-400 to-emerald-400 dark:from-[#5e81ac] dark:to-[#a3be8c] transition-all"
                    style={{ width: `${a.low}%` }}
                  />
                </div>
                <span className="w-24 text-right text-xs text-gray-500 dark:text-[#81a1c1]">
                  {a.attempts < MIN_AXIS_ATTEMPTS ? (
                    <span className="italic">needs data ({a.attempts})</span>
                  ) : (
                    <>
                      <span className="font-bold text-gray-800 dark:text-[#eceff4]">{a.low}%</span>{" "}
                      · n={a.attempts}
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>

          {categories.length > 0 && (
            <div className="mt-3 pt-3 border-t border-gray-100 dark:border-[#4c566a]">
              <p className="text-xs text-gray-400 dark:text-[#81a1c1] mb-1.5">
                Grammar accuracy by category - tap to drill:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {categories.slice(0, 12).map((c) => (
                  <button
                    key={c.category}
                    type="button"
                    onClick={() => onDrillCategory(c.category)}
                    className={`inline-flex items-center px-2 py-1 rounded-md text-xs font-medium hover:opacity-80 transition-opacity ${catTint(c.pct)}`}
                    title={`${c.correct}/${c.attempts} first-try correct`}
                  >
                    {c.category} {c.pct}%
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <p className="mt-3 text-[11px] text-gray-400 dark:text-[#81a1c1]">
        {last && (
          <>
            Last mock: {last.level} {last.overall}/180 (
            {new Date(last.date).toLocaleDateString()}) ·{" "}
          </>
        )}
        Reading isn&apos;t covered yet - estimates span 文字・語彙・文法・聴解.
      </p>
    </div>
  );
};

export default ReadinessPanel;
