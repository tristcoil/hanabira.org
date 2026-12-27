"use client";

import React from "react";
import CharTile from "./CharTile";

export interface GridCell {
  char: string;
  romaji: string;
  sub?: string;
  mnemonic?: string;
  audioUrl?: string;
  audioFallbackUrl?: string;
}

export interface GridRow {
  label: string;
  cells: (GridCell | null)[];
}

interface ScriptGridProps {
  colHeaders?: string[];
  rows: GridRow[];
  revealed: boolean;
  known?: Set<string>;
  onToggleKnown?: (char: string) => void;
  onStrokes?: (char: string) => void;
  searchFilter?: string;
}

function matches(cell: GridCell, filter: string): boolean {
  const f = filter.toLowerCase();
  return (
    cell.char.includes(filter) ||
    cell.romaji.toLowerCase().includes(f) ||
    (cell.sub || "").toLowerCase().includes(f)
  );
}

/**
 * The canonical script chart (gojūon / jamo table): column headers for vowels,
 * row labels for consonants. Keeps its shape under search - non-matching tiles
 * dim instead of disappearing. Scrolls horizontally inside itself on very
 * narrow phones.
 *
 * overflow-x-auto alone computes overflow-y to auto too, and the tiles'
 * corner badges poke 6px below the last row, so the chart became a tiny
 * vertical scroller that captured whole wheel/trackpad gestures (Chrome
 * latches a gesture to the scroller it starts over) and the page would not
 * move. overflow-y-hidden + pb-2 (room for the badges) keeps every vertical
 * gesture on the page.
 */
const ScriptGrid: React.FC<ScriptGridProps> = ({
  colHeaders,
  rows,
  revealed,
  known,
  onToggleKnown,
  onStrokes,
  searchFilter = "",
}) => {
  const colCount = Math.max(...rows.map((r) => r.cells.length));

  return (
    <div className="overflow-x-auto overflow-y-hidden -mx-1 px-1 pt-2 pb-2">
      <div
        className="grid gap-1 sm:gap-2 w-max sm:w-full min-w-0 mx-auto"
        style={{ gridTemplateColumns: `1.25rem repeat(${colCount}, minmax(3.25rem, 1fr))` }}
      >
        {colHeaders && (
          <>
            <div />
            {colHeaders.map((h) => (
              <div
                key={h}
                className="text-center text-xs font-semibold text-gray-400 dark:text-[#81a1c1] pb-1"
              >
                {h}
              </div>
            ))}
          </>
        )}
        {rows.map((row, ri) => (
          <React.Fragment key={`${row.label}-${ri}`}>
            <div className="flex items-center justify-center text-xs font-semibold text-gray-400 dark:text-[#81a1c1]">
              {row.label}
            </div>
            {Array.from({ length: colCount }).map((_, ci) => {
              const cell = row.cells[ci] ?? null;
              if (!cell) return <div key={ci} />;
              return (
                <div key={ci} className="flex justify-center">
                  <CharTile
                    char={cell.char}
                    romaji={cell.romaji}
                    sub={cell.sub}
                    mnemonic={cell.mnemonic}
                    audioUrl={cell.audioUrl}
                    audioFallbackUrl={cell.audioFallbackUrl}
                    revealed={revealed}
                    known={known?.has(cell.char)}
                    onToggleKnown={onToggleKnown ? () => onToggleKnown(cell.char) : undefined}
                    onStrokes={onStrokes ? () => onStrokes(cell.char) : undefined}
                    dimmed={searchFilter !== "" && !matches(cell, searchFilter)}
                  />
                </div>
              );
            })}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};

export default ScriptGrid;
