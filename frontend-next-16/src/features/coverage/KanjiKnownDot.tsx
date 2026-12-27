"use client";

/**
 * A kanji's state as one quiet 6px corner dot (Knowledge Everywhere P7).
 * Absolutely positioned (the parent must be `relative`), so it never shifts
 * the glyph and never tints the tile. Renders nothing for guests and for a
 * kanji with no state; due adds an accent ring, a leech a danger ring.
 *
 * Grids that already hold the plane pass `kk` so a page of tiles shares one
 * hook instead of mounting one per tile.
 */
import { useKnownKanji } from "./useKnownKanji";
import type { KnownKanji } from "./knownKanji";
import { KANJI_STATE_META, kanjiRingOf, kanjiStatusOf, kanjiStateTitle } from "./kanjiState";

function Dot({ char, kk, className }: { char: string; kk: KnownKanji | null; className: string }) {
  const status = kanjiStatusOf(kk, char);
  const ring = kanjiRingOf(kk, char);
  if (!status && !ring) return null;
  const title = kanjiStateTitle(kk, char) ?? undefined;
  return (
    <span
      role="img"
      aria-label={title}
      title={title}
      className={`absolute w-1.5 h-1.5 rounded-full pointer-events-none ${status ? KANJI_STATE_META[status].dot : ""} ${ring} ${className}`}
    />
  );
}

function OwnPlaneDot({ char, className }: { char: string; className: string }) {
  const kk = useKnownKanji();
  return <Dot char={char} kk={kk} className={className} />;
}

export default function KanjiKnownDot({
  char,
  kk,
  className = "top-1 right-1",
}: {
  char: string;
  /** The plane the parent already holds; omit to read it here. */
  kk?: KnownKanji | null;
  /** Corner placement; defaults to the top-right corner. */
  className?: string;
}) {
  if (kk !== undefined) return <Dot char={char} kk={kk} className={className} />;
  return <OwnPlaneDot char={char} className={className} />;
}
