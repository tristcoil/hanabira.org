"use client";

/**
 * "Almost ready" (IDENTITY_AND_COVERAGE plan E3): things the learner has
 * personally opened that sit just under their own comprehension target -
 * one short plan from crossing the line. The highest-intent shelf on the
 * page, and it costs nothing new: it is the per-item coverage history the
 * chips already write, read back.
 *
 * Secondary to "Just right" by design (that shelf is the page's bonsai), so
 * it is a calm list, not a card grid. One study language at a time (`lang`,
 * default Japanese).
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import {
  fetchRecentItems,
  contentHref,
  bareContentId,
  displayDelta,
  type RecentItem,
} from "@/features/coverage/itemCoverage";
import type { StudyLang } from "@/lib/studyLang";

/** Points below the target that still count as "almost". */
const REACH = 8;
/** One item is a coincidence; two is a shelf. */
const MIN_ITEMS = 2;
const MAX_ITEMS = 6;

const FALLBACK_TITLE: Record<string, string> = {
  video: "A video you opened",
  book: "A book you opened",
  manga: "A manga volume you opened",
  reading: "A story you opened",
  text: "A text you pasted",
  subtitle: "A show you checked",
  stream: "An episode you watched",
};

export default function AlmostReadyShelf({
  ideal,
  titleFor,
  excludeIds,
  lang = "ja",
}: {
  /** The learner's personal comprehension target, in percent. */
  ideal: number;
  /** Resolve a title the store does not have (e.g. from the video catalog). */
  titleFor?: (contentType: string, bareId: string) => string | undefined;
  /** Bare ids already shown on the main shelves - never show one twice. */
  excludeIds?: Set<string>;
  /** The shelf's study language (default Japanese). */
  lang?: StudyLang;
}) {
  const [items, setItems] = useState<RecentItem[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchRecentItems(lang).then((rows) => {
      // older servers ignore ?lang=; rows without a lang are Japanese
      if (!cancelled) setItems(rows.filter((i) => (i.lang ?? "ja") === lang));
    });
    return () => {
      cancelled = true;
    };
  }, [lang]);

  if (!items) return null;

  const ready = items
    .filter((i) => i.pct >= ideal - REACH && i.pct < ideal)
    .filter((i) => !excludeIds?.has(bareContentId(i.contentType, i.contentId)))
    .sort((a, b) => b.pct - a.pct)
    .slice(0, MAX_ITEMS);

  if (ready.length < MIN_ITEMS) return null;

  return (
    <section className="mb-8">
      <div className="mb-3">
        <h2 className="text-xl font-bold text-gray-900 dark:text-[#eceff4]">Almost ready</h2>
        <p className="text-sm text-gray-500 dark:text-[#81a1c1]">
          Things you opened that are one short plan from your {Math.round(ideal)}% target
        </p>
      </div>
      <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden divide-y divide-gray-200 dark:divide-[#4c566a]">
        {ready.map((i) => {
          const bare = bareContentId(i.contentType, i.contentId);
          const title = i.label || titleFor?.(i.contentType, bare) || FALLBACK_TITLE[i.contentType] || "Something you opened";
          const delta = displayDelta(i.pct, { prevPct: i.prevPct, prevAt: null });
          const toGo = Math.max(1, Math.round(ideal - i.pct));
          const href = contentHref(i.contentType, i.contentId, lang);
          return (
            <Link
              key={`${i.contentType}:${i.contentId}`}
              href={href}
              // Netflix / Disney+ episodes open on the service, in a new tab.
              {...(href.startsWith("https://") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
            >
              <div className="min-w-0">
                <p className="text-sm text-gray-900 dark:text-[#eceff4] truncate">{title}</p>
                <p className="text-xs text-gray-500 dark:text-[#81a1c1] tabular-nums">
                  {toGo} point{toGo === 1 ? "" : "s"} to go
                  {delta !== null && (
                    <span className="ml-1.5 text-green-700 dark:text-[#a3be8c]">↑{delta} since last time</span>
                  )}
                </p>
              </div>
              <span className="shrink-0 inline-flex items-center gap-2">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium tabular-nums bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0]">
                  {Math.round(i.pct)}%
                </span>
                <ArrowRightIcon className="w-4 h-4 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
