"use client";

import React, { useCallback, useMemo, useState } from "react";
import { htmlLang, type StudyLang } from "@/lib/studyLang";
import { XMarkIcon, BoltIcon } from "@heroicons/react/24/solid";
import type { QuizLang } from "./types";
import { sfx } from "./sfx";
import { playAudio } from "@/components/flashcards/useReviewSession";
import { Furi } from "./Furi";

// Tap-tap matching board (the drag-and-drop replacement): tap an item on the
// left, tap its match on the right. Wrong pairs flash and stay in play -
// no dead-end states. Used by the vocab quiz; kanji quiz can reuse it for
// kanji→example-word boards.

export interface MatchPair {
  /** Content-addressed mastery key, e.g. "word:会う". */
  key: string;
  /** `ruby` is the bracket-ruby form of `label`, shown above the kanji while the reading toggle is on. */
  left: { label: string; sub?: string; ruby?: string };
  right: { label: string };
  /** Played when the pair is matched - heard at the moment it lands. */
  audio?: string;
}

export interface MatchResult {
  key: string;
  firstTryCorrect: boolean;
}

interface MatchRoundProps {
  pairs: MatchPair[];
  /** e.g. "Board 1 / 2" */
  boardLabel?: string;
  /** Helper line under the HUD; defaults to the word→definition wording. */
  instructions?: string;
  sfxEnabled: boolean;
  sessionXP: number;
  /** Fired once per pair on its first resolution attempt. */
  onPairAnswered: (key: string, firstTryCorrect: boolean, xpDelta: number) => void;
  /** The learner's reading toggle (furigana): off shows bare kanji. */
  showReading?: boolean;
  /** Language of the left-hand chips (font + screen reader). */
  lang?: StudyLang;
  /** Language of the right-hand column - Japanese definitions/words, not only English glosses. */
  rightLang?: QuizLang;
  onComplete: (results: MatchResult[]) => void;
  onExit: () => void;
}

const XP_PER_PAIR = 10;

