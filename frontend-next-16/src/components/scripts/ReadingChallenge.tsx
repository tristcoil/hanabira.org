"use client";

import React, { useState } from "react";
import { BookOpenIcon, SpeakerWaveIcon } from "@heroicons/react/24/outline";
import { playAudio } from "./audio";

export interface ChallengeLevel {
  title: string;
  items: { text: string; romaji: string; meaning: string; audioKey?: string }[];
}

interface ReadingChallengeProps {
  levels: ChallengeLevel[];
  audioUrlFor: (audioKey: string) => string;
  intro: string;
}

/** Graded tap-to-reveal reading test - the "I just read it!" victory moment. */
const ReadingChallenge: React.FC<ReadingChallengeProps> = ({ levels, audioUrlFor, intro }) => {
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  return (
    <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
      <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a]">
        <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
          <BookOpenIcon className="w-5 h-5 mr-2" />
          Can you read this?
        </h3>
      </div>
      <div className="px-4 py-5 sm:p-6">
        <p className="text-sm text-gray-600 dark:text-[#d8dee9] mb-4">{intro}</p>
        {levels.map((level) => (
          <div key={level.title} className="mb-5 last:mb-0">
            <h4 className="text-sm font-semibold text-gray-700 dark:text-[#d8dee9] mb-2">
              {level.title}
            </h4>
            <div className="flex flex-wrap gap-2">
              {level.items.map((item) => {
                const isRevealed = revealed[item.text];
                return (
                  <button
                    key={item.text}
                    onClick={() => {
                      setRevealed((prev) => ({ ...prev, [item.text]: !prev[item.text] }));
                      if (!isRevealed && item.audioKey) playAudio(audioUrlFor(item.audioKey));
                    }}
                    className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                      isRevealed
                        ? "bg-green-50 dark:bg-[#a3be8c]/30 border-green-300 dark:border-[#a3be8c]/50"
                        : "bg-gray-50 dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] hover:border-indigo-400 dark:hover:border-[#5e81ac]"
                    }`}
                  >
                    <span className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center gap-1.5">
                      {item.text}
                      {item.audioKey && isRevealed && (
                        <SpeakerWaveIcon className="w-4 h-4 text-gray-400 dark:text-[#81a1c1]" />
                      )}
                    </span>
                    <span
                      className={`block text-xs mt-0.5 ${
                        isRevealed
                          ? "text-gray-600 dark:text-[#d8dee9]"
                          : "text-gray-400 dark:text-[#81a1c1] italic"
                      }`}
                    >
                      {isRevealed ? `${item.romaji} - ${item.meaning}` : "tap to check"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default ReadingChallenge;
