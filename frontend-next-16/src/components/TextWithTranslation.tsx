"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import axios from "axios";
import parse from "html-react-parser";
import Link from "next/link";
import {
  SpeakerWaveIcon,
  InformationCircleIcon,
  XMarkIcon,
  ArrowTopRightOnSquareIcon,
  ArrowPathRoundedSquareIcon,
  PlayIcon,
  StopIcon,
} from "@heroicons/react/24/outline";
import { kanjiJlptLevel } from "@/data/kanjiJlptLevels";
import { filterRubyHtml, type FuriganaMode } from "@/utils/readingSegmentation";

interface SentenceData {
  japanese: string;
  romanization: string;
  translation: string;
  audioPath: string;
  audioPathEn: string;
}

interface TextWithTranslationProps {
  sentences: SentenceData[];
  isEnglishSpeaker: boolean;
  furiganaMode?: FuriganaMode;
  userLevel?: number;
  /** Personal known-kanji set - powers the "known" furigana mode. */
  knownKanji?: Set<string>;
  fontSize?: number;
  lineHeight?: number;
  // When provided, "Analyze words" opens an in-page lookup instead of
  // navigating away to the Ichiran page.
  onAnalyze?: (sentence: string) => void;
}

// Furigana cache to avoid repeated API calls
const furiganaCache: Record<string, string> = {};

