"use client";

// Grammar point overview card: progress bar, first-try accuracy chip, and a
// "Learn" link into the grammar library.

import React from "react";
import { AcademicCapIcon, ChevronRightIcon } from "@heroicons/react/24/solid";
import type { GrammarPointPayload } from "@/data/grammar-quiz";
import type { GrammarPointStatus } from "@/features/knowledge/grammarStatus";
import GrammarStateDot from "@/components/knowledge/GrammarStateDot";
import { CheckIcon } from "./dnd";
import { useQuizLang } from "./langContext";

interface GrammarPointCardProps {
  gp: GrammarPointPayload;
  onSelect: (gp: GrammarPointPayload) => void;
  completedCount: number;
  totalCount: number;
  accuracyPercent: number | null;
  /** The point's review state from the parent's useGrammarStatus (null = no
   *  card); omitted, the dot reads it itself. */
  srsPoint?: GrammarPointStatus | null;
}

export const GrammarPointCard: React.FC<GrammarPointCardProps> = ({
  gp,
  onSelect,
  completedCount,
  totalCount,
  accuracyPercent,
  srsPoint,
}) => {
  const { lessonHref, flag } = useQuizLang();
  const progressPercent = totalCount > 0 ? (completedCount / totalCount) * 100 : 0;
  const isComplete = completedCount === totalCount;
  const isPartial = completedCount > 0 && !isComplete;

  return (
    <div
      onClick={() => onSelect(gp)}
      className={`cursor-pointer rounded-xl border-2 overflow-hidden transition-all duration-200
        hover:shadow-lg hover:scale-[1.02] active:scale-[0.98]
        ${isComplete
          ? "bg-emerald-50 dark:bg-[#a3be8c]/10 border-emerald-300 dark:border-[#a3be8c]"
          : isPartial
            ? "bg-amber-50 dark:bg-[#ebcb8b]/10 border-amber-300 dark:border-[#ebcb8b]"
            : "bg-white dark:bg-[#3b4252] border-gray-200 dark:border-[#4c566a] hover:border-indigo-300 dark:hover:border-[#5e81ac]"
        }`}
    >
      {/* Progress bar at top */}
      <div className="h-1.5 w-full bg-gray-100 dark:bg-[#2e3440]">
        <div
          className={`h-full transition-all duration-500 ${
            isComplete
              ? "bg-emerald-500 dark:bg-[#a3be8c]"
              : isPartial
                ? "bg-amber-500 dark:bg-[#ebcb8b]"
                : "bg-gray-300 dark:bg-[#4c566a]"
          }`}
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      <div className="p-4">
        {/* Header with grammar point */}
        <div className="flex items-start justify-between gap-3 mb-2">
          <h4 className="text-lg font-bold text-gray-900 dark:text-[#eceff4]">
            {gp.grammarPointJP}
          </h4>
          <div className="flex items-center gap-1 flex-shrink-0">
            {/* Review state of the point in the learner's grammar deck (quiet, slot reserved) */}
            {gp.srs && <GrammarStateDot title={gp.srs.title} lang={flag} point={srsPoint} className="mr-1.5" />}
            {isComplete ? (
              <span className="flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-[#a3be8c] bg-emerald-100 dark:bg-[#a3be8c]/20 px-2 py-0.5 rounded-full">
                <CheckIcon /> Done
              </span>
            ) : (
              <span className={`text-sm font-medium ${
                isPartial
                  ? "text-amber-600 dark:text-[#ebcb8b]"
                  : "text-gray-500 dark:text-[#81a1c1]"
              }`}>
                {completedCount}/{totalCount}
              </span>
            )}
          </div>
        </div>

        {/* English description */}
        <p className="text-sm text-gray-600 dark:text-[#81a1c1]">
          {gp.grammarPointEn}
        </p>

        {/* Accuracy chip */}
        {accuracyPercent !== null && (
          <span className="mt-2 inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0]">
            {accuracyPercent}% first try
          </span>
        )}

        {/* Actions */}
        <div className="mt-3 flex items-center justify-between">
          <div className="flex items-center gap-1 text-xs text-indigo-600 dark:text-[#88c0d0] font-medium">
            <span>Practice exercises</span>
            <ChevronRightIcon className="w-5 h-5" />
          </div>
          {gp.srs && (
            <a
              href={lessonHref(gp.srs.title)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 text-xs font-medium text-gray-500 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
              title="Read the grammar explanation before practicing"
            >
              <AcademicCapIcon className="w-4 h-4" /> Learn
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
