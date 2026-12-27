"use client";

// Exercise list for one grammar point: grid or swipeable single view, learn /
// review actions, and per-point progress.

import React, { useCallback, useRef, useState } from "react";
import {
  ChevronRightIcon as HeroChevronRight,
  ChevronLeftIcon as HeroChevronLeft,
  ArrowLeftIcon,
  AcademicCapIcon,
} from "@heroicons/react/24/solid";
import type { GrammarPointPayload } from "@/data/grammar-quiz";
import GrammarReviewControl from "@/components/knowledge/GrammarReviewControl";
import { InputMode, ExerciseResult } from "./logic";
import { Exercise } from "./Exercise";
import { useQuizLang } from "./langContext";

// Swipe gesture hook for mobile navigation
interface SwipeHandlers {
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
}

const useSwipe = (handlers: SwipeHandlers, threshold = 50) => {
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  }, []);

  const onTouchEnd = useCallback((e: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return;

    const touchEndX = e.changedTouches[0].clientX;
    const touchEndY = e.changedTouches[0].clientY;
    const deltaX = touchEndX - touchStartX.current;
    const deltaY = touchEndY - touchStartY.current;

    // Only trigger if horizontal swipe is greater than vertical (to avoid interfering with scroll)
    if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > threshold) {
      if (deltaX > 0 && handlers.onSwipeRight) {
        handlers.onSwipeRight();
      } else if (deltaX < 0 && handlers.onSwipeLeft) {
        handlers.onSwipeLeft();
      }
    }

    touchStartX.current = null;
    touchStartY.current = null;
  }, [handlers, threshold]);

  return { onTouchStart, onTouchEnd };
};

interface GrammarPointExercisesProps {
  data: GrammarPointPayload;
  onBack: () => void;
  completedExercises: string[];
  onComplete: (gpId: string, exId: string, result: ExerciseResult) => void;
  bookmarks: string[];
  onToggleBookmark: (exerciseId: string) => void;
  inputMode: InputMode;
  listening: boolean;
  /** Inline on a lesson page: no back button, no "Learn this point" or SRS buttons
      (the page has them). Unset: unchanged. */
  embedded?: boolean;
}

