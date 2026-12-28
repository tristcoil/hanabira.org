"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ListBulletIcon,
  BookmarkIcon,
  XMarkIcon,
  TrashIcon,
  PlusIcon,
} from "@heroicons/react/24/outline";
import type { EpubChapterRef } from "@/features/epub/parseEpub";
import { useEpubStore, chapterPos } from "@/features/epub/store";
import { addBookmark, getBookmarks, deleteBookmark, type Bookmark } from "@/features/epub/db";

interface Props {
  chapters: EpubChapterRef[];
  activeIndex: number;
  onSelect: (spineIndex: number) => void;
  onClose?: () => void;
}

/** Sidebar navigation: chapter list and bookmarks in one quick-jump panel. */
export default function EpubTOC({ chapters, activeIndex, onSelect, onClose }: Props) {
  const [tab, setTab] = useState<"contents" | "bookmarks">("contents");
  const currentBook = useEpubStore((s) => s.currentBook);
  const chapterIndex = useEpubStore((s) => s.chapterIndex);
  const pages = useEpubStore((s) => s.pages);
  const page = useEpubStore((s) => s.page);
  const selectChapter = useEpubStore((s) => s.selectChapter);
  const setPage = useEpubStore((s) => s.setPage);
  const layout = useEpubStore((s) => s.settings.layout);

  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);

  const refresh = useCallback(async () => {
    if (currentBook) setBookmarks(await getBookmarks(currentBook.id));
  }, [currentBook]);

  useEffect(() => {
    if (tab === "bookmarks") refresh();
  }, [tab, refresh]);

  const addHere = async () => {
    if (!currentBook) return;
    const pos = chapterPos(currentBook, chapterIndex);
    // In scroll layout `pages`/`page` describe the last *navigated* chapter,
    // not the one scrolled into view - don't record from them.
    const paged = layout === "paged";
    await addBookmark({
      bookId: currentBook.id,
      chapterIndex,
      chapterLabel: currentBook.chapters[pos]?.label || currentBook.title,
      page: paged ? page : 0,
      note: "",
      excerpt: paged ? (pages[page]?.text || "").replace(/\s+/g, "").slice(0, 60) : "",
      createdAt: Date.now(),
    });
    refresh();
  };

  const jump = async (b: Bookmark) => {
    await selectChapter(b.chapterIndex);
    setPage(b.page);
    onClose?.();
  };

  const tabClass = (active: boolean) =>
    `flex-1 inline-flex items-center justify-center gap-1.5 px-2 py-2 text-xs font-medium transition-colors ${
      active
        ? "text-[#5e81ac] dark:text-[#88c0d0] border-b-2 border-[#5e81ac] dark:border-[#88c0d0]"
        : "text-gray-500 dark:text-[#81a1c1] border-b-2 border-transparent hover:text-gray-700 dark:hover:text-[#d8dee9]"
    }`;

  return (
    <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
      <div className="flex items-stretch border-b border-gray-200 dark:border-[#4c566a]">
        <button onClick={() => setTab("contents")} className={tabClass(tab === "contents")}>
          <ListBulletIcon className="h-4 w-4" /> Contents
        </button>
        <button onClick={() => setTab("bookmarks")} className={tabClass(tab === "bookmarks")}>
          <BookmarkIcon className="h-4 w-4" /> Bookmarks
          {bookmarks.length > 0 && tab === "bookmarks" && (
            <span className="text-[10px] text-gray-400 dark:text-[#81a1c1]">({bookmarks.length})</span>
          )}
        </button>
        {onClose && (
          <button
            onClick={onClose}
            aria-label="Close navigation"
            title="Hide"
            className="px-2.5 text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
          >
            <XMarkIcon className="h-4 w-4" />
          </button>
        )}
      </div>

      {tab === "contents" ? (
        <ul className="max-h-[calc(100vh-220px)] overflow-y-auto divide-y divide-gray-100 dark:divide-[#434c5e]">
          {chapters.map((ch) => (
            <li key={ch.index}>
              <button
                onClick={() => onSelect(ch.index)}
                className={`w-full text-left px-4 py-3 text-sm transition-colors ${
                  ch.index === activeIndex
                    ? "bg-[#5e81ac]/10 dark:bg-[#5e81ac]/30 text-[#5e81ac] dark:text-[#eceff4] font-medium"
                    : "text-gray-700 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#434c5e]"
                }`}
              >
                {ch.label}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="max-h-[calc(100vh-220px)] overflow-y-auto">
          <div className="p-3 border-b border-gray-100 dark:border-[#434c5e]">
            <button
              onClick={addHere}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#5e81ac] dark:text-[#88c0d0] bg-[#5e81ac]/10 dark:bg-[#5e81ac]/15 hover:bg-[#5e81ac]/20 dark:hover:bg-[#5e81ac]/25 transition-colors"
            >
              <PlusIcon className="h-4 w-4" /> Bookmark current position
            </button>
          </div>
          {bookmarks.length === 0 ? (
            <p className="p-4 text-sm text-gray-400 dark:text-[#81a1c1]">No bookmarks yet.</p>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-[#434c5e]">
              {bookmarks.map((b) => (
                <li key={b.id} className="flex items-start gap-1 p-3 hover:bg-gray-50 dark:hover:bg-[#434c5e]">
                  <button onClick={() => jump(b)} className="flex-1 text-left min-w-0">
                    <p className="text-xs font-medium text-[#5e81ac] dark:text-[#88c0d0] truncate">
                      {b.chapterLabel} · p.{b.page + 1}
                    </p>
                    {b.note && (
                      <p className="text-xs text-gray-700 dark:text-[#d8dee9] mt-0.5 line-clamp-2">{b.note}</p>
                    )}
                    {b.excerpt && (
                      <p className="text-xs text-gray-400 dark:text-[#81a1c1] mt-0.5 line-clamp-1">{b.excerpt}…</p>
                    )}
                  </button>
                  <button
                    onClick={() => b.id != null && deleteBookmark(b.id).then(refresh)}
                    aria-label="Delete bookmark"
                    title="Delete bookmark"
                    className="flex-shrink-0 p-1 text-gray-300 dark:text-[#4c566a] hover:text-red-500 dark:hover:text-[#bf616a] transition-colors"
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
