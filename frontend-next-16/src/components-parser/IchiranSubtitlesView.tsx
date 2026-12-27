"use client";

import React, { useState, useEffect } from "react";
import { useParserStore } from "@/features/parser/store";
import IchiranModal from "@/components/IchiranModal";
import { SparklesIcon } from "@heroicons/react/24/solid";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { useIchiranCache } from "@/hooks/useIchiranCache";
import { extractIchiranLemma } from "@/features/parser/ichiranLemma";
import { getJpWordColor } from "@/features/parser/jp-color-schemes";

interface IchiranSubtitlesViewProps {
  japaneseSubtitlesPlainText?: string;
  /** Start with the segmentation panel expanded (e.g. dedicated reader views). */
  defaultOpen?: boolean;
  /** Host-driven furigana visibility (e.g. the EPUB reader's page-wide toggle).
      The local switch still works after; the prop re-syncs on change. */
  furigana?: boolean;
}

interface WordSegment {
  text: string;
  reading?: string; // kana reading
  lemma?: string;   // dictionary form (e.g. 行く for 行きました) for status lookups
}

interface SegmentedData {
  words: WordSegment[];
  loading: boolean;
  error: boolean;
}

const IchiranSubtitlesView: React.FC<IchiranSubtitlesViewProps> = ({
  japaneseSubtitlesPlainText,
  defaultOpen = false,
  furigana,
}) => {
  const [sentences, setSentences] = useState<string[]>([]);
  const [segmentedSentences, setSegmentedSentences] = useState<Map<number, SegmentedData>>(new Map());
  const [selectedSentence, setSelectedSentence] = useState<string>("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [hoveredWordMap, setHoveredWordMap] = useState<Map<number, number | null>>(new Map());
  const [showFurigana, setShowFurigana] = useState(furigana ?? false);

  useEffect(() => {
    if (furigana !== undefined) setShowFurigana(furigana);
  }, [furigana]);

  // Use batched cache hook
  const { segment, getCached } = useIchiranCache();

  const plain = useParserStore((s) => s.subtitlesPlainTextByLang);
  const wordStatuses = useParserStore((s) => s.wordStatuses);
  const jpColorScheme = useParserStore((s) => s.jpColorScheme);
  const jp = japaneseSubtitlesPlainText ?? plain.ja ?? "";

  useEffect(() => {
    if (jp) {
      const sentenceArray = jp
        .split(/[。\n]+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      setSentences(sentenceArray);
    }
  }, [jp]);

  const segmentSentence = (sentence: string, index: number) => {
    // Check cache first
    const cached = getCached(sentence);
    if (cached) {
      const words = extractWords({ data: cached });
      setSegmentedSentences((prev) => {
        const newMap = new Map(prev);
        newMap.set(index, { words, loading: false, error: false });
        return newMap;
      });
      return;
    }

    // Set loading state
    setSegmentedSentences((prev) => {
      const newMap = new Map(prev);
      newMap.set(index, { words: [], loading: true, error: false });
      return newMap;
    });

    // Request with low priority (background list)
    segment(sentence, (data) => {
      if (data) {
        const words = extractWords({ data });
        setSegmentedSentences((prev) => {
          const newMap = new Map(prev);
          newMap.set(index, { words, loading: false, error: false });
          return newMap;
        });
      } else {
        setSegmentedSentences((prev) => {
          const newMap = new Map(prev);
          newMap.set(index, { words: [], loading: false, error: true });
          return newMap;
        });
      }
    }, 'low');
  };

  const extractWords = (data: any): WordSegment[] => {
    const words: WordSegment[] = [];

    if (!data.data || !Array.isArray(data.data)) return words;

    data.data.forEach((item: any) => {
      if (typeof item === "string") {
        words.push({ text: item });
        return;
      }

      if (Array.isArray(item) && item.length > 0) {
        const wordData = item[0];
        if (Array.isArray(wordData) && wordData.length > 0) {
          const segments = wordData[0];
          if (Array.isArray(segments)) {
            segments.forEach((segment: any) => {
              if (Array.isArray(segment) && segment.length >= 2) {
                const wordInfo = segment[1];
                if (wordInfo && typeof wordInfo === "object") {
                  // Handle both standard format (wordInfo.text) and alternative format (wordInfo.alternative)
                  let text = wordInfo.text;
                  let kana = "";
                  let readingRaw = wordInfo.reading || wordInfo.kana || "";
                  
                  // If no direct text, check alternative array
                  if (!text && wordInfo.alternative && Array.isArray(wordInfo.alternative) && wordInfo.alternative.length > 0) {
                    const firstAlt = wordInfo.alternative[0];
                    text = firstAlt?.text;
                    readingRaw = firstAlt?.reading || firstAlt?.kana || readingRaw;
                  }
                  
                  // If still no text, skip (can't reliably convert romanization back)
                  if (!text) {
                    return;
                  }
                  
                  // Extract kana inside 【 】 if present
                  if (readingRaw) {
                    const m = /【(.+?)】/.exec(readingRaw);
                    kana = m ? m[1] : (wordInfo.kana || wordInfo.alternative?.[0]?.kana || "");
                  }
                  words.push({ text, reading: kana || undefined, lemma: extractIchiranLemma(wordInfo) });
                }
              }
            });
          }
        }
      }
    });

    return words;
  };

  const handleSentenceClick = (sentence: string, index: number) => {
    const segmented = segmentedSentences.get(index);
    if (!segmented || segmented.error) {
      segmentSentence(sentence, index);
    }
  };

  const handleAnalyzeClick = (sentence: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedSentence(sentence);
    setIsModalOpen(true);
  };

  const setHoveredWord = (sentenceIdx: number, wordIdx: number | null) => {
    setHoveredWordMap((prev) => {
      const newMap = new Map(prev);
      newMap.set(sentenceIdx, wordIdx);
      return newMap;
    });
  };

  const [isOpen, setIsOpen] = useState(defaultOpen);

  if (!jp) return null;

  return (
    <>
      <div className="rounded-lg border border-gray-200 dark:border-nord3 bg-white dark:bg-nord1">
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="w-full flex items-center justify-between p-4 text-left hover:bg-gray-50 dark:hover:bg-nord2/50 transition-colors rounded-lg"
        >
          <h3 className="text-sm font-semibold text-gray-700 dark:text-nord5">
            Sentence Breakdown - click any sentence to analyze it word by word
          </h3>
          <ChevronRightIcon className={`h-4 w-4 text-gray-400 dark:text-nord4 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
        </button>
        {isOpen && (
        <div className="px-4 pb-4 space-y-3">
              <div className="bg-blue-50 dark:bg-nord0 border border-blue-200 dark:border-nord3 rounded-md p-3 text-sm">
                <p className="text-gray-700 dark:text-nord6 mb-1">
                  <strong>How to use:</strong>
                </p>
                <ul className="list-disc list-inside text-gray-600 dark:text-nord4 space-y-1">
                  <li>Click any sentence to split it into words (ichiran dictionary engine)</li>
                  <li>Hover over words to highlight them</li>
                  <li>
                    Click the <SparklesIcon className="h-4 w-4 inline" /> button to view full
                    morphological analysis in a modal
                  </li>
                </ul>
              </div>

              {sentences.length === 0 ? (
                <div className="text-center py-8 text-gray-500 dark:text-nord4">
                  No Japanese subtitles available
                </div>
              ) : (
                <div className="max-h-[600px] overflow-y-auto">
                  <div className="flex items-center justify-end mb-2">
                    <label className="relative inline-flex items-center cursor-pointer select-none" title="Toggle furigana readings">
                      <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={showFurigana}
                        onChange={() => setShowFurigana(v => !v)}
                      />
                      <div className="w-9 h-5 relative rounded-full bg-gray-200 dark:bg-nord2 transition-colors peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-[#88c0d0]/40 peer-checked:bg-[#5e81ac] dark:peer-checked:bg-[#5e81ac]
                        after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:h-4 after:w-4 after:bg-white after:rounded-full after:shadow after:transition-transform peer-checked:after:translate-x-4"></div>
                      <span className="ml-2 text-xs font-medium text-gray-700 dark:text-nord4">Furigana</span>
                    </label>
                  </div>
                  {sentences.map((sentence, idx) => {
                    const segmented = segmentedSentences.get(idx);
                    const hoveredWordIdx = hoveredWordMap.get(idx);

                    return (
                      <div
                        key={idx}
                        className="py-3 border-b border-gray-100 dark:border-nord2 last:border-b-0 hover:bg-gray-50 dark:hover:bg-nord2/40 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-3 mb-2">
                          <button
                            onClick={() => handleSentenceClick(sentence, idx)}
                            className="flex-1 text-left"
                          >
                            {!segmented ? (
                              <p className="text-gray-900 dark:text-nord6 text-base leading-relaxed">
                                {sentence}
                              </p>
                            ) : segmented.loading ? (
                              <div>
                                {/* Show sentence with ruby skeleton to reserve furigana height while loading */}
                                <p className="text-gray-900 dark:text-nord6 text-base leading-relaxed">
                                  <ruby className="ruby-fixed">
                                    {sentence}
                                    <rt className="ruby-rt opacity-0">{"\u00A0"}</rt>
                                  </ruby>
                                </p>
                                <p className="text-gray-500 dark:text-nord4 text-xs italic mt-1">
                                  Segmenting...
                                </p>
                              </div>
                            ) : segmented.error ? (
                              <p className="text-red-600 dark:text-red-400 text-sm">
                                Error segmenting. Click to retry.
                              </p>
                            ) : (
                              <div className="text-xl leading-relaxed">
                                {segmented.words.map((wordSeg, wordIdx) => {
                                  const show = !!(showFurigana && wordSeg.reading && wordSeg.reading !== wordSeg.text);
                                  // Surface form first, dictionary form fallback -
                                  // same status coloring as the Precise panel.
                                  const status = wordStatuses[wordSeg.text] || (wordSeg.lemma ? wordStatuses[wordSeg.lemma] : '') || '';
                                  const colorClass = getJpWordColor(status, jpColorScheme);
                                  return (
                                    <span
                                      key={`${idx}-${wordIdx}`}
                                      onMouseEnter={() => setHoveredWord(idx, wordIdx)}
                                      onMouseLeave={() => setHoveredWord(idx, null)}
                                      className={`cursor-pointer transition-colors inline-block px-0.5 rounded ${
                                        hoveredWordIdx === wordIdx
                                          ? 'bg-[#88c0d0] dark:bg-[#88c0d0] text-white'
                                          : colorClass || 'hover:bg-[#88c0d0]/20 dark:hover:bg-[#88c0d0]/20'
                                      }`}
                                    >
                                      <ruby className="ruby-fixed">
                                        {wordSeg.text}
                                        <rt className={`ruby-rt ${show ? 'opacity-100' : 'opacity-0'}`}>
                                          {wordSeg.reading || '\u00A0'}
                                        </rt>
                                      </ruby>
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                          </button>

                          {segmented && !segmented.loading && !segmented.error && (
                            <button
                              onClick={(e) => handleAnalyzeClick(sentence, e)}
                              className="flex-shrink-0 inline-flex items-center px-3 py-1.5 bg-[#5e81ac] hover:bg-[#81a1c1] text-white text-xs font-medium rounded-md transition-colors"
                              title="View full Ichiran analysis"
                            >
                              <SparklesIcon className="h-4 w-4 mr-1" />
                              Analyze
                            </button>
                          )}
                        </div>

                        {!segmented && (
                          <p className="text-xs text-gray-500 dark:text-nord4 mt-2">
                            Click to segment this sentence into words
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          </div>

      <IchiranModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        sentence={selectedSentence}
      />
    </>
  );
};

export default IchiranSubtitlesView;
