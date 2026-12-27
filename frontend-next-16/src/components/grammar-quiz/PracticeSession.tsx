"use client";

// "Practice weak points" session: a pager over the exercises with the lowest
// first-try accuracy, ending in a small summary.

import React, { useState } from "react";
import { ArrowLeftIcon, BoltIcon } from "@heroicons/react/24/solid";
import { InputMode, ExerciseResult, WeakExercise } from "./logic";
import { Exercise } from "./Exercise";
import { useQuizLang } from "./langContext";

interface PracticeSessionProps {
  items: WeakExercise[];
  onExit: () => void;
  onComplete: (gpId: string, exId: string, result: ExerciseResult) => void;
  bookmarks: string[];
  onToggleBookmark: (exerciseId: string) => void;
  inputMode: InputMode;
  listening: boolean;
}

export const PracticeSession: React.FC<PracticeSessionProps> = ({
  items,
  onExit,
  onComplete,
  bookmarks,
  onToggleBookmark,
  inputMode,
  listening,
}) => {
  const [index, setIndex] = useState(0);
  const { lessonHref } = useQuizLang();
  const finished = index >= items.length;

  if (finished) {
    return (
      <div className="text-center py-12 bg-white dark:bg-[#3b4252] rounded-xl border border-gray-200 dark:border-[#4c566a]">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-emerald-100 dark:bg-[#a3be8c]/20 text-emerald-600 dark:text-[#a3be8c] mb-4">
          <BoltIcon className="w-8 h-8" />
        </div>
        <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] mb-2">
          Session complete!
        </h3>
        <p className="text-gray-600 dark:text-[#81a1c1] mb-6">
          You practiced {items.length} weak exercise{items.length !== 1 ? "s" : ""} - the
          accuracy chips on the grammar cards are updated.
        </p>
        <button
          onClick={onExit}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white
            bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]
            shadow-sm transition-colors
            focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
        >
          Back to the quiz
        </button>
      </div>
    );
  }

  const item = items[index];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <button
          onClick={onExit}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg
            bg-white dark:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9]
            border border-gray-200 dark:border-[#4c566a]
            hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors shadow-sm"
        >
          <ArrowLeftIcon className="w-5 h-5" /> Exit session
        </button>
        <div className="text-right">
          <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center justify-end gap-2">
            <BoltIcon className="w-5 h-5 text-amber-500 dark:text-[#ebcb8b]" />
            Weak points practice
          </h3>
          <p className="text-sm text-gray-600 dark:text-[#81a1c1]">
            {index + 1} of {items.length} • {item.gp.grammarPointJP}
          </p>
        </div>
      </div>

      <Exercise
        key={item.exercise.id}
        data={item.exercise}
        gpId={item.gp.id}
        onComplete={onComplete}
        isBookmarked={bookmarks.includes(item.exercise.id)}
        onToggleBookmark={onToggleBookmark}
        inputMode={inputMode}
        listening={listening}
        onContinue={() => setIndex((i) => i + 1)}
        continueLabel={index < items.length - 1 ? "Next exercise" : "Finish session"}
        explanation={item.gp.explanation}
        lessonHref={item.gp.srs ? lessonHref(item.gp.srs.title) : undefined}
      />
    </div>
  );
};
