"use client";

import React, { useEffect, useRef, useState } from "react";
import { SpeakerWaveIcon, XMarkIcon } from "@heroicons/react/24/solid";
import { useParserStore } from "@/features/parser/store";
import { lookupVocabulary } from "@/features/parser/vocabLookup";
import PitchAccent, { type PitchAccentData } from "@/components/PitchAccent";

interface PopupWord {
  original: string;
  dictionary: string;
  furigana: string;
  status: string;
}

interface JapaneseWordPopupProps {
  word: PopupWord;
  position: { x: number; y: number };
  onClose: () => void;
  onFullDetails: () => void;
}

/**
 * Quick-look word popup for Japanese - the visual and behavioral twin of the
 * Popup card: gradient header (word + reading + audio),
 * JMdict definitions, Known/Seen/Unknown marking, and a "Full details" hand-off
 * to the word panel (sidebar / modal / bottom sheet). The parser only shows it
 * while the panel is closed; taps with the panel open route there instead.
 */
const JapaneseWordPopup: React.FC<JapaneseWordPopupProps> = ({
  word,
  position,
  onClose,
  onFullDetails,
}) => {
  const wordStatuses = useParserStore((s) => s.wordStatuses);
  // Same status pipeline as the word panel: f-api sync + activity events +
  // known-words cache invalidation, and the login nudge for anonymous users.
  // (It acts on clickedWordDetails, which selectWord set when this popup
  // opened.) The bare local setWordStatus is only for the context menu.
  const updateWordStatus = useParserStore((s) => s.updateWordStatus);

  const [translations, setTranslations] = useState<string[] | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [pitch, setPitch] = useState<PitchAccentData | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const lookup = word.dictionary || word.original;
  const reading = word.furigana && word.furigana !== "*" && word.furigana !== word.original ? word.furigana : "";
  const currentStatus = wordStatuses[word.original] || "unknown";
  const isConjugated = !!word.dictionary && word.dictionary !== word.original;

  // JMdict lookup (d-api, no auth) - same endpoint the word sidebar uses.
  useEffect(() => {
    let cancelled = false;
    setTranslations(null);
    setNotFound(false);
    setPitch(null);
    (async () => {
      try {
        const result = await lookupVocabulary(lookup, reading || undefined);
        if (cancelled) return;
        const meanings = result.data?.englishTranslations;
        if (result.ok && Array.isArray(meanings) && meanings.length > 0) {
          setTranslations(meanings);
          // Only for the entry we asked about - a fallback match is a different word.
          if (result.data?.exactMatch && result.data?.pitch) setPitch(result.data.pitch);
        } else {
          setNotFound(true);
        }
      } catch {
        if (!cancelled) setNotFound(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [lookup, reading]);

  // Close on Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const playAudio = (e: React.MouseEvent) => {
    e.stopPropagation();
    // Pre-generated vocabulary audio from d-api (no browser TTS).
    if (!audioRef.current) audioRef.current = new Audio();
    audioRef.current.src = `/d-api/v1/audio/v_${encodeURIComponent(lookup)}.mp3`;
    audioRef.current.play().catch(() => {});
  };

  const statusBtn = (status: "known" | "seen" | "unknown", active: string, label: string) => (
    <button
      onClick={() => { updateWordStatus(status).catch(() => {}); }}
      className={`flex-1 py-1 text-[10px] font-semibold rounded-md transition-all ${
        currentStatus === status
          ? `${active} text-white shadow-sm`
          : "bg-gray-50 dark:bg-[#3b4252] text-gray-500 dark:text-[#d8dee9] border border-gray-200 dark:border-[#4c566a]"
      }`}
      title={`Mark as ${status}`}
    >
      {label}
    </button>
  );

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 z-40 bg-black/20 dark:bg-black/40" onClick={onClose} />

      {/* Popup Card */}
      <div
        className="fixed z-50 bg-white dark:bg-[#2e3440] rounded-2xl shadow-2xl border border-gray-100 dark:border-[#3b4252] overflow-hidden
          left-3 right-3 mx-auto max-w-sm
          sm:left-auto sm:right-auto sm:mx-0 sm:w-80
          bottom-4 sm:bottom-auto"
        style={{
          ...(typeof window !== "undefined" && window.innerWidth >= 640
            ? {
                left: Math.max(16, Math.min(position.x - 160, window.innerWidth - 340)),
                top: Math.min(position.y, window.innerHeight - 360),
              }
            : {}),
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-br from-[#5e81ac] to-[#81a1c1] dark:from-[#434c5e] dark:to-[#4c566a] px-4 pt-4 pb-3">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <span className="text-2xl font-bold text-white tracking-tight subtitle-cjk">
                {word.original}
              </span>
              <button
                onClick={playAudio}
                className="p-1.5 bg-white/15 hover:bg-white/25 rounded-full transition-colors"
                title="Play audio"
                aria-label="Play audio"
              >
                <SpeakerWaveIcon className="w-4 h-4 text-white" />
              </button>
            </div>
            <button
              onClick={onClose}
              className="p-1 -mr-1 -mt-0.5 text-white/60 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
              title="Close popup"
              aria-label="Close popup"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>
          {/* Pitch belongs to the dictionary form: it replaces the reading
              when the word appears as-is, and sits beside the dictionary form
              when it is conjugated. */}
          {pitch && !isConjugated ? (
            <PitchAccent pitch={pitch} lineClass="border-white/80" className="text-white/80 text-sm mt-1 subtitle-cjk" />
          ) : (
            reading && <p className="text-white/70 text-sm mt-1 subtitle-cjk">「{reading}」</p>
          )}
          {isConjugated && (
            <p className="text-white/60 text-xs mt-1">
              Dictionary form: <span className="text-white/80 font-medium subtitle-cjk">{word.dictionary}</span>
              {pitch && (
                <PitchAccent pitch={pitch} lineClass="border-white/80" className="ml-2 text-white/80 subtitle-cjk" />
              )}
            </p>
          )}
        </div>

        {/* Body */}
        <div className="px-4 pt-3 pb-3 max-h-48 overflow-y-auto">
          {translations ? (
            <ul className="space-y-0.5">
              {translations.slice(0, 5).map((t, i) => (
                <li key={i} className="text-sm text-gray-700 dark:text-[#d8dee9] flex leading-snug">
                  <span className="text-[#a3be8c] mr-1.5 flex-shrink-0">•</span>
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          ) : notFound ? (
            <div>
              <p className="text-xs text-gray-400 dark:text-[#81a1c1] italic mb-2.5">No dictionary entry found</p>
              <a
                href={`https://jisho.org/search/${encodeURIComponent(lookup)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="block text-center text-xs px-2.5 py-1.5 bg-gray-50 dark:bg-[#3b4252] text-[#5e81ac] dark:text-[#88c0d0] rounded-lg border border-gray-200 dark:border-[#4c566a] hover:bg-gray-100 dark:hover:bg-[#434c5e] transition-colors font-medium"
              >
                Look up on Jisho
              </a>
            </div>
          ) : (
            <p className="text-sm text-gray-500 dark:text-[#81a1c1] italic">Loading definitions...</p>
          )}
        </div>

        {/* Footer */}
        <div className="px-3 pb-3 pt-2 border-t border-gray-100 dark:border-[#3b4252]">
          <div className="mb-2">
            <p className="text-[10px] text-gray-400 dark:text-[#81a1c1] mb-1 font-medium">Mark word as:</p>
            <div className="flex gap-1">
              {statusBtn("known", "bg-[#a3be8c]", "Known")}
              {statusBtn("seen", "bg-[#5e81ac]", "Seen")}
              {statusBtn("unknown", "bg-[#d08770]", "Unknown")}
            </div>
          </div>
          {/* Hand-off to the full word panel (sidebar / modal / bottom sheet
              per the user's display preference) - the popup is the quick
              look, the panel is the deep dive. */}
          <button
            onClick={onFullDetails}
            className="w-full py-1 text-[11px] font-medium text-center text-[#5e81ac] dark:text-[#88c0d0] hover:text-[#81a1c1] dark:hover:text-[#5e81ac] transition-colors"
          >
            Full details →
          </button>
        </div>
      </div>
    </>
  );
};

export default JapaneseWordPopup;
