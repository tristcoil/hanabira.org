"use client";

import React, { useEffect, useState } from "react";
import Link from 'next/link';
import { FiBook, FiRefreshCw, FiChevronDown, FiChevronUp, FiExternalLink, FiPlay } from "react-icons/fi";
import { useParserStore } from "@/features/parser/store";
import GrammarStateDot from "@/components/knowledge/GrammarStateDot";
import { useGrammarStatus } from "@/features/knowledge/useGrammarStatus";
import { grammarChipTone, isCarded, learningFirst } from "@/features/grammarpoint/grammarCaption";
import { grammarLessonHref } from "@/components-parser/LineGrammar";

type MatchedSentence = {
  text: string;
  startTime: number; // timestamp in seconds
};

type GrammarPoint = {
  title: string;
  short_explanation: string;
  jlpt_level: string;
  occurrences: number;
  examples: string[];
  matched_patterns: string[];
  matched_sentences?: (string | MatchedSentence)[]; // Can be strings (legacy) or objects with timestamps
};

type GrammarDetectionResponse = {
  total_grammar_points: number;
  detected_grammar: GrammarPoint[];
  statistics: {
    JLPT_N5: number;
    JLPT_N4: number;
    JLPT_N3: number;
    JLPT_N2: number;
    JLPT_N1: number;
  };
};

type VideoGrammarDetectionProps = {
  fullSubtitleText: string;
  darkMode?: boolean;
  onSeekToTimestamp?: (seconds: number) => void; // Callback to seek video player to timestamp
};

