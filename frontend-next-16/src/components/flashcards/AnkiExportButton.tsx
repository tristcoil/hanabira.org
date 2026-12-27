"use client";

import { ArrowDownTrayIcon } from "@heroicons/react/24/outline";
import { ankiSpecKey, useAnkiExport, type AnkiExportSpec } from "./ankiExport";

/**
 * The quiet "Anki" action on a deck tile: muted until pointed at, so a grid
 * of tiles still reads as decks to study, with export one tap away.
 */
export default function AnkiExportButton({ spec }: { spec: AnkiExportSpec }) {
  const { exportDeck, busyKey } = useAnkiExport();
  const busy = busyKey === ankiSpecKey(spec);
  return (
    <button
      type="button"
      onClick={() => void exportDeck(spec)}
      disabled={busy}
      aria-label={busy ? `Preparing ${spec.deck} for Anki` : `Export ${spec.deck} to Anki`}
      title="Export to Anki (.apkg with pictures and audio)"
      className="inline-flex min-h-8 items-center gap-1 rounded-md bg-white/80 px-2 py-1 text-xs font-medium text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-wait dark:bg-[#3b4252]/80 dark:text-[#81a1c1] dark:hover:bg-[#434c5e] dark:hover:text-[#88c0d0] dark:focus:ring-[#88c0d0]"
    >
      <ArrowDownTrayIcon className={`h-3.5 w-3.5 ${busy ? "animate-pulse" : ""}`} aria-hidden="true" />
      {busy ? "Preparing…" : "Anki"}
    </button>
  );
}
