"use client";

// End-of-story comprehension check (Practice & Games audit: the one
// structural piece missing vs best-in-class graded readers). Three authored
// questions per story, answered one at a time with instant feedback; a pass
// (all correct, retries allowed per question) marks the story finished.

import React, { useMemo, useState } from "react";
import {
  AcademicCapIcon,
  ArrowPathIcon,
  CheckCircleIcon,
} from "@heroicons/react/24/outline";
import { CheckIcon, XMarkIcon } from "@heroicons/react/24/solid";
import {
  ComprehensionQuestion,
  readingComprehension,
} from "@/data/readingComprehension";

// Deterministic option order per (story, question): identical on server and
// client (no hydration mismatch), never the authored answer-first order.
function seededOrder(seed: string, n: number): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const rand = () => {
    h = Math.imul(h ^ (h >>> 15), h | 1);
    h ^= h + Math.imul(h ^ (h >>> 7), h | 61);
    return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
  };
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

const BEST_KEY = "readingComprehensionBest";

function loadBest(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(BEST_KEY) || "{}");
  } catch {
    return {};
  }
}

interface ComprehensionCheckProps {
  storyKey: string;
  /** Called once when every question has been answered correctly first-try. */
  onPassed?: () => void;
}

const ComprehensionCheck: React.FC<ComprehensionCheckProps> = ({
  storyKey,
  onPassed,
}) => {
  const questions: ComprehensionQuestion[] | undefined =
    readingComprehension[storyKey];

  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [firstTry, setFirstTry] = useState<boolean[]>([]);
  const [wrongPicks, setWrongPicks] = useState<Set<number>>(new Set());
  const [done, setDone] = useState(false);
  // Best score is read lazily on first render client-side; SSR shows nothing
  // for it (the chip only appears after a round anyway).
  const [best, setBest] = useState<number | null>(null);

  const orders = useMemo(
    () =>
      (questions ?? []).map((_, i) => seededOrder(`${storyKey}#${i}`, 3)),
    [questions, storyKey]
  );

  if (!questions || questions.length === 0) return null;

  const question = questions[idx];
  const order = orders[idx];
  const correctSlot = order.indexOf(0);

  const answer = (slot: number) => {
    if (picked !== null) return;
    if (slot === correctSlot) {
      setPicked(slot);
      setFirstTry((prev) => [...prev, wrongPicks.size === 0]);
    } else {
      // Wrong: mark it and let the learner try again on the same question.
      setWrongPicks((prev) => new Set(prev).add(slot));
    }
  };

  const next = () => {
    if (idx + 1 >= questions.length) {
      const score = firstTry.filter(Boolean).length;
      setDone(true);
      try {
        const map = loadBest();
        if (score > (map[storyKey] ?? -1)) {
          map[storyKey] = score;
          localStorage.setItem(BEST_KEY, JSON.stringify(map));
        }
        setBest(Math.max(score, map[storyKey] ?? 0));
      } catch {
        setBest(score);
      }
      if (score === questions.length) onPassed?.();
      return;
    }
    setIdx(idx + 1);
    setPicked(null);
    setWrongPicks(new Set());
  };

  const retry = () => {
    setIdx(0);
    setPicked(null);
    setFirstTry([]);
    setWrongPicks(new Set());
    setDone(false);
  };

  const score = firstTry.filter(Boolean).length;

  return (
    <div className="mt-6 bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
      <div className="px-4 py-4 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center">
        <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
          <AcademicCapIcon className="w-5 h-5 mr-2" />
          理解チェック
          <span className="ml-2 text-sm font-normal text-gray-400 dark:text-[#81a1c1]">
            Check your understanding
          </span>
        </h3>
        {!done && (
          <div className="flex items-center gap-1.5" aria-label={`Question ${idx + 1} of ${questions.length}`}>
            {questions.map((_, i) => (
              <span
                key={i}
                className={`w-2 h-2 rounded-full ${
                  i < idx
                    ? "bg-green-400 dark:bg-[#a3be8c]"
                    : i === idx
                      ? "bg-indigo-500 dark:bg-[#88c0d0]"
                      : "bg-gray-200 dark:bg-[#4c566a]"
                }`}
              />
            ))}
          </div>
        )}
      </div>

      {done ? (
        <div className="px-4 py-6 sm:px-6 text-center">
          {score === questions.length ? (
            <div className="flex flex-col items-center gap-2">
              <CheckCircleIcon className="w-10 h-10 text-green-500 dark:text-[#a3be8c]" />
              <p className="text-sm font-semibold text-green-700 dark:text-[#a3be8c]">
                {questions.length}/{questions.length} - perfect understanding!
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3">
              <p className="text-sm text-gray-700 dark:text-[#d8dee9]">
                <span className="font-semibold">{score}/{questions.length}</span> first
                try{best !== null && best > score ? ` · best ${best}/${questions.length}` : ""} -
                reread the tricky parts and try again.
              </p>
              <button
                onClick={retry}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
              >
                <ArrowPathIcon className="w-4 h-4" />
                Try again
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="px-4 py-5 sm:p-6">
          <p lang="ja" className="text-base font-medium text-gray-900 dark:text-[#eceff4] mb-4">
            {question.q}
          </p>
          <div className="space-y-2" role="group" aria-label="Answer options">
            {order.map((optIdx, slot) => {
              const isCorrectPick = picked !== null && slot === correctSlot;
              const isWrongPick = wrongPicks.has(slot);
              return (
                <button
                  key={slot}
                  type="button"
                  onClick={() => answer(slot)}
                  disabled={picked !== null || isWrongPick}
                  lang="ja"
                  className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg border text-left text-sm transition-colors ${
                    isCorrectPick
                      ? "bg-green-50 dark:bg-[#a3be8c]/30 border-green-400 dark:border-[#a3be8c] text-green-800 dark:text-[#eceff4]"
                      : isWrongPick
                        ? "bg-red-50 dark:bg-[#bf616a]/20 border-red-300 dark:border-[#bf616a] text-red-700 dark:text-[#bf616a] cursor-not-allowed"
                        : "bg-white dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] text-gray-800 dark:text-[#d8dee9] hover:border-indigo-300 dark:hover:border-[#5e81ac]"
                  }`}
                >
                  <span>{question.options[optIdx]}</span>
                  {isCorrectPick && (
                    <CheckIcon className="w-5 h-5 shrink-0 text-green-500 dark:text-[#a3be8c]" />
                  )}
                  {isWrongPick && (
                    <XMarkIcon className="w-5 h-5 shrink-0 text-red-400 dark:text-[#bf616a]" />
                  )}
                </button>
              );
            })}
          </div>
          {picked !== null && (
            <div className="mt-4 flex justify-end">
              <button
                onClick={next}
                className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-medium text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] shadow-sm transition-colors"
              >
                {idx + 1 >= questions.length ? "See result" : "Next question"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default ComprehensionCheck;
