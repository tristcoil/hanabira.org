"use client";

import React, { useEffect, useRef, useState } from "react";
import { htmlLang, type StudyLang } from "@/lib/studyLang";
import { jpVocabStore, type VocabStore } from "./vocabStore";
import { playWordAudio, wordSizeClass, bumpGlobalClicks, bumpDailyCounter } from "./helpers";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";

/** The glyph on the "word first" direction label, per language. */
const SCRIPT_GLYPH: Record<StudyLang, string> = { ja: "あ", };

// Full-screen one-card-at-a-time cram session over the current set's words.
// Tap/Space = flip (+ audio), swipe right / ArrowRight / ✓ = mark known + next,
// swipe left / ArrowLeft / → = keep + next. Direction picker: JP→EN, EN→JP,
// audio-first.

export interface ReviewItem {
  word: string;
  reading: string;
  english: string;
  audio: string;
}

type Direction = "jp-en" | "en-jp" | "audio";

interface ReviewModeProps {
  items: ReviewItem[];
  jlptLevel: string;
  sTag: string;
  audioEnabled: boolean;
  /** Also play the word audio when flipping back to the front (advanced option). */
  audioOnBackFlip: boolean;
  /** Language store the session writes to (defaults to the Japanese blob). */
  store?: VocabStore;
  /** Script of the words under study - drives the direction labels + lang tag. */
  lang?: StudyLang;
  /** Where to look when an item's own clip 404s (d-api is Japanese-only). */
  audioFallback?: (word: string) => string;
  onReportKnown: (word: string, isKnown: boolean) => void;
  onShowExample: (word: string) => void;
  onClose: () => void;
}

const SWIPE_THRESHOLD_PX = 60;

