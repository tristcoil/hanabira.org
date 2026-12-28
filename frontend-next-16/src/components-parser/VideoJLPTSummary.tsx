"use client";

import React, { useMemo } from 'react';
import { useVideoKnowledge, useVideoJlptLevels, jlptLookupWords } from './VideoComprehensionSummary';
import { 
  AcademicCapIcon, 
  ChartBarIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon
} from '@heroicons/react/24/outline';

interface VideoJLPTSummaryProps {
  darkMode?: boolean;
}

interface JLPTStats {
  totalWords: number;
  JLPT_N5: number;
  JLPT_N4: number;
  JLPT_N3: number;
  JLPT_N2: number;
  JLPT_N1: number;
  unknown: number;
  n5Percent: number;
  n4Percent: number;
  n3Percent: number;
  n2Percent: number;
  n1Percent: number;
  unknownPercent: number;
}

interface DifficultyLevel {
  level: string;
  color: string;
  bgColor: string;
  borderColor: string;
  icon: React.ReactNode;
  description: string;
}

const VideoJLPTSummary: React.FC<VideoJLPTSummaryProps> = ({ darkMode = true }) => {
  // The header chip's word list (dictionary forms, particles left out) and
  // one shared JLPT lookup per video.
  const vk = useVideoKnowledge();
  const { levels, loading } = useVideoJlptLevels(vk);

  const jlptStats: JLPTStats = useMemo(() => {
    const counts = { JLPT_N5: 0, JLPT_N4: 0, JLPT_N3: 0, JLPT_N2: 0, JLPT_N1: 0, unknown: 0 };
    const words = vk && levels ? jlptLookupWords(vk) : [];
    for (const word of words) {
      const level = levels?.get(word);
      const key = level ? (`JLPT_${level}` as keyof typeof counts) : 'unknown';
      if (key in counts) counts[key] += 1;
      else counts.unknown += 1;
    }
    const total = words.length;
    const pctOf = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);
    return {
      totalWords: total,
      ...counts,
      n5Percent: pctOf(counts.JLPT_N5),
      n4Percent: pctOf(counts.JLPT_N4),
      n3Percent: pctOf(counts.JLPT_N3),
      n2Percent: pctOf(counts.JLPT_N2),
      n1Percent: pctOf(counts.JLPT_N1),
      unknownPercent: pctOf(counts.unknown),
    };
  }, [vk, levels]);

  const difficultyLevel: DifficultyLevel | null = useMemo(() => {
    const total = jlptStats.totalWords;
    if (total === 0) return null;
    const n5Percent = (jlptStats.JLPT_N5 / total) * 100;
    const n4Percent = (jlptStats.JLPT_N4 / total) * 100;
    const n3Percent = (jlptStats.JLPT_N3 / total) * 100;
    const n2Percent = (jlptStats.JLPT_N2 / total) * 100;
    const n1Percent = (jlptStats.JLPT_N1 / total) * 100;

    const beginnerContent = n5Percent + n4Percent;
    const intermediateContent = n3Percent;
    const advancedContent = n2Percent + n1Percent;

    if (beginnerContent >= 60) {
      return {
        level: 'Beginner Friendly',
        color: darkMode ? 'text-[#a3be8c]' : 'text-green-700',
        bgColor: darkMode ? 'bg-[#a3be8c]/20' : 'bg-green-50',
        borderColor: darkMode ? 'border-[#a3be8c]' : 'border-green-400',
        icon: <CheckCircleIcon className="w-6 h-6" />,
        description: 'Perfect for JLPT N5-N4 learners'
      };
    } else if (intermediateContent >= 40 || (beginnerContent >= 40 && advancedContent <= 30)) {
      return {
        level: 'Intermediate',
        color: darkMode ? 'text-[#ebcb8b]' : 'text-yellow-700',
        bgColor: darkMode ? 'bg-[#ebcb8b]/20' : 'bg-yellow-50',
        borderColor: darkMode ? 'border-[#ebcb8b]' : 'border-yellow-400',
        icon: <ChartBarIcon className="w-6 h-6" />,
        description: 'Suitable for JLPT N3 learners'
      };
    } else if (advancedContent >= 50) {
      return {
        level: 'Advanced',
        color: darkMode ? 'text-[#bf616a]' : 'text-red-700',
        bgColor: darkMode ? 'bg-[#bf616a]/20' : 'bg-red-50',
        borderColor: darkMode ? 'border-[#bf616a]' : 'border-red-400',
        icon: <ExclamationTriangleIcon className="w-6 h-6" />,
        description: 'Challenging - JLPT N2-N1 level'
      };
    }
    return {
      level: 'Mixed Difficulty',
      color: darkMode ? 'text-[#88c0d0]' : 'text-blue-700',
      bgColor: darkMode ? 'bg-[#88c0d0]/20' : 'bg-blue-50',
      borderColor: darkMode ? 'border-[#88c0d0]' : 'border-blue-400',
      icon: <InformationCircleIcon className="w-6 h-6" />,
      description: 'Varied difficulty levels'
    };
  }, [jlptStats, darkMode]);

  if (loading) {
    return (
      <div className={`rounded-lg border-2 p-4 ${
        darkMode 
          ? 'bg-[#3b4252] border-[#4c566a]' 
          : 'bg-white border-gray-200'
      }`}>
        <div className="flex items-center space-x-3">
          <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-indigo-500"></div>
          <span className={darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}>
            Analyzing video difficulty...
          </span>
        </div>
      </div>
    );
  }

  if (jlptStats.totalWords === 0) {
    return null;
  }

  return (
    <div className={`rounded-lg border-2 overflow-hidden ${
      darkMode 
        ? 'bg-[#3b4252] border-[#4c566a]' 
        : 'bg-white border-gray-200'
    }`}>
      <div className={`px-4 py-3 border-b ${
        darkMode ? 'border-[#4c566a] bg-[#2e3440]' : 'border-gray-200 bg-gray-50'
      }`}>
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center space-x-2">
            <AcademicCapIcon className={`w-5 h-5 ${darkMode ? 'text-[#88c0d0]' : 'text-[#5e81ac]'}`} />
            <h3 className={`text-sm font-semibold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>
              Video Difficulty Level
            </h3>
          </div>
          {difficultyLevel && (
            <div className={`flex items-center space-x-2 px-3 py-1.5 rounded-full border-2 ${
              difficultyLevel.bgColor
            } ${difficultyLevel.borderColor}`}>
              <span className={difficultyLevel.color}>
                {difficultyLevel.icon}
              </span>
              <span className={`text-sm font-bold ${difficultyLevel.color}`}>
                {difficultyLevel.level}
              </span>
            </div>
          )}
        </div>
        {difficultyLevel && (
          <p className={`text-xs mt-1 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-600'}`}>
            {difficultyLevel.description}
          </p>
        )}
        {vk && (
          <p className={`text-xs mt-1 tabular-nums ${darkMode ? 'text-[#81a1c1]' : 'text-gray-600'}`}>
            For you: {vk.pct}% known · {vk.newWords} new
          </p>
        )}
      </div>

      <div className="p-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className={`p-3 rounded-lg border ${
            darkMode ? 'bg-[#a3be8c]/10 border-[#a3be8c]/30' : 'bg-green-50 border-green-200'
          }`}>
            <div className={`text-xs font-medium ${darkMode ? 'text-[#a3be8c]' : 'text-green-700'}`}>N5</div>
            <div className={`text-xl font-bold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>{jlptStats.JLPT_N5}</div>
            <div className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-600'}`}>{jlptStats.n5Percent}%</div>
          </div>

          <div className={`p-3 rounded-lg border ${
            darkMode ? 'bg-[#8fbcbb]/10 border-[#8fbcbb]/30' : 'bg-teal-50 border-teal-200'
          }`}>
            <div className={`text-xs font-medium ${darkMode ? 'text-[#8fbcbb]' : 'text-teal-700'}`}>N4</div>
            <div className={`text-xl font-bold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>{jlptStats.JLPT_N4}</div>
            <div className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-600'}`}>{jlptStats.n4Percent}%</div>
          </div>

          <div className={`p-3 rounded-lg border ${
            darkMode ? 'bg-[#88c0d0]/10 border-[#88c0d0]/30' : 'bg-blue-50 border-blue-200'
          }`}>
            <div className={`text-xs font-medium ${darkMode ? 'text-[#88c0d0]' : 'text-blue-700'}`}>N3</div>
            <div className={`text-xl font-bold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>{jlptStats.JLPT_N3}</div>
            <div className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-600'}`}>{jlptStats.n3Percent}%</div>
          </div>

          <div className={`p-3 rounded-lg border ${
            darkMode ? 'bg-[#d08770]/10 border-[#d08770]/30' : 'bg-orange-50 border-orange-200'
          }`}>
            <div className={`text-xs font-medium ${darkMode ? 'text-[#d08770]' : 'text-orange-700'}`}>N2</div>
            <div className={`text-xl font-bold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>{jlptStats.JLPT_N2}</div>
            <div className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-600'}`}>{jlptStats.n2Percent}%</div>
          </div>

          <div className={`p-3 rounded-lg border ${
            darkMode ? 'bg-[#bf616a]/10 border-[#bf616a]/30' : 'bg-red-50 border-red-200'
          }`}>
            <div className={`text-xs font-medium ${darkMode ? 'text-[#bf616a]' : 'text-red-700'}`}>N1</div>
            <div className={`text-xl font-bold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>{jlptStats.JLPT_N1}</div>
            <div className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-600'}`}>{jlptStats.n1Percent}%</div>
          </div>

          <div className={`p-3 rounded-lg border ${
            darkMode ? 'bg-[#4c566a]/20 border-[#4c566a]' : 'bg-gray-50 border-gray-300'
          }`}>
            <div className={`text-xs font-medium ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>Other</div>
            <div className={`text-xl font-bold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>{jlptStats.unknown}</div>
            <div className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-600'}`}>{jlptStats.unknownPercent}%</div>
          </div>
        </div>

        <div className="mt-4">
          <div className="flex items-center justify-between mb-2">
            <span className={`text-xs font-medium ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
              Difficulty Distribution
            </span>
            <span className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-600'}`}>
              {jlptStats.totalWords} unique words analyzed
            </span>
          </div>
          <div className="h-3 w-full bg-gray-200 dark:bg-[#2e3440] rounded-full overflow-hidden flex">
            {jlptStats.totalWords > 0 && (
              <>
                <div className="bg-[#a3be8c] h-full transition-all jlpt-bar-n5" title={`N5: ${jlptStats.JLPT_N5} words`} />
                <div className="bg-[#8fbcbb] h-full transition-all jlpt-bar-n4" title={`N4: ${jlptStats.JLPT_N4} words`} />
                <div className="bg-[#88c0d0] h-full transition-all jlpt-bar-n3" title={`N3: ${jlptStats.JLPT_N3} words`} />
                <div className="bg-[#d08770] h-full transition-all jlpt-bar-n2" title={`N2: ${jlptStats.JLPT_N2} words`} />
                <div className="bg-[#bf616a] h-full transition-all jlpt-bar-n1" title={`N1: ${jlptStats.JLPT_N1} words`} />
                <div className="bg-[#4c566a] h-full transition-all jlpt-bar-unknown" title={`Other: ${jlptStats.unknown} words`} />
              </>
            )}
          </div>
        </div>
      </div>
      <style jsx>{`
        .jlpt-bar-n5 { width: ${jlptStats.n5Percent}%; }
        .jlpt-bar-n4 { width: ${jlptStats.n4Percent}%; }
        .jlpt-bar-n3 { width: ${jlptStats.n3Percent}%; }
        .jlpt-bar-n2 { width: ${jlptStats.n2Percent}%; }
        .jlpt-bar-n1 { width: ${jlptStats.n1Percent}%; }
        .jlpt-bar-unknown { width: ${jlptStats.unknownPercent}%; }
      `}</style>
    </div>
  );
};

export default VideoJLPTSummary;
