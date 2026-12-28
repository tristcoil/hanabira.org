"use client";

/**
 * A coverage chip that opens the "close the gap" plan (BEST_ON_MARKET_INSIGHTS §2).
 *
 * The chip keeps looking exactly like the read-only chips around it - the row
 * stays calm - but it is a button, and one click reveals the smallest set of
 * words that lifts this content to the user's comprehensibility band.
 * `lang` (default Japanese) carries through to the stored measurement and
 * the plan.
 */

import { useEffect, useState, type ReactNode } from "react";
import CloseTheGapPanel from "./CloseTheGapPanel";
import {
  recordItemCoverage,
  displayDelta,
  baselineTooltip,
  isCoverageContentType,
  type CoverageBaseline,
} from "@/features/coverage/itemCoverage";
import type { StudyLang } from "@/lib/studyLang";

interface Props {
  chipTint: string;
  title: string;
  label: string;
  /** Before the label - e.g. a small level dot when the chip itself is quiet. */
  leading?: ReactNode;
  words: [string, number][];
  totalTokens: number;
  contentLabel: string;
  contentId: string;
  contentType?: string;
  /** Current coverage percent. When given, the chip records it and shows how
   *  much it has risen since this content was last opened (plan C3). */
  pct?: number;
  seenPct?: number;
  /** Human title, stored for later notification copy. Optional - several
   *  surfaces (the parser video flow) genuinely have no title to give. */
  contentTitle?: string;
  /** The content's study language (default Japanese). */
  lang?: StudyLang;
}

export default function CoverageChipWithGap({
  chipTint,
  title,
  label,
  leading,
  words,
  totalTokens,
  contentLabel,
  contentId,
  contentType = "content",
  pct,
  seenPct,
  contentTitle,
  lang = "ja",
}: Props) {
  const [open, setOpen] = useState(false);
  const [baseline, setBaseline] = useState<CoverageBaseline | null>(null);
  const canPlan = totalTokens > 0 && words.length > 0;

  // Record this measurement and pick up the baseline to compare it against.
  // recordItemCoverage dedupes per item per page session, so a re-render or a
  // re-tokenize costs nothing.
  useEffect(() => {
    if (pct === undefined || !isFinite(pct)) return;
    if (!contentId || !isCoverageContentType(contentType)) return;
    let cancelled = false;
    recordItemCoverage({
      contentType,
      contentId,
      label: contentTitle,
      pct,
      seenPct,
      uniqueTotal: words.length,
      lang,
    }).then((b) => {
      if (!cancelled) setBaseline(b);
    });
    return () => {
      cancelled = true;
    };
    // words.length only - the array identity changes on every recompute.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentType, contentId, contentTitle, pct, seenPct, words.length, lang]);

  const delta = pct === undefined ? null : displayDelta(pct, baseline);
  const deltaTitle = baselineTooltip(baseline);

  // One quiet suffix, never a second chip: the row has to stay calm. Only
  // up-moves render (see displayDelta) so an honest "I do not know this word"
  // is never punished with a red number.
  const deltaNode = delta === null ? null : (
    <span className="ml-1.5 text-green-700 dark:text-[#a3be8c]">
      ↑{delta}
    </span>
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  if (!canPlan) {
    return (
      <span
        className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium tabular-nums ${chipTint}`}
        title={deltaTitle ? `${title} - ${deltaTitle}` : title}
      >
        {leading}
        {label}
        {deltaNode}
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={
          deltaTitle
            ? `${title} - ${deltaTitle}. Click to see what closes the gap`
            : `${title} - click to see what closes the gap`
        }
        className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium tabular-nums transition-opacity hover:opacity-80 focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] ${chipTint}`}
      >
        {leading}
        {label}
        {deltaNode}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Close the gap"
        >
          <div
            className="fixed inset-0 bg-gray-500 dark:bg-black bg-opacity-75 dark:bg-opacity-80 transition-opacity"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div className="flex min-h-full items-center justify-center p-4">
            <div className="relative w-full sm:max-w-lg">
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="absolute -top-2 -right-2 z-10 w-8 h-8 flex items-center justify-center rounded-full bg-white dark:bg-[#434c5e] border border-gray-200 dark:border-[#4c566a] text-gray-500 dark:text-[#81a1c1] hover:text-gray-800 dark:hover:text-[#eceff4] shadow"
              >
                ×
              </button>
              <CloseTheGapPanel
                words={words}
                totalTokens={totalTokens}
                contentLabel={contentLabel}
                contentId={contentId}
                contentType={contentType}
                contentTitle={contentTitle}
                lang={lang}
                className="shadow-xl"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
