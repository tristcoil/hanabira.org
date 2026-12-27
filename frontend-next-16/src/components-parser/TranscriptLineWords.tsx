"use client";

import { Squares2X2Icon } from "@heroicons/react/24/outline";
import JapaneseTextParser from "@/components-parser/JapaneseTextParser";
import type { StudyLang } from "@/lib/studyLang";
import { SubtitleLineProvider } from "@/features/parser/subtitleLine";

interface TranscriptLineWordsProps {
  text: string;
  offset: number;
  duration: number;
  /** English aligned with this line (prefills mining). */
  en?: string;
  lang: StudyLang;
  showFurigana: boolean;
  fontScale?: number;
  /** Japanese: open the full ichiran analysis of this line. */
  onBreakdown?: (text: string) => void;
}

/**
 * A transcript line opened into tappable words - the same words, card and
 * mining as the player line, with this line's own timing + English as the
 * tap context. Shared by the phone transcript and the desktop panel (it
 * replaced the desktop's separate "Sentence Breakdown" list, whose words
 * could only be hovered).
 */
export default function TranscriptLineWords({
  text, offset, duration, en, lang, showFurigana, fontScale = 0.8, onBreakdown,
}: TranscriptLineWordsProps) {
  return (
    <SubtitleLineProvider value={{ source: "video", offset, duration, en: en || undefined }}>
      <>
          <JapaneseTextParser
            inputText={text}
            inputMode="youtube"
            hideColorPicker
            standalone
            fontScale={fontScale}
            alwaysFurigana={showFurigana}
          />
          {onBreakdown && (
            <button
              type="button"
              onClick={() => onBreakdown(text)}
              className="mt-1 inline-flex items-center gap-1 text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
            >
              <Squares2X2Icon className="w-3.5 h-3.5" />
              Breakdown
            </button>
          )}
      </>
    </SubtitleLineProvider>
  );
}
