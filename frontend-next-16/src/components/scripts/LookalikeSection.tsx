"use client";

import React from "react";
import { EyeIcon } from "@heroicons/react/24/outline";
import { playAudio } from "./audio";

export interface LookalikeGroupData {
  chars: string[];
  tip: string;
}

interface LookalikeSectionProps {
  groups: LookalikeGroupData[];
  audioUrlFor?: (char: string) => string | undefined;
  romajiFor: (char: string) => string;
  onDrill?: (chars: string[]) => void;
}

/** Side-by-side confusable characters with the distinguishing feature spelled out. */
const LookalikeSection: React.FC<LookalikeSectionProps> = ({
  groups,
  audioUrlFor,
  romajiFor,
  onDrill,
}) => (
  <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
    <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a]">
      <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
        <EyeIcon className="w-5 h-5 mr-2" />
        Lookalikes - don&apos;t mix these up
      </h3>
    </div>
    <div className="px-4 py-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-3">
      {groups.map((group) => (
        <div
          key={group.chars.join("")}
          className="border border-gray-200 dark:border-[#4c566a] rounded-lg p-3 flex flex-col"
        >
          <div className="flex items-center justify-center gap-3 mb-2">
            {group.chars.map((ch) => (
              <button
                key={ch}
                onClick={() => {
                  const url = audioUrlFor?.(ch);
                  if (url) playAudio(url);
                }}
                className="flex flex-col items-center px-3 py-1.5 rounded-md bg-gray-50 dark:bg-[#2e3440] hover:bg-indigo-50 dark:hover:bg-[#5e81ac]/30 transition-colors"
              >
                <span className="text-3xl font-bold text-gray-900 dark:text-[#eceff4]">{ch}</span>
                <span className="text-xs text-indigo-600 dark:text-[#88c0d0]">{romajiFor(ch)}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-gray-600 dark:text-[#d8dee9] flex-1">{group.tip}</p>
          {onDrill && (
            <button
              onClick={() => onDrill(group.chars)}
              className="mt-2 self-end text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] font-medium"
            >
              Drill these →
            </button>
          )}
        </div>
      ))}
    </div>
  </div>
);

export default LookalikeSection;
