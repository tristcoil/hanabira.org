"use client";

// One sentence in a guided lesson, with its reading aid: furigana over the
// kanji, or a romaji line under the sentence when the learner chose romaji.

import { kanaFromRuby, kanaToRomaji, useReadingPref } from "@/lib/readingPref";
import { Furi } from "@/components/quiz/Furi";
import { rubyText } from "./furigana";
import type { LessonLang } from "./langs";

const READING_LINE = "text-xs text-gray-400 dark:text-[#81a1c1]";

export default function LessonSentence({
  text,
  showReading,
  romaji,
  className = "",
}: {
  text: string;
  lang: LessonLang;
  showReading: boolean;
  /** A romanised line under the sentence (a reference example's own romaji). */
  romaji?: string;
  className?: string;
}) {
  const readingPref = useReadingPref();
  const ruby = rubyText(text);
  // A learner who chose romaji gets Latin letters under the sentence instead of kana over the kanji.
  const romajiMode = readingPref === "romaji";
  const romajiLine =
    showReading && (romajiMode || romaji)
      ? <p className={READING_LINE}>{romaji ?? kanaToRomaji(kanaFromRuby(ruby ?? text))}</p>
      : null;
  return (
    <>
      <div lang="ja" className={className}>
        {ruby ? <Furi text={ruby} show={showReading && !romajiMode} /> : text}
      </div>
      {romajiLine}
    </>
  );
}
