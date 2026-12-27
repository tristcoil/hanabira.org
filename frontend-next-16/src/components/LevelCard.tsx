"use client";

/**
 * The level's home (IDENTITY_AND_COVERAGE plan B5) - the one card on the
 * Progress view that gets the visual care. Hero glyph is the band character,
 * the brand's strongest and cheapest visual; everything else on the page
 * recedes to concrete.
 *
 * Two numbers, deliberately labelled: "proven" is what the level counts and
 * what strangers see; "known" (when larger) includes imports and is private.
 * Saying both once here is what lets every other surface show only one.
 */

import Link from "next/link";
import { useLevel } from "@/hooks/useLevel";
import { bandFor, LEVEL_BANDS } from "@/features/quest/level";
import { shareCardPagePath } from "@/data/shareCards";

const DIVISOR = 6; // level = floor(sqrt(words / 6)); see features/quest/level.ts

export default function LevelCard() {
  const { data, loading } = useLevel();

  if (loading && !data) return null;

  if (!data) {
    return (
      <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
        <div className="px-4 py-5 sm:p-6">
          <p className="text-sm text-gray-500 dark:text-[#81a1c1] italic">
            Your level appears after your first study day - it counts the words you have
            proven here.
          </p>
        </div>
      </div>
    );
  }

  const band = bandFor(data.level);
  const floor = DIVISOR * data.level * data.level;
  const ceil = DIVISOR * (data.level + 1) * (data.level + 1);
  const atCap = data.toNextLevel === null;
  const progress = atCap ? 100 : Math.min(100, Math.max(0, ((data.provenWords - floor) / (ceil - floor)) * 100));
  const nextBand = LEVEL_BANDS.find((b) => b.from > data.level);

  return (
    <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
      <div className="px-4 py-5 sm:p-6 grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-1 flex flex-col items-center justify-center bg-gray-50 dark:bg-[#2e3440] rounded-lg p-6">
          <div className="text-8xl font-bold text-indigo-600 dark:text-[#88c0d0]" aria-hidden="true">
            {band.jp}
          </div>
          <div className="mt-2 text-lg text-gray-700 dark:text-[#d8dee9]">
            {band.romaji}
            <span className="ml-1.5 text-sm text-gray-500 dark:text-[#81a1c1]">{band.en}</span>
          </div>
        </div>

        <div className="md:col-span-2 flex flex-col justify-center">
          <h3 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4] tabular-nums">
            Level {data.level}
            {data.peakLevel > data.level && (
              <span
                className="ml-2 text-sm font-normal text-gray-500 dark:text-[#81a1c1]"
                title="Your highest level so far - today's count is lower because you marked some words unknown, which is the honest thing to do"
              >
                peak {data.peakLevel}
              </span>
            )}
          </h3>
          <p className="mt-1 text-sm text-gray-700 dark:text-[#d8dee9] tabular-nums">
            {data.provenWords.toLocaleString()} words proven on Hanabira
            {data.knownWords !== null && data.knownWords > data.provenWords && (
              <span
                className="text-gray-500 dark:text-[#81a1c1]"
                title="Includes words you imported or declared in bulk. They count for coverage, not for your level."
              >
                {" "}· {data.knownWords.toLocaleString()} known incl. imports
              </span>
            )}
          </p>

          <div className="mt-4">
            <div
              className="h-2 w-full rounded-full bg-gray-100 dark:bg-[#434c5e] overflow-hidden"
              role="progressbar"
              aria-valuenow={Math.round(progress)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={atCap ? "Level cap reached" : `Progress to level ${data.level + 1}`}
            >
              <div
                className="h-full rounded-full bg-indigo-600 dark:bg-[#88c0d0] transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-gray-500 dark:text-[#81a1c1] tabular-nums">
              {atCap
                ? "Level 60 - the cap. There is nowhere higher to go."
                : `${data.toNextLevel!.toLocaleString()} words to Level ${data.level + 1}`}
              {!atCap && nextBand && nextBand.from === data.level + 1 && (
                <span> · that is {nextBand.jp} {nextBand.romaji}</span>
              )}
            </p>
          </div>

          <div className="mt-4 flex items-center justify-between gap-4">
            <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
              Your level is your vocabulary. There is no XP.
            </p>
            {data.level >= 1 && (
              <Link
                href={shareCardPagePath({
                  type: "level_up",
                  level: data.level,
                  words: Math.max(1, data.provenWords),
                })}
                className="shrink-0 text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
              >
                Share →
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
