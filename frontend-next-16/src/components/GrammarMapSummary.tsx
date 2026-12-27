"use client";

/**
 * Detailed stats > Grammar map: the grammar mind map's coverage in the study
 * language (grammar-graph?statsOnly=1&lang=jp): JLPT N5-N1, with the map
 * and flashcards doors.
 */
import { useState, useEffect } from "react";
import Link from "next/link";
import { makeAuthenticatedRequest } from "@/utils/api";
import { API_LANG, type StudyLang } from "@/lib/studyLang";
import { langTables } from "@/features/dashboard/shared/langTables";

interface GrammarStats {
  [level: string]: {
    total: number;
    studied: number;
    easy: number;
    medium: number;
    hard: number;
    unknown: number;
    percentage: number;
  };
}

interface GrammarMapSummaryProps {
  token: string;
  /** The study language; its levels, its map and its deck. */
  lang?: StudyLang;
}

/** The level labels grammar-graph reports per language (grammar_graph.LANGS), easiest first. */
const LEVELS: Record<StudyLang, { labels: string[]; grid: string }> = {
  ja: { labels: ["N5", "N4", "N3", "N2", "N1"], grid: "grid-cols-5" },
};

/** One bar colour per level, easiest first. */
const LEVEL_COLORS = ["bg-sky-400", "bg-emerald-400", "bg-amber-400", "bg-orange-400", "bg-rose-400", "bg-purple-400"];

export default function GrammarMapSummary({ token, lang = "ja" }: GrammarMapSummaryProps) {
  const [stats, setStats] = useState<GrammarStats | null>(null);
  const [totalNodes, setTotalNodes] = useState(0);
  const [totalEdges, setTotalEdges] = useState(0);
  const [loading, setLoading] = useState(true);

  const { labels: levels, grid } = LEVELS[lang];
  const mapHref = langTables.grammar[lang].mapHref;

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setLoading(true);

    makeAuthenticatedRequest("GET", `/f-api/v1/grammar-graph?statsOnly=1&lang=${API_LANG[lang]}`, token)
      .then((res: any) => {
        if (!cancelled) {
          setStats(res.stats || {});
          setTotalNodes(res.totalNodes ?? (res.nodes || []).length);
          setTotalEdges(res.totalEdges ?? (res.edges || []).length);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [token, lang]);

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

  // Compute totals across the language's levels
  let totalGrammar = 0;
  let totalStudied = 0;
  let totalEasy = 0;
  let totalMedium = 0;
  let totalHard = 0;

  if (stats) {
    for (const level of levels) {
      const s = stats[level];
      if (s) {
        totalGrammar += s.total;
        totalStudied += s.studied;
        totalEasy += s.easy;
        totalMedium += s.medium;
        totalHard += s.hard;
      }
    }
  }

  if (!stats || totalGrammar === 0) {
    return (
      <div className="bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a] p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-[#eceff4] flex items-center gap-2">
            <svg className="w-4 h-4 text-[#b48ead] dark:text-[#b48ead]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
            </svg>
            Grammar Mind Map
          </h3>
        </div>
        <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
          Clone grammar flashcards to build your grammar mind map.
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

  const studiedPct = totalGrammar > 0 ? Math.round((totalStudied / totalGrammar) * 100) : 0;

  return (
    <div className="bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a] p-4">
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-[#eceff4] flex items-center gap-2">
          <svg className="w-4 h-4 text-[#b48ead] dark:text-[#b48ead]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
          </svg>
          Grammar Mind Map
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
          <span>{totalNodes} grammar points • {totalEdges} connections</span>
          <span>{studiedPct}% studied</span>
        </div>
        <div className="h-2 rounded-full overflow-hidden bg-gray-100 dark:bg-[#2e3440] flex">
          {totalEasy > 0 && (
            <div
              className="bg-emerald-400"
              style={{ width: `${(totalEasy / totalGrammar) * 100}%` }}
            />
          )}
          {totalMedium > 0 && (
            <div
              className="bg-amber-400"
              style={{ width: `${(totalMedium / totalGrammar) * 100}%` }}
            />
          )}
          {totalHard > 0 && (
            <div
              className="bg-rose-400"
              style={{ width: `${(totalHard / totalGrammar) * 100}%` }}
            />
          )}
        </div>
        <div className="flex items-center gap-3 mt-1 text-[9px] text-gray-400 dark:text-[#81a1c1]">
          <span className="flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            Easy ({totalEasy})
          </span>
          <span className="flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            Medium ({totalMedium})
          </span>
          <span className="flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
            Hard ({totalHard})
          </span>
        </div>
      </div>

      {/* Per-level mini coverage */}
      <div className={`grid ${grid} gap-1.5`}>
        {levels.map((level, i) => {
          const s = stats?.[level];
          const pct = s ? s.percentage : 0;
          return (
            <div key={level} className="text-center">
              <div className="text-[10px] font-medium text-gray-500 dark:text-[#81a1c1] mb-0.5">
                {level}
              </div>
              <div className="h-1.5 rounded-full bg-gray-100 dark:bg-[#2e3440] overflow-hidden">
                <div
                  className={`h-full rounded-full ${LEVEL_COLORS[i % LEVEL_COLORS.length]}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="text-[9px] text-gray-400 dark:text-[#81a1c1] mt-0.5">
                {s ? `${s.studied}/${s.total}` : "0/0"}
              </div>
            </div>
          );
        })}
      </div>

      {/* Flashcard source hint */}
      <div className="mt-3 pt-2.5 border-t border-gray-100 dark:border-[#4c566a] flex items-start gap-1.5 text-[11px] text-gray-400 dark:text-[#81a1c1]">
        <svg className="w-3.5 h-3.5 shrink-0 mt-px" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <span>
          Progress is based on your{" "}
          <Link href={langTables.reviewHref[lang]} className="text-[#5e81ac] dark:text-[#88c0d0] hover:underline">grammar SRS flashcards</Link>.
          Review &amp; clone more decks to expand your mind map.
        </span>
      </div>
    </div>
  );
}
