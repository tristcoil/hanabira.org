"use client";

// Side-by-side look-alike kanji drawn from KanjiVG strokes. With the diff on,
// shared strokes recede and the strokes that tell the kanji apart draw
// themselves in the accent colour - once on load (the page's one moving
// thing), and again whenever a glyph is tapped. Stroke data and diff indices
// are baked at build time (scripts/confusables/build-mixups.mts).

import { useCallback, useEffect, useState } from "react";
import { EyeIcon, EyeSlashIcon } from "@heroicons/react/24/outline";

export interface StrokeDiffMember {
  text: string;
  meaning: string;
  paths: string[];
  diff: number[];
}

export default function StrokeDiff({ members }: { members: StrokeDiffMember[] }) {
  const [showDiff, setShowDiff] = useState(true);
  const [drawn, setDrawn] = useState(false);
  const [reduced, setReduced] = useState(false);

  const replay = useCallback(() => {
    setDrawn(false);
    // Two frames: let the browser paint the undrawn state before animating.
    requestAnimationFrame(() => requestAnimationFrame(() => setDrawn(true)));
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const t = window.setTimeout(replay, 350);
    return () => window.clearTimeout(t);
  }, [replay]);

  const size = members.length >= 4 ? "w-[4.5rem] h-[4.5rem] sm:w-28 sm:h-28" : "w-24 h-24 sm:w-32 sm:h-32";

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setShowDiff((v) => !v);
          if (!showDiff) replay();
        }}
        aria-pressed={showDiff}
        aria-label={showDiff ? "Hide the difference" : "Show the difference"}
        title={showDiff ? "Hide the difference" : "Show the difference"}
        className="absolute top-0 right-0 p-1.5 rounded-md text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
      >
        {showDiff ? <EyeIcon className="w-5 h-5" /> : <EyeSlashIcon className="w-5 h-5" />}
      </button>
      <div className="flex items-start justify-center gap-3 sm:gap-8 pt-2">
        {members.map((m) => {
          const hot = new Set(m.diff);
          return (
            <button
              key={m.text}
              type="button"
              onClick={() => showDiff && replay()}
              className="flex flex-col items-center rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
              aria-label={`${m.text} - ${m.meaning}`}
              lang="ja"
            >
              <svg viewBox="0 0 109 109" className={size} fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {m.paths.map((d, i) => {
                  const isHot = showDiff && hot.has(i);
                  const color = !showDiff
                    ? "stroke-gray-900 dark:stroke-[#eceff4]"
                    : isHot
                      ? "stroke-indigo-600 dark:stroke-[#88c0d0]"
                      : "stroke-gray-300 dark:stroke-[#4c566a]";
                  const animate = isHot && !reduced;
                  return (
                    <path
                      key={i}
                      d={d}
                      pathLength={1}
                      strokeWidth={isHot ? 5 : 4}
                      className={`${color} transition-colors duration-300`}
                      style={
                        animate
                          ? {
                              strokeDasharray: 1,
                              strokeDashoffset: drawn ? 0 : 1,
                              transition: drawn ? `stroke-dashoffset 550ms ease-out ${m.diff.indexOf(i) * 180}ms` : "none",
                            }
                          : undefined
                      }
                    />
                  );
                })}
              </svg>
              <span className="mt-1 text-xs sm:text-sm text-gray-600 dark:text-[#d8dee9]" lang="en">
                {m.meaning}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
