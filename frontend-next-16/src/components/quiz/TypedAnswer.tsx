"use client";

import React, { useEffect, useRef } from "react";
import { ArrowRightIcon } from "@heroicons/react/24/solid";
import { KANA_TYPING_HINT, useKanaInput } from "@/utils/kana/kanaInput";

/**
 * Kana answer field for typed quiz questions. Romaji converts as you type,
 * an active IME is left alone, and Enter submits the settled kana.
 *
 * Keep one instance mounted across consecutive typed questions (change
 * `resetKey` per question): on iOS a remounted input cannot reopen the
 * keyboard without a tap. While `readOnly` (feedback), Enter calls `onNext`.
 */
const TypedAnswer: React.FC<{
  onSubmit: (value: string) => void;
  placeholder?: string;
  resetKey?: string;
  readOnly?: boolean;
  onNext?: () => void;
  verdict?: "correct" | "wrong" | null;
  /** A near-miss nudge shown under the field ("check the long vowel - try again"). */
  warning?: string | null;
  /** "Show answer" escape for learners who do not know it. */
  onGiveUp?: () => void;
}> = ({ onSubmit, placeholder = "Type in kana or romaji…", resetKey, readOnly, onNext, verdict, warning, onGiveUp }) => {
  const kana = useKanaInput("hiragana");
  const inputRef = useRef<HTMLInputElement>(null);
  const { clear } = kana;

  useEffect(() => {
    clear();
    inputRef.current?.focus({ preventScroll: true });
  }, [resetKey, clear]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) {
      onNext?.();
      return;
    }
    const value = kana.commit().trim();
    if (value) onSubmit(value);
  };

  const border =
    verdict === "correct"
      ? "border-emerald-400 dark:border-[#a3be8c] bg-emerald-50 dark:bg-[#a3be8c]/20"
      : verdict === "wrong"
        ? "border-gray-200 dark:border-[#4c566a] bg-gray-50 dark:bg-[#2e3440] text-gray-500 dark:text-[#81a1c1] line-through decoration-red-400 dark:decoration-[#bf616a]"
        : "border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-indigo-500 dark:focus:border-[#88c0d0]";

  return (
    <form onSubmit={submit} className="space-y-1.5">
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          lang="ja"
          value={kana.value}
          onChange={kana.onChange}
          onCompositionStart={kana.onCompositionStart}
          onCompositionEnd={kana.onCompositionEnd}
          readOnly={readOnly}
          placeholder={placeholder}
          aria-label="Your answer"
          aria-describedby={warning ? "typed-warning" : undefined}
          enterKeyHint={readOnly ? "next" : "done"}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          className={`block w-full rounded-xl border-2 py-3.5 pl-4 pr-14 text-center text-2xl font-medium text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] placeholder:text-base focus:outline-none transition-colors ${border}`}
        />
        {!readOnly && (
          <button
            type="submit"
            disabled={!kana.value.trim()}
            aria-label="Check answer"
            className="absolute inset-y-0 right-2 my-auto h-10 w-10 inline-flex items-center justify-center rounded-lg bg-indigo-600 dark:bg-[#5e81ac] text-white hover:bg-indigo-700 dark:hover:bg-[#81a1c1] disabled:bg-gray-100 disabled:text-gray-400 dark:disabled:bg-[#3b4252] dark:disabled:text-[#81a1c1] transition-colors"
          >
            <ArrowRightIcon className="w-5 h-5" />
          </button>
        )}
      </div>
      {warning ? (
        <p id="typed-warning" role="status" className="text-center text-sm text-amber-700 dark:text-[#ebcb8b]">
          {warning}
        </p>
      ) : (
        !readOnly && (
          <p className="flex items-center justify-center gap-3 text-xs text-gray-500 dark:text-[#81a1c1]">
            <span>{KANA_TYPING_HINT}</span>
            {onGiveUp && (
              <button
                type="button"
                onClick={onGiveUp}
                className="px-2 py-1 -my-1 rounded-md text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
              >
                Show answer
              </button>
            )}
          </p>
        )
      )}
    </form>
  );
};

export default TypedAnswer;
