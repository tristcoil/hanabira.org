"use client";

/**
 * Detailed stats > Word map: the learner's vocabulary mind map in the study
 * language (knowledge-graph/stats?lang=jp), with the JLPT mini coverage
 * (each level opens its word list) and the N5 line.
 */
import { useState, useEffect } from "react";
import Link from "next/link";
import { makeAuthenticatedRequest } from "@/utils/api";
import { useWordKnowledge } from "@/features/parser/wordKnowledge";
import { API_LANG, type StudyLang } from "@/lib/studyLang";
import { jlptListHref, langTables } from "@/features/dashboard/shared/langTables";

interface CoverageStats {
  totalWords: number;
  knownWords: number;
  seenWords: number;
  jlptCoverage: Record<string, { known: number; total: number; percentage: number }>;
  edgeCount: number;
  recentGrowth: {
    wordsLast7Days: number;
    wordsLast30Days: number;
  };
}

interface KnowledgeMapSummaryProps {
  token: string;
  /** The study language; its map and its counts. */
  lang?: StudyLang;
}

const JLPT_COLORS: Record<string, string> = {
  N5: "bg-sky-400",
  N4: "bg-emerald-400",
  N3: "bg-amber-400",
  N2: "bg-orange-400",
  N1: "bg-rose-400",
};

/**
 * W1d compact milestone line - % of the N5 tier known. Server-computed
 * against the live Tanos lists (see CoverageMilestones), so this line and
 * the milestone widget can no longer disagree about the same percentage.
 * Japanese only: mounted only there, so other languages never load it.
 */
function N5Line() {
  const n5 = useWordKnowledge("ja")?.jlptCoverage?.N5;
  if (!n5 || n5.total === 0) return null;
  return (
    <div className="mb-3 text-xs text-gray-500 dark:text-[#81a1c1]">
      N5 vocab:{" "}
      <span className="font-semibold text-gray-700 dark:text-[#d8dee9]">{Math.round((n5.known / n5.total) * 100)}%</span> known
    </div>
  );
}

/** The JLPT mini coverage is Japanese material. */
const JLPT_DETAIL: Record<StudyLang, boolean> = { ja: true, };

export default function KnowledgeMapSummary({ token, lang = "ja" }: KnowledgeMapSummaryProps) {
  const [stats, setStats] = useState<CoverageStats | null>(null);
  const [loading, setLoading] = useState(true);
  const mapHref = langTables.wordMapHref[lang] ?? "/knowledge-map";
  const jlpt = JLPT_DETAIL[lang];

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setLoading(true);

    makeAuthenticatedRequest("GET", `/f-api/v1/knowledge-graph/stats?lang=${API_LANG[lang]}`, token)
      .then((res: any) => {
        if (!cancelled) {
          setStats(res.data || res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [token, lang]);

  const totalWords = stats ? stats.totalWords : 0;

  if (loading) {
    return (
      <div className="bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a] p-4 animate-pulse">
        <div className="h-5 w-40 bg-gray-200 dark:bg-[#434c5e] rounded mb-3" />
        <div className="h-3 w-full bg-gray-200 dark:bg-[#434c5e] rounded mb-4" />
        <div className="grid grid-cols-3 gap-3">
          <div className="h-14 bg-gray-200 dark:bg-[#434c5e] rounded" />
          <div className="h-14 bg-gray-200 dark:bg-[#434c5e] rounded" />
          <div className="h-14 bg-gray-200 dark:bg-[#434c5e] rounded" />
        </div>
      </div>
    );
  }

  if (!stats || totalWords === 0) {
    return (
      <div className="bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a] p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-[#eceff4] flex items-center gap-2">
            <svg className="w-4 h-4 text-[#5e81ac] dark:text-[#88c0d0]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            Vocabulary Mind Map
          </h3>
        </div>
        <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
          Start mining vocabulary to build your vocabulary mind map.
        </p>
        <Link
          href={mapHref}
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#5e81ac] dark:text-[#88c0d0] hover:underline"
        >
          Explore Mind Map
          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </Link>
      </div>
    );
  }

  const knownPct = totalWords > 0 ? Math.round((stats.knownWords / totalWords) * 100) : 0;

  return (
    <div className="bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a] p-4">
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-[#eceff4] flex items-center gap-2">
          <svg className="w-4 h-4 text-[#5e81ac] dark:text-[#88c0d0]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          Vocabulary Mind Map
        </h3>
        <Link
          href={mapHref}
          className="text-xs font-medium text-[#5e81ac] dark:text-[#88c0d0] hover:underline flex items-center gap-1"
        >
          View Mind Map
          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </Link>
      </div>

      {/* Overall progress bar */}
      <div className="mb-3">
        <div className="flex items-center justify-between text-xs text-gray-500 dark:text-[#81a1c1] mb-1">
          <span>{totalWords} words • {stats.edgeCount} connections</span>
          <span>{knownPct}% mastered</span>
        </div>
        <div className="h-2 rounded-full overflow-hidden bg-gray-100 dark:bg-[#2e3440] flex">
          {stats.knownWords > 0 && (
            <div
              className="bg-emerald-400 transition-all"
              style={{ width: `${(stats.knownWords / totalWords) * 100}%` }}
            />
          )}
          {stats.seenWords > 0 && (
            <div
              className="bg-amber-400 transition-all"
              style={{ width: `${(stats.seenWords / totalWords) * 100}%` }}
            />
          )}
        </div>
      </div>

      {/* JLPT mini coverage: each level opens its word list */}
      {jlpt && (
        <div className="grid grid-cols-5 gap-1.5 mb-3">
          {["N5", "N4", "N3", "N2", "N1"].map((level) => {
            const cov = stats.jlptCoverage?.[level];
            const pct = cov ? cov.percentage : 0;
            return (
              <Link
                key={level}
                href={jlptListHref(level)}
                title={`Study the ${level} words`}
                className="group block rounded text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0]"
              >
                <div className="text-[10px] font-medium text-gray-500 dark:text-[#81a1c1] mb-0.5 underline-offset-2 group-hover:underline">
                  {level}
                </div>
                <div className="h-1.5 rounded-full bg-gray-100 dark:bg-[#2e3440] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${JLPT_COLORS[level]} transition-all`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="text-[9px] text-gray-400 dark:text-[#81a1c1] mt-0.5">
                  {Math.round(pct)}%
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* W1d compact milestone line */}
      {jlpt && <N5Line />}

      {/* Growth */}
      <div className="flex items-center gap-3 text-xs text-gray-500 dark:text-[#81a1c1]">
        {stats.recentGrowth?.wordsLast7Days > 0 && (
          <span className="flex items-center gap-1">
            <svg className="w-3 h-3 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
            </svg>
            +{stats.recentGrowth.wordsLast7Days} this week
          </span>
        )}
        {stats.recentGrowth?.wordsLast30Days > 0 && (
          <span className="flex items-center gap-1">
            <svg className="w-3 h-3 text-sky-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
            </svg>
            +{stats.recentGrowth.wordsLast30Days} this month
          </span>
        )}
      </div>
    </div>
  );
}