export const GrammarPointExercises: React.FC<GrammarPointExercisesProps> = ({
  data,
  onBack,
  completedExercises,
  onComplete,
  bookmarks,
  onToggleBookmark,
  inputMode,
  listening,
  embedded = false,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const { lessonHref, flag } = useQuizLang();
  const [viewMode, setViewMode] = useState<"grid" | "single">("grid");

  const progressPercent = data.exercises.length > 0
    ? (completedExercises.length / data.exercises.length) * 100
    : 0;

  // Swipe handlers for single view mode
  const swipeHandlers = useSwipe({
    onSwipeLeft: () => {
      if (viewMode === "single" && currentIndex < data.exercises.length - 1) {
        setCurrentIndex((prev) => prev + 1);
      }
    },
    onSwipeRight: () => {
      if (viewMode === "single" && currentIndex > 0) {
        setCurrentIndex((prev) => prev - 1);
      }
    },
  });

  const goToNext = () => {
    if (currentIndex < data.exercises.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    }
  };

  const goToPrev = () => {
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
    }
  };

  const scrollToExercise = (exId: string) => {
    document.getElementById(`exercise-${exId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const currentExercise = data.exercises[currentIndex];
  const hasNext = currentIndex < data.exercises.length - 1;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        {!embedded && <button
          onClick={onBack}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg
            bg-white dark:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9]
            border border-gray-200 dark:border-[#4c566a]
            hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors
            shadow-sm w-fit"
        >
          <ArrowLeftIcon className="w-5 h-5" /> Back to list
        </button>}

        <div className="flex-1">
          <h3 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">
            {data.grammarPointJP}
          </h3>
          <p className="text-sm text-gray-600 dark:text-[#81a1c1]">
            {data.grammarPointEn}
          </p>
          {data.srs && !embedded && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <a
                href={lessonHref(data.srs.title)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md
                  border border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#eceff4]
                  bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
              >
                <AcademicCapIcon className="w-4 h-4" /> Learn this point
              </a>
              {/* Add-only: a point already in the deck shows its due/leech
                  state instead, and is never re-rated by a tap. */}
              <GrammarReviewControl
                target={{ title: data.srs.title, p_tag: data.srs.p_tag, s_tag: data.srs.s_tag }}
                lang={flag}
              />
            </div>
          )}
        </div>

        {/* Progress badge and view toggle */}
        <div className="flex items-center gap-4">
          {/* View mode toggle */}
          <div className="flex rounded-lg border border-gray-200 dark:border-[#4c566a] overflow-hidden">
            <button
              onClick={() => setViewMode("grid")}
              className={`px-3 py-1.5 text-sm font-medium transition-colors ${
                viewMode === "grid"
                  ? "bg-indigo-500 dark:bg-[#5e81ac] text-white"
                  : "bg-white dark:bg-[#434c5e] text-gray-600 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
              }`}
              title="Grid view"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
                <path d="M5 3a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2V5a2 2 0 00-2-2H5zM5 11a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2v-2a2 2 0 00-2-2H5zM11 5a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V5zM11 13a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
              </svg>
            </button>
            <button
              onClick={() => setViewMode("single")}
              className={`px-3 py-1.5 text-sm font-medium transition-colors ${
                viewMode === "single"
                  ? "bg-indigo-500 dark:bg-[#5e81ac] text-white"
                  : "bg-white dark:bg-[#434c5e] text-gray-600 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
              }`}
              title="Single view (swipe enabled)"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
                <path d="M4 4a2 2 0 012-2h8a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" />
              </svg>
            </button>
          </div>

          <div className="flex flex-col items-end">
            <span className="text-sm font-medium text-gray-700 dark:text-[#d8dee9]">
              {completedExercises.length}/{data.exercises.length} exercises
            </span>
            <div className="w-32 h-2 bg-gray-200 dark:bg-[#4c566a] rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-500 dark:bg-[#5e81ac] transition-all duration-500"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Single view mode with swipe */}
      {viewMode === "single" ? (
        <div
          className="relative"
          {...swipeHandlers}
        >
          {/* Navigation hint for mobile */}
          <div className="mb-4 flex items-center justify-center gap-2 text-sm text-gray-500 dark:text-[#616e88] sm:hidden">
            <span className="inline-flex items-center gap-1"><HeroChevronLeft className="w-4 h-4" /> Swipe to navigate <HeroChevronRight className="w-4 h-4" /></span>
          </div>

          {/* Exercise counter */}
          <div className="flex items-center justify-between mb-4">
            <button
              onClick={goToPrev}
              disabled={currentIndex === 0}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all ${
                currentIndex === 0
                  ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#616e88] cursor-not-allowed"
                  : "bg-white dark:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9] border border-gray-200 dark:border-[#4c566a] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
              }`}
            >
              <ArrowLeftIcon className="w-5 h-5" /> Previous
            </button>

            <div className="flex items-center gap-2">
              {data.exercises.map((_, i) => (
                <button
                  key={i}
                  onClick={() => setCurrentIndex(i)}
                  className={`w-3 h-3 rounded-full transition-all ${
                    i === currentIndex
                      ? "bg-indigo-500 dark:bg-[#5e81ac] scale-125"
                      : completedExercises.includes(data.exercises[i].id)
                        ? "bg-emerald-400 dark:bg-[#a3be8c]"
                        : "bg-gray-300 dark:bg-[#4c566a] hover:bg-gray-400 dark:hover:bg-[#616e88]"
                  }`}
                  title={`Exercise ${i + 1}`}
                />
              ))}
            </div>

            <button
              onClick={goToNext}
              disabled={currentIndex === data.exercises.length - 1}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all ${
                currentIndex === data.exercises.length - 1
                  ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#616e88] cursor-not-allowed"
                  : "bg-white dark:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9] border border-gray-200 dark:border-[#4c566a] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
              }`}
            >
              Next <HeroChevronRight className="w-5 h-5" />
            </button>
          </div>

          {/* Single exercise display */}
          <div className="relative">
            <div className="absolute -top-2 -left-2 z-10 w-8 h-8 rounded-full bg-indigo-500 dark:bg-[#5e81ac] text-white flex items-center justify-center text-sm font-bold shadow-md">
              {currentIndex + 1}
            </div>
            <Exercise
              key={currentExercise.id}
              data={currentExercise}
              gpId={data.id}
              onComplete={onComplete}
              isBookmarked={bookmarks.includes(currentExercise.id)}
              onToggleBookmark={onToggleBookmark}
              inputMode={inputMode}
              listening={listening}
              onContinue={hasNext ? goToNext : embedded ? undefined : onBack}
              continueLabel={hasNext ? "Next exercise" : "Back to list"}
              explanation={data.explanation}
              lessonHref={data.srs ? lessonHref(data.srs.title) : undefined}
            />
          </div>
        </div>
      ) : (
        /* Grid view mode */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {data.exercises.map((ex, index) => {
            const next = data.exercises[index + 1];
            return (
              <div key={ex.id} id={`exercise-${ex.id}`} className="relative">
                {/* Exercise number badge */}
                <div className="absolute -top-2 -left-2 z-10 w-8 h-8 rounded-full bg-indigo-500 dark:bg-[#5e81ac] text-white flex items-center justify-center text-sm font-bold shadow-md">
                  {index + 1}
                </div>
                <Exercise
                  data={ex}
                  gpId={data.id}
                  onComplete={onComplete}
                  isBookmarked={bookmarks.includes(ex.id)}
                  onToggleBookmark={onToggleBookmark}
                  inputMode={inputMode}
                  listening={listening}
                  onContinue={next ? () => scrollToExercise(next.id) : embedded ? undefined : onBack}
                  continueLabel={next ? "Next exercise" : "Back to list"}
                  explanation={data.explanation}
                  lessonHref={data.srs ? lessonHref(data.srs.title) : undefined}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
