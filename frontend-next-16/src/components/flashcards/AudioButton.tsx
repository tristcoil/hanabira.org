"use client";

import { SpeakerWaveIcon } from "@heroicons/react/24/solid";
import { playAudio } from "./useReviewSession";

interface AudioButtonProps {
  src?: string;
  label?: string;
  size?: "sm" | "md";
}

/** Icon-only audio button (muted icon, accent on hover, always labelled). */
export default function AudioButton({ src, label = "Play audio", size = "md" }: AudioButtonProps) {
  if (!src) return null;
  const dim = size === "sm" ? "h-8 w-8" : "h-11 w-11";
  const icon = size === "sm" ? "h-4 w-4" : "h-5 w-5";
  return (
    <button
      type="button"
      onClick={() => playAudio(src)}
      className={`${dim} flex flex-shrink-0 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 active:scale-95 dark:text-[#81a1c1] dark:hover:bg-[#4c566a] dark:hover:text-[#88c0d0]`}
      aria-label={label}
    >
      <SpeakerWaveIcon className={icon} />
    </button>
  );
}
