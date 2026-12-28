"use client";

// One paragraph of Japanese reading text. When word segmentation is available
// (precomputed server-side via ichiran) each word is tappable for an inline
// dictionary lookup, while per-kanji furigana from d-api ruby HTML is kept via
// token↔ruby alignment. Falls back to the plain furigana rendering whenever
// segmentation is missing or cannot be aligned.

import React, { useMemo } from "react";
import parse from "html-react-parser";
import { kanjiJlptLevel } from "@/data/kanjiJlptLevels";
import {
  alignTokensWithRuby,
  filterRubyHtml,
  rubyNeeded,
  type FuriganaMode,
  type RubyPiece,
  type SegToken,
} from "@/utils/readingSegmentation";

interface ReadingParagraphProps {
  text: string;
  furiganaHtml?: string;
  tokens?: SegToken[];
  furiganaMode: FuriganaMode;
  userLevel: number;
  /** Personal known-kanji set - powers the "known" furigana mode. */
  knownKanji?: Set<string>;
  tapWords: boolean;
  onWordTap?: (token: SegToken) => void;
  /** When set, words it returns true for get the soft new-word tint. */
  isNewWord?: (token: SegToken) => boolean;
  /** Tint classes for new words (from HIGHLIGHT_TINTS). */
  newWordClass?: string;
  className?: string;
  style?: React.CSSProperties;
  /** Element to render as. Use "span" to place tappable text inside a heading,
   *  where a <p> would be invalid. Defaults to "p". */
  as?: React.ElementType;
}

export default function ReadingParagraph({
  text,
  furiganaHtml,
  tokens,
  furiganaMode,
  userLevel,
  knownKanji,
  tapWords,
  onWordTap,
  isNewWord,
  newWordClass,
  className,
  style,
  as: Tag = "p",
}: ReadingParagraphProps) {
  const aligned = useMemo(() => {
    if (!tapWords || !tokens?.length) return null;
    return alignTokensWithRuby(furiganaHtml ?? text, tokens);
  }, [tapWords, tokens, furiganaHtml, text]);

  const renderPieces = (pieces: RubyPiece[]) =>
    pieces.map((piece, i) =>
      piece.rt && rubyNeeded(piece.text, furiganaMode, userLevel, kanjiJlptLevel, knownKanji) ? (
        <ruby key={i}>
          {piece.text}
          <rp>(</rp>
          <rt>{piece.rt}</rt>
          <rp>)</rp>
        </ruby>
      ) : (
        <React.Fragment key={i}>{piece.text}</React.Fragment>
      )
    );

  if (aligned && tokens) {
    return (
      <Tag className={className} style={style}>
        {aligned.map((seg, i) =>
          seg.tokenIndex !== null && onWordTap ? (
            <span
              key={i}
              role="button"
              tabIndex={0}
              onClick={() => onWordTap(tokens[seg.tokenIndex!])}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onWordTap(tokens[seg.tokenIndex!]);
                }
              }}
              className={`cursor-pointer rounded-sm decoration-dotted underline-offset-4 hover:underline hover:bg-[#88c0d0]/20 dark:hover:bg-[#88c0d0]/20 transition-colors ${
                isNewWord?.(tokens[seg.tokenIndex!]) ? (newWordClass ?? "") : ""
              }`}
            >
              {renderPieces(seg.pieces)}
            </span>
          ) : (
            <React.Fragment key={i}>{renderPieces(seg.pieces)}</React.Fragment>
          )
        )}
      </Tag>
    );
  }

  // Fallback: plain (non-tappable) text with level-filtered furigana.
  return (
    <Tag className={className} style={style}>
      {furiganaHtml
        ? parse(filterRubyHtml(furiganaHtml, furiganaMode, userLevel, kanjiJlptLevel, knownKanji))
        : text}
    </Tag>
  );
}
