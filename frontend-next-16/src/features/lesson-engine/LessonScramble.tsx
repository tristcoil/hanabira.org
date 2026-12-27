"use client";

import React, { useCallback, useMemo, useState } from "react";
import { CheckIcon } from "@heroicons/react/24/solid";
import { sfx } from "@/components/quiz/sfx";
import type { LessonScrambleItem } from "@/content/curriculum/lessons/types";
import { Furi } from "@/components/quiz/Furi";
import { htmlLang } from "@/lib/studyLang";
import { rubyText } from "./furigana";
import { sentenceClip } from "./reading";
import { LESSON_LANGS, type LessonLang } from "./langs";
import AudioButton from "@/components/flashcards/AudioButton";
import { playAudio } from "@/components/flashcards/useReviewSession";

// Generic tap-to-order sentence builder for guided lessons: tap pieces into
// order, auto-checks when full. Wrong orders shake and stay in play; the
// first full submission decides the score. (The JLPT ★-format variant lives
// in components/quiz/ScrambleRound.)

export interface LessonScrambleResult {
  item: LessonScrambleItem;
  firstTryCorrect: boolean;
}

interface LessonScrambleProps {
  items: LessonScrambleItem[];
  sfxEnabled: boolean;
  /** Language of the pieces - drives the lang attribute (font + screen reader). */
  lang?: LessonLang;
  /** Show the reading aid: furigana above the kanji. */
  showFurigana?: boolean;
  onComplete: (results: LessonScrambleResult[]) => void;
}

/** A chip with its reading aid: furigana above the kanji. */
const Piece: React.FC<{ text: string; showReadings: boolean; lang: LessonLang }> = ({ text, showReadings }) => {
  const ruby = rubyText(text);
  return ruby ? <Furi text={ruby} show={showReadings} /> : <>{text}</>;
};

const shuffledOrder = (n: number): number[] => {
  const order = Array.from({ length: n }, (_, i) => i);
  if (n < 2) return order;
  do {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  } while (order.every((v, i) => v === i));
  return order;
};

const LessonScramble: React.FC<LessonScrambleProps> = ({
  items,
  sfxEnabled,
  lang = "ja",
  showFurigana = true,
  onComplete,
}) => {
  const [idx, setIdx] = useState(0);
  const item = items[idx];
  const [bank, setBank] = useState<number[]>(() =>
    shuffledOrder(items[0]?.pieces.length ?? 0)
  );
  const [placed, setPlaced] = useState<number[]>([]);
  const [attempted, setAttempted] = useState(false);
  const [solved, setSolved] = useState(false);
  const [wrongFlash, setWrongFlash] = useState(false);
  const resultsRef = useMemo<LessonScrambleResult[]>(() => [], []);

  const advance = useCallback(() => {
    if (idx + 1 >= items.length) {
      onComplete(resultsRef);
      return;
    }
    setIdx(idx + 1);
    setBank(shuffledOrder(items[idx + 1].pieces.length));
    setPlaced([]);
    setAttempted(false);
    setSolved(false);
  }, [idx, items, onComplete, resultsRef]);

  const check = useCallback(
    (finalPlaced: number[]) => {
      const correct = finalPlaced.every((p, i) => p === i);
      if (correct) {
        if (sfxEnabled) sfx.correct();
        resultsRef.push({ item, firstTryCorrect: !attempted });
        setSolved(true);
        setTimeout(advance, 1100);
      } else {
        if (sfxEnabled) sfx.wrong();
        setAttempted(true);
        setWrongFlash(true);
        setTimeout(() => setWrongFlash(false), 400);
      }
    },
    [advance, attempted, item, resultsRef, sfxEnabled]
  );

  const place = (pieceIdx: number) => {
    if (solved) return;
    // Say the piece as it lands - the learner hears the sentence build up.
    const clip = sentenceClip(item.pieces[pieceIdx], lang);
    if (clip) playAudio(clip);
    const nextPlaced = [...placed, pieceIdx];
    setPlaced(nextPlaced);
    setBank(bank.filter((b) => b !== pieceIdx));
    if (nextPlaced.length === item.pieces.length) check(nextPlaced);
  };

  const unplace = (pieceIdx: number) => {
    if (solved) return;
    setPlaced(placed.filter((p) => p !== pieceIdx));
    setBank([...bank, pieceIdx]);
  };

  // The sentence they just assembled, spoken back to them.
  const solvedAudio = item
    ? sentenceClip(item.pieces.join(LESSON_LANGS[lang].joiner), lang)
    : undefined;

  if (!item) return null;

  return (
    <div className="space-y-4">
      <style>{`
        @keyframes lsShake {0%,100%{transform:translateX(0)}25%{transform:translateX(-5px)}75%{transform:translateX(5px)}}
        .ls-shake{animation:lsShake .3s ease-in-out}
      `}</style>

      <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] px-4 py-6 text-center">
        <div className="flex items-center justify-center gap-2 mb-3">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-700 dark:text-[#88c0d0]">
            Build the sentence
          </span>
          <span className="text-xs text-gray-400 dark:text-[#81a1c1]">
            {idx + 1} / {items.length}
          </span>
        </div>
        <p className="text-lg text-gray-700 dark:text-[#d8dee9]">{item.en}</p>
      </div>

      {/* Answer slots */}
      <div
        className={`min-h-16 p-3 rounded-xl border-2 border-dashed flex flex-wrap gap-2 justify-center items-center transition-colors ${
          solved
            ? "border-emerald-400 dark:border-[#a3be8c] bg-emerald-50 dark:bg-[#a3be8c]/20"
            : "border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#3b4252]"
        } ${wrongFlash ? "ls-shake" : ""}`}
      >
        {placed.length === 0 && !solved && (
          <span className="text-sm text-gray-400 dark:text-[#616e88]">
            Tap the pieces in order
          </span>
        )}
        {placed.map((p) => (
          <button
            key={p}
            type="button"
            lang={htmlLang(lang)}
            onClick={() => unplace(p)}
            className="px-3 py-2 rounded-lg text-lg font-medium bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-800 dark:text-[#88c0d0] border border-indigo-200 dark:border-[#5e81ac] hover:bg-indigo-100 dark:hover:bg-[#5e81ac]/40 transition-colors"
          >
            <Piece text={item.pieces[p]} showReadings={showFurigana} lang={lang} />
          </button>
        ))}
        {solved && (
          <>
            <CheckIcon className="w-6 h-6 text-emerald-500 dark:text-[#a3be8c]" />
            {solvedAudio && <AudioButton src={solvedAudio} size="sm" label="Play the sentence" />}
          </>
        )}
      </div>

      {/* Piece bank */}
      <div className="flex flex-wrap gap-2 justify-center">
        {bank.map((p) => (
          <button
            key={p}
            type="button"
            lang={htmlLang(lang)}
            onClick={() => place(p)}
            className="px-3 py-2 rounded-lg text-lg font-medium bg-white dark:bg-[#434c5e] text-gray-800 dark:text-[#eceff4] border-2 border-gray-200 dark:border-[#4c566a] hover:border-indigo-300 dark:hover:border-[#5e81ac] hover:bg-indigo-50 dark:hover:bg-[#4c566a] transition-all active:scale-95"
          >
            <Piece text={item.pieces[p]} showReadings={showFurigana} lang={lang} />
          </button>
        ))}
      </div>
    </div>
  );
};

export default LessonScramble;
