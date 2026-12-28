"use client";

import { useState } from "react";
import { SpeakerWaveIcon } from "@heroicons/react/24/outline";
import { playAudio } from "@/components/scripts/audio";

/** Icon-only audio button for a corpus word clip (AI-generated audio). */
export default function PlayButton({ src, label }: { src: string; label: string }) {
  const [playing, setPlaying] = useState(false);
  return (
    <button
      type="button"
      onClick={() => playAudio(src, undefined, setPlaying)}
      aria-label={`Play ${label}`}
      className={`p-1 rounded-md transition-colors ${
        playing
          ? "text-indigo-600 dark:text-[#88c0d0]"
          : "text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
      }`}
    >
      <SpeakerWaveIcon className="w-4 h-4" />
    </button>
  );
}
