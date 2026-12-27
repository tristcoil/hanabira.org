"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import parse from "html-react-parser";
import { sanitizeFurigana } from "@/utils/sanitizeFurigana";
import { useParserStore } from "@/features/parser/store";
import KanjiStatusRow from "@/features/coverage/KanjiStatusRow";
import { lookupVocabulary } from "@/features/parser/vocabLookup";
import PitchAccent, { type PitchAccentData } from "@/components/PitchAccent";
import { InformationCircleIcon } from "@heroicons/react/24/outline";
import WordHistoryLine from "@/components/knowledge/WordHistoryLine";
import { useDossier } from "@/components/knowledge/DossierProvider";

// Module-level cache of keyword → furigana ruby HTML, shared across card instances.
const keywordFuriganaCache = new Map<string, string>();

// Cleared whenever the selected word changes, so a slow lookup can never leave
// the previous word's meanings on screen.
const emptyVocabularyData = {
  original: "",
  hiragana: "",
  englishTranslations: [] as string[],
  matchedExpression: "",
  requestedExpression: "",
  exactMatch: false,
  notFound: false,
  error: false,
  errorType: "",
  errorMessage: "",
  pitch: null as PitchAccentData | null,
};

interface WordDetails {
  original: string;
  dictionary: string;
  furigana: string;
  status: string;
}

interface WordDetailsSidebarProps {
  // Optional props; component can fall back to store/config when omitted
  clickedWordDetails?: WordDetails | null;
  userId?: string;
  url0?: string; // user vocab endpoint
  url1?: string; // simple vocab endpoint
  /**
   * Rendered inside the shared word-analysis panel (phone sheet, modal,
   * docked sidebar), which already shows the word as a flip card and owns
   * the status control. Compact mode drops that duplicated chrome - section
   * heading, hero word block, status footer - so the meaning is the first
   * thing on screen, and defers the dictionary metadata behind a disclosure.
   * Default (false) keeps the standalone card used by the desktop tabs.
   */
  compact?: boolean;
  /** Compact only: the host shows the meaning (and audio) above the tabs
      already - the immersion word card - so this tab does not repeat it. */
  hideMeaning?: boolean;
}

// Remembered across words and sessions: a learner who wants the raw MeCab /
// JMDICT rows generally always wants them.
const META_OPEN_KEY = "parser.wordDetails.metaOpen";

