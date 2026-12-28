"use client";

import { useCallback, useRef, useState } from "react";
import { MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { useEpubStore } from "@/features/epub/store";
import { getChapterPages, type ChapterPage } from "@/features/epub/parseEpub";

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

interface Hit {
  chapterIndex: number;
  chapterLabel: string;
  page: number;
  snippet: string;
}

export default function EpubSearchModal({ isOpen, onClose }: Props) {
  const currentBook = useEpubStore((s) => s.currentBook);
  const selectChapter = useEpubStore((s) => s.selectChapter);
  const setPage = useEpubStore((s) => s.setPage);

  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [searching, setSearching] = useState(false);
  const [done, setDone] = useState(false);
  // Cache chapter pages across searches so re-querying is instant.
  const cacheRef = useRef<Map<number, ChapterPage[]>>(new Map());

  const run = useCallback(async () => {
    const q = query.trim();
    if (!q || !currentBook) return;
    setSearching(true);
    setDone(false);
    const found: Hit[] = [];
    for (const ch of currentBook.chapters) {
      let pages = cacheRef.current.get(ch.index);
      if (!pages) {
        pages = await getChapterPages(currentBook, ch.index, { resolveImages: false });
        cacheRef.current.set(ch.index, pages);
      }
      pages.forEach(({ text }, pIdx) => {
        const at = text.indexOf(q);
        if (at !== -1 && found.length < 100) {
          const start = Math.max(0, at - 20);
          found.push({
            chapterIndex: ch.index,
            chapterLabel: ch.label,
            page: pIdx,
            snippet: (start > 0 ? "…" : "") + text.slice(start, at + q.length + 20).replace(/\n/g, " "),
          });
        }
      });
    }
    setHits(found);
    setSearching(false);
    setDone(true);
  }, [query, currentBook]);

  const go = async (h: Hit) => {
    await selectChapter(h.chapterIndex);
    setPage(h.page);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4" role="dialog" aria-modal="true">
      <div className="fixed inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div className="relative w-full max-w-lg bg-white dark:bg-[#3b4252] rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-gray-200 dark:border-[#4c566a]">
          <MagnifyingGlassIcon className="h-5 w-5 text-gray-400 dark:text-[#81a1c1]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && run()}
            placeholder="Search this book…"
            className="flex-1 bg-transparent text-sm text-gray-900 dark:text-[#eceff4] focus:outline-none"
          />
          <button onClick={onClose} aria-label="Close" className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>
        <div className="max-h-[50vh] overflow-y-auto divide-y divide-gray-100 dark:divide-[#434c5e]">
          {searching ? (
            <p className="p-4 text-sm text-gray-400 dark:text-[#81a1c1]">Searching…</p>
          ) : done && hits.length === 0 ? (
            <p className="p-4 text-sm text-gray-400 dark:text-[#81a1c1]">No matches.</p>
          ) : (
            hits.map((h, i) => (
              <button
                key={i}
                onClick={() => go(h)}
                className="w-full text-left p-3 hover:bg-gray-50 dark:hover:bg-[#434c5e]"
              >
                <p className="text-xs font-medium text-[#5e81ac] dark:text-[#88c0d0]">
                  {h.chapterLabel} · p.{h.page + 1}
                </p>
                <p className="text-sm text-gray-700 dark:text-[#d8dee9] mt-0.5 line-clamp-1">{h.snippet}…</p>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