const VideoGrammarDetection: React.FC<VideoGrammarDetectionProps> = ({
  fullSubtitleText,
  darkMode = false,
  onSeekToTimestamp
}) => {
  const [loading, setLoading] = useState(false);
  const [detection, setDetection] = useState<GrammarDetectionResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedGrammar, setExpandedGrammar] = useState<Set<string>>(new Set());
  const [showAllGrammar, setShowAllGrammar] = useState(false);
  // The learner's grammar deck (one shared request; none signed out).
  const grammarStatus = useGrammarStatus("ja");
  const [includeExamples, setIncludeExamples] = useState(true);
  
  // Get timed subtitles and videoUrl from store
  const subtitlesTimedByLang = useParserStore((s) => s.subtitlesTimedByLang);
  const finalInputUrl = useParserStore((s) => s.finalInputUrl);

  const detectGrammar = async () => {
    if (!fullSubtitleText || fullSubtitleText.trim().length === 0) {
      console.warn('[VideoGrammarDetection] No subtitle text available');
      setError("No subtitle text available");
      return;
    }

    // Additional validation
    if (typeof fullSubtitleText !== 'string') {
      console.error('[VideoGrammarDetection] fullSubtitleText is not a string:', typeof fullSubtitleText);
      setError("Invalid subtitle text format");
      return;
    }

    setLoading(true);
    setError(null);

    try {


      // Prefer timed subtitles if available for timestamp extraction
      const timedSubtitlesJa = subtitlesTimedByLang?.ja;
      const useTimedSubtitles = timedSubtitlesJa && timedSubtitlesJa.length > 0;

      // Use the new unified grammar-patterns endpoint
      const requestBody: any = {
        maxResults: 100, // Backend limit is 100
        includeExamples: includeExamples, // Use state value
      };

      if (useTimedSubtitles) {
        // Send timed subtitles array for timestamp extraction
        requestBody.timedSubtitles = timedSubtitlesJa;
      } else {
        // Fallback to plain text (backward compatibility)
        requestBody.text = fullSubtitleText;
      }
      
      const response = await fetch('/e-api/v1/grammar-patterns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      });

      if (!response.ok) {
        // Get the error details from the response body
        const errorData = await response.json().catch(() => ({}));
        console.error('[VideoGrammarDetection] Error response:', errorData);
        throw new Error(`Grammar detection failed: ${response.statusText} - ${errorData.error || 'Unknown error'}`);
      }

      const data = await response.json();

      // Transform backend response to match component's expected format
      const detectedGrammar: GrammarPoint[] = data.patterns.map((pattern: any) => ({
        title: pattern.title,
        short_explanation: pattern.short_explanation || '',
        jlpt_level: pattern.jlpt_level,
        occurrences: pattern.occurrences || 0,
        examples: pattern.examples?.map((ex: any) => ex.jp).slice(0, 2) || [],
        matched_patterns: pattern.matched_patterns || [],
        matched_sentences: pattern.matched_sentences || [], // Can be strings or {text, startTime} objects
      }));

      // Calculate statistics from the detected grammar
      const statistics = {
        JLPT_N5: 0,
        JLPT_N4: 0,
        JLPT_N3: 0,
        JLPT_N2: 0,
        JLPT_N1: 0,
      };

      detectedGrammar.forEach((grammar) => {
        if (grammar.jlpt_level in statistics) {
          statistics[grammar.jlpt_level as keyof typeof statistics]++;
        }
      });

      setDetection({
        total_grammar_points: detectedGrammar.length,
        detected_grammar: detectedGrammar,
        statistics,
      });
    } catch (err) {
      console.error('[GrammarDetection] Error:', err);
      setError(err instanceof Error ? err.message : 'Failed to detect grammar');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (fullSubtitleText && fullSubtitleText.trim().length > 0 && !detection && !loading) {
      detectGrammar();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullSubtitleText]);

  const toggleGrammarExpansion = (title: string) => {
    const newExpanded = new Set(expandedGrammar);
    if (newExpanded.has(title)) {
      newExpanded.delete(title);
    } else {
      newExpanded.add(title);
    }
    setExpandedGrammar(newExpanded);
  };

  const getLevelColor = (level: string): string => {
    switch (level) {
      case 'JLPT_N5': return darkMode ? 'text-[#a3be8c]' : 'text-green-600';
      case 'JLPT_N4': return darkMode ? 'text-[#ebcb8b]' : 'text-yellow-600';
      case 'JLPT_N3': return darkMode ? 'text-[#d08770]' : 'text-orange-600';
      case 'JLPT_N2': return darkMode ? 'text-[#bf616a]' : 'text-red-600';
      case 'JLPT_N1': return darkMode ? 'text-[#b48ead]' : 'text-purple-600';
      default: return darkMode ? 'text-[#d8dee9]' : 'text-gray-600';
    }
  };

  const getLevelBadgeColor = (level: string): string => {
    switch (level) {
      case 'JLPT_N5': return darkMode ? 'bg-[#a3be8c]/20 text-[#a3be8c] border-[#a3be8c]' : 'bg-green-50 text-green-700 border-green-300';
      case 'JLPT_N4': return darkMode ? 'bg-[#ebcb8b]/20 text-[#ebcb8b] border-[#ebcb8b]' : 'bg-yellow-50 text-yellow-700 border-yellow-300';
      case 'JLPT_N3': return darkMode ? 'bg-[#d08770]/20 text-[#d08770] border-[#d08770]' : 'bg-orange-50 text-orange-700 border-orange-300';
      case 'JLPT_N2': return darkMode ? 'bg-[#bf616a]/20 text-[#bf616a] border-[#bf616a]' : 'bg-red-50 text-red-700 border-red-300';
      case 'JLPT_N1': return darkMode ? 'bg-[#b48ead]/20 text-[#b48ead] border-[#b48ead]' : 'bg-purple-50 text-purple-700 border-purple-300';
      default: return darkMode ? 'bg-[#4c566a] text-[#d8dee9]' : 'bg-gray-100 text-gray-700';
    }
  };

  if (!fullSubtitleText || fullSubtitleText.trim().length === 0) {
    return null;
  }

  // Points you are learning or that are due come first.
  const sortedGrammar = learningFirst(detection?.detected_grammar || [], (g) =>
    grammarChipTone(grammarStatus.get(g.title))
  );
  const displayedGrammar = showAllGrammar ? sortedGrammar : sortedGrammar.slice(0, 10);
  const cardOf = (title: string) => {
    const p = grammarStatus.get(title);
    return isCarded(p) ? p : null;
  };

  return (
    <div className={`rounded-lg shadow-lg p-6 mb-6 ${
      darkMode ? 'bg-[#3b4252] border border-[#4c566a]' : 'bg-white border border-gray-200'
    }`}>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <FiBook className={`text-2xl ${darkMode ? 'text-[#88c0d0]' : 'text-blue-600'}`} />
          <div>
            <h3 className={`text-xl font-bold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>
              Grammar Detection
            </h3>
            <p className={`text-sm ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
              JLPT grammar patterns found in this video
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {/* Toggle for database examples */}
          <label className="flex items-center gap-2 cursor-pointer">
            <span className={`text-xs ${darkMode ? 'text-[#d8dee9]' : 'text-gray-600'}`}>
              Show examples
            </span>
            <div className="relative inline-block w-10 h-5">
              <input
                type="checkbox"
                checked={includeExamples}
                onChange={(e) => setIncludeExamples(e.target.checked)}
                className="sr-only peer"
              />
              <div className={`w-10 h-5 rounded-full transition-colors ${
                includeExamples 
                  ? (darkMode ? 'bg-[#88c0d0]' : 'bg-blue-500')
                  : (darkMode ? 'bg-[#4c566a]' : 'bg-gray-300')
              }`}></div>
              <div className={`absolute left-0.5 top-0.5 bg-white w-4 h-4 rounded-full transition-transform ${
                includeExamples ? 'translate-x-5' : 'translate-x-0'
              }`}></div>
            </div>
          </label>
          
          {!loading && detection && (
            <button
              onClick={detectGrammar}
              className={`flex items-center gap-2 px-3 py-2 rounded-md transition-colors ${
                darkMode 
                  ? 'bg-[#434c5e] hover:bg-[#4c566a] text-[#eceff4]' 
                  : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
              }`}
            >
              <FiRefreshCw className="text-sm" />
              <span className="text-sm">Refresh</span>
            </button>
          )}
        </div>
      </div>

      {loading && (
        <div className="flex items-center justify-center py-12">
          <div className="flex flex-col items-center gap-3">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500"></div>
            <p className={`text-sm ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
              Analyzing grammar patterns...
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className={`rounded-md p-4 ${darkMode ? 'bg-[#bf616a]/20 border border-[#bf616a]' : 'bg-red-50 border border-red-200'}`}>
          <p className={`text-sm ${darkMode ? 'text-[#bf616a]' : 'text-red-700'}`}>
            {error}
          </p>
        </div>
      )}

      {!loading && !error && detection && (
        <div className="space-y-6">
          {/* Statistics Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className={`rounded-lg p-3 text-center ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'}`}>
              <div className={`text-2xl font-bold ${getLevelColor('JLPT_N5')}`}>
                {detection.statistics.JLPT_N5}
              </div>
              <div className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                N5 Grammar
              </div>
            </div>
            <div className={`rounded-lg p-3 text-center ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'}`}>
              <div className={`text-2xl font-bold ${getLevelColor('JLPT_N4')}`}>
                {detection.statistics.JLPT_N4}
              </div>
              <div className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                N4 Grammar
              </div>
            </div>
            <div className={`rounded-lg p-3 text-center ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'}`}>
              <div className={`text-2xl font-bold ${getLevelColor('JLPT_N3')}`}>
                {detection.statistics.JLPT_N3}
              </div>
              <div className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                N3 Grammar
              </div>
            </div>
            <div className={`rounded-lg p-3 text-center ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'}`}>
              <div className={`text-2xl font-bold ${getLevelColor('JLPT_N2')}`}>
                {detection.statistics.JLPT_N2}
              </div>
              <div className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                N2 Grammar
              </div>
            </div>
            <div className={`rounded-lg p-3 text-center ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'}`}>
              <div className={`text-2xl font-bold ${getLevelColor('JLPT_N1')}`}>
                {detection.statistics.JLPT_N1}
              </div>
              <div className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                N1 Grammar
              </div>
            </div>
          </div>

          {/* Grammar List */}
          {detection.detected_grammar.length > 0 ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between mb-3">
                <h4 className={`text-lg font-semibold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>
                  Detected Grammar Points ({detection.total_grammar_points})
                </h4>
                {detection.detected_grammar.length > 10 && (
                  <button
                    onClick={() => setShowAllGrammar(!showAllGrammar)}
                    className={`text-sm px-3 py-1 rounded-md transition-colors ${
                      darkMode 
                        ? 'bg-[#434c5e] hover:bg-[#4c566a] text-[#88c0d0]' 
                        : 'bg-blue-50 hover:bg-blue-100 text-blue-600'
                    }`}
                  >
                    {showAllGrammar ? 'Show Less' : `Show All (${detection.detected_grammar.length})`}
                  </button>
                )}
              </div>

              {/* Scrollable grammar list container */}
              <div className={`space-y-2 ${
                showAllGrammar 
                  ? `max-h-[600px] overflow-y-auto pr-2 ${
                      darkMode 
                        ? 'scrollbar-thin scrollbar-thumb-[#4c566a] scrollbar-track-[#2e3440]' 
                        : 'scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-gray-100'
                    }` 
                  : ''
              }`}>
              {displayedGrammar.map((grammar) => (
                <div
                  key={grammar.title}
                  className={`rounded-lg border transition-all ${
                    darkMode ? 'bg-[#2e3440] border-[#4c566a]' : 'bg-gray-50 border-gray-200'
                  }`}
                >
                  <button
                    onClick={() => toggleGrammarExpansion(grammar.title)}
                    className="w-full px-4 py-3 flex items-center justify-between hover:opacity-80 transition-opacity"
                  >
                    <div className="flex items-center gap-3 flex-1">
                      <GrammarStateDot title={grammar.title} lang="ja" point={cardOf(grammar.title)} />
                      <span className={`inline-flex items-center px-2 py-1 rounded-md text-xs font-medium border ${getLevelBadgeColor(grammar.jlpt_level)}`}>
                        {grammar.jlpt_level.replace('JLPT_', '')}
                      </span>
                      <div className="flex-1 text-left">
                        <div className={`font-medium ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>
                          {grammar.title}
                        </div>
                        <div className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                          Appears {grammar.occurrences} time{grammar.occurrences !== 1 ? 's' : ''}
                          {grammar.matched_patterns && grammar.matched_patterns.length > 0 && (
                            <span className="ml-2">
                              (patterns: {grammar.matched_patterns.join(', ')})
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Link
                        href={grammarLessonHref(grammar.title, "ja")}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className={`p-2 rounded-md transition-colors ${
                          darkMode 
                            ? 'hover:bg-[#5e81ac]/30 text-[#88c0d0]' 
                            : 'hover:bg-blue-50 text-blue-600'
                        }`}
                        title="View grammar details (opens in new tab)"
                      >
                        <FiExternalLink className="w-4 h-4" />
                      </Link>
                      {expandedGrammar.has(grammar.title) ? (
                        <FiChevronUp className={darkMode ? 'text-[#81a1c1]' : 'text-gray-400'} />
                      ) : (
                        <FiChevronDown className={darkMode ? 'text-[#81a1c1]' : 'text-gray-400'} />
                      )}
                    </div>
                  </button>

                  {expandedGrammar.has(grammar.title) && (
                    <div className={`px-4 pb-4 border-t ${darkMode ? 'border-[#4c566a]' : 'border-gray-200'}`}>
                      <div className="mt-3 space-y-3">
                        {grammar.short_explanation && (
                          <div>
                            <h5 className={`text-xs font-semibold mb-1 ${darkMode ? 'text-[#88c0d0]' : 'text-blue-600'}`}>
                              Explanation
                            </h5>
                            <p className={`text-sm ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
                              {grammar.short_explanation}
                            </p>
                          </div>
                        )}
                        
                        {/* Matched sentences from the video */}
                        {grammar.matched_sentences && grammar.matched_sentences.length > 0 && (
                          <div>
                            <h5 className={`text-xs font-semibold mb-2 flex items-center gap-2 ${darkMode ? 'text-[#a3be8c]' : 'text-green-600'}`}>
                              <span>Found in Video ({grammar.matched_sentences.length})</span>
                            </h5>
                            <div className="space-y-2">
                              {grammar.matched_sentences.map((sentence, idx) => {
                                // Handle both string and object formats
                                const isObject = typeof sentence === 'object' && sentence !== null && 'text' in sentence;
                                const sentenceText = isObject ? (sentence as MatchedSentence).text : sentence as string;
                                const startTime = isObject ? (sentence as MatchedSentence).startTime : null;
                                
                                return (
                                  <div
                                    key={idx}
                                    className={`text-sm p-3 rounded-md border ${
                                      darkMode 
                                        ? 'bg-[#3b4252] border-[#5e81ac]/30' 
                                        : 'bg-green-50 border-green-200'
                                    }`}
                                  >
                                    <div className="flex items-start justify-between gap-3">
                                      <div className={`flex-1 ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>
                                        {sentenceText}
                                      </div>
                                      {startTime !== null && (
                                        <button
                                          onClick={() => {
                                            if (onSeekToTimestamp) {
                                              // Seek to timestamp in same tab
                                              onSeekToTimestamp(startTime);
                                            } else if (finalInputUrl) {
                                              // Fallback: open in new tab if no seek handler provided
                                              const url = `/text-parser?type=youtube&url=${encodeURIComponent(finalInputUrl)}&t=${startTime}`;
                                              window.open(url, '_blank');
                                            }
                                          }}
                                          className={`flex items-center gap-1.5 px-2 py-1 rounded text-xs whitespace-nowrap transition-colors ${
                                            darkMode 
                                              ? 'bg-[#5e81ac]/30 hover:bg-[#5e81ac]/50 text-[#88c0d0]' 
                                              : 'bg-blue-50 hover:bg-blue-100 text-blue-600'
                                          }`}
                                          title={`Jump to ${Math.floor(startTime / 60)}:${Math.floor(startTime % 60).toString().padStart(2, '0')}`}
                                        >
                                          <FiPlay className="w-3 h-3" />
                                          <span>{Math.floor(startTime / 60)}:{Math.floor(startTime % 60).toString().padStart(2, '0')}</span>
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                        
                        {/* Database examples - only show if toggle is enabled */}
                        {includeExamples && grammar.examples.length > 0 && (
                          <div>
                            <h5 className={`text-xs font-semibold mb-2 ${darkMode ? 'text-[#88c0d0]' : 'text-blue-600'}`}>
                              Example Sentences (from database)
                            </h5>
                            <div className="space-y-2">
                              {grammar.examples.map((example, idx) => (
                                <div
                                  key={idx}
                                  className={`text-sm p-2 rounded ${
                                    darkMode ? 'bg-[#3b4252]' : 'bg-white'
                                  }`}
                                >
                                  {example}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
              </div>
            </div>
          ) : (
            <div className={`text-center py-8 rounded-lg border ${darkMode ? 'bg-[#2e3440] border-[#4c566a] text-[#81a1c1]' : 'bg-gray-50 border-gray-200 text-gray-500'}`}>
              No grammar patterns detected in this video
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default VideoGrammarDetection;
