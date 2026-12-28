'use client';

import React, { useState, useEffect, useMemo } from 'react';
import * as cfg from '@/features/parser/config';

interface WordCloudVisualizationProps {
  fullSubtitleText: string;
  darkMode: boolean;
}

const WordCloudVisualization: React.FC<WordCloudVisualizationProps> = ({
  fullSubtitleText,
  darkMode,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wordFrequencies, setWordFrequencies] = useState<Map<string, number>>(new Map());
  const [wordFrequenciesFiltered, setWordFrequenciesFiltered] = useState<Map<string, number>>(new Map());
  const [filterCommonWords, setFilterCommonWords] = useState(true);

  useEffect(() => {
    if (!fullSubtitleText || fullSubtitleText.trim().length === 0) {
      console.warn('[WordCloud] No subtitle text provided or empty');
      return;
    }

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
          console.error('[WordCloud] MeCab API error:', parseResponse.status);
          throw new Error(`MeCab API returned ${parseResponse.status}`);
        }
        const parsed = await parseResponse.json();

        // Extract words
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



        // Don't call API if no words were extracted
        if (allWords.length === 0) {
          console.warn('[WordCloud] No words extracted from MeCab parsing');
          setWordFrequencies(new Map());
          setWordFrequenciesFiltered(new Map());
          setLoading(false);
          return;
        }

        // Calculate frequencies
        const [freqUnfiltered, freqFiltered] = await Promise.all([
          fetch('/e-api/v1/word-frequency', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ words: allWords, filterCommon: false, topN: 1000 }),
          }),
          fetch('/e-api/v1/word-frequency', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ words: allWords, filterCommon: true, topN: 1000 }),
          }),
        ]);

        if (!freqUnfiltered.ok || !freqFiltered.ok) {
          // Try to get error details
          const unfilteredError = freqUnfiltered.ok ? null : await freqUnfiltered.text();
          const filteredError = freqFiltered.ok ? null : await freqFiltered.text();
          console.error('[WordCloud] API error - unfiltered:', freqUnfiltered.status, unfilteredError);
          console.error('[WordCloud] API error - filtered:', freqFiltered.status, filteredError);
          throw new Error(`Word frequency API error: ${freqUnfiltered.status} / ${freqFiltered.status}`);
        }

        const unfilteredData = await freqUnfiltered.json();
        const filteredData = await freqFiltered.json();

        const wordFreqMap = new Map<string, number>();
        const wordFreqMapFiltered = new Map<string, number>();
        
        if (!unfilteredData.frequencies || !Array.isArray(unfilteredData.frequencies)) {
          throw new Error('Invalid API response structure (unfiltered)');
        }
        if (!filteredData.frequencies || !Array.isArray(filteredData.frequencies)) {
          throw new Error('Invalid API response structure (filtered)');
        }
        
        unfilteredData.frequencies.forEach((f: any) => wordFreqMap.set(f.word, f.count));
        filteredData.frequencies.forEach((f: any) => wordFreqMapFiltered.set(f.word, f.count));
        
        setWordFrequencies(wordFreqMap);
        setWordFrequenciesFiltered(wordFreqMapFiltered);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to analyze text');
      } finally {
        setLoading(false);
      }
    };

    analyzeText();
  }, [fullSubtitleText]);

  // Memoize expensive derived data - must be before any early returns to keep hook count stable
  const activeFreqMap = filterCommonWords ? wordFrequenciesFiltered : wordFrequencies;
  const sortedEntries = useMemo(
    () => Array.from(activeFreqMap.entries()).sort((a, b) => b[1] - a[1]),
    [activeFreqMap],
  );
  const maxFreq = useMemo(
    () => (sortedEntries.length > 0 ? sortedEntries[0][1] : 1),
    [sortedEntries],
  );
  const totalWords = useMemo(
    () => sortedEntries.reduce((sum, [, c]) => sum + c, 0),
    [sortedEntries],
  );

  if (loading) {
    return (
      <div className={`rounded-lg shadow-lg p-6 ${darkMode ? 'bg-[#3b4252]' : 'bg-white'}`}>
        <div className="text-center text-gray-500 dark:text-[#81a1c1]">
          Analyzing vocabulary...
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

  return (
    <div className={`rounded-lg shadow-lg p-6 ${darkMode ? 'bg-[#3b4252] border border-[#4c566a]' : 'bg-white border border-gray-200'}`}>
      <div className="flex items-center justify-between mb-4">
        <h3 className={`text-xl font-bold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>
          Word Cloud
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

      {activeFreqMap.size > 0 ? (
        <>
          <div className={`rounded-lg p-6 ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'}`}>
            <div className="flex flex-wrap gap-2 justify-center items-center">
              {sortedEntries
                .slice(0, 100)
                .map(([word, freq], idx) => {
                  const minSize = 12;
                  const maxSize = 48;
                  const fontSize = minSize + ((freq / maxFreq) * (maxSize - minSize));
                  
                  let colorClass = '';
                  if (idx < 10) {
                    colorClass = darkMode ? 'text-[#88c0d0]' : 'text-blue-600';
                  } else if (idx < 30) {
                    colorClass = darkMode ? 'text-[#81a1c1]' : 'text-blue-500';
                  } else if (idx < 50) {
                    colorClass = darkMode ? 'text-[#5e81ac]' : 'text-blue-400';
                  } else {
                    colorClass = darkMode ? 'text-[#d8dee9]' : 'text-gray-600';
                  }
                  
                  return (
                    <span
                      key={word}
                      className={`${colorClass} font-medium hover:opacity-70 transition-opacity cursor-default select-none`}
                      style={{ fontSize: `${fontSize}px` }}
                      title={`${word} (appears ${freq} times)`}
                    >
                      {word}
                    </span>
                  );
                })}
            </div>
          </div>

          <div className={`mt-6 pt-6 border-t ${darkMode ? 'border-[#4c566a]' : 'border-gray-200'}`}>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
              <div>
                <div className={`text-2xl font-bold ${darkMode ? 'text-[#88c0d0]' : 'text-blue-600'}`}>
                  {activeFreqMap.size}
                </div>
                <div className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                  Unique Words
                </div>
              </div>
              <div>
                <div className={`text-2xl font-bold ${darkMode ? 'text-[#a3be8c]' : 'text-green-600'}`}>
                  {totalWords}
                </div>
                <div className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                  Total Words
                </div>
              </div>
              <div>
                <div className={`text-2xl font-bold ${darkMode ? 'text-[#ebcb8b]' : 'text-yellow-600'}`}>
                  {sortedEntries[0]?.[0] || 'N/A'}
                </div>
                <div className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                  Most Frequent
                </div>
              </div>
              <div>
                <div className={`text-2xl font-bold ${darkMode ? 'text-[#b48ead]' : 'text-purple-600'}`}>
                  {sortedEntries[0]?.[1] || 0}×
                </div>
                <div className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                  Max Frequency
                </div>
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="text-center text-gray-500 dark:text-[#81a1c1]">
          No vocabulary data available
        </div>
      )}
    </div>
  );
};

export default React.memo(WordCloudVisualization);
