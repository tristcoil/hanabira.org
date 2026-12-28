"use client";

import React, { useMemo } from "react";
import { FiTrendingUp, FiBook, FiCheckCircle, FiAlertCircle, FiEye } from "react-icons/fi";
import { useUser } from "@/lib/localUser";
import { useDossier } from "@/components/knowledge/DossierProvider";
import { useVideoKnowledge, useVideoJlptLevels } from "./VideoComprehensionSummary";
import { TIER_META } from "@/features/knowledge/stateStyles";

interface ComprehensionScoreProps {
  darkMode?: boolean;
  showDetailed?: boolean;
}

// Helper function to get JLPT level badge color
const getJlptLevelColor = (level?: string, darkMode?: boolean): string => {
  if (!level || level === 'N/A') {
    return darkMode ? 'bg-[#4c566a] text-[#d8dee9]' : 'bg-gray-200 text-gray-600';
  }
  const colorMap: Record<string, { dark: string; light: string }> = {
    'N5': { dark: 'bg-[#a3be8c]/30 text-[#a3be8c]', light: 'bg-green-100 text-green-700' },
    'N4': { dark: 'bg-[#88c0d0]/30 text-[#88c0d0]', light: 'bg-blue-100 text-blue-700' },
    'N3': { dark: 'bg-[#ebcb8b]/30 text-[#ebcb8b]', light: 'bg-yellow-100 text-yellow-700' },
    'N2': { dark: 'bg-[#d08770]/30 text-[#d08770]', light: 'bg-orange-100 text-orange-700' },
    'N1': { dark: 'bg-[#bf616a]/30 text-[#bf616a]', light: 'bg-red-100 text-red-700' },
  };
  return colorMap[level]?.[darkMode ? 'dark' : 'light'] || (darkMode ? 'bg-[#4c566a] text-[#d8dee9]' : 'bg-gray-200 text-gray-600');
};