const shuffle = <T,>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const MatchRound: React.FC<MatchRoundProps> = ({
  pairs,
  boardLabel,
  instructions,
  sfxEnabled,
  sessionXP,
  onPairAnswered,
  showReading = true,
  lang = "ja",
  rightLang = "en",
  onComplete,
  onExit,
}) => {
  const leftOrder = useMemo(() => shuffle(pairs.map((p) => p.key)), [pairs]);
  const rightOrder = useMemo(() => shuffle(pairs.map((p) => p.key)), [pairs]);
  const byKey = useMemo(
    () => new Map(pairs.map((p) => [p.key, p])),
    [pairs]
  );

  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [selectedRight, setSelectedRight] = useState<string | null>(null);
  const [solved, setSolved] = useState<Set<string>>(new Set());
  const [missed, setMissed] = useState<Set<string>>(new Set());
  const [wrongFlash, setWrongFlash] = useState<{ left: string; right: string } | null>(null);
  const [announce, setAnnounce] = useState("");

  const resolve = useCallback(
    (leftKey: string, rightKey: string) => {
      const correct = leftKey === rightKey;
      if (correct) {
        if (sfxEnabled) sfx.correct();
        const firstTry = !missed.has(leftKey);
        onPairAnswered(leftKey, firstTry, firstTry ? XP_PER_PAIR : 0);
        const clip = byKey.get(leftKey)?.audio;
        if (clip) playAudio(clip);
        setAnnounce(`Matched ${byKey.get(leftKey)?.left.label ?? ""}`);
        const nextSolved = new Set(solved).add(leftKey);
        setSolved(nextSolved);
        setSelectedLeft(null);
        setSelectedRight(null);
        if (nextSolved.size === pairs.length) {
          if (sfxEnabled) sfx.complete();
          onComplete(
            pairs.map((p) => ({
              key: p.key,
              firstTryCorrect: !missed.has(p.key),
            }))
          );
        }
      } else {
        if (sfxEnabled) sfx.wrong();
        // Only the item the learner was matching counts as missed - the
        // definition it was wrongly paired with was never attempted.
        setMissed((prev) => new Set(prev).add(leftKey));
        setAnnounce("Not a match");
        setWrongFlash({ left: leftKey, right: rightKey });
        setTimeout(() => {
          setWrongFlash(null);
          setSelectedLeft(null);
          setSelectedRight(null);
        }, 500);
      }
    },
    [missed, solved, pairs, byKey, sfxEnabled, onPairAnswered, onComplete]
  );

  const pickLeft = (key: string) => {
    if (solved.has(key) || wrongFlash) return;
    setSelectedLeft(key);
    if (selectedRight) resolve(key, selectedRight);
  };

  const pickRight = (key: string) => {
    if (solved.has(key) || wrongFlash) return;
    setSelectedRight(key);
    if (selectedLeft) resolve(selectedLeft, key);
  };

  const stateClasses = (
    key: string,
    side: "left" | "right",
    selected: boolean
  ): string => {
    if (solved.has(key))
      return "bg-emerald-50 dark:bg-[#a3be8c]/20 border-emerald-300 dark:border-[#a3be8c]/60 text-emerald-800 dark:text-[#a3be8c] opacity-50 cursor-default";
    if (wrongFlash && wrongFlash[side] === key)
      return "bg-red-50 dark:bg-[#bf616a]/20 border-red-400 dark:border-[#bf616a] text-red-800 dark:text-[#bf616a] qz-shake";
    if (selected)
      return "bg-indigo-50 dark:bg-[#5e81ac]/30 border-indigo-400 dark:border-[#5e81ac] text-gray-900 dark:text-[#eceff4]";
    // The two columns read as different kinds of tile, so rows don't look like pairs.
    return `${side === "left" ? "bg-gray-50 dark:bg-[#2e3440]" : "bg-white dark:bg-[#3b4252]"} border-gray-200 dark:border-[#4c566a] text-gray-800 dark:text-[#eceff4] [@media(hover:hover)]:hover:border-indigo-300 dark:[@media(hover:hover)]:hover:border-[#5e81ac] cursor-pointer`;
  };

  return (
    <div className="space-y-4">
      <style>{`
        @media (prefers-reduced-motion: no-preference) {
          @keyframes qzShake {0%,100%{transform:translateX(0)}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
          .qz-shake{animation:qzShake .3s ease-in-out}
        }
      `}</style>

      {/* HUD */}
      <div className="flex items-center gap-2.5 px-3 py-2 bg-white dark:bg-[#3b4252] rounded-xl border border-gray-200 dark:border-[#4c566a]">
        <span className="text-xs font-bold text-gray-700 dark:text-[#d8dee9] flex-shrink-0">
          {boardLabel || "Match"}
        </span>
        <div className="flex-1 min-w-[48px] h-1.5 bg-gray-100 dark:bg-[#2e3440] rounded-full overflow-hidden">
          <div
            className="h-full bg-indigo-500 dark:bg-[#88c0d0] rounded-full transition-all duration-300"
            style={{ width: `${(solved.size / pairs.length) * 100}%` }}
          />
        </div>
        <span className="flex items-center gap-1 text-sm font-bold text-gray-900 dark:text-[#eceff4]" title="Session XP">
          <BoltIcon className="w-4 h-4 text-indigo-500 dark:text-[#88c0d0]" />
          {sessionXP}
        </span>
        <span className="text-xs font-semibold text-gray-600 dark:text-[#d8dee9] tabular-nums" title="Pairs matched">
          {solved.size}/{pairs.length}
        </span>
        <button
          type="button"
          onClick={onExit}
          className="p-2.5 -m-2.5 text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
          aria-label="End session"
          title="End session"
        >
          <XMarkIcon className="w-5 h-5" />
        </button>
      </div>

      <p className="text-center text-xs text-gray-500 dark:text-[#81a1c1]">
        {instructions || "Tap a word, then tap its definition"}
      </p>
      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>

      {/* Board */}
      <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5">
        {/* Words */}
        <div className="flex flex-col gap-2.5">
          {leftOrder.map((key) => {
            const p = byKey.get(key)!;
            return (
              <button
                key={`l-${key}`}
                type="button"
                onClick={() => pickLeft(key)}
                disabled={solved.has(key)}
                aria-pressed={selectedLeft === key}
                lang={htmlLang(lang)}
                className={`flex-1 min-w-[5.5rem] px-3 py-2 rounded-xl border-2 text-center transition-all duration-150 select-none ${stateClasses(
                  key,
                  "left",
                  selectedLeft === key
                )}`}
              >
                <span className="block text-lg font-bold leading-snug">
                  {p.left.ruby ? <Furi text={p.left.ruby} show={showReading} /> : p.left.label}
                </span>
                {p.left.sub && solved.has(key) && !(p.left.ruby && showReading) && (
                  <span className="block text-xs opacity-80">{p.left.sub}</span>
                )}
              </button>
            );
          })}
        </div>
        {/* Definitions */}
        <div className="flex flex-col gap-2.5">
          {rightOrder.map((key) => {
            const p = byKey.get(key)!;
            return (
              <button
                key={`r-${key}`}
                type="button"
                onClick={() => pickRight(key)}
                disabled={solved.has(key)}
                aria-pressed={selectedRight === key}
                lang={rightLang === "en" ? "en" : htmlLang(rightLang)}
                className={`flex-1 w-full px-3 py-2 rounded-xl border-2 text-left text-sm leading-relaxed transition-all duration-150 select-none ${stateClasses(
                  key,
                  "right",
                  selectedRight === key
                )}`}
              >
                {p.right.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default MatchRound;
