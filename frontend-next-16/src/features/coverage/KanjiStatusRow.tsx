"use client";

import Link from "next/link";
import { extractKanji } from "./knownKanji";
import { useKnownKanji } from "./useKnownKanji";
import { KANJI_NEUTRAL, KANJI_STATE_META, kanjiRingOf, kanjiStatusOf, kanjiStateTitle } from "./kanjiState";
import { kanjiJlptLevel } from "@/data/kanjiJlptLevels";

interface KanjiStatusRowProps {
  /** Word or short text whose kanji should be shown. */
  word: string;
  /** Tiny leading label; pass "" to hide it. */
  label?: string;
  className?: string;
  /**
   * When set, chips become buttons that call this instead of linking to
   * /kanji/<char>. Used inside the flashcard review modal, where navigating
   * away would end the SRS session.
   */
  onKanjiClick?: (character: string) => void;
}

/**
 * Compact per-kanji status chips for a vocabulary word: each kanji rendered
 * as a small glyph chip, tinted by the user's unified kanji knowledge
 * (flashcard decks, drawing declarations). Chips link to
 * /kanji/<char> when that page exists (JLPT set), otherwise render as plain
 * chips. Anonymous users see neutral chips - still useful as navigation.
 * Renders nothing when the word contains no kanji.
 */
export default function KanjiStatusRow({
  word,
  label = "Kanji",
  className = "",
  onKanjiClick,
}: KanjiStatusRowProps) {
  const kk = useKnownKanji();
  const chars = extractKanji(word);
  if (chars.length === 0) return null;

  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${className}`}>
      {label && (
        <span className="text-[10px] uppercase tracking-wide text-gray-400 dark:text-[#81a1c1]">
          {label}
        </span>
      )}
      {chars.map((ch) => {
        const status = kanjiStatusOf(kk, ch);
        const suffix = kanjiStateTitle(kk, ch);
        const chipClasses = `${status ? KANJI_STATE_META[status].chip : KANJI_NEUTRAL.chip} ${kanjiRingOf(kk, ch)}`;
        const chip = (
          <span
            className={`w-7 h-7 flex items-center justify-center rounded-md border text-base leading-none transition-colors ${chipClasses}`}
          >
            {ch}
          </span>
        );
        // The peek callback works for any character (kanjidic covers more
        // than the JLPT sets that have a /kanji page), so it isn't gated.
        return onKanjiClick ? (
          <button
            key={ch}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onKanjiClick(ch);
            }}
            title={suffix ? `${ch} · ${suffix} - kanji details` : `${ch} - kanji details`}
            className="shrink-0"
          >
            {chip}
          </button>
        ) : kanjiJlptLevel(ch) !== null ? (
          <Link
            key={ch}
            href={`/kanji/${encodeURIComponent(ch)}`}
            title={suffix ? `${ch} · ${suffix} - view kanji page` : `${ch} - view kanji page`}
            className="shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            {chip}
          </Link>
        ) : (
          <span key={ch} title={suffix ? `${ch} · ${suffix}` : ch} className="shrink-0">
            {chip}
          </span>
        );
      })}
    </div>
  );
}