const ComprehensionScore: React.FC<ComprehensionScoreProps> = ({ 
  darkMode = false,
  showDetailed = true 
}) => {
  // The header chip's word list and knowledge (VideoComprehensionSummary's
  // useVideoKnowledge): the same % as the header for the same video.
  const vk = useVideoKnowledge();
  const { levels: jlptLevels, loading: isLoadingJlpt } = useVideoJlptLevels(vk);
  useUser();
  const { open: openDossier } = useDossier();

  const stats = useMemo(() => {
    if (!vk) return null;
    const total = vk.rows.length;
    const share = (n: number) => total > 0 ? Math.round((n / total) * 100) : 0;
    return {
      totalUniqueWords: total,
      knownWords: vk.counts.known,
      learningWords: vk.counts.learning,
      seenWords: vk.counts.seen,
      newWords: vk.counts.new,
      share,
      // Token-weighted, as the header measures: what you actually hear.
      knownPct: vk.coverage.tokenPct,
      withLearningPct: vk.coverage.tokenPctWithLearning,
      topNewWords: vk.rows
        .filter((r) => r.status === 'new')
        .slice(0, 10)
        .map((r) => ({ word: r.word, count: r.count, jlptLevel: jlptLevels?.get(r.word) || 'N/A' })),
    };
  }, [vk, jlptLevels]);

  // Get comprehension level label and color
  const getComprehensionLevel = (percentage: number): { label: string; color: string; bgColor: string } => {
    if (percentage >= 95) return { 
      label: 'Native Level', 
      color: 'text-purple-600 dark:text-purple-400',
      bgColor: 'bg-purple-100 dark:bg-purple-900/30'
    };
    if (percentage >= 90) return { 
      label: 'Advanced', 
      color: 'text-green-600 dark:text-green-400',
      bgColor: 'bg-green-100 dark:bg-green-900/30'
    };
    if (percentage >= 80) return { 
      label: 'Upper Intermediate', 
      color: 'text-blue-600 dark:text-[#88c0d0]',
      bgColor: 'bg-blue-100 dark:bg-[#5e81ac]/30'
    };
    if (percentage >= 70) return { 
      label: 'Intermediate', 
      color: 'text-indigo-600 dark:text-[#88c0d0]',
      bgColor: 'bg-indigo-100 dark:bg-[#5e81ac]/30'
    };
    if (percentage >= 60) return { 
      label: 'Lower Intermediate', 
      color: 'text-yellow-600 dark:text-yellow-400',
      bgColor: 'bg-yellow-100 dark:bg-yellow-900/30'
    };
    if (percentage >= 40) return { 
      label: 'Elementary', 
      color: 'text-orange-600 dark:text-orange-400',
      bgColor: 'bg-orange-100 dark:bg-orange-900/30'
    };
    return { 
      label: 'Beginner', 
      color: 'text-red-600 dark:text-red-400',
      bgColor: 'bg-red-100 dark:bg-red-900/30'
    };
  };

  // Don't show if no data
  if (!vk || !stats || stats.totalUniqueWords === 0) {
    return null;
  }

  // The header chip's headline, so this panel and the header always agree.
  const pct = vk.pct;
  const comprehensionLevel = getComprehensionLevel(pct);
  const muted = darkMode ? 'text-nord4' : 'text-gray-500';
  const tiles = [
    // The word-state palette (TIER_META): learning yellow, seen blue - the
    // same colours as the word dots on the subtitle lines.
    { label: 'Known', value: stats.knownWords, Icon: FiCheckCircle, tint: darkMode ? 'bg-[#a3be8c]/20' : 'bg-green-50', tone: TIER_META.known.text },
    { label: 'Learning', value: stats.learningWords, Icon: FiBook, tint: darkMode ? 'bg-[#ebcb8b]/20' : 'bg-yellow-50', tone: TIER_META.learning.text },
    { label: 'Warming up', value: stats.seenWords, Icon: FiEye, tint: darkMode ? 'bg-[#5e81ac]/20' : 'bg-blue-50', tone: TIER_META.seen.text },
    { label: 'New', value: stats.newWords, Icon: FiAlertCircle, tint: darkMode ? 'bg-nord0' : 'bg-gray-50', tone: darkMode ? 'text-nord6' : 'text-gray-700' },
  ];

  return (
    <div className={`rounded-lg border ${
      darkMode 
        ? 'bg-nord1 border-nord3' 
        : 'bg-white border-gray-200'
    }`}>
      {/* Header */}
      <div className={`px-4 py-3 border-b ${
        darkMode ? 'border-nord3' : 'border-gray-200'
      }`}>
        <div className="flex items-center gap-2">
          <FiTrendingUp className={`w-5 h-5 ${
            darkMode ? 'text-nord8' : 'text-indigo-600'
          }`} />
          <h3 className={`font-semibold text-lg ${
            darkMode ? 'text-nord6' : 'text-gray-900'
          }`}>
            Comprehension Score
          </h3>
        </div>
      </div>

      {/* Main Score Display */}
      <div className={`px-4 py-6 ${darkMode ? 'bg-nord0' : 'bg-gray-50'}`}>
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="flex items-baseline gap-2 tabular-nums">
              <span className={`text-4xl font-bold ${comprehensionLevel.color}`}>
                {pct}%
              </span>
              <span className={`text-sm ${muted}`}>
                known · {vk.newWords} new
              </span>
            </div>
            <div className={`mt-1 inline-flex items-center px-2 py-1 rounded-md text-xs font-medium ${
              comprehensionLevel.bgColor
            } ${comprehensionLevel.color}`}>
              {comprehensionLevel.label}
            </div>
            {vk.grammarCount > 0 && (
              <p className={`mt-1 text-xs ${muted}`}>
                {vk.vocabPct}% of the words · {vk.grammarCount} grammar point{vk.grammarCount !== 1 ? 's' : ''} above you
              </p>
            )}
          </div>

          <div className="text-right tabular-nums">
            <div className={`text-2xl font-semibold ${darkMode ? 'text-nord6' : 'text-gray-700'}`}>
              {stats.knownWords}/{stats.totalUniqueWords}
            </div>
            <div className={`text-xs ${muted}`}>
              unique words
            </div>
          </div>
        </div>

        {/* Progress Bars - weighted by how often each word is said */}
        <div className="space-y-3">
          {/* Known Words Progress */}
          <div>
            <div className="flex justify-between items-center mb-1">
              <span className={`text-xs font-medium ${darkMode ? 'text-nord6' : 'text-gray-700'}`}>
                Known Words
              </span>
              <span className={`text-xs tabular-nums ${muted}`}>
                {Math.round(stats.knownPct)}% of what you hear
              </span>
            </div>
            <div className={`h-2 rounded-full overflow-hidden ${
              darkMode ? 'bg-nord2' : 'bg-gray-200'
            }`}>
              <div
                className="h-full bg-green-500 dark:bg-[#a3be8c] transition-all duration-500"
                style={{ width: `${stats.knownPct}%` }}
              />
            </div>
          </div>

          {/* Known + Learning */}
          <div>
            <div className="flex justify-between items-center mb-1">
              <span className={`text-xs font-medium ${darkMode ? 'text-nord6' : 'text-gray-700'}`}>
                Known + Learning
              </span>
              <span className={`text-xs tabular-nums ${muted}`}>
                {Math.round(stats.withLearningPct)}%
              </span>
            </div>
            <div className={`h-2 rounded-full overflow-hidden ${
              darkMode ? 'bg-nord2' : 'bg-gray-200'
            }`}>
              <div className="h-full flex">
                <div
                  className="bg-green-500 dark:bg-[#a3be8c] transition-all duration-500"
                  style={{ width: `${stats.knownPct}%` }}
                />
                <div
                  className={`${TIER_META.learning.dot} transition-all duration-500`}
                  style={{ width: `${Math.max(0, stats.withLearningPct - stats.knownPct)}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Detailed Stats */}
      {showDetailed && (
        <>
          {/* Word Status Breakdown (unique content words) */}
          <div className={`px-4 py-4 border-t ${darkMode ? 'border-nord3' : 'border-gray-200'}`}>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {tiles.map(({ label, value, Icon, tint, tone }) => (
                <div key={label} className={`p-3 rounded-lg ${tint}`}>
                  <div className="flex items-center gap-2 mb-1">
                    <Icon className={`w-4 h-4 ${tone}`} />
                    <span className={`text-xs font-medium ${
                      darkMode ? 'text-nord6' : 'text-gray-700'
                    }`}>
                      {label}
                    </span>
                  </div>
                  <div className={`text-2xl font-bold tabular-nums ${tone}`}>
                    {value}
                  </div>
                  <div className={`text-xs tabular-nums ${muted}`}>
                    {stats.share(value)}%
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Top New Words */}
          {stats.topNewWords.length > 0 && (
            <div className={`px-4 py-4 border-t ${darkMode ? 'border-nord3' : 'border-gray-200'}`}>
              <div className="flex items-center gap-2 mb-3">
                <FiBook className={`w-4 h-4 ${darkMode ? 'text-nord8' : 'text-indigo-600'}`} />
                <h4 className={`text-sm font-semibold ${
                  darkMode ? 'text-nord6' : 'text-gray-900'
                }`}>
                  Most Frequent New Words
                </h4>
                {isLoadingJlpt && (
                  <span className={`text-xs ${muted}`}>
                    (Loading JLPT levels...)
                  </span>
                )}
              </div>
              <div className="space-y-2">
                {stats.topNewWords.map((item, index) => (
                  <div
                    key={item.word}
                    className={`flex items-center justify-between px-3 py-2 rounded ${
                      darkMode ? 'bg-nord0' : 'bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className={`text-xs font-mono ${
                        darkMode ? 'text-nord4' : 'text-gray-400'
                      }`}>
                        #{index + 1}
                      </span>
                      <button
                          type="button"
                          lang="ja"
                          onClick={() => openDossier(item.word, 'ja')}
                          aria-label={`Word details: ${item.word}`}
                          className={`font-medium rounded transition-colors hover:text-indigo-600 dark:hover:text-[#88c0d0] ${
                            darkMode ? 'text-nord6' : 'text-gray-900'
                          }`}
                        >
                          {item.word}
                        </button>
                    </div>
                    <div className="flex items-center gap-2">
                      {/* JLPT Level Badge */}
                      <span className={`text-xs px-2 py-0.5 rounded font-medium ${
                        getJlptLevelColor(item.jlptLevel, darkMode)
                      }`}>
                        {item.jlptLevel || 'N/A'}
                      </span>
                      <span className={`text-xs ${muted}`}>
                        appears
                      </span>
                      <span className={`text-sm font-semibold px-2 py-0.5 rounded tabular-nums ${
                        darkMode 
                          ? 'bg-nord2 text-nord6' 
                          : 'bg-gray-100 text-gray-700'
                      }`}>
                        {item.count}x
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Learning Recommendations */}
          <div className={`px-4 py-4 border-t ${
            darkMode ? 'border-nord3 bg-nord0' : 'border-gray-200 bg-gray-50'
          }`}>
            <div className={`text-xs ${darkMode ? 'text-nord4' : 'text-gray-600'}`}>
              {pct >= 95 && (
                <p>Excellent! You know almost all the words. This content is perfect for maintaining your level.</p>
              )}
              {pct >= 90 && pct < 95 && (
                <p>Great comprehension! A few new words to learn for complete mastery.</p>
              )}
              {pct >= 80 && pct < 90 && (
                <p>Good comprehension. This content is great for learning new vocabulary in context.</p>
              )}
              {pct >= 70 && pct < 80 && (
                <p>Decent understanding. You&apos;ll learn many new words with this content.</p>
              )}
              {pct >= 60 && pct < 70 && (
                <p>Challenging but doable. Consider using subtitles and dictionary lookups frequently.</p>
              )}
              {pct < 60 && (
                <p>This content is quite advanced. Consider easier content or study the new words first.</p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default ComprehensionScore;
