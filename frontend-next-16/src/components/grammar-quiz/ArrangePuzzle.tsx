"use client";

// Sentence-ordering ("arrange") mode: every sentence segment - text pieces and
// the blanks' answers - becomes a chip; the learner taps them into order.
// Pairs well with listening: play the audio, then rebuild the sentence.

import React, { useMemo, useState } from "react";
import type { SentenceExercise } from "@/data/grammar-quiz";
import {
  ArrangeSegment,
  buildArrangeSegments,
  isArrangementCorrect,
  shuffleArray,
} from "./logic";
import { FuriganaText } from "./furigana";
import { XIcon } from "./dnd";

interface ArrangePuzzleProps {
  exercise: SentenceExercise;
  // Called once when solved; firstTryCorrect is false if any full arrangement
  // before this one was wrong.
  onSolved: (firstTryCorrect: boolean) => void;
  solved: boolean;
}

export const ArrangePuzzle: React.FC<ArrangePuzzleProps> = ({ exercise, onSolved, solved }) => {
  const segments = useMemo(() => buildArrangeSegments(exercise), [exercise]);
  const [pool, setPool] = useState<ArrangeSegment[]>(() => shuffleArray(segments));
  const [placed, setPlaced] = useState<ArrangeSegment[]>([]);
  const [wrong, setWrong] = useState(false);
  const [hadWrongAttempt, setHadWrongAttempt] = useState(false);

  const place = (segment: ArrangeSegment) => {
    if (solved) return;
    const nextPlaced = [...placed, segment];
    setPool((prev) => prev.filter((s) => s.id !== segment.id));
    setPlaced(nextPlaced);
    setWrong(false);
    if (nextPlaced.length === segments.length) {
      if (isArrangementCorrect(segments, nextPlaced.map((s) => s.id))) {
        onSolved(!hadWrongAttempt);
      } else {
        setHadWrongAttempt(true);
        setWrong(true);
      }
    }
  };

  const remove = (segment: ArrangeSegment) => {
    if (solved) return;
    setPlaced((prev) => prev.filter((s) => s.id !== segment.id));
    setPool((prev) => [...prev, segment]);
    setWrong(false);
  };

  if (solved) {
    return (
      <div className="mb-6 p-4 rounded-xl bg-emerald-50 dark:bg-[#a3be8c]/10 border border-emerald-200 dark:border-[#a3be8c]/40">
        <div className="flex flex-wrap items-center gap-1 text-lg text-gray-800 dark:text-[#eceff4] leading-relaxed">
          <FuriganaText text={exercise.hints.full} />
        </div>
      </div>
    );
  }

  return (
    <div className="mb-6 space-y-3">
      {/* Answer row */}
      <div
        className={`p-4 rounded-xl border-2 min-h-[64px] transition-colors
          ${wrong
            ? "bg-red-50 dark:bg-[#bf616a]/10 border-red-300 dark:border-[#bf616a]"
            : "bg-gray-50 dark:bg-[#2e3440] border-dashed border-gray-300 dark:border-[#4c566a]"
          }`}
      >
        {placed.length === 0 ? (
          <span className="text-sm italic text-gray-400 dark:text-[#616e88]">
            Tap the pieces below in the right order to rebuild the sentence
          </span>
        ) : (
          <div className="flex flex-wrap items-center gap-1">
            {placed.map((segment, i) => (
              <button
                key={`${segment.id}-${i}`}
                type="button"
                onClick={() => remove(segment)}
                aria-label={`Remove ${segment.text}`}
                className="inline-flex items-center gap-1 px-3 py-1.5 m-0.5 rounded-lg border-2 text-lg font-medium
                  bg-indigo-50 dark:bg-[#5e81ac]/30 border-indigo-200 dark:border-[#5e81ac]
                  text-gray-800 dark:text-[#eceff4]
                  hover:border-red-300 dark:hover:border-[#bf616a] transition-colors
                  focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
              >
                {segment.text}
                <span className="text-gray-400 dark:text-[#81a1c1]"><XIcon /></span>
              </button>
            ))}
          </div>
        )}
        {wrong && (
          <p className="mt-2 text-sm text-red-600 dark:text-[#bf616a]">
            Not quite - tap chips to remove them and try another order.
          </p>
        )}
      </div>

      {/* Piece pool */}
      <div className="flex flex-wrap gap-1 p-3 rounded-lg bg-gray-100 dark:bg-[#2e3440] border border-gray-200 dark:border-[#4c566a] min-h-[60px]">
        {pool.length > 0 ? (
          pool.map((segment) => (
            <button
              key={segment.id}
              type="button"
              onClick={() => place(segment)}
              aria-label={`Place ${segment.text}`}
              className="inline-flex items-center px-3 py-2 m-1 rounded-lg border-2 text-lg font-medium
                bg-white dark:bg-[#3b4252] border-gray-200 dark:border-[#4c566a]
                text-gray-800 dark:text-[#eceff4]
                shadow-sm hover:shadow-md hover:border-indigo-300 dark:hover:border-[#5e81ac]
                hover:bg-indigo-50 dark:hover:bg-[#434c5e]
                focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]
                transition-all duration-200 select-none"
            >
              {segment.text}
            </button>
          ))
        ) : (
          <span className="text-gray-400 dark:text-[#616e88] text-sm italic">
            All pieces placed.
          </span>
        )}
      </div>
    </div>
  );
};
