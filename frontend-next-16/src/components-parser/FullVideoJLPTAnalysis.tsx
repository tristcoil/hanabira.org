"use client";

import React, { useEffect, useState } from "react";
import * as cfg from "@/features/parser/config";
import { FiBarChart2, FiRefreshCw } from "react-icons/fi";

type JLPTLevelCounts = {
  JLPT_N5: number;
  JLPT_N4: number;
  JLPT_N3: number;
  JLPT_N2: number;
  JLPT_N1: number;
  unknown: number;
};

type JLPTPercentages = {
  n5: number;
  n4: number;
  n3: number;
  n2: number;
  n1: number;
  unknown: number;
};

type DifficultyInfo = {
  level: string;
  score: number;
  description: string;
};

type JLPTAnalysisResponse = {
  levels: JLPTLevelCounts;
  percentages: JLPTPercentages;
  jlpt_levels: Record<string, string>;
  difficulty: DifficultyInfo;
  comprehensionScore: number;
  metadata: {
    totalWords: number;
    uniqueWords: number;
    foundInDatabase: number;
    notFoundInDatabase: number;
  };
  wordsByLevel?: {
    JLPT_N5: string[];
    JLPT_N4: string[];
    JLPT_N3: string[];
    JLPT_N2: string[];
    JLPT_N1: string[];
    unknown: string[];
  };
  cached: boolean;
  processingTime: number;
};

type FullVideoJLPTAnalysisProps = {
  fullSubtitleText: string; // All Japanese subtitles as plain text
  timedSubtitles?: Array<{ text: string; offset: number; duration: number }>; // For heatmap
  darkMode?: boolean;
};

