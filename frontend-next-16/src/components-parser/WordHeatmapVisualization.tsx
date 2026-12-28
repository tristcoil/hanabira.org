'use client';

import React, { useState, useEffect } from 'react';
import WordHeatmap from '@/components-parser/WordHeatmap';
import * as cfg from '@/features/parser/config';

interface WordHeatmapVisualizationProps {
  fullSubtitleText: string;
  timedSubtitles: any[];
  darkMode: boolean;
}

const WordHeatmapVisualization: React.FC<WordHeatmapVisualizationProps> = ({
  fullSubtitleText,
  timedSubtitles,
  darkMode,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fullVideoParsedData, setFullVideoParsedData] = useState<any>(null);
  const [filterCommonWords, setFilterCommonWords] = useState(true);

  useEffect(() => {
    if (!fullSubtitleText || fullSubtitleText.trim().length === 0) return;

    const analyzeText = async () => {
      setLoading(true);
      setError(null);

      try {
        // Parse with MeCab (same URL construction as FullVideoJLPTAnalysis)
        const mecabApiUrl = process.env.NEXT_PUBLIC_MECAB_API_URL
          ? process.env.NEXT_PUBLIC_MECAB_API_URL
          : (typeof window !== 'undefined' ? window.location.origin : '') + cfg.mecabApiUrl;
        
        const parseResponse = await fetch(mecabApiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: fullSubtitleText, mode: 'lyrics' }),
        });

        if (!parseResponse.ok) {
          console.error('[WordHeatmap] MeCab API error:', parseResponse.status);
          throw new Error(`MeCab API returned ${parseResponse.status}`);
        }
        const parsed = await parseResponse.json();
        setFullVideoParsedData(parsed);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to analyze text');
      } finally {
        setLoading(false);
      }
    };

    analyzeText();
  }, [fullSubtitleText]);

  if (loading) {
    return (
      <div className={`rounded-lg shadow-lg p-6 ${darkMode ? 'bg-[#3b4252]' : 'bg-white'}`}>
        <div className="text-center text-gray-500 dark:text-[#81a1c1]">
          Analyzing vocabulary over time...
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={`rounded-lg shadow-lg p-6 ${darkMode ? 'bg-[#3b4252]' : 'bg-white'}`}>
        <div className="text-red-600 dark:text-[#bf616a]">{error}</div>
      </div>
    );
  }

  if (!fullVideoParsedData || timedSubtitles.length === 0) {
    return (
      <div className={`rounded-lg shadow-lg p-6 ${darkMode ? 'bg-[#3b4252]' : 'bg-white'}`}>
        <div className="text-center text-gray-500 dark:text-[#81a1c1]">
          No subtitle data available for heatmap
        </div>
      </div>
    );
  }

  return (
    <div className={`rounded-lg shadow-lg p-6 ${darkMode ? 'bg-[#3b4252] border border-[#4c566a]' : 'bg-white border border-gray-200'}`}>
      <div className="flex items-center justify-between mb-4">
        <h3 className={`text-xl font-bold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>
          Word Frequency Over Time
        </h3>
        <button
          onClick={() => setFilterCommonWords(!filterCommonWords)}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
            filterCommonWords
              ? darkMode 
                ? 'bg-[#5e81ac] hover:bg-[#81a1c1] text-[#eceff4] shadow-sm' 
                : 'bg-indigo-500 hover:bg-indigo-600 text-white shadow-sm'
              : darkMode 
                ? 'bg-[#434c5e] hover:bg-[#4c566a] text-[#eceff4] border border-[#4c566a]' 
                : 'bg-white hover:bg-gray-50 text-gray-700 border border-gray-300'
          }`}
        >
          {filterCommonWords ? 'Filtered' : 'All Words'}
        </button>
      </div>

      <div className={`rounded-lg p-6 ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'}`}>
        <WordHeatmap 
          subtitles={timedSubtitles}
          parsedData={fullVideoParsedData}
          darkMode={darkMode} 
          topN={20}
          filterCommonWords={filterCommonWords}
        />
      </div>
    </div>
  );
};

export default WordHeatmapVisualization;