const WordDetailsSidebar: React.FC<WordDetailsSidebarProps> = ({
  clickedWordDetails,
  userId,
  url0,
  url1,
  compact = false,
  hideMeaning = false,
}) => {
  // Store fallbacks
  const storeDetails = useParserStore((s) => s.clickedWordDetails);
  const storeUserId = useParserStore((s) => s.userId);
  const updateWordStatus = useParserStore((s) => s.updateWordStatus);

  const effectiveDetails = clickedWordDetails ?? storeDetails;
  const effectiveUserId = userId ?? storeUserId;
  const { open: openDossier } = useDossier();
  // The history line's key: the dictionary form (MeCab spells an unknown one '*').
  const historyWord =
    (effectiveDetails?.dictionary && effectiveDetails.dictionary !== "*"
      ? effectiveDetails.dictionary
      : effectiveDetails?.original) || "";

  const word = effectiveDetails?.dictionary;
  // MeCab's reading for this token disambiguates homographs in JMDICT
  // (兄 -> あに rather than けい); empty for kana-only words.
  const reading =
    effectiveDetails?.furigana && effectiveDetails.furigana !== "*" ? effectiveDetails.furigana : "";

  const [vocabularyData, setVocabularyData] = useState(emptyVocabularyData);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [metaOpen, setMetaOpen] = useState<boolean>(false);
  // Ruby furigana HTML for the main keyword (the displayed dictionary form).
  const [keywordFurigana, setKeywordFurigana] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  // Build the audio URL using the encoded word
  const audioUrl = word
    ? `/d-api/v1/audio/v_${encodeURIComponent(word)}.mp3`
    : "";

  // No token management needed here; update uses store thunk with centralized auth

  const togglePlay = async (): Promise<void> => {
    if (audioRef.current) {
      try {
        if (isPlaying) {
          audioRef.current.pause();
        } else {
          await audioRef.current.play();
        }
        setIsPlaying(!isPlaying);
      } catch (error) {
        console.error(`Failed to play audio file: ${audioUrl}`, error);
      }
    }
  };

  const fetchVocabularyData = useCallback(async (signal?: AbortSignal) => {
    if (!word) {
      console.error("No word provided for fetchVocabularyData.");
      return;
    }
    // Shared with the popup, the mining panel and the flip card - one request
    // per word instead of five.
    const result = await lookupVocabulary(word, reading || undefined);
    if (signal?.aborted) return;

    if (result.ok) {
      const data = result.data;
      setVocabularyData({
        original: data.original,
        hiragana: data.hiragana,
        englishTranslations: data.englishTranslations || [],
        matchedExpression: data.matchedExpression,
        requestedExpression: data.requestedExpression,
        exactMatch: data.exactMatch,
        notFound: false,
        error: false,
        errorType: "",
        errorMessage: "",
        // Only for the entry we asked about - a fallback match is a different word.
        pitch: data.exactMatch ? data.pitch ?? null : null,
      });
      return;
    }

    if (result.notFound) {
      setVocabularyData({
        original: "-",
        hiragana: "-",
        englishTranslations: [],
        matchedExpression: "",
        requestedExpression: word || "",
        exactMatch: false,
        notFound: true,
        error: false,
        errorType: result.data?.type || "not_found",
        errorMessage: result.data?.message || "",
        pitch: null,
      });
      return;
    }

    // A timeout or server error is NOT "this word is not in the dictionary" -
    // saying so tells the learner something untrue about the word.
    console.error(`[Dictionary] lookup failed for "${word}" (status ${result.status})`);
    setVocabularyData({
      original: "Error",
      hiragana: "Error",
      englishTranslations: [],
      matchedExpression: "",
      requestedExpression: word || "",
      exactMatch: false,
      notFound: false,
      error: true,
      errorType: result.data?.type || "lookup_failed",
      errorMessage: result.data?.message || "Dictionary lookup failed",
      pitch: null,
    });
  }, [word, reading]);

  useEffect(() => {
    if (!word) {
      setVocabularyData(emptyVocabularyData);
      return;
    }
    // Drop the previous word's data immediately and abort its in-flight lookup,
    // so a late response can't overwrite the word that is now selected.
    setVocabularyData(emptyVocabularyData);
    const controller = new AbortController();
    fetchVocabularyData(controller.signal);
    return () => controller.abort();
  }, [word, fetchVocabularyData]);

  // Fetch ruby furigana for the main keyword so the card shows readings above the kanji.
  useEffect(() => {
    if (!word) {
      setKeywordFurigana(null);
      return;
    }
    const cached = keywordFuriganaCache.get(word);
    if (cached !== undefined) {
      setKeywordFurigana(cached);
      return;
    }
    setKeywordFurigana(null);
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch("/d-api/v1/convert/furigana", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: word }),
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = await res.json();
        const html: string = data.furigana || "";
        keywordFuriganaCache.set(word, html);
        if (!controller.signal.aborted) setKeywordFurigana(html);
      } catch {
        // Network/abort error - silently fall back to plain keyword text.
      }
    })();
    return () => controller.abort();
  }, [word]);

  // Read after mount so the server render stays deterministic.
  useEffect(() => {
    try {
      setMetaOpen(localStorage.getItem(META_OPEN_KEY) === "1");
    } catch {
      // Private mode / blocked storage: stay collapsed.
    }
  }, []);

  const toggleMeta = (open: boolean) => {
    setMetaOpen(open);
    try {
      localStorage.setItem(META_OPEN_KEY, open ? "1" : "0");
    } catch {
      // Preference is a convenience only.
    }
  };

  const handleUpdateStatus = async (status: 'known' | 'unknown' | 'seen') => {
    if (!effectiveDetails || !effectiveUserId) return;
    try {
      // Prefer centralized thunk to handle auth + endpoints and bump revision
      await updateWordStatus(status);
    } catch (error) {
      console.error("Error updating word status:", error);
    }
  };