const ReviewMode: React.FC<ReviewModeProps> = ({
  items,
  jlptLevel,
  sTag,
  audioEnabled,
  audioOnBackFlip,
  store = jpVocabStore,
  lang = "ja",
  audioFallback,
  onReportKnown,
  onShowExample,
  onClose,
}) => {
  const [index, setIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [direction, setDirection] = useState<Direction>("jp-en");
  const [knownCount, setKnownCount] = useState(0);
  const touchStartX = useRef<number | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  // Focus once on mount so keyboard controls work immediately (an inline ref
  // callback would re-focus on every render, stealing focus from the buttons)
  useEffect(() => {
    rootRef.current?.focus();
  }, []);

  const item = items[index];
  const done = index >= items.length;

  // Lock body scroll while the session is open
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Audio-first mode announces each new card
  useEffect(() => {
    if (!done && direction === "audio" && audioEnabled && item) {
      playWordAudio(item.audio, item.word, audioFallback?.(item.word));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, direction]);

  const advance = (markKnown: boolean) => {
    if (done || !item) return;
    if (typeof navigator !== "undefined") navigator.vibrate?.(10);
    if (markKnown) {
      // Recall success - feeds the quiz-accuracy signal (weak-words). Only
      // when the answer was revealed, symmetric with the miss below: an
      // un-flipped swipe is an unverified claim (and quiz events carry
      // leaderboard XP, so free swipes must not mint them).
      if (isFlipped) vocabularyActivityLogger.logQuizCorrect(item.word, jlptLevel, undefined, { lang });
      // Only tally words that weren't already known (the fallback pool can include
      // known cards) so the daily counter and session summary don't over-count.
      const wasKnown = store.getCard(item.word)?.isKnown ?? false;
      store.updateCard(item.word, { isKnown: true, jlptLevel, sTag });
      if (!wasKnown) {
        bumpDailyCounter("known", 1);
        setKnownCount((c) => c + 1);
        vocabularyActivityLogger.logMarkedKnown(item.word, jlptLevel, { lang });
      }
      try {
        onReportKnown(item.word, true);
      } catch (_) {}
    } else if (isFlipped) {
      // Revealed the answer and kept the card - a miss for quiz accuracy.
      // Un-flipped left-swipes are just paging, not evidence.
      vocabularyActivityLogger.logQuizWrong(item.word, jlptLevel, undefined, undefined, { lang });
    }
    setIsFlipped(false);
    setIndex((i) => i + 1);
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      // An example modal opened from a card owns Escape first - don't tear down
      // the whole session when the user only meant to dismiss that modal.
      if (typeof document !== "undefined" && document.querySelector("[data-qv-example-modal]")) return;
      onClose();
      return;
    }
    if (done) return;
    // Let a focused button handle its own Space/Enter (avoids a flip firing
    // alongside the button's click).
    const onButton = (event.target as HTMLElement)?.closest("button");
    if (event.key === " " || event.key === "Enter") {
      if (onButton) return;
      event.preventDefault();
      // Held-key auto-repeat toggles the card many times a second, logging a
      // card_flip on every second toggle - only respond to the initial press
      if (event.repeat) return;
      handleFlip();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      advance(true);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      advance(false);
    }
  };

  const handleFlip = () => {
    if (done || !item) return;
    const revealing = !isFlipped;
    setIsFlipped(revealing);
    if (revealing) {
      if (typeof navigator !== "undefined") navigator.vibrate?.(10);
      if (audioEnabled && direction !== "audio") playWordAudio(item.audio, item.word, audioFallback?.(item.word));
      bumpGlobalClicks();
      vocabularyActivityLogger.logCardFlip(item.word, jlptLevel, { lang, source: 'quick_vocab' });
      // Level/sTag are written only when marking known (advance), not on a plain
      // flip - see the same guard on the grid card. Prevents cross-level regression.
      store.updateCard(item.word, {
        flipCount: (store.getCard(item.word)?.flipCount ?? 0) + 1,
      });
    } else if (audioOnBackFlip && audioEnabled && direction !== "audio") {
      playWordAudio(item.audio, item.word, audioFallback?.(item.word));
    }
  };

  const onTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const dx = (e.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current;
    touchStartX.current = null;
    if (dx > SWIPE_THRESHOLD_PX) advance(true);
    else if (dx < -SWIPE_THRESHOLD_PX) advance(false);
  };

  const scriptGlyph = SCRIPT_GLYPH[lang];
  const directions: Array<{ id: Direction; label: string; title: string }> = [
    { id: "jp-en", label: `${scriptGlyph}→A`, title: "See the word, recall the meaning" },
    { id: "en-jp", label: `A→${scriptGlyph}`, title: "See the meaning, recall the word" },
    { id: "audio", label: "🔊", title: "Hear the word first" },
  ];

  const frontContent = () => {
    if (!item) return null;
    if (direction === "en-jp") {
      return (
        <span className="text-xl text-[var(--text-primary)] text-center px-6">{item.english}</span>
      );
    }
    if (direction === "audio") {
      return (
        <button
          onClick={(e) => {
            e.stopPropagation();
            playWordAudio(item.audio, item.word, audioFallback?.(item.word));
          }}
          className="p-6 rounded-full bg-[var(--bg-tertiary)] text-[var(--text-secondary)]"
          aria-label="Replay audio"
        >
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-10 h-10">
            <path strokeLinecap="round" strokeLinejoin="round" d="M19.114 5.636a9 9 0 010 12.728M16.463 8.288a5.25 5.25 0 010 7.424M6.75 8.25l4.72-4.72a.75.75 0 011.28.53v15.88a.75.75 0 01-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.01 9.01 0 012.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75z" />
          </svg>
        </button>
      );
    }
    // jp-en: word only, reading hidden until flip (that's the recall test)
    return (
      <span lang={htmlLang(lang)} className={`${wordSizeClass("text-5xl", item.word.length)} text-[var(--text-primary)] text-center [line-break:strict]`}>
        {item.word}
      </span>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col bg-[var(--bg-primary)]"
      role="dialog"
      aria-modal="true"
      aria-label="Review session"
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      ref={rootRef}
    >
      {/* Header: close, progress, direction picker */}
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <button
          onClick={onClose}
          className="p-2 rounded-md text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
          aria-label="Close review"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
        <div className="flex-1 max-w-xs">
          <div className="text-center text-xs text-[var(--text-muted)] mb-1">
            {Math.min(index + 1, items.length)} / {items.length}
          </div>
          <div className="h-1 rounded bg-[var(--bg-tertiary)]">
            <div
              className="h-full rounded bg-[var(--success)] transition-all"
              style={{ width: `${(Math.min(index, items.length) / Math.max(items.length, 1)) * 100}%` }}
            />
          </div>
        </div>
        <div className="flex items-center gap-1">
          {directions.map((d) => (
            <button
              key={d.id}
              onClick={() => {
                setDirection(d.id);
                setIsFlipped(false);
              }}
              title={d.title}
              className={`px-2 py-1 rounded-md text-xs font-medium transition-all ${
                direction === d.id
                  ? "bg-[color-mix(in_srgb,var(--accent-secondary)_20%,transparent)] text-[var(--accent-primary)] ring-1 ring-[var(--accent-secondary)]"
                  : "bg-[var(--bg-tertiary)] text-[var(--text-muted)]"
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      {/* Card / summary */}
      <div className="flex-1 flex items-center justify-center px-4 pb-4">
        {done ? (
          <div className="text-center max-w-sm">
            <p className="text-3xl mb-2">🎉</p>
            <p className="text-lg font-semibold text-[var(--text-primary)] mb-1">Session complete</p>
            <p className="text-sm text-[var(--text-muted)] mb-6">
              {items.length} reviewed · {knownCount} marked known
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                onClick={() => {
                  setIndex(0);
                  setIsFlipped(false);
                  setKnownCount(0);
                }}
                className="inline-flex items-center px-4 py-2 border border-[var(--border-color)] rounded-md text-sm text-[var(--text-primary)] bg-[var(--bg-card)] hover:bg-[var(--bg-tertiary)]"
              >
                Again
              </button>
              <button
                onClick={onClose}
                className="inline-flex items-center px-4 py-2 text-sm font-medium rounded-md shadow-sm text-[var(--on-accent-secondary)] bg-[var(--accent-secondary)] hover:opacity-90"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <div
            className="w-full max-w-md [perspective:1000px] select-none"
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
          >
            <div
              onClick={handleFlip}
              className={`relative w-full h-80 cursor-pointer transition-transform duration-300 motion-reduce:duration-0 [transform-style:preserve-3d] ${
                isFlipped ? "[transform:rotateY(180deg)]" : ""
              }`}
              role="button"
              aria-pressed={isFlipped}
              aria-label={`${item.word} - flip card`}
            >
              {/* Front */}
              <div className="absolute inset-0 [backface-visibility:hidden] rounded-xl shadow-lg border bg-[var(--bg-card)] border-[var(--border-color)] flex items-center justify-center">
                {frontContent()}
              </div>
              {/* Back */}
              <div className="absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)] rounded-xl shadow-lg border bg-[var(--bg-card)] border-[var(--border-color)] flex flex-col items-center justify-center gap-3 p-6">
                <span lang={htmlLang(lang)} className={`${wordSizeClass("text-4xl", item.word.length)} text-[var(--text-primary)] text-center [line-break:strict]`}>
                  <ruby>
                    {item.word}
                    {item.reading && item.reading !== item.word && (
                      <rt className="font-normal text-[var(--text-muted)]">{item.reading}</rt>
                    )}
                  </ruby>
                </span>
                <span className="text-base text-[var(--text-secondary)] text-center">{item.english}</span>
                <div className="flex items-center gap-2 mt-1" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => playWordAudio(item.audio, item.word, audioFallback?.(item.word))}
                    className="p-2 rounded-full bg-[var(--bg-tertiary)] text-[var(--text-secondary)] hover:bg-[color-mix(in_srgb,var(--accent-secondary)_25%,transparent)] transition-colors"
                    aria-label="Play audio"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19.114 5.636a9 9 0 010 12.728M16.463 8.288a5.25 5.25 0 010 7.424M6.75 8.25l4.72-4.72a.75.75 0 011.28.53v15.88a.75.75 0 01-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.01 9.01 0 012.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75z" />
                    </svg>
                  </button>
                  <button
                    onClick={() => onShowExample(item.word)}
                    className="p-2 rounded-full bg-[var(--bg-tertiary)] text-[var(--text-secondary)] hover:bg-[color-mix(in_srgb,var(--accent-secondary)_25%,transparent)] transition-colors"
                    aria-label="Example sentence"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-center gap-3 mt-6">
              <button
                onClick={() => advance(false)}
                className="flex-1 max-w-[180px] inline-flex items-center justify-center gap-2 px-4 py-3 border border-[var(--border-color)] rounded-lg text-sm font-medium text-[var(--text-primary)] bg-[var(--bg-card)] hover:bg-[var(--bg-tertiary)] transition-colors"
              >
                Next →
              </button>
              <button
                onClick={() => advance(true)}
                className="flex-1 max-w-[180px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-medium text-[var(--on-success)] bg-[var(--success)] hover:opacity-90 shadow-sm transition-colors"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                </svg>
                Know it
              </button>
            </div>
            <p className="text-center text-[11px] text-[var(--text-muted)] mt-3">
              Tap to flip · swipe right = known · swipe left = next
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default ReviewMode;
