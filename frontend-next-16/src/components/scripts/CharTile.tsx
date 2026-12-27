"use client";

import React, { useState } from "react";
import { CheckCircleIcon, PencilIcon } from "@heroicons/react/24/outline";
import { CheckCircleIcon as CheckCircleSolidIcon } from "@heroicons/react/24/solid";
import { playAudio, primeAudio } from "./audio";

export interface CharTileProps {
  char: string;
  romaji: string;
  sub?: string; // letter name / composition / meaning
  mnemonic?: string;
  audioUrl?: string;
  audioFallbackUrl?: string;
  revealed?: boolean; // global "show romaji" mode: back info always visible
  known?: boolean;
  onToggleKnown?: () => void;
  onStrokes?: () => void;
  dimmed?: boolean; // search-filter miss
  wide?: boolean; // words / multi-char items
}

/**
 * Tap-to-flip character card (works on touch, unlike hover-flip).
 * Tap = flip + play audio. Corner controls: mark-known check, stroke-order pencil.
 */
const CharTile: React.FC<CharTileProps> = ({
  char,
  romaji,
  sub,
  mnemonic,
  audioUrl,
  audioFallbackUrl,
  revealed = false,
  known = false,
  onToggleKnown,
  onStrokes,
  dimmed = false,
  wide = false,
}) => {
  const [flipped, setFlipped] = useState(false);
  const [playing, setPlaying] = useState(false);

  const showBack = revealed || flipped;

  const handleTap = () => {
    if (!revealed) setFlipped((f) => !f);
    if (audioUrl) playAudio(audioUrl, audioFallbackUrl, setPlaying);
  };

  return (
    <div
      className={`relative select-none ${wide ? "min-w-[8.5rem] px-3" : "w-[3.25rem] sm:w-20"} h-20 sm:h-24 ${dimmed ? "opacity-25" : ""}`}
    >
      <button
        type="button"
        onClick={handleTap}
        onPointerEnter={() => primeAudio(audioUrl)}
        onFocus={() => primeAudio(audioUrl)}
        title={mnemonic}
        aria-label={`${char} - ${romaji}`}
        className={`w-full h-full rounded-lg border flex flex-col items-center justify-center gap-0.5 transition-all
          ${playing ? "ring-2 ring-indigo-400 dark:ring-[#88c0d0]" : ""}
          ${
            known
              ? "bg-green-50 dark:bg-[#a3be8c]/30 border-green-200 dark:border-[#a3be8c]/50"
              : "bg-white dark:bg-[#434c5e] border-gray-200 dark:border-[#4c566a]"
          }
          hover:shadow-md hover:-translate-y-0.5`}
      >
        <span
          className={`font-bold text-gray-900 dark:text-[#eceff4] whitespace-nowrap leading-none ${
            wide
              ? char.length > 6
                ? "text-base sm:text-lg"
                : "text-lg sm:text-xl"
              : char.length > 1
                ? "text-xl sm:text-2xl"
                : "text-2xl sm:text-3xl"
          }`}
        >
          {char}
        </span>
        <span
          className={`text-xs leading-tight text-indigo-600 dark:text-[#88c0d0] font-medium transition-opacity ${
            showBack ? "opacity-100" : "opacity-0"
          }`}
        >
          {romaji}
        </span>
        {sub && showBack && (
          <span className="text-[9px] sm:text-[10px] leading-tight text-gray-500 dark:text-[#81a1c1] truncate max-w-full px-1">
            {sub}
          </span>
        )}
      </button>

      {onToggleKnown && (
        <span
          role="button"
          tabIndex={0}
          aria-label={known ? `Unmark ${char} as known` : `Mark ${char} as known`}
          onClick={(e) => {
            e.stopPropagation();
            onToggleKnown();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.stopPropagation();
              onToggleKnown();
            }
          }}
          className={`absolute -top-1.5 -right-1.5 rounded-full bg-white dark:bg-[#3b4252] cursor-pointer ${
            known
              ? "text-green-500 dark:text-[#a3be8c]"
              : "text-gray-300 dark:text-[#4c566a] hover:text-green-400 dark:hover:text-[#a3be8c]"
          }`}
        >
          {known ? <CheckCircleSolidIcon className="w-5 h-5" /> : <CheckCircleIcon className="w-5 h-5" />}
        </span>
      )}

      {onStrokes && (
        <span
          role="button"
          tabIndex={0}
          aria-label={`Stroke order for ${char}`}
          onClick={(e) => {
            e.stopPropagation();
            onStrokes();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.stopPropagation();
              onStrokes();
            }
          }}
          className="absolute -bottom-1.5 -right-1.5 rounded-full bg-white dark:bg-[#3b4252] p-0.5 text-gray-300 dark:text-[#4c566a] hover:text-indigo-500 dark:hover:text-[#88c0d0] cursor-pointer"
        >
          <PencilIcon className="w-4 h-4" />
        </span>
      )}
    </div>
  );
};

export default CharTile;
