"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  XMarkIcon,
  FireIcon,
  BoltIcon,
  StarIcon,
  ArrowRightIcon,
  BackspaceIcon,
} from "@heroicons/react/24/solid";
import AudioButton from "@/components/flashcards/AudioButton";
import { playAudio } from "@/components/flashcards/useReviewSession";
import { sfx } from "./sfx";

// 文の組み立て (JLPT scrambled-sentence ★ questions), tap-to-order: tap
// pieces into 4 slots (slot 3 carries the ★, as on the real paper), the
// sentence checks on the last placement. Wrong orders shake and stay in
// play - rearrange and resubmit; first submission decides the score.

export interface ScrambleItem {
  id: string;
  level: string;
  /** Correct order. */
  pieces: string[];
  /** Sentence-final punctuation stripped from the pieces (no order anchor). */
  suffix?: string;
  translation: string;
  /** Grammar point title (links the feedback to its page). */
  grammar?: string;
  audio?: string;
  /** Other piece orders that form equally correct Japanese (free word order). */
  alsoAccept?: number[][];
}

export interface ScrambleResult {
  item: ScrambleItem;
  firstTryCorrect: boolean;
}

interface ScrambleRoundProps {
  items: ScrambleItem[];
  sfxEnabled: boolean;
  autoAdvance: boolean;
  onAnswer: (item: ScrambleItem, firstTryCorrect: boolean, xpDelta: number, streak: number) => void;
  onComplete: (results: ScrambleResult[], sessionXP: number) => void;
  onExit: () => void;
}

const AUTO_ADVANCE_MS = 2200;
const multiplierFor = (combo: number) => Math.min(5, 1 + Math.floor(combo / 3));

const shuffledOrder = (n: number, avoidIdentity: boolean): number[] => {
  const order = Array.from({ length: n }, (_, i) => i);
  do {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  } while (avoidIdentity && order.every((v, i) => v === i));
  return order;
};

const jpTitle = (title: string): string =>
  title.replace(/\s*[（(][^）)]*[）)]\s*/g, " ").trim() || title;

