"use client";

import { useRef, useState } from "react";
import type { OnAnswered } from "@/components/GrammarQuiz";

export type ClozeItem = {
  sentence: string; // contains the blank marker ＿＿＿
  answers: string[];
  translation?: string;
};

const BLANK = "＿＿＿";

function normalize(s: string): string {
  return s.trim().replace(/\s+/g, "").replace(/[。、！？]/g, "");
}

function ClozeQuestion({ item, index, onAnswered }: { item: ClozeItem; index: number; onAnswered?: OnAnswered }) {
  const [value, setValue] = useState("");
  const [checked, setChecked] = useState(false);
  // Only the first check counts as an answer; "Try again" is practice.
  const reported = useRef(false);
  const parts = item.sentence.split(BLANK);
  const correct = checked && item.answers.some((a) => normalize(a) === normalize(value));

  return (
    <div>
      <p className="text-base text-gray-800 dark:text-nord6 leading-relaxed">
        {parts[0]}
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={checked}
          aria-label={`Fill in the blank for sentence ${index + 1}`}
          className={`inline-block mx-1 px-2 py-0.5 border-b-2 bg-transparent text-center min-w-[6rem] focus:outline-none ${
            checked
              ? correct
                ? "border-green-500 text-green-700 dark:text-[#a3be8c]"
                : "border-red-500 text-red-700 dark:text-[#bf616a]"
              : "border-blue-400 text-gray-900 dark:text-nord6"
          }`}
        />
        {parts[1] ?? ""}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-3 text-sm">
        {!checked ? (
          <button
            type="button"
            onClick={() => {
              setChecked(true);
              if (!reported.current) {
                reported.current = true;
                onAnswered?.(item.answers.some((a) => normalize(a) === normalize(value)));
              }
            }}
            disabled={!value.trim()}
            className="px-3 py-1 rounded-md border border-gray-300 dark:border-nord3 bg-white dark:bg-nord2 text-gray-700 dark:text-nord6 hover:bg-gray-50 dark:hover:bg-nord3 transition-colors disabled:opacity-60"
          >
            Check
          </button>
        ) : (
          <>
            <span
              className={
                correct
                  ? "font-semibold text-green-700 dark:text-[#a3be8c]"
                  : "font-semibold text-red-700 dark:text-[#bf616a]"
              }
            >
              {correct ? "Correct!" : `Answer: ${item.answers[0]}`}
            </span>
            <button
              type="button"
              onClick={() => {
                setChecked(false);
                setValue("");
              }}
              className="text-blue-600 dark:text-nord8 hover:underline"
            >
              Try again
            </button>
          </>
        )}
      </div>
      {item.translation && (
        <p className="text-xs text-gray-500 dark:text-nord4/70 mt-1">{item.translation}</p>
      )}
    </div>
  );
}

export default function GrammarCloze({ items, onAnswered }: { items: ClozeItem[]; onAnswered?: OnAnswered }) {
  if (!items || items.length === 0) return null;
  return (
    <section className="bg-white dark:bg-nord1 shadow-md rounded-lg p-2 md:p-3 mt-6 transition-colors">
      <h2 className="text-xl md:text-2xl font-semibold text-blue-600 dark:text-nord8 mb-1">
        Fill in the Blank
      </h2>
      <p className="text-xs text-gray-400 dark:text-nord4/70 mb-3">
        Type the missing grammar to complete each sentence.
      </p>
      <div className="space-y-5">
        {items.map((item, i) => (
          <ClozeQuestion key={i} item={item} index={i} onAnswered={onAnswered} />
        ))}
      </div>
    </section>
  );
}
