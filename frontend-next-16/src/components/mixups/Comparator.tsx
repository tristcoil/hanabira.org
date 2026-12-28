"use client";

// The blink comparator: every member drawn in the SAME frame, shown one at a
// time. Astronomers found moving objects this way - flip between two plates
// and whatever differs jumps while everything else holds still. Shared
// strokes barely move; the strokes that tell the kanji apart (accent colour)
// appear to jump. Tapping a member pins it; reduced motion starts paused.
// Members without stroke paths (the hub, which ships no stroke data) blink
// as Mincho glyphs instead.

import { useEffect, useState } from "react";
import { PauseIcon, PlayIcon } from "@heroicons/react/24/solid";
import { mincho } from "./fonts";
import type { StrokeDiffMember } from "./StrokeDiff";

const HOLD_MS = 1200;

/** `cycles`: blink this many rounds, then rest on the first member (the hub's
 *  calm default); omitted, it blinks until paused. */
export default function Comparator({ members, cycles }: { members: StrokeDiffMember[]; cycles?: number }) {
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(false);
  }, []);

  useEffect(() => {
    if (!playing) return;
    let flips = 0;
    const t = window.setInterval(() => {
      flips += 1;
      setActive((i) => (i + 1) % members.length);
      if (cycles && flips >= cycles * members.length) setPlaying(false);
    }, HOLD_MS);
    return () => window.clearInterval(t);
  }, [playing, members.length, cycles]);

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-44 h-44 sm:w-56 sm:h-56">
        {members.map((m, idx) => {
          const hot = new Set(m.diff);
          if (!m.paths.length) {
            return (
              <span
                key={m.text}
                lang="ja"
                aria-hidden={idx !== active}
                className={`absolute inset-0 flex items-center justify-center leading-none font-bold text-[8rem] sm:text-[10rem] text-gray-900 dark:text-[#eceff4] transition-opacity duration-200 ${mincho.className} ${
                  idx === active ? "opacity-100" : "opacity-0"
                }`}
              >
                {m.text}
              </span>
            );
          }
          return (
            <svg
              key={m.text}
              viewBox="0 0 109 109"
              className={`absolute inset-0 w-full h-full transition-opacity duration-200 ${idx === active ? "opacity-100" : "opacity-0"}`}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden={idx !== active}
              role="img"
              aria-label={`${m.text} - ${m.meaning}`}
            >
              {m.paths.map((d, i) => (
                <path
                  key={i}
                  d={d}
                  strokeWidth={hot.has(i) ? 5 : 4}
                  className={hot.has(i) ? "stroke-indigo-600 dark:stroke-[#88c0d0]" : "stroke-gray-900 dark:stroke-[#eceff4]"}
                />
              ))}
            </svg>
          );
        })}
      </div>

      {/* The caption blinks with the frame; announced only once the learner has pinned a member. */}
      <p className="mt-2 h-5 text-sm text-gray-600 dark:text-[#d8dee9]" aria-live={playing ? "off" : "polite"}>
        {members[active]?.meaning}
      </p>

      <div className="mt-3 flex items-center justify-center gap-2">
        {members.map((m, idx) => (
          <button
            key={m.text}
            type="button"
            onClick={() => {
              setActive(idx);
              setPlaying(false);
            }}
            aria-pressed={idx === active}
            aria-label={`${m.text} - ${m.meaning}`}
            title={m.meaning}
            lang="ja"
            className={`w-10 h-10 inline-flex items-center justify-center rounded-md border text-xl transition-colors ${
              idx === active
                ? "border-indigo-300 dark:border-[#5e81ac] bg-indigo-50 dark:bg-[#5e81ac]/30 text-gray-900 dark:text-[#eceff4]"
                : "border-gray-200 dark:border-[#4c566a] text-gray-500 dark:text-[#81a1c1] hover:border-indigo-200 dark:hover:border-[#5e81ac]"
            }`}
          >
            {m.text}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          aria-label={playing ? "Pause" : "Blink between them"}
          title={playing ? "Pause" : "Blink between them"}
          className="p-1.5 rounded-md text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
        >
          {playing ? <PauseIcon className="w-4 h-4" /> : <PlayIcon className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}
