"use client";

import React, { createContext, useCallback, useContext } from "react";
import { useParserStore, type ClickedLine } from "@/features/parser/store";
import { useReadingStatistics } from "@/components-parser/ReadingStatistics";
import { addToWordHistory } from "@/components-parser/RecentWords";
import type { MiningLineInfo } from "./miningContext";

/** Timing + aligned English for the line a word engine is rendering. */
export type SubtitleLineInfo = MiningLineInfo;

const SubtitleLineContext = createContext<SubtitleLineInfo | null>(null);

/**
 * The player (and each transcript row) wraps its word engine in this, so a
 * tap in ANY engine - Quick, Precise, AI - records the same line
 * context. Hosts without one (text reader, EPUB) are treated as text.
 */
export function SubtitleLineProvider({ value, children }: { value: SubtitleLineInfo; children: React.ReactNode }) {
  return <SubtitleLineContext.Provider value={value}>{children}</SubtitleLineContext.Provider>;
}

/**
 * Engine side of the tap contract: `markTap(i)` records which word of which
 * line was tapped (call it right before selectWord), and
 * `selectedIndex` is the word to ring while its card is open.
 */
export function useLineTap(lineText: string, infoOverride?: SubtitleLineInfo) {
  const ctxInfo = useContext(SubtitleLineContext);
  const info = infoOverride ?? ctxInfo;
  const setClickedLine = useParserStore((s) => s.setClickedLine);
  const selectedIndex = useParserStore((s) =>
    s.showWordModal && s.clickedLine && s.clickedLine.text === lineText ? s.clickedLine.wordIndex : -1,
  );
  const markTap = useCallback(
    (wordIndex: number) => {
      const line: ClickedLine = { text: lineText, wordIndex, ...(info ?? { source: "text" as const }) };
      setClickedLine(line);
    },
    [info, lineText, setClickedLine],
  );
  return { markTap, selectedIndex };
}

/** Reading stats + word history + Recent tab, for a word tapped in any engine. */
export function useWordLookupRecorder() {
  const { trackWordLookup } = useReadingStatistics();
  const addRecentWord = useParserStore((s) => s.addRecentWord);
  return useCallback(
    (original: string, dictionary: string, reading: string) => {
      try {
        trackWordLookup(original);
        addToWordHistory(original, dictionary, reading);
        addRecentWord(original, dictionary, reading);
      } catch {
        /* stats are best-effort */
      }
    },
    [trackWordLookup, addRecentWord],
  );
}
