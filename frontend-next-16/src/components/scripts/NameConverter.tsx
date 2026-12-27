"use client";

import React, { useMemo, useState } from "react";
import { SparklesIcon } from "@heroicons/react/24/outline";
import { romajiToKana } from "@/data/kana";

interface NameConverterProps {
  mode: "kana";
}

const EXAMPLES: Record<NameConverterProps["mode"], string[]> = {
  kana: ["anna", "kyoto", "maria", "ramen"],
};

/**
 * "Write it in Katakana" - the classic beginner hook. Spelling-based
 * transliteration of romaji input.
 */
const NameConverter: React.FC<NameConverterProps> = ({ mode }) => {
  const [input, setInput] = useState("");

  const result = useMemo(() => {
    if (!input.trim()) return null;
    const { hiragana, katakana, leftover } = romajiToKana(input);
    return { primary: katakana, secondary: hiragana, leftover };
  }, [input]);

  const title = "Write your name in Katakana";
  const hint =
    "Type romaji - long vowels become ー, doubled consonants become ッ. Names are usually written in katakana.";

  return (
    <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
      <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a]">
        <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
          <SparklesIcon className="w-5 h-5 mr-2" />
          {title}
        </h3>
      </div>
      <div className="px-4 py-5 sm:p-6">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="e.g. anna"
          autoComplete="off"
          autoCapitalize="none"
          className="block w-full rounded-md py-2 px-3 border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-indigo-500 dark:focus:border-[#88c0d0]"
        />
        <div className="flex flex-wrap gap-1.5 mt-2">
          {EXAMPLES[mode].map((ex) => (
            <button
              key={ex}
              onClick={() => setInput(ex)}
              className="px-2 py-0.5 rounded-full text-xs bg-gray-50 dark:bg-[#2e3440] border border-gray-200 dark:border-[#4c566a] text-gray-500 dark:text-[#81a1c1] hover:border-indigo-400 dark:hover:border-[#5e81ac] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
            >
              {ex}
            </button>
          ))}
        </div>

        {result && result.primary && (
          <div className="mt-4 flex flex-col items-center bg-gray-50 dark:bg-[#2e3440] rounded-lg p-5">
            <div className="flex items-center gap-3">
              <span className="text-4xl sm:text-5xl font-bold text-gray-900 dark:text-[#eceff4]">
                {result.primary}
              </span>
            </div>
            {result.secondary && (
              <div className="mt-2 text-xl text-gray-600 dark:text-[#d8dee9]">
                {result.secondary}
                <span className="ml-2 text-xs text-gray-400 dark:text-[#81a1c1]">(hiragana)</span>
              </div>
            )}
            {result.leftover && (
              <p className="mt-2 text-xs text-orange-500 dark:text-[#d08770]">
                Couldn&apos;t convert: “{result.leftover}” - try spelling it phonetically.
              </p>
            )}
          </div>
        )}
        <p className="mt-3 text-xs text-gray-500 dark:text-[#81a1c1]">{hint}</p>
      </div>
    </div>
  );
};

export default NameConverter;
