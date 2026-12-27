"use client";

// The reading under a word on a lesson's vocabulary card: kana with the pitch
// accent. The card is a button, so every line stays compact - no nested
// buttons.

import { kanaToRomaji, useReadingPref } from "@/lib/readingPref";
import WordPitch from "@/components/WordPitch";
import { assertNever } from "@/lib/studyLang";
import type { LessonVocab } from "@/content/curriculum/lessons/types";
import type { LessonLang } from "./langs";

const LINE = "text-[11px] text-gray-400 dark:text-[#81a1c1]";

export default function LessonWordReading({ v, lang }: { v: LessonVocab; lang: LessonLang }) {
  const readingPref = useReadingPref();
  switch (lang) {
    case "ja":
      return (
        <>
        <WordPitch
          word={v.word}
          reading={v.kana}
          showNumber={false}
          className={LINE}
          fallback={<span lang="ja" className={LINE}>{v.kana}</span>}
        />
        {readingPref === "romaji" && <span className={LINE}>{kanaToRomaji(v.kana.split("・")[0])}</span>}
        </>
      );
    default:
      return assertNever(lang);
  }
}
