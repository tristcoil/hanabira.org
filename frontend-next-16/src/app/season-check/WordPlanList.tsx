"use client";

/**
 * The show's study list, behind one disclosure. Rows carry what makes a word
 * worth a card here - how many episodes it recurs in, a line from the show
 * that uses it - and, when there is a vocabulary to measure against, a
 * milestone row every batch: "after 25 words: 88%".
 */

import { Fragment } from "react";
import { CheckIcon, SpeakerWaveIcon } from "@heroicons/react/24/outline";
import type { WordGloss } from "@/features/readiness/lookup";
import { SEASON_BATCH, type SeasonPlanWord } from "@/features/readiness/season";
import { htmlLang, type StudyLang } from "@/lib/studyLang";

interface Props {
  words: SeasonPlanWord[];
  lang: StudyLang;
  episodeCount: number;
  glosses: Record<string, WordGloss>;
  examples: Record<string, string | undefined>;
  added: Set<string>;
  /** Show the "after N words: X%" rows (only meaningful with a vocabulary). */
  milestones: boolean;
}

function Reading({ reading, lang }: { reading?: string; lang: StudyLang }) {
  if (!reading) return null;
  
  return <span className="text-xs text-gray-500 dark:text-[#81a1c1]">{reading}</span>;
}

export default function WordPlanList({ words, lang, episodeCount, glosses, examples, added, milestones }: Props) {
  return (
    <ul className="divide-y divide-gray-200 dark:divide-[#4c566a] max-h-[calc(100vh-250px)] overflow-y-auto">
      {words.map((w, i) => {
        const gloss = glosses[w.word];
        const example = examples[w.word];
        const milestone = milestones && i > 0 && i % SEASON_BATCH === 0;
        return (
          <Fragment key={w.word}>
            {milestone && (
              <li className="px-4 sm:px-6 py-1.5 bg-gray-50 dark:bg-[#2e3440] text-xs text-gray-500 dark:text-[#81a1c1] tabular-nums">
                After {i} words: {Math.round(words[i - 1].cumulativePct)}%
              </li>
            )}
            <li className="px-4 sm:px-6 py-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-baseline gap-2 flex-wrap">
                  {(
                    <span lang={htmlLang(lang)} className="text-base text-gray-900 dark:text-[#eceff4]">
                      {w.word}
                    </span>
                  )}
                  <Reading reading={gloss?.reading} lang={lang} />
                  {added.has(w.word) && (
                    <CheckIcon className="w-4 h-4 text-green-700 dark:text-[#a3be8c]" aria-label="In your reviews" />
                  )}
                </div>
                {gloss?.gloss && (
                  <p className="text-xs text-gray-600 dark:text-[#d8dee9] line-clamp-1">{gloss.gloss}</p>
                )}
                {example && (
                  <p lang={htmlLang(lang)} className="mt-0.5 text-xs text-gray-400 dark:text-[#81a1c1] line-clamp-1">
                    {example}
                  </p>
                )}
              </div>
              <div className="shrink-0 flex items-center gap-3 text-xs text-gray-400 dark:text-[#81a1c1] tabular-nums">
                {episodeCount > 1 && (
                  <span title={`Appears in ${w.episodes} of ${episodeCount} episodes`}>
                    {w.episodes}/{episodeCount}
                  </span>
                )}
                <span title={`Said ${w.count} times`}>×{w.count}</span>
                {lang === "ja" && (
                  <button
                    type="button"
                    aria-label={`Play audio for ${w.word}`}
                    onClick={() => {
                      new Audio(`/d-api/v1/audio/v_${encodeURIComponent(w.word)}.mp3`).play().catch(() => {});
                    }}
                    className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
                  >
                    <SpeakerWaveIcon className="w-4 h-4" />
                  </button>
                )}
              </div>
            </li>
          </Fragment>
        );
      })}
    </ul>
  );
}
