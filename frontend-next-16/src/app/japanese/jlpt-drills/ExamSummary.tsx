"use client";

import React from "react";
import { CheckCircleIcon, XCircleIcon } from "@heroicons/react/24/solid";
import { ExamScore, SECTION_PASS } from "./examBuilder";
import { DrillLevel } from "./drillData";

// Sectional mock-exam scorecard: scaled 0–60 estimates per section against
// the 19-point pass line, overall 0–180 against the level's pass mark.

const ExamSummary: React.FC<{
  score: ExamScore;
  level: DrillLevel;
  short: string[];
}> = ({ score, level, short }) => (
  <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] overflow-hidden">
    {/* Verdict banner */}
    <div
      className={`px-4 py-4 text-center ${
        score.passed
          ? "bg-green-50 dark:bg-[#a3be8c]/20"
          : "bg-red-50 dark:bg-[#bf616a]/10"
      }`}
    >
      <p
        lang="ja"
        className={`text-2xl font-bold ${
          score.passed
            ? "text-green-700 dark:text-[#a3be8c]"
            : "text-red-600 dark:text-[#bf616a]"
        }`}
      >
        {score.passed ? "合格圏" : "不合格圏"}
      </p>
      <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">
        {level} estimate:{" "}
        <span className="font-bold text-gray-900 dark:text-[#eceff4]">
          {score.overallScaled}
        </span>
        /180 · pass mark {score.overallPassMark}
      </p>
    </div>

    {/* Section rows */}
    <div className="divide-y divide-gray-200 dark:divide-[#4c566a]">
      {score.sections.map((s) => (
        <div key={s.id} className="px-4 py-3 flex items-center gap-3">
          {s.pass ? (
            <CheckCircleIcon className="w-5 h-5 flex-shrink-0 text-emerald-500 dark:text-[#a3be8c]" />
          ) : (
            <XCircleIcon className="w-5 h-5 flex-shrink-0 text-red-400 dark:text-[#bf616a]" />
          )}
          <span lang="ja" className="w-24 text-sm font-semibold text-gray-900 dark:text-[#eceff4]">
            {s.label}
          </span>
          <div className="flex-1 h-2 bg-gray-100 dark:bg-[#2e3440] rounded-full overflow-hidden">
            <div
              className={`h-full transition-all ${
                s.pass
                  ? "bg-emerald-400 dark:bg-[#a3be8c]"
                  : "bg-red-400 dark:bg-[#bf616a]"
              }`}
              style={{ width: `${(s.scaled / 60) * 100}%` }}
            />
          </div>
          <span className="w-20 text-right text-sm text-gray-700 dark:text-[#d8dee9]">
            <span className="font-bold">{s.scaled}</span>/60
            <span className="block text-[10px] text-gray-400 dark:text-[#81a1c1]">
              {s.correct}/{s.total} · line {SECTION_PASS}
            </span>
          </span>
        </div>
      ))}
    </div>

    {/* Mondai breakdown */}
    <div className="px-4 py-3 bg-gray-50 dark:bg-[#2e3440] flex flex-wrap gap-2">
      {score.mondai.map((m) => (
        <span
          key={m.label}
          lang="ja"
          className={`inline-flex items-center px-2 py-1 rounded-md text-xs font-medium ${
            m.correct === m.total
              ? "bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]"
              : m.correct >= m.total / 2
              ? "bg-yellow-50 dark:bg-[#ebcb8b]/30 text-amber-700 dark:text-[#ebcb8b]"
              : "bg-red-50 dark:bg-[#bf616a]/20 text-red-600 dark:text-[#bf616a]"
          }`}
        >
          {m.label} {m.correct}/{m.total}
        </span>
      ))}
    </div>

    <p className="px-4 py-2.5 text-[11px] text-gray-400 dark:text-[#81a1c1] border-t border-gray-100 dark:border-[#4c566a]">
      Estimated scores - the official JLPT uses equated scaling and includes a
      reading section (coming to these drills soon
      {short.length > 0 && (
        <>; fewer questions than the real paper for: {short.join("、")}</>
      )}
      ).
    </p>
  </div>
);

export default ExamSummary;
