"use client";

import React, { useState, useEffect } from 'react';

interface MecabWord {
  word?: string;
  dictionary?: string;
  pos?: string;
  [key: string]: any;
}


interface WordHeatmapProps {
  subtitles: Array<{ text: string; offset: number; duration: number }>;
  parsedData?: MecabWord[][]; // MeCab parsed data (array of sentences, each sentence is array of words)
  darkMode?: boolean;
  topN?: number;
  filterCommonWords?: boolean; // Filter out common Japanese function words
}

const WordHeatmap: React.FC<WordHeatmapProps> = ({ 
  subtitles, 
  parsedData,
  darkMode = false,
  topN = 20,
  filterCommonWords = true 
}) => {
  const [selectedWord, setSelectedWord] = useState<string | null>(null);
  const [chartData, setChartData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch temporal distribution from backend when data changes
  useEffect(() => {
    if (!parsedData || !Array.isArray(parsedData) || parsedData.length === 0) {
      setChartData(null);
      return;
    }

    if (!subtitles || subtitles.length === 0) {
      setChartData(null);
      return;
    }

    const fetchTemporalDistribution = async () => {
      setLoading(true);
      setError(null);

      try {
        const response = await fetch('/e-api/v1/temporal-distribution', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            parsedData,
            subtitles,
            filterCommon: filterCommonWords,
            topN,
            numSegments: 10 // Default 10 segments
          }),
        });

        if (!response.ok) {
          throw new Error(`API request failed: ${response.statusText}`);
        }

        const data = await response.json();

        // Transform backend response to match expected chart data format
        setChartData({
          bars: data.bars,
          videoDuration: data.statistics.videoDuration,
          numSegments: data.statistics.numSegments,
          segmentDuration: data.statistics.segmentDuration,
          maxFrequency: data.statistics.maxFrequency
        });

      } catch (err) {
        console.error('Error fetching temporal distribution:', err);
        setError(err instanceof Error ? err.message : 'Unknown error');
        setChartData(null);
      } finally {
        setLoading(false);
      }
    };

    fetchTemporalDistribution();
  }, [parsedData, subtitles, topN, filterCommonWords]);

  // Show loading state
  if (loading) {
    return (
      <div className={`text-center py-8 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
        <div className="text-sm">Calculating word distribution...</div>
      </div>
    );
  }

  // Show error state
  if (error) {
    return (
      <div className={`text-center py-8 ${darkMode ? 'text-[#bf616a]' : 'text-red-500'}`}>
        <div className="text-sm">Error: {error}</div>
      </div>
    );
  }

  if (!parsedData || !Array.isArray(parsedData)) {
    return (
      <div className={`text-center py-8 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
        <div className="text-sm">MeCab tokenization required for word heatmap</div>
        <div className="text-xs mt-2 opacity-70">Click &quot;Refresh Analysis&quot; above to parse the video</div>
      </div>
    );
  }

  if (!chartData) {
    return (
      <div className={`text-center py-8 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
        No word data available for visualization
      </div>
    );
  }

  const { bars, videoDuration, numSegments, segmentDuration, maxFrequency } = chartData;

  // Helper to format time
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Color palette for words
  const getBarColor = (colorIndex: number) => {
    const colors = darkMode ? [
      'bg-[#88c0d0]',      // Nord Frost 1 - Cyan
      'bg-[#81a1c1]',      // Nord Frost 2 - Light Blue
      'bg-[#5e81ac]',      // Nord Frost 3 - Blue
      'bg-[#a3be8c]',      // Nord Aurora Green
      'bg-[#ebcb8b]',      // Nord Aurora Yellow
      'bg-[#d08770]',      // Nord Aurora Orange
      'bg-[#bf616a]',      // Nord Aurora Red
      'bg-[#b48ead]',      // Nord Aurora Purple
    ] : [
      'bg-blue-500',
      'bg-indigo-500',
      'bg-purple-500',
      'bg-green-500',
      'bg-yellow-500',
      'bg-orange-500',
      'bg-red-500',
      'bg-pink-500',
    ];
    return colors[colorIndex];
  };

  // Get segment color based on density
  const getSegmentOpacity = (count: number, maxInBar: number) => {
    if (count === 0) return 'opacity-10';
    const ratio = count / maxInBar;
    if (ratio > 0.7) return 'opacity-100';
    if (ratio > 0.4) return 'opacity-70';
    if (ratio > 0.2) return 'opacity-50';
    return 'opacity-30';
  };

  return (
    <div className={`rounded-lg p-2 sm:p-4 ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'}`}>
      <div className="mb-4 sm:mb-6">
        <h4 className={`text-sm font-semibold mb-1 ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>
          Word Frequency Distribution
        </h4>
        <p className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
          Top {topN} words • Distribution across {formatTime(videoDuration)} video duration
        </p>
      </div>

      {/* Time axis labels */}
      <div className="mb-2 pl-16 sm:pl-32">
        <div className="flex justify-between text-[10px] sm:text-xs text-gray-400 dark:text-[#81a1c1]">
          {Array.from({ length: numSegments + 1 }).map((_, i) => {
            if (i % 2 === 0 || i === numSegments) { // Show every other label
              const time = (i * segmentDuration);
              return (
                <div key={i} className="flex-1 text-center">
                  {formatTime(time)}
                </div>
              );
            }
            return <div key={i} className="flex-1" />;
          })}
        </div>
      </div>

      {/* Horizontal bar chart */}
      <div className="space-y-1 sm:space-y-2">
        {bars.map((bar) => {
          const isSelected = selectedWord === bar.word;
          const maxInBar = Math.max(...bar.segments);
          
          return (
            <div 
              key={bar.word}
              className={`
                flex items-center gap-1 sm:gap-3 p-1 sm:p-2 rounded-lg transition-all cursor-pointer
                ${isSelected 
                  ? darkMode ? 'bg-[#434c5e] ring-2 ring-[#88c0d0]' : 'bg-blue-50 ring-2 ring-blue-400'
                  : darkMode ? 'hover:bg-[#3b4252]' : 'hover:bg-gray-100'
                }
              `}
              onClick={() => setSelectedWord(isSelected ? null : bar.word)}
            >
              {/* Word label */}
              <div className={`w-14 sm:w-24 flex-shrink-0 text-right text-xs sm:text-sm font-medium truncate ${
                darkMode ? 'text-[#eceff4]' : 'text-gray-900'
              }`}>
                {bar.word}
              </div>
              
              {/* Frequency badge */}
              <div className={`w-8 sm:w-12 flex-shrink-0 text-[10px] sm:text-xs font-semibold text-center px-1 sm:px-2 py-1 rounded ${
                getBarColor(bar.colorIndex)
              } text-white`}>
                {bar.frequency}×
              </div>
              
              {/* Segmented bar */}
              <div className="flex-1 flex gap-0.5 h-6 sm:h-8">
                {bar.segments.map((count, segIndex) => (
                  <div
                    key={segIndex}
                    className={`
                      flex-1 rounded-sm transition-all flex items-center justify-center
                      ${getBarColor(bar.colorIndex)}
                      ${getSegmentOpacity(count, maxInBar)}
                      ${count > 0 ? 'border border-white/20' : ''}
                    `}
                    title={`${bar.word} appears ${count}x at ${formatTime(segIndex * segmentDuration)}-${formatTime((segIndex + 1) * segmentDuration)}`}
                  >
                    {count > 0 && (
                      <span className="text-[10px] sm:text-xs font-bold text-white drop-shadow-sm">
                        {count}
                      </span>
                    )}
                  </div>
                ))}
              </div>
              
              {/* Percentage */}
              <div className={`w-8 sm:w-12 flex-shrink-0 text-[10px] sm:text-xs text-right ${
                darkMode ? 'text-[#81a1c1]' : 'text-gray-500'
              }`}>
                {((bar.frequency / maxFrequency) * 100).toFixed(0)}%
              </div>
            </div>
          );
        })}
      </div>

      {/* Legend and stats */}
      <div className="mt-4 sm:mt-6 pt-3 sm:pt-4 border-t border-gray-300 dark:border-[#4c566a]">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-4 text-[10px] sm:text-xs">
          <div className={`flex items-center gap-2 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
            <div className="flex gap-0.5">
              <div className="w-2 h-2 sm:w-3 sm:h-3 rounded-sm bg-blue-500 opacity-100" />
              <div className="w-2 h-2 sm:w-3 sm:h-3 rounded-sm bg-blue-500 opacity-70" />
              <div className="w-2 h-2 sm:w-3 sm:h-3 rounded-sm bg-blue-500 opacity-30" />
            </div>
            <span>Opacity = density in segment</span>
          </div>
          <div className={`flex items-center gap-2 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
            <div className="w-4 h-2 sm:w-6 sm:h-3 rounded bg-gradient-to-r from-purple-500 to-blue-500" />
            <span>Each bar = word timeline</span>
          </div>
          <div className={`flex items-center gap-2 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
            <div className="w-2 h-2 sm:w-3 sm:h-3 rounded-full bg-green-500 animate-pulse" />
            <span>Click word to highlight</span>
          </div>
        </div>
        
        {selectedWord && (
          <div className={`mt-3 p-2 sm:p-3 rounded-lg ${
            darkMode ? 'bg-[#3b4252] text-[#eceff4]' : 'bg-blue-50 text-gray-900'
          }`}>
            <div className="text-xs sm:text-sm font-semibold">
              Selected: <span className="text-[#88c0d0]">{selectedWord}</span>
            </div>
            <div className="text-[10px] sm:text-xs mt-1 opacity-80">
              Click the word again or select another to change selection
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default WordHeatmap;