// ---------------------------------------------------------------- //



  // Status badge color helper
  const statusColor = (status: string) => {
    switch (status) {
      case 'known': return 'bg-green-100 dark:bg-[#a3be8c]/20 text-green-700 dark:text-[#a3be8c]';
      case 'seen': return 'bg-blue-100 dark:bg-[#5e81ac]/20 text-blue-700 dark:text-[#88c0d0]';
      case 'unknown': return 'bg-amber-100 dark:bg-[#ebcb8b]/20 text-amber-700 dark:text-[#ebcb8b]';
      default: return 'bg-gray-100 dark:bg-[#434c5e] text-gray-500 dark:text-[#81a1c1]';
    }
  };

  // Audio control - lives in the hero (standalone) or on the meaning row
  // (compact), so a clip is always one tap away wherever the panel renders.
  // The compact placement is a phone target: 44px box pulled back in with a
  // negative margin so the row height does not grow.
  const renderAudioButton = (sizeClass: string) => (
    <button
      onClick={togglePlay}
      className={`flex-shrink-0 flex items-center justify-center rounded-md text-gray-400 dark:text-[#81a1c1] hover:text-blue-600 dark:hover:text-[#88c0d0] hover:bg-blue-50 dark:hover:bg-[#5e81ac]/20 transition-colors ${sizeClass}`}
      title={isPlaying ? "Pause audio" : "Play audio"}
      aria-label={isPlaying ? "Pause audio" : "Play audio"}
    >
      {isPlaying ? (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15.75 5.25v13.5m-7.5-13.5v13.5" />
        </svg>
      ) : (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.114 5.636a9 9 0 010 12.728M16.463 8.288a5.25 5.25 0 010 7.424M6.75 8.25l4.72-3.14A.75.75 0 0112.75 5.82v12.36a.75.75 0 01-1.28.53L6.75 15.75H5.25A2.25 2.25 0 013 13.5v-3A2.25 2.25 0 015.25 8.25h1.5z" />
        </svg>
      )}
    </button>
  );

  const audioElement = (
    <audio
      ref={audioRef}
      src={audioUrl}
      onEnded={() => setIsPlaying(false)}
      onError={() => console.error(`Failed to load audio file: ${audioUrl}`)}
    />
  );

  const hasGloss =
    vocabularyData.englishTranslations.length > 0 &&
    !vocabularyData.notFound &&
    !vocabularyData.error;

  const japanDictLink = effectiveDetails ? (
    <a
      href={`https://www.japandict.com/?s=${encodeURIComponent(effectiveDetails.dictionary)}`}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-xs text-gray-400 dark:text-[#81a1c1] hover:text-blue-600 dark:hover:text-[#88c0d0] transition-colors flex-shrink-0"
    >
      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
      </svg>
      JapanDict
    </a>
  ) : null;

  // MeCab + JMDICT rows - the same data table in both modes; compact defers
  // it behind a disclosure instead of spending ~110px on it up front.
  const metadataRows = effectiveDetails ? (
    <>
      {effectiveDetails.original !== effectiveDetails.dictionary && (
        <>
          <span className="text-gray-400 dark:text-[#81a1c1] text-right">Surface</span>
          <span className="text-gray-700 dark:text-[#d8dee9]">{effectiveDetails.original}</span>
        </>
      )}
      <span className="text-gray-400 dark:text-[#81a1c1] text-right">Dictionary</span>
      <span className="text-gray-700 dark:text-[#d8dee9]">{effectiveDetails.dictionary}</span>
      {effectiveDetails.furigana && (
        <>
          <span className="text-gray-400 dark:text-[#81a1c1] text-right">Reading</span>
          <span className="text-gray-700 dark:text-[#d8dee9]">{effectiveDetails.furigana}</span>
        </>
      )}
      {vocabularyData && !vocabularyData.notFound && !vocabularyData.error && vocabularyData.original && vocabularyData.original !== '-' && (
        <>
          <span className="text-gray-400 dark:text-[#81a1c1] text-right">JMDICT</span>
          <span className="text-gray-700 dark:text-[#d8dee9]">
            {vocabularyData.original}
            {vocabularyData.hiragana && vocabularyData.hiragana !== vocabularyData.original && (
              <span className="ml-1.5 text-gray-400 dark:text-[#81a1c1]">({vocabularyData.hiragana})</span>
            )}
            {!vocabularyData.exactMatch && vocabularyData.matchedExpression && (
              <span className="ml-1.5 text-[10px] text-amber-600 dark:text-[#ebcb8b]">
                ~ {vocabularyData.matchedExpression}
              </span>
            )}
          </span>
        </>
      )}
    </>
  ) : null;

  const notices = (
    <>
      {vocabularyData.notFound && (
        <div className="px-2.5 py-1.5 rounded-md bg-amber-50 dark:bg-[#ebcb8b]/10 border border-amber-200/60 dark:border-[#ebcb8b]/20">
          <p className="text-[11px] text-amber-700 dark:text-[#ebcb8b]">
            Not in JMDICT: may be an auxiliary verb, particle, or conjugated form.
          </p>
        </div>
      )}
      {vocabularyData.error && (
        <div className="px-2.5 py-1.5 rounded-md bg-red-50 dark:bg-[#bf616a]/10 border border-red-200/60 dark:border-[#bf616a]/20">
          <p className="text-[11px] text-red-700 dark:text-[#bf616a]">
            Error loading dictionary data
          </p>
        </div>
      )}
    </>
  );

  // ---- compact: meaning first, everything else demoted or deferred ---- //
  if (compact) {
    if (!effectiveDetails) {
      return (
        <p className="text-sm text-gray-400 dark:text-[#81a1c1] italic">
          Click a word to see details
        </p>
      );
    }
    return (
      <div className="space-y-3">
        {/* Meaning - the first thing on screen, since the panel's flip card
            above already carries the word, its reading and its status. */}
        {!hideMeaning && (
        <div className="flex items-start justify-between gap-2">
          {hasGloss ? (
            <p className="text-sm text-gray-700 dark:text-[#d8dee9] min-w-0">
              {vocabularyData.englishTranslations.join(", ")}
            </p>
          ) : (
            <p className="text-sm text-gray-400 dark:text-[#81a1c1] italic min-w-0">
              {vocabularyData.error ? "Dictionary unavailable" : vocabularyData.notFound ? "No dictionary entry" : "Loading…"}
            </p>
          )}
          {renderAudioButton("min-h-[44px] min-w-[44px] -my-2 -mr-2.5")}
          {audioElement}
        </div>
        )}

        {/* Conjugation link stays visible: it teaches, unlike the raw rows. */}
        {effectiveDetails.original !== effectiveDetails.dictionary && (
          <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-[#81a1c1]">
            <span className="text-gray-700 dark:text-[#d8dee9]">{effectiveDetails.original}</span>
            <span aria-hidden="true">&rarr;</span>
            <span className="text-gray-700 dark:text-[#d8dee9]">{effectiveDetails.dictionary}</span>
          </div>
        )}

        {/* Per-kanji knowledge chips + dictionary link share one row */}
        <div className="flex items-center justify-between gap-2">
          <KanjiStatusRow word={effectiveDetails.dictionary} className="min-w-0" />
          {japanDictLink}
        </div>

        {notices}

        {/* Deferred: MeCab / JMDICT rows, one tap away, choice remembered */}
        <details
          open={metaOpen}
          onToggle={(e) => toggleMeta((e.currentTarget as HTMLDetailsElement).open)}
          className="border-t border-gray-100 dark:border-[#4c566a] pt-2"
        >
          <summary className="cursor-pointer list-none text-xs text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors select-none flex items-center min-h-[44px] md:min-h-0">
            <span className="inline-flex items-center gap-1">
              <svg
                className={`w-3 h-3 transform transition-transform ${metaOpen ? "rotate-90" : ""}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.25 4.5l7.5 7.5-7.5 7.5" />
              </svg>
              Dictionary data
            </span>
          </summary>
          <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs mt-2">
            {metadataRows}
          </div>
        </details>
      </div>
    );
  }

  // ---- standalone card (desktop parser tabs) ---- //
  return (
    <div className="px-4 mt-2 mb-4">
      <h2 className="text-sm font-semibold mb-3 text-gray-500 dark:text-nord4 uppercase tracking-wider">
        Word Details
      </h2>
      {effectiveDetails ? (
        <div className="bg-white dark:bg-[#3b4252] rounded-lg border border-gray-200 dark:border-[#4c566a] overflow-hidden">

          {/* Hero section: word + reading + audio + english */}
          <div className="px-4 py-3 bg-gray-50 dark:bg-[#2e3440] border-b border-gray-100 dark:border-[#4c566a]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="text-2xl font-bold text-gray-900 dark:text-[#eceff4] truncate leading-tight">
                  {keywordFurigana ? parse(sanitizeFurigana(keywordFurigana)) : effectiveDetails.dictionary}
                </span>
                {/* Plain reading shown only until ruby furigana loads (ruby makes it redundant) */}
                {!keywordFurigana && effectiveDetails.furigana && (
                  <span className="text-sm text-gray-500 dark:text-[#81a1c1] flex-shrink-0">
                    {effectiveDetails.furigana}
                  </span>
                )}
                <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium flex-shrink-0 ${statusColor(effectiveDetails.status)}`}>
                  {effectiveDetails.status || 'new'}
                </span>
              </div>
              {renderAudioButton("p-1.5")}
              {audioElement}
            </div>
            {vocabularyData.pitch && (
              <PitchAccent pitch={vocabularyData.pitch} className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]" />
            )}
            {/* English meaning - prominent */}
            {hasGloss && (
              <p className="mt-1.5 text-sm text-gray-700 dark:text-[#d8dee9]">
                {vocabularyData.englishTranslations.join(", ")}
              </p>
            )}
          </div>

          {/* Compact info grid */}
          <div className="px-4 py-3 space-y-3 text-sm">

            {/* MeCab + JMDICT combined as a simple data table */}
            <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
              {metadataRows}
            </div>

            {/* Per-kanji knowledge chips (flashcards + drawing) */}
            <KanjiStatusRow word={effectiveDetails.dictionary} />

            {/* Dictionary link */}
            <div className="flex items-center gap-2">
              {japanDictLink}
            </div>

            {/* Notices */}
            {notices}
          </div>

          {/* Status action buttons */}
          <div className="flex items-center gap-1.5 px-4 py-2.5 bg-gray-50 dark:bg-[#2e3440] border-t border-gray-100 dark:border-[#4c566a]">
            <button
              onClick={() => handleUpdateStatus("known")}
              className={`flex-1 px-2 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                effectiveDetails.status === 'known'
                  ? 'bg-green-100 dark:bg-[#a3be8c]/20 border-green-300 dark:border-[#a3be8c]/40 text-green-700 dark:text-[#a3be8c]'
                  : 'border-gray-200 dark:border-[#4c566a] text-gray-500 dark:text-[#81a1c1] hover:border-green-300 dark:hover:border-[#a3be8c]/40 hover:text-green-700 dark:hover:text-[#a3be8c] hover:bg-green-50 dark:hover:bg-[#a3be8c]/10'
              }`}
            >
              Known
            </button>
            <button
              onClick={() => handleUpdateStatus("seen")}
              className={`flex-1 px-2 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                effectiveDetails.status === 'seen'
                  ? 'bg-blue-100 dark:bg-[#5e81ac]/20 border-blue-300 dark:border-[#5e81ac]/40 text-blue-700 dark:text-[#88c0d0]'
                  : 'border-gray-200 dark:border-[#4c566a] text-gray-500 dark:text-[#81a1c1] hover:border-blue-300 dark:hover:border-[#5e81ac]/40 hover:text-blue-700 dark:hover:text-[#88c0d0] hover:bg-blue-50 dark:hover:bg-[#5e81ac]/10'
              }`}
            >
              Seen
            </button>
            <button
              onClick={() => handleUpdateStatus("unknown")}
              className={`flex-1 px-2 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                effectiveDetails.status === 'unknown'
                  ? 'bg-amber-100 dark:bg-[#ebcb8b]/20 border-amber-300 dark:border-[#ebcb8b]/40 text-amber-700 dark:text-[#ebcb8b]'
                  : 'border-gray-200 dark:border-[#4c566a] text-gray-500 dark:text-[#81a1c1] hover:border-amber-300 dark:hover:border-[#ebcb8b]/40 hover:text-amber-700 dark:hover:text-[#ebcb8b] hover:bg-amber-50 dark:hover:bg-[#ebcb8b]/10'
              }`}
            >
              Unknown
            </button>
          </div>

          {/* The word's history under its own status row (the standalone
              card; compact hosts render it under theirs). Height reserved. */}
          {effectiveUserId && historyWord && (
            <div className="flex items-center gap-1 min-h-[1.75rem] pl-4 pr-2 bg-gray-50 dark:bg-[#2e3440]">
              <WordHistoryLine
                key={historyWord}
                word={historyWord}
                lang="ja"
                className="flex-1 min-w-0"
              />
              <button
                type="button"
                onClick={() => openDossier(historyWord, "ja")}
                aria-label="Why does Hanabira think this?"
                title="Why does Hanabira think this?"
                className="shrink-0 p-1 rounded text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
              >
                <InformationCircleIcon className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-[#3b4252] rounded-lg border border-gray-200 dark:border-[#4c566a] px-4 py-6 text-center">
          <p className="text-sm text-gray-400 dark:text-[#81a1c1]">Click a word to see details</p>
        </div>
      )}
    </div>
  );
};


export default React.memo(WordDetailsSidebar);