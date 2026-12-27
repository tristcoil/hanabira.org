"use client";

import React, { useMemo } from "react";
import { FiLayers, FiTrendingUp, FiInfo } from "react-icons/fi";
import { useVideoKnowledge, useVideoJlptLevels, JLPT_LOOKUP_MAX } from "./VideoComprehensionSummary";

interface JLPTLevelBreakdownProps {
  darkMode?: boolean;
  compact?: boolean;
}

interface JLPTStats {
  N5: { count: number; percentage: number; known: number; };
  N4: { count: number; percentage: number; known: number; };
  N3: { count: number; percentage: number; known: number; };
  N2: { count: number; percentage: number; known: number; };
  N1: { count: number; percentage: number; known: number; };
  Unknown: { count: number; percentage: number; known: number; };
  totalWords: number;
  averageLevel: string;
  difficulty: string;
}

const JLPTLevelBreakdown: React.FC<JLPTLevelBreakdownProps> = ({
  darkMode = false,
  compact = false,
}) => {
  // The header chip's word list with each word's state (known / learning /
  // ...) from the same knowledge, and one shared JLPT lookup per video.
  const vk = useVideoKnowledge();
  const { levels, loading } = useVideoJlptLevels(vk);

  const jlptStats: JLPTStats = useMemo(() => {
    const levelCounts = {
      N5: { count: 0, known: 0 },
      N4: { count: 0, known: 0 },
      N3: { count: 0, known: 0 },
      N2: { count: 0, known: 0 },
      N1: { count: 0, known: 0 },
      Unknown: { count: 0, known: 0 },
    };
    // The looked-up words (most frequent first, the endpoint's cap).
    const rows = vk && levels ? vk.rows.slice(0, JLPT_LOOKUP_MAX) : [];
    for (const row of rows) {
      const level = levels?.get(row.word);
      const bucket = level && level in levelCounts ? (level as keyof typeof levelCounts) : "Unknown";
      levelCounts[bucket].count++;
      if (row.status === "known") levelCounts[bucket].known++;
    }

    const totalWords = rows.length;
    const entry = (level: keyof typeof levelCounts) => ({
      count: levelCounts[level].count,
      percentage: totalWords > 0 ? (levelCounts[level].count / totalWords) * 100 : 0,
      known: levelCounts[level].known,
    });
    const stats: JLPTStats = {
      N5: entry("N5"),
      N4: entry("N4"),
      N3: entry("N3"),
      N2: entry("N2"),
      N1: entry("N1"),
      Unknown: entry("Unknown"),
      totalWords,
      averageLevel: 'N3',
      difficulty: 'Intermediate',
    };

    // Determine average level (weighted by count)
    const weights = { N5: 5, N4: 4, N3: 3, N2: 2, N1: 1, Unknown: 0 };
    let weightedSum = 0;
    let weightCount = 0;

    Object.entries(levelCounts).forEach(([level, data]) => {
      if (level !== 'Unknown' && data.count > 0) {
        weightedSum += weights[level as keyof typeof weights] * data.count;
        weightCount += data.count;
      }
    });

    const avgWeight = weightCount > 0 ? weightedSum / weightCount : 3;

    if (avgWeight >= 4.5) {
      stats.averageLevel = 'N5';
      stats.difficulty = 'Beginner';
    } else if (avgWeight >= 3.5) {
      stats.averageLevel = 'N4-N5';
      stats.difficulty = 'Elementary';
    } else if (avgWeight >= 2.5) {
      stats.averageLevel = 'N3-N4';
      stats.difficulty = 'Intermediate';
    } else if (avgWeight >= 1.5) {
      stats.averageLevel = 'N2-N3';
      stats.difficulty = 'Upper Intermediate';
    } else if (avgWeight >= 0.5) {
      stats.averageLevel = 'N1-N2';
      stats.difficulty = 'Advanced';
    } else {
      stats.averageLevel = 'N1+';
      stats.difficulty = 'Native';
    }
    return stats;
  }, [vk, levels]);

  // Get color for each JLPT level
  const getLevelColor = (level: string): string => {
    switch (level) {
      case 'N5': return darkMode ? 'bg-[#a3be8c]/80' : 'bg-green-500';
      case 'N4': return darkMode ? 'bg-[#5e81ac]/80' : 'bg-blue-500';
      case 'N3': return darkMode ? 'bg-[#8fbcbb]/80' : 'bg-indigo-500';
      case 'N2': return darkMode ? 'bg-[#b48ead]/80' : 'bg-purple-500';
      case 'N1': return darkMode ? 'bg-[#bf616a]/80' : 'bg-red-500';
      default: return darkMode ? 'bg-gray-500/80' : 'bg-gray-500';
    }
  };

  const getTextColor = (level: string): string => {
    switch (level) {
      case 'N5': return 'text-green-600 dark:text-[#a3be8c]';
      case 'N4': return 'text-blue-600 dark:text-[#88c0d0]';
      case 'N3': return 'text-indigo-600 dark:text-[#8fbcbb]';
      case 'N2': return 'text-purple-600 dark:text-[#b48ead]';
      case 'N1': return 'text-red-600 dark:text-[#bf616a]';
      default: return 'text-gray-600 dark:text-gray-400';
    }
  };

  const getBgColor = (level: string): string => {
    switch (level) {
      case 'N5': return darkMode ? 'bg-[#a3be8c]/20' : 'bg-green-50';
      case 'N4': return darkMode ? 'bg-[#5e81ac]/20' : 'bg-blue-50';
      case 'N3': return darkMode ? 'bg-[#8fbcbb]/20' : 'bg-indigo-50';
      case 'N2': return darkMode ? 'bg-[#b48ead]/20' : 'bg-purple-50';
      case 'N1': return darkMode ? 'bg-[#bf616a]/20' : 'bg-red-50';
      default: return darkMode ? 'bg-gray-900/20' : 'bg-gray-50';
    }
  };

  // Don't show if no data
  if (jlptStats.totalWords === 0) {
    return null;
  }

  if (compact) {
    return (
      <div className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border ${
        darkMode 
          ? 'bg-nord1 border-nord3 text-nord6' 
          : 'bg-white border-gray-200 text-gray-900'
      }`}>
        <FiLayers className="w-4 h-4" />
        <span className="text-sm font-medium">JLPT: {jlptStats.averageLevel}</span>
        {loading && <span className="text-xs opacity-60">Loading...</span>}
      </div>
    );
  }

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
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FiLayers className={`w-5 h-5 ${
              darkMode ? 'text-nord8' : 'text-indigo-600'
            }`} />
            <h3 className={`font-semibold text-lg ${
              darkMode ? 'text-nord6' : 'text-gray-900'
            }`}>
              JLPT Level Breakdown
              {loading && <span className="text-xs ml-2 opacity-60">Loading...</span>}
            </h3>
          </div>
          
          <div className={`flex items-center gap-2 px-3 py-1 rounded-md ${getBgColor(jlptStats.averageLevel.split('-')[0])}`}>
            <FiTrendingUp className={`w-4 h-4 ${getTextColor(jlptStats.averageLevel.split('-')[0])}`} />
            <span className={`text-sm font-semibold ${getTextColor(jlptStats.averageLevel.split('-')[0])}`}>
              {jlptStats.averageLevel}
            </span>
          </div>
        </div>
      </div>

      {/* Main Visualization */}
      <div className={`px-4 py-4 ${darkMode ? 'bg-nord0' : 'bg-gray-50'}`}>
        {/* Stacked Bar Chart */}
        <div className="mb-4">
          <div className={`text-xs font-medium mb-2 ${darkMode ? 'text-nord4' : 'text-gray-600'}`}>
            Vocabulary Distribution by JLPT Level
          </div>
          <div className="h-8 rounded-full overflow-hidden flex">
            {(['N5', 'N4', 'N3', 'N2', 'N1'] as const).map((level) => {
              const percentage = jlptStats[level].percentage;
              return percentage > 0 ? (
                <div
                  key={level}
                  className={`${getLevelColor(level)} flex items-center justify-center text-white text-xs font-medium transition-all duration-300 hover:brightness-110`}
                  style={{ width: `${percentage}%` }}
                  title={`${level}: ${jlptStats[level].count} words (${percentage.toFixed(1)}%)`}
                >
                  {percentage > 8 && level}
                </div>
              ) : null;
            })}
          </div>
          <div className="flex justify-between mt-2 text-xs">
            <span className={darkMode ? 'text-nord4' : 'text-gray-500'}>Easier</span>
            <span className={darkMode ? 'text-nord4' : 'text-gray-500'}>Harder</span>
          </div>
        </div>

        {/* Difficulty Badge */}
        <div className="text-center py-2">
          <div className={`inline-block px-4 py-2 rounded-lg ${
            darkMode ? 'bg-nord1' : 'bg-white'
          } border ${darkMode ? 'border-nord3' : 'border-gray-200'}`}>
            <div className={`text-sm ${darkMode ? 'text-nord4' : 'text-gray-600'}`}>
              Overall Difficulty
            </div>
            <div className={`text-xl font-bold mt-1 ${darkMode ? 'text-nord6' : 'text-gray-900'}`}>
              {jlptStats.difficulty}
            </div>
            {vk && (
              <div className={`text-xs mt-1 tabular-nums ${darkMode ? 'text-nord4' : 'text-gray-500'}`}>
                For you: {vk.pct}% known · {vk.newWords} new
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Level Details Grid */}
      <div className={`grid grid-cols-5 gap-2 px-4 py-4 border-t ${
        darkMode ? 'border-nord3' : 'border-gray-200'
      }`}>
        {(['N5', 'N4', 'N3', 'N2', 'N1'] as const).map((level) => (
          <div
            key={level}
            className={`p-3 rounded-lg ${getBgColor(level)} border ${
              darkMode ? 'border-nord3' : 'border-gray-200'
            }`}
          >
            <div className={`text-xs font-semibold mb-1 ${getTextColor(level)}`}>
              {level}
            </div>
            <div className={`text-2xl font-bold ${getTextColor(level)}`}>
              {jlptStats[level].count}
            </div>
            <div className={`text-xs mt-1 ${darkMode ? 'text-nord4' : 'text-gray-500'}`}>
              {jlptStats[level].percentage.toFixed(1)}%
            </div>
            {jlptStats[level].known > 0 && (
              <div className={`text-xs mt-1 font-medium ${getTextColor(level)}`}>
                ✓ {jlptStats[level].known} known
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Level Descriptions */}
      <div className={`px-4 py-4 border-t ${
        darkMode ? 'border-nord3 bg-nord0' : 'border-gray-200 bg-gray-50'
      }`}>
        <div className="flex items-start gap-2 mb-2">
          <FiInfo className={`w-4 h-4 mt-0.5 ${darkMode ? 'text-nord8' : 'text-indigo-600'}`} />
          <h4 className={`text-sm font-semibold ${darkMode ? 'text-nord6' : 'text-gray-900'}`}>
            JLPT Level Guide
          </h4>
        </div>
        <div className={`text-xs space-y-1 ${darkMode ? 'text-nord4' : 'text-gray-600'}`}>
          <div className="flex items-start gap-2">
            <span className={`font-semibold ${getTextColor('N5')}`}>N5:</span>
            <span>Basic vocabulary (~800 words) - greetings, numbers, daily life</span>
          </div>
          <div className="flex items-start gap-2">
            <span className={`font-semibold ${getTextColor('N4')}`}>N4:</span>
            <span>Elementary (~1,500 words) - basic conversations, simple sentences</span>
          </div>
          <div className="flex items-start gap-2">
            <span className={`font-semibold ${getTextColor('N3')}`}>N3:</span>
            <span>Intermediate (~3,000 words) - everyday topics, casual communication</span>
          </div>
          <div className="flex items-start gap-2">
            <span className={`font-semibold ${getTextColor('N2')}`}>N2:</span>
            <span>Upper Intermediate (~6,000 words) - news, abstract topics</span>
          </div>
          <div className="flex items-start gap-2">
            <span className={`font-semibold ${getTextColor('N1')}`}>N1:</span>
            <span>Advanced (~10,000 words) - complex texts, native-level content</span>
          </div>
        </div>
      </div>

      {/* Recommendations */}
      <div className={`px-4 py-3 border-t ${
        darkMode ? 'border-nord3 bg-[#5e81ac]/10' : 'border-gray-200 bg-indigo-50'
      }`}>
        <div className={`text-xs ${darkMode ? 'text-[#88c0d0]' : 'text-indigo-800'}`}>
          <strong>💡 Tip:</strong> {
            jlptStats.N5.percentage > 40 
              ? "Great for beginners! High proportion of basic vocabulary."
              : jlptStats.N4.percentage > 30
              ? "Good for elementary learners with some foundation."
              : jlptStats.N3.percentage > 30
              ? "Ideal for intermediate learners looking to expand vocabulary."
              : jlptStats.N2.percentage > 25
              ? "Challenging content for upper-intermediate learners."
              : "Advanced content with complex vocabulary. Best for N2+ level."
          }
        </div>
      </div>
    </div>
  );
};

export default JLPTLevelBreakdown;