const FullVideoJLPTAnalysis: React.FC<FullVideoJLPTAnalysisProps> = ({
  fullSubtitleText,
  timedSubtitles = [],
  darkMode = false,
}) => {
  const [loading, setLoading] = useState(false);
  const [analysis, setAnalysis] = useState<JLPTAnalysisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fullVideoParsedData, setFullVideoParsedData] = useState<any>(null);
  const [wordFrequencies, setWordFrequencies] = useState<Map<string, number>>(new Map());
  const [wordFrequenciesFiltered, setWordFrequenciesFiltered] = useState<Map<string, number>>(new Map());

  const analyzeFullVideo = async () => {
    if (!fullSubtitleText || fullSubtitleText.trim().length === 0) {
      setError("No subtitle text available");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // Step 1: Parse the full subtitle text with MeCab
      // Prefer environment override, otherwise use configured relative endpoint from parser config
      const mecabApiUrl = process.env.NEXT_PUBLIC_MECAB_API_URL
        ? process.env.NEXT_PUBLIC_MECAB_API_URL
        : (typeof window !== 'undefined' ? window.location.origin : '') + cfg.mecabApiUrl;

      const parseResponse = await fetch(mecabApiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: fullSubtitleText, mode: 'lyrics' }),
      });

      if (!parseResponse.ok) {
        throw new Error(`MeCab API returned ${parseResponse.status}`);
      }

      const parsed = await parseResponse.json();
      setFullVideoParsedData(parsed);

      // Step 2: Extract unique words from MeCab parsed data (dictionary forms)
      const allWords: string[] = [];
      
      if (Array.isArray(parsed)) {
        parsed.forEach((sentence: any) => {
          if (Array.isArray(sentence)) {
            sentence.forEach((word: any) => {
              if (word?.dictionary && word.dictionary !== '。' && word.dictionary !== '、') {
                allWords.push(word.dictionary);
              }
            });
          }
        });
      }
      

      // Step 3: Calculate word frequencies using backend API
      // Get both filtered and unfiltered frequencies in parallel
      const [freqUnfiltered, freqFiltered] = await Promise.all([
        fetch('/e-api/v1/word-frequency', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            words: allWords,
            filterCommon: false,
            topN: 1000
          }),
        }),
        fetch('/e-api/v1/word-frequency', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            words: allWords,
            filterCommon: true,
            topN: 1000
          }),
        })
      ]);

      if (!freqUnfiltered.ok || !freqFiltered.ok) {
        throw new Error('Word frequency API error');
      }

      const unfilteredData = await freqUnfiltered.json();
      const filteredData = await freqFiltered.json();

      // Convert backend response to Map format for existing components
      const wordFreqMap = new Map<string, number>();
      const wordFreqMapFiltered = new Map<string, number>();
      
      unfilteredData.frequencies.forEach((f: any) => wordFreqMap.set(f.word, f.count));
      filteredData.frequencies.forEach((f: any) => wordFreqMapFiltered.set(f.word, f.count));
      
      setWordFrequencies(wordFreqMap);
      setWordFrequenciesFiltered(wordFreqMapFiltered);
      
      // Get unique words for JLPT classification
      const uniqueWords = Array.from(wordFreqMap.keys());

      const response = await fetch('/e-api/v1/jlpt-classify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          words: uniqueWords,
          includeStats: true,
          includeWordList: false
        }),
      });

      if (!response.ok) {
        throw new Error(`API returned ${response.status}`);
      }

      const data: JLPTAnalysisResponse = await response.json();
      setAnalysis(data);
    } catch (err) {
      console.error('[FullVideoJLPT] Error:', err);
      setError(err instanceof Error ? err.message : 'Failed to analyze video');
    } finally {
      setLoading(false);
    }
  };

  // Auto-analyze when subtitle text is available
  useEffect(() => {
    if (fullSubtitleText && fullSubtitleText.trim().length > 0 && !analysis && !loading) {
      analyzeFullVideo();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullSubtitleText]); // Only depend on the subtitle text

  const getRecommendation = (levels: JLPTLevelCounts): { level: string; color: string; description: string } => {
    const total = levels.JLPT_N5 + levels.JLPT_N4 + levels.JLPT_N3 + levels.JLPT_N2 + levels.JLPT_N1;
    
    if (total === 0) {
      return { level: 'Unknown', color: 'bg-gray-500', description: 'Not enough data to determine level' };
    }

    // Calculate weighted difficulty score (N5=1, N4=2, N3=3, N2=4, N1=5)
    const score = (
      levels.JLPT_N5 * 1 +
      levels.JLPT_N4 * 2 +
      levels.JLPT_N3 * 3 +
      levels.JLPT_N2 * 4 +
      levels.JLPT_N1 * 5
    ) / total;

    const n5Percent = (levels.JLPT_N5 / total) * 100;
    const n4Percent = (levels.JLPT_N4 / total) * 100;
    const n3Percent = (levels.JLPT_N3 / total) * 100;
    const n2Percent = (levels.JLPT_N2 / total) * 100;

    if (score <= 1.5 || n5Percent > 50) {
      return { 
        level: 'JLPT N5', 
        color: 'bg-green-500', 
        description: 'Beginner friendly - Great for starting your Japanese journey!' 
      };
    } else if (score <= 2.5 || n4Percent > 40) {
      return { 
        level: 'JLPT N4', 
        color: 'bg-lime-500', 
        description: 'Upper beginner - Good for building foundation' 
      };
    } else if (score <= 3.5 || n3Percent > 30) {
      return { 
        level: 'JLPT N3', 
        color: 'bg-yellow-500', 
        description: 'Intermediate - Challenging but rewarding' 
      };
    } else if (score <= 4.25 || n2Percent > 30) {
      return { 
        level: 'JLPT N2', 
        color: 'bg-orange-500', 
        description: 'Upper intermediate - Requires solid foundation' 
      };
    } else {
      return { 
        level: 'JLPT N1', 
        color: 'bg-red-500', 
        description: 'Advanced - For experienced learners' 
      };
    }
  };

  const getPercentage = (count: number, total: number): number => {
    return total > 0 ? Math.round((count / total) * 100) : 0;
  };

  // Check if we have subtitle text
  if (!fullSubtitleText || fullSubtitleText.trim().length === 0) {
    return null;
  }

  const recommendation = analysis ? getRecommendation(analysis.levels) : null;
  const totalClassified = analysis ? (
    analysis.levels.JLPT_N5 +
    analysis.levels.JLPT_N4 +
    analysis.levels.JLPT_N3 +
    analysis.levels.JLPT_N2 +
    analysis.levels.JLPT_N1
  ) : 0;

  return (
    <div className={`rounded-lg shadow-lg p-6 mb-6 ${
      darkMode ? 'bg-[#3b4252] border border-[#4c566a]' : 'bg-white border border-gray-200'
    }`}>
      <div className="flex items-center justify-between mb-4">
        <h3 className={`text-xl font-bold flex items-center ${
          darkMode ? 'text-[#eceff4]' : 'text-gray-900'
        }`}>
          <FiBarChart2 className="mr-2 text-[#88c0d0]" />
          Full Video JLPT Analysis
        </h3>
        <button
          onClick={analyzeFullVideo}
          disabled={loading}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
            loading
              ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
              : darkMode
              ? 'bg-[#5e81ac] hover:bg-[#81a1c1] text-white'
              : 'bg-blue-500 hover:bg-blue-600 text-white'
          }`}
        >
          <FiRefreshCw className={loading ? 'animate-spin' : ''} />
          {loading ? 'Analyzing...' : 'Refresh Analysis'}
        </button>
      </div>

      {error && (
        <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4">
          {error}
        </div>
      )}

      {loading && !analysis && (
        <div className={`text-center py-8 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
          <div className="animate-pulse">Analyzing full video content...</div>
        </div>
      )}

      {analysis && recommendation && (
        <div>
          {/* Overall Recommendation */}
          <div className={`rounded-lg p-4 mb-6 ${
            darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'
          }`}>
            <div className="flex items-center justify-between mb-2">
              <span className={`text-sm font-medium ${
                darkMode ? 'text-[#d8dee9]' : 'text-gray-600'
              }`}>
                Recommended Level:
              </span>
              <span className={`px-3 py-1 rounded-full text-white font-bold ${recommendation.color}`}>
                {recommendation.level}
              </span>
            </div>
            <p className={`text-sm ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
              {recommendation.description}
            </p>
          </div>

          {/* Statistics */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-6">
            <div className={`p-3 rounded-lg ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'}`}>
              <div className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                Total Words
              </div>
              <div className={`text-2xl font-bold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>
                {analysis.metadata.totalWords}
              </div>
            </div>
            <div className={`p-3 rounded-lg ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'}`}>
              <div className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                JLPT Classified
              </div>
              <div className={`text-2xl font-bold ${darkMode ? 'text-[#a3be8c]' : 'text-green-600'}`}>
                {analysis.metadata.foundInDatabase}
              </div>
            </div>
            <div className={`p-3 rounded-lg ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'}`}>
              <div className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                Comprehension
              </div>
              <div className={`text-2xl font-bold ${darkMode ? 'text-[#88c0d0]' : 'text-blue-600'}`}>
                {analysis.comprehensionScore}%
              </div>
            </div>
          </div>

          {/* Level Breakdown */}
          <div className="space-y-3">
            <h4 className={`text-sm font-semibold mb-3 ${
              darkMode ? 'text-[#d8dee9]' : 'text-gray-700'
            }`}>
              JLPT Level Breakdown:
            </h4>
            
            {/* N5 */}
            <div>
              <div className="flex justify-between items-center mb-1">
                <span className={`text-sm font-medium ${darkMode ? 'text-[#a3be8c]' : 'text-green-700'}`}>
                  N5 (Beginner)
                </span>
                <span className={`text-sm ${darkMode ? 'text-[#d8dee9]' : 'text-gray-600'}`}>
                  {analysis.levels.JLPT_N5} words ({getPercentage(analysis.levels.JLPT_N5, totalClassified)}%)
                </span>
              </div>
              <div className={`w-full h-2 rounded-full ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-200'}`}>
                <div 
                  className="h-2 rounded-full bg-green-500 transition-all duration-500"
                  style={{ width: `${getPercentage(analysis.levels.JLPT_N5, totalClassified)}%` }}
                />
              </div>
            </div>

            {/* N4 */}
            <div>
              <div className="flex justify-between items-center mb-1">
                <span className={`text-sm font-medium ${darkMode ? 'text-[#a3be8c]' : 'text-lime-600'}`}>
                  N4 (Upper Beginner)
                </span>
                <span className={`text-sm ${darkMode ? 'text-[#d8dee9]' : 'text-gray-600'}`}>
                  {analysis.levels.JLPT_N4} words ({getPercentage(analysis.levels.JLPT_N4, totalClassified)}%)
                </span>
              </div>
              <div className={`w-full h-2 rounded-full ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-200'}`}>
                <div 
                  className="h-2 rounded-full bg-lime-500 transition-all duration-500"
                  style={{ width: `${getPercentage(analysis.levels.JLPT_N4, totalClassified)}%` }}
                />
              </div>
            </div>

            {/* N3 */}
            <div>
              <div className="flex justify-between items-center mb-1">
                <span className={`text-sm font-medium ${darkMode ? 'text-[#ebcb8b]' : 'text-yellow-600'}`}>
                  N3 (Intermediate)
                </span>
                <span className={`text-sm ${darkMode ? 'text-[#d8dee9]' : 'text-gray-600'}`}>
                  {analysis.levels.JLPT_N3} words ({getPercentage(analysis.levels.JLPT_N3, totalClassified)}%)
                </span>
              </div>
              <div className={`w-full h-2 rounded-full ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-200'}`}>
                <div 
                  className="h-2 rounded-full bg-yellow-500 transition-all duration-500"
                  style={{ width: `${getPercentage(analysis.levels.JLPT_N3, totalClassified)}%` }}
                />
              </div>
            </div>

            {/* N2 */}
            <div>
              <div className="flex justify-between items-center mb-1">
                <span className={`text-sm font-medium ${darkMode ? 'text-[#d08770]' : 'text-orange-700'}`}>
                  N2 (Upper Intermediate)
                </span>
                <span className={`text-sm ${darkMode ? 'text-[#d8dee9]' : 'text-gray-600'}`}>
                  {analysis.levels.JLPT_N2} words ({getPercentage(analysis.levels.JLPT_N2, totalClassified)}%)
                </span>
              </div>
              <div className={`w-full h-2 rounded-full ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-200'}`}>
                <div 
                  className="h-2 rounded-full bg-orange-500 transition-all duration-500"
                  style={{ width: `${getPercentage(analysis.levels.JLPT_N2, totalClassified)}%` }}
                />
              </div>
            </div>

            {/* N1 */}
            <div>
              <div className="flex justify-between items-center mb-1">
                <span className={`text-sm font-medium ${darkMode ? 'text-[#bf616a]' : 'text-red-700'}`}>
                  N1 (Advanced)
                </span>
                <span className={`text-sm ${darkMode ? 'text-[#d8dee9]' : 'text-gray-600'}`}>
                  {analysis.levels.JLPT_N1} words ({getPercentage(analysis.levels.JLPT_N1, totalClassified)}%)
                </span>
              </div>
              <div className={`w-full h-2 rounded-full ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-200'}`}>
                <div 
                  className="h-2 rounded-full bg-red-500 transition-all duration-500"
                  style={{ width: `${getPercentage(analysis.levels.JLPT_N1, totalClassified)}%` }}
                />
              </div>
            </div>

            {/* Unknown */}
            {analysis.levels.unknown > 0 && (
              <div>
                <div className="flex justify-between items-center mb-1">
                  <span className={`text-sm font-medium ${darkMode ? 'text-[#81a1c1]' : 'text-gray-600'}`}>
                    Unknown
                  </span>
                  <span className={`text-sm ${darkMode ? 'text-[#d8dee9]' : 'text-gray-600'}`}>
                    {analysis.levels.unknown} words ({getPercentage(analysis.levels.unknown, totalClassified)}%)
                  </span>
                </div>
                <div className={`w-full h-2 rounded-full ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-200'}`}>
                  <div 
                    className="h-2 rounded-full bg-gray-400 transition-all duration-500"
                    style={{ width: `${getPercentage(analysis.levels.unknown, totalClassified)}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default FullVideoJLPTAnalysis;
