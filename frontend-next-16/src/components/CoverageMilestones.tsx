"use client";

/**
 * W1d - Vocabulary milestone widget (meaning loop).
 *
 * Shows what share of the JLPT N5 / N4 / N3 vocabulary tiers the user
 * already knows.
 *
 * The counts are computed server-side (GET /f-api/v1/known-words ->
 * jlptCoverage) against the live Tanos lists. This used to bundle its own
 * copy of the tiers, which drifted from the live data - it reported N5 as 663
 * words against the backend's 662, and split variant spellings ("川/河")
 * differently - so the same learner saw two different N5 percentages
 * depending on which widget they looked at.
 *
 * Each tile opens that level's word list in the flip cards (quick_vocab
 * ?level=N5), where its unknown words are studied. Reads the shared
 * known-words snapshot (useWordKnowledge), so it follows status writes live.
 *
 * Renders nothing for anonymous users or while the coverage is unavailable.
 */
import Link from "next/link";
import { AcademicCapIcon } from "@heroicons/react/24/outline";
import { useWordKnowledge } from "@/features/parser/wordKnowledge";
import { jlptListHref } from "@/features/dashboard/shared/langTables";

const TIERS = [
  {
    level: "N5",
    label: "N5 vocab",
    tint: "bg-blue-50 dark:bg-[#5e81ac]/30",
    bar: "bg-blue-400 dark:bg-[#81a1c1]",
  },
  {
    level: "N4",
    label: "N4 vocab",
    tint: "bg-green-50 dark:bg-[#a3be8c]/30",
    bar: "bg-green-400 dark:bg-[#a3be8c]",
  },
  {
    level: "N3",
    label: "N3 vocab",
    tint: "bg-purple-50 dark:bg-[#b48ead]/30",
    bar: "bg-purple-400 dark:bg-[#b48ead]",
  },
] as const;

interface CoverageMilestonesProps {
  idToken: string;
}

export default function CoverageMilestones({ idToken }: CoverageMilestonesProps) {
  const coverage = useWordKnowledge("ja")?.jlptCoverage ?? null;

  if (!idToken || !coverage) return null;

  const tiers = TIERS.map((t) => {
    const row = coverage[t.level];
    const hit = row?.known ?? 0;
    const total = row?.total ?? 0;
    const pct = total > 0 ? Math.round((hit / total) * 100) : 0;
    return { ...t, hit, total, pct };
  });

  return (
    <div className="bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a] p-4">
      <h3 className="text-sm font-semibold text-gray-900 dark:text-[#eceff4] flex items-center gap-2 mb-3">
        <AcademicCapIcon className="w-4 h-4 text-[#5e81ac] dark:text-[#88c0d0]" />
        Vocabulary Milestones
      </h3>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
        {tiers.map((t) => (
          <Link
            key={t.level}
            href={jlptListHref(t.level)}
            title={`Study the ${t.level} words`}
            className={`group block p-2 rounded ${t.tint} focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0]`}
          >
            <div className="flex items-baseline justify-between">
              <span className="font-semibold text-gray-900 dark:text-[#eceff4]">{t.label}</span>
              <span className="text-gray-700 dark:text-[#d8dee9]">{t.pct}% known</span>
            </div>
            <div className="mt-1.5 h-1.5 rounded-full bg-gray-100 dark:bg-[#2e3440] overflow-hidden">
              <div
                className={`h-full rounded-full ${t.bar} transition-all`}
                style={{ width: `${t.pct}%` }}
              />
            </div>
            <div className="mt-1 text-[10px] text-gray-500 underline-offset-2 group-hover:underline dark:text-[#81a1c1]">
              {t.hit} / {t.total} words
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
