"use client";

import { useState } from "react";

export type QuizItem = {
  question: string;
  choices: string[];
  answerIndex: number;
  explanation?: string;
};

/** Called once per question, with whether the first (only) pick was right. */
export type OnAnswered = (firstTryCorrect: boolean) => void;

function QuizQuestion({ index, item, onAnswered }: { index: number; item: QuizItem; onAnswered?: OnAnswered }) {
  const [selected, setSelected] = useState<number | null>(null);
  const answered = selected !== null;
  const isRight = selected === item.answerIndex;

  return (
    <div>
      <p className="font-semibold text-gray-800 dark:text-nord6">
        {index + 1}. {item.question}
      </p>
      <ul className="mt-2 space-y-2">
        {item.choices.map((choice, ci) => {
          const isCorrect = ci === item.answerIndex;
          const isSelected = ci === selected;
          let stateClasses =
            "border-gray-200 dark:border-nord3 bg-blue-50 dark:bg-nord2 hover:bg-blue-100 dark:hover:bg-nord3";
          if (answered && isCorrect) {
            stateClasses = "border-green-400 bg-green-50 dark:bg-[#a3be8c]/20 dark:border-[#a3be8c]";
          } else if (answered && isSelected && !isCorrect) {
            stateClasses = "border-red-400 bg-red-50 dark:bg-[#bf616a]/20 dark:border-[#bf616a]";
          } else if (answered) {
            stateClasses = "border-gray-200 dark:border-nord3 bg-gray-50 dark:bg-nord2 opacity-70";
          }
          return (
            <li key={ci}>
              <button
                type="button"
                disabled={answered}
                onClick={() => {
                  if (answered) return;
                  setSelected(ci);
                  onAnswered?.(ci === item.answerIndex);
                }}
                className={`w-full text-left px-3 py-2 rounded-md border transition-colors ${stateClasses} ${
                  answered ? "cursor-default" : "cursor-pointer"
                } text-gray-800 dark:text-nord6`}
              >
                <span className="inline-flex w-full items-center justify-between gap-2">
                  <span>{choice}</span>
                  {answered && isCorrect && <span aria-hidden className="text-green-600 dark:text-[#a3be8c]">✓</span>}
                  {answered && isSelected && !isCorrect && (
                    <span aria-hidden className="text-red-600 dark:text-[#bf616a]">✗</span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {answered && (
        <p
          className={`mt-2 text-sm ${
            isRight ? "text-green-700 dark:text-[#a3be8c]" : "text-red-700 dark:text-[#bf616a]"
          }`}
        >
          <span className="font-semibold">{isRight ? "Correct! " : "Not quite. "}</span>
          {item.explanation}
        </p>
      )}
    </div>
  );
}

export default function GrammarQuiz({ items, onAnswered }: { items: QuizItem[]; onAnswered?: OnAnswered }) {
  if (!items || items.length === 0) return null;
  return (
    <section className="bg-white dark:bg-nord1 shadow-md rounded-lg p-2 md:p-3 mt-6 transition-colors">
      <h2 className="text-xl md:text-2xl font-semibold text-blue-600 dark:text-nord8 mb-3">
        Practice Quiz
      </h2>
      <div className="space-y-6">
        {items.map((item, i) => (
          <QuizQuestion key={i} index={i} item={item} onAnswered={onAnswered} />
        ))}
      </div>
    </section>
  );
}
