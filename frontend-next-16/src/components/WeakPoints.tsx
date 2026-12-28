"use client";

import Link from "next/link";
import {
  ExclamationTriangleIcon,
  ArrowTrendingUpIcon,
} from "@heroicons/react/24/outline";

interface WeakPointsProps {
  knownWordCounts: Record<string, number>;
  totalWords: Record<string, number>;
  quizStats: { totalGP: number; completedGP: number; partialGP: number };
}

interface WeakArea {
  area: string;
  score: number;
  label: string;
  href: string;
  suggestion: string;
}

export default function WeakPoints({ knownWordCounts, totalWords, quizStats }: WeakPointsProps) {
  const weakAreas: WeakArea[] = [];

  // Analyze vocabulary levels
  for (const level of Object.keys(totalWords)) {
    const total = totalWords[level] || 1;
    const known = knownWordCounts[level] || 0;
    const pct = Math.round((known / total) * 100);
    if (pct < 50) {
      weakAreas.push({
        area: level,
        score: pct,
        label: `${level} Vocabulary`,
        href: "/japanese/quick_vocab",
        suggestion: `${known}/${total} words known (${pct}%)`,
      });
    }
  }

  // Analyze grammar
  if (quizStats.totalGP > 0) {
    const grammarPct = Math.round((quizStats.completedGP / quizStats.totalGP) * 100);
    if (grammarPct < 50) {
      weakAreas.push({
        area: "grammar",
        score: grammarPct,
        label: "Grammar Quiz",
        href: "/japanese/grammar-quiz",
        suggestion: `${quizStats.completedGP}/${quizStats.totalGP} completed (${grammarPct}%)`,
      });
    }
  }

  // Sort by lowest score first
  weakAreas.sort((a, b) => a.score - b.score);

  if (weakAreas.length === 0) {
    return (
      <div className="bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a] p-4">
        <div className="flex items-center gap-2 mb-2">
          <ArrowTrendingUpIcon className="w-5 h-5 text-emerald-500 dark:text-[#a3be8c]" />
          <h2 className="text-sm font-semibold text-gray-500 dark:text-[#81a1c1] uppercase tracking-wide">
            Focus Areas
          </h2>
        </div>
        <p className="text-sm text-emerald-600 dark:text-[#a3be8c]">
          Great job! All your areas are above 50%. Keep it up!
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a] p-4">
      <div className="flex items-center gap-2 mb-3">
        <ExclamationTriangleIcon className="w-5 h-5 text-amber-500 dark:text-[#ebcb8b]" />
        <h2 className="text-sm font-semibold text-gray-500 dark:text-[#81a1c1] uppercase tracking-wide">
          Focus Areas
        </h2>
      </div>
      <div className="space-y-2.5">
        {weakAreas.slice(0, 4).map((wa) => (
          <Link
            key={wa.area}
            href={wa.href}
            className="flex items-center justify-between p-2.5 rounded-lg bg-amber-50/50 dark:bg-[#ebcb8b]/10 border border-amber-100 dark:border-[#ebcb8b]/20 hover:border-amber-300 dark:hover:border-[#ebcb8b]/40 transition-colors group"
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">
                  {wa.label}
                </span>
                <span className={`text-xs font-bold px-1.5 py-0.5 rounded ${
                  wa.score < 20
                    ? 'bg-red-100 dark:bg-[#bf616a]/20 text-red-700 dark:text-[#bf616a]'
                    : wa.score < 35
                    ? 'bg-amber-100 dark:bg-[#d08770]/20 text-amber-700 dark:text-[#d08770]'
                    : 'bg-yellow-100 dark:bg-[#ebcb8b]/20 text-yellow-700 dark:text-[#ebcb8b]'
                }`}>
                  {wa.score}%
                </span>
              </div>
              <p className="text-xs text-gray-500 dark:text-[#81a1c1] mt-0.5">
                {wa.suggestion}
              </p>
            </div>
            <span className="text-xs text-blue-600 dark:text-[#88c0d0] font-medium opacity-0 group-hover:opacity-100 transition-opacity ml-2">
              Practice →
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