const TextWithTranslation: React.FC<TextWithTranslationProps> = ({
  sentences,
  isEnglishSpeaker,
  furiganaMode = "all",
  userLevel = 5,
  knownKanji,
  fontSize = 18,
  lineHeight = 2,
  onAnalyze,
}) => {
  const showFurigana = furiganaMode !== "none";
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const [furiganaTexts, setFuriganaTexts] = useState<Record<number, string>>({});
  const [loadingFurigana, setLoadingFurigana] = useState<Record<number, boolean>>({});
  const [playingIndex, setPlayingIndex] = useState<number | null>(null);
  const [loopMode, setLoopMode] = useState<number | null>(null);
  const [playbackRate, setPlaybackRate] = useState(1);
  // Read-along mode: play every sentence in order, highlighting the current
  // one and keeping it scrolled into view.
  const [playAll, setPlayAll] = useState(false);
  const playAllRef = useRef(false);
  const audioRefs = useRef<(HTMLAudioElement | null)[]>([]);
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]);

  // Render sentence furigana honoring the smart-furigana setting.
  const renderFurigana = (html: string) =>
    parse(filterRubyHtml(html, furiganaMode, userLevel, kanjiJlptLevel, knownKanji));

  // Initialize audio refs
  useEffect(() => {
    audioRefs.current = audioRefs.current.slice(0, sentences.length);
    while (audioRefs.current.length < sentences.length) {
      audioRefs.current.push(null);
    }
  }, [sentences.length]);

  // Update audio sources when isEnglishSpeaker changes
  useEffect(() => {
    sentences.forEach((sentence, index) => {
      const audioEl = audioRefs.current[index];
      if (audioEl) {
        audioEl.src = isEnglishSpeaker ? sentence.audioPath : sentence.audioPathEn;
        audioEl.playbackRate = playbackRate;
      }
    });
  }, [isEnglishSpeaker, sentences, playbackRate]);

  // Fetch furigana for a specific sentence
  const fetchSentenceFurigana = useCallback(async (index: number, text: string) => {
    if (!showFurigana || furiganaTexts[index] || loadingFurigana[index]) return;

    // Check cache first
    if (furiganaCache[text]) {
      setFuriganaTexts(prev => ({ ...prev, [index]: furiganaCache[text] }));
      return;
    }

    setLoadingFurigana(prev => ({ ...prev, [index]: true }));
    try {
      const response = await axios.post(
        "/d-api/v1/convert/furigana",
        { text },
        { headers: { "Content-Type": "application/json" } }
      );
      const furiganaHtml = response.data?.furigana || text;
      furiganaCache[text] = furiganaHtml;
      setFuriganaTexts(prev => ({ ...prev, [index]: furiganaHtml }));
    } catch (error) {
      console.error(`Error fetching furigana for sentence ${index}:`, error);
      setFuriganaTexts(prev => ({ ...prev, [index]: text }));
    } finally {
      setLoadingFurigana(prev => ({ ...prev, [index]: false }));
    }
  }, [showFurigana, furiganaTexts, loadingFurigana]);

  // Fetch furigana for visible sentences
  useEffect(() => {
    if (showFurigana && isEnglishSpeaker) {
      sentences.forEach((sentence, index) => {
        if (!furiganaTexts[index] && !loadingFurigana[index]) {
          fetchSentenceFurigana(index, sentence.japanese);
        }
      });
    }
  }, [showFurigana, isEnglishSpeaker, sentences, furiganaTexts, loadingFurigana, fetchSentenceFurigana]);

  const toggleExpand = (index: number) => {
    setExpandedIndex(expandedIndex === index ? null : index);
  };

  const playAudio = (index: number) => {
    const audioEl = audioRefs.current[index];
    if (audioEl) {
      // Stop other audio
      audioRefs.current.forEach((audio, i) => {
        if (audio && i !== index) {
          audio.pause();
          audio.currentTime = 0;
        }
      });

      audioEl.playbackRate = playbackRate;
      audioEl.play();
      setPlayingIndex(index);
    }
  };

  const startPlayAll = () => {
    playAllRef.current = true;
    setPlayAll(true);
    setLoopMode(null);
    playAudio(0);
    rowRefs.current[0]?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const stopPlayAll = () => {
    playAllRef.current = false;
    setPlayAll(false);
    const current = playingIndex !== null ? audioRefs.current[playingIndex] : null;
    current?.pause();
    setPlayingIndex(null);
  };

  const handleAudioEnded = (index: number) => {
    if (loopMode === index) {
      const audioEl = audioRefs.current[index];
      if (audioEl) {
        audioEl.currentTime = 0;
        audioEl.play();
      }
      return;
    }
    // Read-along: advance to the next sentence and keep it in view.
    if (playAllRef.current && index + 1 < sentences.length) {
      playAudio(index + 1);
      rowRefs.current[index + 1]?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      return;
    }
    if (playAllRef.current) {
      playAllRef.current = false;
      setPlayAll(false);
    }
    setPlayingIndex(null);
  };

  const toggleLoop = (index: number) => {
    setLoopMode(loopMode === index ? null : index);
  };

  const cyclePlaybackRate = () => {
    const rates = [0.5, 0.75, 1, 1.25, 1.5];
    const currentIdx = rates.indexOf(playbackRate);
    const nextIdx = (currentIdx + 1) % rates.length;
    setPlaybackRate(rates[nextIdx]);
  };

  return (
    <div className="space-y-3">
      {/* Playback Controls */}
      <div className="flex flex-wrap items-center gap-3 pb-3 border-b border-gray-200 dark:border-[#4c566a]">
        <button
          onClick={playAll ? stopPlayAll : startPlayAll}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
            playAll
              ? "bg-[#bf616a] hover:bg-[#bf616a]/80 text-white"
              : "bg-[#5e81ac] hover:bg-[#81a1c1] text-white"
          }`}
        >
          {playAll ? (
            <>
              <StopIcon className="h-3.5 w-3.5" />
              Stop
            </>
          ) : (
            <>
              <PlayIcon className="h-3.5 w-3.5" />
              Read along
            </>
          )}
        </button>
        <button
          onClick={cyclePlaybackRate}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-gray-100 dark:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9] hover:bg-gray-200 dark:hover:bg-[#4c566a] transition-colors"
        >
          Speed: {playbackRate}x
        </button>
        <span className="text-xs text-gray-500 dark:text-[#81a1c1]">
          Click speaker to play • Click info for details
        </span>
      </div>

      {sentences.map((sentence, index) => {
        const isExpanded = expandedIndex === index;
        const isPlaying = playingIndex === index;
        const isLooping = loopMode === index;
        const isLoadingFurigana = loadingFurigana[index];

        return (
          <div
            key={index}
            ref={(el) => {
              rowRefs.current[index] = el;
            }}
            className={`group relative p-4 rounded-lg border transition-all ${
              isPlaying && playAll
                ? "bg-[#88c0d0]/10 dark:bg-[#88c0d0]/10 border-[#88c0d0] dark:border-[#88c0d0] ring-1 ring-[#88c0d0]"
                : isExpanded
                ? "bg-white dark:bg-[#3b4252] border-[#88c0d0] dark:border-[#88c0d0] shadow-md"
                : "bg-gray-50 dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] hover:border-[#88c0d0]"
            }`}
          >
            <div className="flex items-start gap-3">
              {/* Audio Button */}
              <button
                onClick={() => playAudio(index)}
                className={`flex-shrink-0 p-2 rounded-full transition-colors ${
                  isPlaying
                    ? "bg-[#88c0d0] text-white"
                    : "bg-white dark:bg-[#434c5e] text-gray-600 dark:text-[#88c0d0] hover:bg-[#88c0d0]/20"
                }`}
                title="Play audio"
              >
                <SpeakerWaveIcon className="h-5 w-5" />
              </button>

              <audio
                ref={(el) => {
                  audioRefs.current[index] = el;
                }}
                onEnded={() => handleAudioEnded(index)}
                onPause={() => setPlayingIndex(null)}
              >
                <source
                  src={isEnglishSpeaker ? sentence.audioPath : sentence.audioPathEn}
                  type="audio/mp3"
                />
                Your browser does not support the audio element.
              </audio>

              {/* Sentence Text */}
              <div
                className="flex-1 text-gray-800 dark:text-[#eceff4]"
                style={{
                  fontSize: `${fontSize}px`,
                  lineHeight: lineHeight,
                  fontFamily: isEnglishSpeaker ? "Noto Serif JP, serif" : "inherit",
                }}
              >
                {isEnglishSpeaker ? (
                  <>
                    {showFurigana && furiganaTexts[index] ? (
                      renderFurigana(furiganaTexts[index])
                    ) : isLoadingFurigana ? (
                      <span className="opacity-70">{sentence.japanese}</span>
                    ) : (
                      sentence.japanese
                    )}
                  </>
                ) : (
                  sentence.translation
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-1">
                {/* Loop Button */}
                <button
                  onClick={() => toggleLoop(index)}
                  className={`p-1.5 rounded-full transition-colors ${
                    isLooping
                      ? "bg-[#5e81ac] text-white"
                      : "text-gray-400 dark:text-[#81a1c1] hover:text-[#5e81ac] hover:bg-gray-100 dark:hover:bg-[#434c5e]"
                  }`}
                  title={isLooping ? "Disable loop" : "Enable loop"}
                >
                  <ArrowPathRoundedSquareIcon className="h-4 w-4" />
                </button>

                {/* Info Button */}
                <button
                  onClick={() => toggleExpand(index)}
                  className={`p-1.5 rounded-full transition-colors ${
                    isExpanded
                      ? "bg-[#88c0d0] text-white"
                      : "text-gray-400 dark:text-[#81a1c1] hover:text-[#88c0d0] hover:bg-gray-100 dark:hover:bg-[#434c5e]"
                  }`}
                  title="Show details"
                >
                  {isExpanded ? (
                    <XMarkIcon className="h-4 w-4" />
                  ) : (
                    <InformationCircleIcon className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Expanded Details */}
            {isExpanded && (
              <div className="mt-4 pt-4 border-t border-gray-200 dark:border-[#4c566a] space-y-3">
                {isEnglishSpeaker ? (
                  <>
                    <div>
                      <span className="text-xs font-semibold text-[#5e81ac] dark:text-[#88c0d0] uppercase tracking-wide">
                        Romanization
                      </span>
                      <p className="mt-1 text-gray-700 dark:text-[#d8dee9]">
                        {sentence.romanization}
                      </p>
                    </div>
                    <div>
                      <span className="text-xs font-semibold text-[#5e81ac] dark:text-[#88c0d0] uppercase tracking-wide">
                        Translation
                      </span>
                      <p className="mt-1 text-gray-700 dark:text-[#d8dee9]">
                        {sentence.translation}
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <span className="text-xs font-semibold text-[#5e81ac] dark:text-[#88c0d0] uppercase tracking-wide">
                        Japanese
                      </span>
                      <p
                        className="mt-1 text-gray-800 dark:text-[#eceff4]"
                        style={{ fontFamily: "Noto Serif JP, serif" }}
                      >
                        {showFurigana && furiganaTexts[index]
                          ? renderFurigana(furiganaTexts[index])
                          : sentence.japanese}
                      </p>
                    </div>
                    <div>
                      <span className="text-xs font-semibold text-[#5e81ac] dark:text-[#88c0d0] uppercase tracking-wide">
                        Romanization
                      </span>
                      <p className="mt-1 text-gray-700 dark:text-[#d8dee9]">
                        {sentence.romanization}
                      </p>
                    </div>
                  </>
                )}

                {/* Analyze: in-page lookup when available, else the Ichiran page */}
                <div className="pt-2">
                  {onAnalyze ? (
                    <button
                      type="button"
                      onClick={() => onAnalyze(sentence.japanese)}
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5e81ac] dark:text-[#88c0d0] hover:underline"
                    >
                      <ArrowTopRightOnSquareIcon className="h-4 w-4" />
                      Analyze words
                    </button>
                  ) : (
                    <Link
                      href={`/ichiran?sentence=${encodeURIComponent(sentence.japanese)}`}
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5e81ac] dark:text-[#88c0d0] hover:underline"
                    >
                      <ArrowTopRightOnSquareIcon className="h-4 w-4" />
                      Analyze in Ichiran
                    </Link>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default TextWithTranslation;
