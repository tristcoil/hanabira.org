"use client";

import Link from "next/link";
import {
  AcademicCapIcon,
  BookOpenIcon,
  ClipboardDocumentListIcon,
} from "@heroicons/react/24/outline";
import type { JlptCoverage } from "@/features/coverage/knownWords";
import type { GrammarLevelCounts } from "@/features/knowledge/grammarStatus";
import { countLink, wordsHref } from "@/features/dashboard/shared/langTables";

/**
 * The JLPT level profile, from the account's own knowledge: words known per
 * JLPT list (known-words jlptCoverage) and grammar points known per level
 * (grammar-status byLevel). It used to read a per-device flip counter, so
 * every learner on a new device was "N5, Low".
 */
interface LanguageProfileProps {
  /** Per JLPT level ("N5".."N1") {known, total} words, server-computed. */
  vocab: JlptCoverage;
  /** grammar-status counts.byLevel ("N5".."N1"); null when unavailable. */
  grammar: Record<string, GrammarLevelCounts> | null;
  totalFlips: number;
}

const LEVELS = ["N5", "N4", "N3", "N2", "N1"] as const;
/** A level counts as reached at this share known. */
const REACHED_PCT = 60;

interface AreaEstimate {
  /** Index into LEVELS of the highest level reached; -1 below N5. */
  index: number;
  /** Share known (0-100) at the level shown: the one reached, or N5 below it. */
  pct: number;
}

const pctOf = (row: { known: number; total: number } | undefined) =>
  row && row.total > 0 ? Math.round((row.known / row.total) * 100) : 0;

/** The highest level with at least REACHED_PCT known (levels need not be consecutive). */
function areaEstimate(rows: Partial<Record<string, { known: number; total: number }>>): AreaEstimate {
  let index = -1;
  LEVELS.forEach((level, i) => {
    if (pctOf(rows[level]) >= REACHED_PCT) index = i;
  });
  return { index, pct: pctOf(rows[LEVELS[Math.max(index, 0)]]) };
}

const sum = (rows: Partial<Record<string, { known: number; total: number }>>, key: "known" | "total") =>
  LEVELS.reduce((n, level) => n + (rows[level]?.[key] ?? 0), 0);

export function estimateLevel(vocab: JlptCoverage, grammar: Record<string, GrammarLevelCounts> | null) {
  const words = areaEstimate(vocab);
  const grammarRows = grammar ?? {};
  const hasGrammar = LEVELS.some((level) => (grammarRows[level]?.cards ?? 0) > 0 || (grammarRows[level]?.known ?? 0) > 0);
  const points = hasGrammar ? areaEstimate(grammarRows) : null;
  // The lower of the two when both are measured; words alone otherwise.
  const index = points ? Math.min(words.index, points.index) : words.index;

  const totalKnown = sum(vocab, "known");
  const grammarTotal = sum(grammarRows, "total");
  const grammarPct = grammarTotal > 0 ? Math.round((sum(grammarRows, "known") / grammarTotal) * 100) : 0;
  let confidence: "Low" | "Medium" | "High" = "Low";
  if (points && totalKnown > 500 && grammarPct > 20) confidence = "Medium";
  if (points && totalKnown > 1500 && grammarPct > 40) confidence = "High";

  return { index, words, points, confidence, totalKnown };
}

const levelLabel = (index: number) => LEVELS[Math.max(index, 0)];

