"use client";

import { BookOpenIcon, TrashIcon } from "@heroicons/react/24/outline";
import type { BookMeta, ProgressRecord } from "@/features/epub/db";

interface Props {
  book: BookMeta;
  progress?: ProgressRecord;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  /** Coverage tokenPct (0–100) from cached scan + known words; null/undefined = no badge. */
  coveragePct?: number | null;
  /** Additive "warming up" share from Quick Vocab flips (0 = none). */
  coverageSeenPct?: number;
  /** Highlight as the library's comprehensible-input sweet spot. */
  bestNextRead?: boolean;
}

/** Coverage badge color by rounded percent (so text and tint always agree). */
function coverageBadgeClass(pct: number): string {
  if (pct >= 95) return "bg-[#a3be8c]/90 text-white";
  if (pct >= 85) return "bg-[#5e81ac]/90 text-white";
  if (pct >= 70) return "bg-[#ebcb8b]/90 text-gray-900";
  return "bg-[#d08770]/90 text-white";
}

export default function EpubLibraryCard({
  book,
  progress,
  onOpen,
  onDelete,
  coveragePct,
  coverageSeenPct = 0,
  bestNextRead,
}: Props) {
  const pct = progress?.pct ?? 0;
  const covPct = coveragePct == null ? null : Math.round(coveragePct);
  const covSeen = Math.round(coverageSeenPct);
  return (
    <div className="group relative flex flex-col rounded-xl overflow-hidden shadow-sm hover:shadow-lg transition-all hover:-translate-y-0.5 bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a]">
      <button
        onClick={() => onOpen(book.id)}
        className="text-left flex flex-col cursor-pointer"
        aria-label={`Open ${book.title}`}
      >
        <div className="aspect-[3/4] w-full overflow-hidden bg-gray-100 dark:bg-[#2e3440] flex items-center justify-center relative">
          {book.coverDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={book.coverDataUrl} alt={book.title} className="w-full h-full object-cover" />
          ) : (
            <BookOpenIcon className="h-12 w-12 text-gray-300 dark:text-[#4c566a]" />
          )}
          {book.isExample && (
            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-medium text-[#5e81ac] dark:text-[#88c0d0] bg-white/85 dark:bg-[#2e3440]/85 backdrop-blur-sm">
              Sample
            </span>
          )}
          {covPct != null && (
            <span
              title={
                covSeen >= 1
                  ? `You know ${covPct}% of this book's words \u00b7 +${covSeen}% warming up from your Quick Vocab flips`
                  : `You know ${covPct}% of this book's words`
              }
              className={`absolute top-2 right-2 px-2 py-1 rounded-md text-xs font-medium group-hover:opacity-0 transition-opacity ${coverageBadgeClass(covPct)}`}
            >
              {covPct}%
              {covSeen >= 1 && <span className="ml-1 opacity-80">+{covSeen}</span>}
            </span>
          )}
          {bestNextRead && (
            <span className="absolute bottom-2 left-2 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-blue-50 dark:bg-[#5e81ac]/30 border border-blue-400 dark:border-[#5e81ac] text-blue-700 dark:text-[#88c0d0] backdrop-blur-sm">
              Best next read
            </span>
          )}
          {pct > 0 && (
            <div className="absolute inset-x-0 bottom-0 h-1 bg-black/15 dark:bg-black/30">
              <div
                className="h-full bg-[#5e81ac] dark:bg-[#88c0d0]"
                style={{ width: `${Math.min(100, pct)}%` }}
              />
            </div>
          )}
        </div>
        <div className="p-3">
          <h3 className="text-sm font-semibold line-clamp-2 text-gray-900 dark:text-[#eceff4]">
            {book.title}
          </h3>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <p className="text-xs text-gray-500 dark:text-[#81a1c1] line-clamp-1">{book.author}</p>
            {pct > 0 && (
              <span className="flex-shrink-0 text-[10px] tabular-nums text-[#5e81ac] dark:text-[#88c0d0] font-medium">
                {pct >= 99.5 ? "Done" : `${Math.round(pct)}%`}
              </span>
            )}
          </div>
        </div>
      </button>
      <button
        onClick={() => onDelete(book.id)}
        aria-label="Remove book"
        className="absolute top-2 right-2 p-1.5 rounded-md bg-white/80 dark:bg-[#2e3440]/80 text-gray-400 dark:text-[#81a1c1] opacity-0 group-hover:opacity-100 hover:text-red-500 dark:hover:text-[#bf616a] transition-opacity"
      >
        <TrashIcon className="h-4 w-4" />
      </button>
    </div>
  );
}