const ScrambleRound: React.FC<ScrambleRoundProps> = ({
  items,
  sfxEnabled,
  autoAdvance,
  onAnswer,
  onComplete,
  onExit,
}) => {
  const [idx, setIdx] = useState(0);
  // Bank order: index into item.pieces for each chip, shuffled per question.
  const [bankOrder, setBankOrder] = useState<number[]>([]);
  // slots[i] = pieces index placed there, or null.
  const [slots, setSlots] = useState<(number | null)[]>([null, null, null, null]);
  const [solved, setSolved] = useState(false);
  const [wrongFlash, setWrongFlash] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [combo, setCombo] = useState(0);
  const [sessionXP, setSessionXP] = useState(0);
  const resultsRef = useRef<ScrambleResult[]>([]);
  const sessionXPRef = useRef(0);
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const item = items[idx];
  const isLast = idx === items.length - 1;

  useEffect(() => {
    if (item) setBankOrder(shuffledOrder(item.pieces.length, true));
    setSlots([null, null, null, null]);
    setSolved(false);
    setAttempted(false);
    setWrongFlash(false);
  }, [item]);

  useEffect(
    () => () => {
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
    },
    []
  );

  const next = useCallback(() => {
    if (advanceTimer.current) {
      clearTimeout(advanceTimer.current);
      advanceTimer.current = null;
    }
    if (isLast) {
      if (sfxEnabled) sfx.complete();
      onComplete(resultsRef.current, sessionXPRef.current);
      return;
    }
    setIdx((i) => i + 1);
  }, [isLast, onComplete, sfxEnabled]);

  const check = useCallback(
    (placed: (number | null)[]) => {
      if (!item || placed.some((s) => s === null)) return;
      // Free-order Japanese: the canonical order or any authored alternate.
      const correct =
        placed.every((pieceIdx, slotIdx) => pieceIdx === slotIdx) ||
        (item.alsoAccept ?? []).some((order) =>
          placed.every((pieceIdx, slotIdx) => pieceIdx === order[slotIdx])
        );
      const firstTry = !attempted;
      if (!attempted) {
        setAttempted(true);
        resultsRef.current = [...resultsRef.current, { item, firstTryCorrect: correct }];
        let xpDelta = 0;
        if (correct) {
          xpDelta = 10 * multiplierFor(combo);
          sessionXPRef.current += xpDelta;
          setSessionXP((x) => x + xpDelta);
          setCombo((c) => c + 1);
        } else {
          setCombo(0);
        }
        onAnswer(item, correct, xpDelta, correct ? combo + 1 : 0);
      }
      if (correct) {
        setSolved(true);
        if (sfxEnabled) sfx.correct();
        if (item.audio) playAudio(item.audio);
        if (autoAdvance && firstTry) advanceTimer.current = setTimeout(next, AUTO_ADVANCE_MS);
      } else {
        if (sfxEnabled) sfx.wrong();
        setWrongFlash(true);
        setTimeout(() => setWrongFlash(false), 500);
      }
    },
    [item, attempted, combo, sfxEnabled, autoAdvance, next, onAnswer]
  );

  const placePiece = useCallback(
    (pieceIdx: number) => {
      if (solved || wrongFlash) return;
      // Compute outside the updater: check() fires setState + onAnswer, and
      // React may re-invoke updaters (StrictMode double-scores otherwise).
      if (slots.includes(pieceIdx)) return;
      const slot = slots.indexOf(null);
      if (slot === -1) return;
      const nextSlots = [...slots];
      nextSlots[slot] = pieceIdx;
      setSlots(nextSlots);
      if (!nextSlots.includes(null)) check(nextSlots);
    },
    [solved, wrongFlash, check, slots]
  );

  // Give up: fill the correct order, score the item as missed (if it wasn't
  // already attempted) and open the solved panel so Next works.
  const reveal = useCallback(() => {
    if (!item || solved) return;
    if (!attempted) {
      setAttempted(true);
      resultsRef.current = [...resultsRef.current, { item, firstTryCorrect: false }];
      setCombo(0);
      onAnswer(item, false, 0, 0);
    }
    setSlots(item.pieces.map((_, i) => i));
    setSolved(true);
    if (item.audio) playAudio(item.audio);
  }, [item, solved, attempted, onAnswer]);

  const removeSlot = useCallback(
    (slotIdx: number) => {
      if (solved || wrongFlash) return;
      setSlots((prev) => {
        const nextSlots = [...prev];
        nextSlots[slotIdx] = null;
        return nextSlots;
      });
    },
    [solved, wrongFlash]
  );

  const removeLast = useCallback(() => {
    if (solved || wrongFlash) return;
    setSlots((prev) => {
      const filled = prev.map((v, i) => (v !== null ? i : -1)).filter((i) => i >= 0);
      if (filled.length === 0) return prev;
      const nextSlots = [...prev];
      nextSlots[filled[filled.length - 1]] = null;
      return nextSlots;
    });
  }, [solved, wrongFlash]);

  // Keyboard: 1–4 = remaining bank chips (left to right), Backspace undo,
  // Enter continue after solving.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (solved && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        next();
        return;
      }
      if (e.key === "Backspace") {
        e.preventDefault();
        removeLast();
        return;
      }
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= 4) {
        const remaining = bankOrder.filter((p) => !slots.includes(p));
        if (n <= remaining.length) {
          e.preventDefault();
          placePiece(remaining[n - 1]);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [solved, next, removeLast, bankOrder, slots, placePiece]);

  const progressPct = useMemo(
    () => Math.round(((idx + (solved ? 1 : 0)) / items.length) * 100),
    [idx, solved, items.length]
  );

  if (!item) return null;
  const mult = multiplierFor(combo);
  const remaining = bankOrder.filter((p) => !slots.includes(p));

  return (
    <div className="space-y-4">
      <style>{`
        @keyframes qzPop {0%{transform:scale(.94);opacity:0}60%{transform:scale(1.02)}100%{transform:scale(1);opacity:1}}
        .qz-pop{animation:qzPop .28s ease-out}
        @keyframes qzShake {0%,100%{transform:translateX(0)}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
        .qz-shake{animation:qzShake .3s ease-in-out}
      `}</style>

      {/* Session HUD */}
      <div className="flex items-center gap-2.5 px-3 py-2 bg-white dark:bg-[#3b4252] rounded-xl border border-gray-200 dark:border-[#4c566a]">
        <span className="text-xs font-bold text-gray-700 dark:text-[#d8dee9] flex-shrink-0">
          {Math.min(idx + 1, items.length)}/{items.length}
        </span>
        <div className="flex-1 min-w-[48px] h-2 bg-gray-100 dark:bg-[#2e3440] rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 dark:from-[#5e81ac] dark:to-[#a3be8c] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <span className="flex items-center gap-1 text-sm font-bold text-gray-900 dark:text-[#eceff4]" title="Session XP">
          <BoltIcon className="w-4 h-4 text-indigo-500 dark:text-[#88c0d0]" />
          {sessionXP}
        </span>
        <span className="flex items-center gap-1 text-sm font-bold text-gray-900 dark:text-[#eceff4]" title="Combo">
          <FireIcon className="w-4 h-4 text-orange-500 dark:text-[#d08770]" />
          {combo}
          {mult > 1 && <span className="text-xs text-amber-500 dark:text-[#ebcb8b]">×{mult}</span>}
        </span>
        <button
          type="button"
          onClick={onExit}
          className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
          aria-label="End session"
          title="End session"
        >
          <XMarkIcon className="w-5 h-5" />
        </button>
      </div>

      {/* Prompt: translation + slots */}
      <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] px-4 py-5 sm:py-6">
        <div className="flex items-center justify-center gap-2 mb-3">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-700 dark:text-[#88c0d0]">
            組み立て
          </span>
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-gray-100 dark:bg-[#434c5e] text-gray-500 dark:text-[#81a1c1]">
            {item.level}
          </span>
        </div>
        <p className="text-center text-sm text-gray-500 dark:text-[#81a1c1] mb-4">
          {item.translation}
        </p>

        <div
          className={`flex flex-wrap items-center justify-center gap-1.5 ${wrongFlash ? "qz-shake" : ""}`}
          role="group"
          aria-label="Sentence slots"
        >
          {slots.map((pieceIdx, slotIdx) => (
            <button
              key={slotIdx}
              type="button"
              onClick={() => pieceIdx !== null && removeSlot(slotIdx)}
              disabled={pieceIdx === null || solved}
              lang="ja"
              className={`relative min-w-[3.5rem] px-3 py-2.5 rounded-xl border-2 text-lg font-bold transition-all duration-150 select-none ${
                solved
                  ? "bg-emerald-50 dark:bg-[#a3be8c]/20 border-emerald-400 dark:border-[#a3be8c] text-emerald-800 dark:text-[#a3be8c]"
                  : wrongFlash
                  ? "bg-red-50 dark:bg-[#bf616a]/20 border-red-400 dark:border-[#bf616a] text-red-800 dark:text-[#bf616a]"
                  : pieceIdx !== null
                  ? "bg-indigo-50 dark:bg-[#5e81ac]/30 border-indigo-300 dark:border-[#5e81ac] text-gray-900 dark:text-[#eceff4] cursor-pointer"
                  : "bg-gray-50 dark:bg-[#2e3440] border-dashed border-gray-300 dark:border-[#4c566a] text-gray-300 dark:text-[#4c566a]"
              }`}
              title={pieceIdx !== null && !solved ? "Tap to remove" : undefined}
            >
              {slotIdx === 2 && (
                <StarIcon
                  className={`absolute -top-2 -right-2 w-4 h-4 ${
                    solved ? "text-emerald-400 dark:text-[#a3be8c]" : "text-amber-400 dark:text-[#ebcb8b]"
                  }`}
                  aria-label="Star position"
                />
              )}
              {pieceIdx !== null ? item.pieces[pieceIdx] : `${slotIdx + 1}`}
            </button>
          ))}
          {item.suffix && (
            <span lang="ja" className="text-lg font-bold text-gray-400 dark:text-[#81a1c1]">
              {item.suffix}
            </span>
          )}
        </div>
      </div>

      {/* Piece bank */}
      {!solved && (
        <div
          className="flex flex-wrap items-center justify-center gap-2"
          role="group"
          aria-label="Sentence pieces"
        >
          {bankOrder.map((pieceIdx) => {
            const placed = slots.includes(pieceIdx);
            const keyNumber = remaining.indexOf(pieceIdx) + 1;
            return (
              <button
                key={pieceIdx}
                type="button"
                onClick={() => placePiece(pieceIdx)}
                disabled={placed}
                lang="ja"
                className={`relative px-4 py-2.5 rounded-xl border-2 text-lg font-bold transition-all duration-150 select-none ${
                  placed
                    ? "bg-gray-50 dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] text-gray-300 dark:text-[#4c566a]"
                    : "bg-white dark:bg-[#3b4252] border-gray-200 dark:border-[#4c566a] text-gray-800 dark:text-[#eceff4] hover:border-indigo-300 dark:hover:border-[#5e81ac] hover:bg-indigo-50 dark:hover:bg-[#434c5e] cursor-pointer"
                }`}
              >
                {!placed && (
                  <span
                    aria-hidden="true"
                    className="hidden sm:flex absolute -top-2 -left-2 items-center justify-center w-5 h-5 rounded-md text-[10px] font-bold bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1]"
                  >
                    {keyNumber}
                  </span>
                )}
                {item.pieces[pieceIdx]}
              </button>
            );
          })}
          <button
            type="button"
            onClick={removeLast}
            disabled={slots.every((s) => s === null)}
            className="inline-flex items-center justify-center w-11 h-11 rounded-xl border-2 border-gray-200 dark:border-[#4c566a] text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] hover:border-indigo-300 dark:hover:border-[#5e81ac] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            aria-label="Remove last piece"
            title="Remove last piece (Backspace)"
          >
            <BackspaceIcon className="w-5 h-5" />
          </button>
          {/* Escape hatch: a stuck item must never dead-end the session. */}
          <button
            type="button"
            onClick={reveal}
            className="inline-flex items-center px-3 h-11 rounded-xl border-2 border-dashed border-gray-200 dark:border-[#4c566a] text-xs font-medium text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] hover:border-indigo-300 dark:hover:border-[#5e81ac] transition-colors"
          >
            Show answer
          </button>
        </div>
      )}

      {/* Feedback after solving */}
      {solved && (
        <div className="qz-pop bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span lang="ja" className="text-lg font-bold text-gray-900 dark:text-[#eceff4]">
              {item.pieces.join("") + (item.suffix || "")}
            </span>
            {item.audio && <AudioButton src={item.audio} size="sm" label="Play sentence" />}
          </div>
          <p className="text-sm text-gray-500 dark:text-[#81a1c1] italic">{item.translation}</p>
          {item.grammar && (
            <a
              href={`/japanese/grammarpoint/${encodeURIComponent(item.grammar)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
            >
              <span lang="ja">{jpTitle(item.grammar)}</span> - Grammar point →
            </a>
          )}
          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={next}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg font-medium text-sm bg-indigo-600 dark:bg-[#5e81ac] text-white hover:bg-indigo-700 dark:hover:bg-[#81a1c1] shadow-md hover:shadow-lg transition-all focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
            >
              {isLast ? "Results" : "Next"}
              <ArrowRightIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ScrambleRound;