export default function LanguageProfile({ vocab, grammar, totalFlips }: LanguageProfileProps) {
  const estimate = estimateLevel(vocab, grammar);
  const totalAvailable = sum(vocab, "total");
  const overallVocabPct = totalAvailable > 0 ? Math.round((estimate.totalKnown / totalAvailable) * 100) : 0;
  const reached = estimate.index >= 0;

  const rows: { area: string; icon: typeof BookOpenIcon; tone: string; value: AreaEstimate | null }[] = [
    { area: "Vocabulary", icon: BookOpenIcon, tone: "text-blue-500 dark:text-[#88c0d0]", value: estimate.words },
    { area: "Grammar", icon: ClipboardDocumentListIcon, tone: "text-purple-500 dark:text-[#b48ead]", value: estimate.points },
  ];

  return (
    <div className="bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a] p-4">
      <div className="flex items-center gap-2 mb-3">
        <AcademicCapIcon className="w-5 h-5 text-indigo-500 dark:text-[#5e81ac]" />
        <h2 className="text-sm font-semibold text-gray-500 dark:text-[#81a1c1] uppercase tracking-wide">
          Language Profile
        </h2>
      </div>

      {/* Main level display */}
      <div className="flex items-center gap-4 mb-4">
        <div className="flex-shrink-0 w-16 h-16 rounded-xl bg-gradient-to-br from-indigo-100 to-purple-100 dark:from-[#5e81ac]/30 dark:to-[#b48ead]/30 flex items-center justify-center border border-indigo-200 dark:border-[#5e81ac]/40">
          <span className="text-2xl font-black text-indigo-700 dark:text-[#88c0d0]">
            {levelLabel(estimate.index)}
          </span>
        </div>
        <div>
          <p className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">
            {reached ? "Estimated JLPT Level" : `On the way to ${LEVELS[0]}`}
          </p>
          <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
            Confidence: <span className={`font-medium ${
              estimate.confidence === "High"
                ? "text-emerald-600 dark:text-[#a3be8c]"
                : estimate.confidence === "Medium"
                ? "text-amber-600 dark:text-[#ebcb8b]"
                : "text-gray-400 dark:text-[#81a1c1]"
            }`}>{estimate.confidence}</span>
          </p>
        </div>
      </div>

      {/* Skill breakdown */}
      <div className="space-y-2.5">
        {rows.map(({ area, icon: Icon, tone, value }) => (
          <div key={area} className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 w-24">
              <Icon className={`w-3.5 h-3.5 ${tone}`} />
              <span className="text-xs text-gray-600 dark:text-[#d8dee9]">{area}</span>
            </div>
            {value ? (
              <>
                <span className="text-xs font-bold text-gray-900 dark:text-[#eceff4] w-7 text-center">
                  {levelLabel(value.index)}
                </span>
                <div className="flex-1 bg-gray-200 dark:bg-[#4c566a] rounded-full h-1.5 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-indigo-400 dark:bg-[#5e81ac] transition-all duration-700"
                    style={{ width: `${Math.min(value.pct, 100)}%` }}
                  />
                </div>
                <span className="text-[10px] text-gray-400 dark:text-[#81a1c1] w-8 text-right">
                  {value.pct}%
                </span>
              </>
            ) : (
              <span className="flex-1 text-xs italic text-gray-400 dark:text-[#81a1c1]">No grammar cards yet</span>
            )}
          </div>
        ))}
      </div>

      {/* Summary stats */}
      <div className="mt-3 pt-3 border-t border-gray-100 dark:border-[#4c566a] grid grid-cols-3 gap-2 text-center">
        <Link href={wordsHref({ status: "known" })} className={countLink}>
          <div className="text-sm font-bold text-gray-900 dark:text-[#eceff4]">{estimate.totalKnown.toLocaleString()}</div>
          <div className="text-[10px] text-gray-500 dark:text-[#81a1c1]">JLPT Words Known</div>
        </Link>
        <div>
          <div className="text-sm font-bold text-gray-900 dark:text-[#eceff4]">{overallVocabPct}%</div>
          <div className="text-[10px] text-gray-500 dark:text-[#81a1c1]">Vocab Coverage</div>
        </div>
        <div>
          <div className="text-sm font-bold text-gray-900 dark:text-[#eceff4]">{totalFlips.toLocaleString()}</div>
          <div className="text-[10px] text-gray-500 dark:text-[#81a1c1]">Total Reviews</div>
        </div>
      </div>
    </div>
  );
}
