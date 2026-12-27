"use client";

/**
 * The hero's tools, one row under the glyph: hear the reading, play the
 * stroke order in place of the glyph, practise writing it. The stroke order
 * overlays the glyph box (h-40, the parent is `relative`) so the server-rendered
 * glyph stays the page's h1. Strokes: KanjiVG via d-api.
 */
import { useState } from "react";
import Link from "next/link";
import { PencilIcon, PlayIcon, XMarkIcon } from "@heroicons/react/24/outline";
import KanjiStrokeAnimation from "@/components/KanjiStrokeAnimation";
import AudioButton from "@/components/flashcards/AudioButton";

const tool =
  "inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium text-gray-500 dark:text-[#81a1c1] hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-[#4c566a] dark:hover:text-[#88c0d0] transition-colors";

export default function KanjiStrokePlayer({ character, audio }: { character: string; audio?: string }) {
  const [run, setRun] = useState(0);
  return (
    <>
      {run > 0 && (
        <div className="absolute inset-x-0 top-0 h-40 flex items-center justify-center bg-gray-50 dark:bg-[#2e3440]">
          <KanjiStrokeAnimation key={run} character={character} size={152} autoPlay showControls={false} />
        </div>
      )}
      <div className="mt-3 flex items-center justify-center gap-1">
        <AudioButton src={audio} size="sm" label={`Hear ${character}`} />
        <button type="button" onClick={() => setRun((r) => r + 1)} className={tool}>
          <PlayIcon className="w-4 h-4" aria-hidden="true" />
          {run > 0 ? "Replay" : "Stroke order"}
        </button>
        {run > 0 ? (
          <button type="button" onClick={() => setRun(0)} className={tool} aria-label="Close stroke order">
            <XMarkIcon className="w-4 h-4" aria-hidden="true" />
          </button>
        ) : (
          <Link href={`/japanese/drawing?kanji=${encodeURIComponent(character)}`} className={tool} aria-label={`Practise writing ${character}`} title="Practise writing">
            <PencilIcon className="w-4 h-4" aria-hidden="true" />
          </Link>
        )}
      </div>
    </>
  );
}
