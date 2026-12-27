"use client";

import { useCallback, useEffect, useState } from "react";
import { BookmarkIcon, TrashIcon, XMarkIcon, PlusIcon } from "@heroicons/react/24/outline";
import { useEpubStore, chapterPos } from "@/features/epub/store";
import { addBookmark, getBookmarks, deleteBookmark, type Bookmark } from "@/features/epub/db";

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export default function EpubBookmarksPanel({ isOpen, onClose }: Props) {
  const currentBook = useEpubStore((s) => s.currentBook);
  const chapterIndex = useEpubStore((s) => s.chapterIndex);
  const pages = useEpubStore((s) => s.pages);
  const page = useEpubStore((s) => s.page);
  const selectChapter = useEpubStore((s) => s.selectChapter);
  const setPage = useEpubStore((s) => s.setPage);

  const layout = useEpubStore((s) => s.settings.layout);

  const [list, setList] = useState<Bookmark[]>([]);
  const [note, setNote] = useState("");

  const refresh = useCallback(async () => {
    if (currentBook) setList(await getBookmarks(currentBook.id));
  }, [currentBook]);

  useEffect(() => {
    if (isOpen) refresh();
  }, [isOpen, refresh]);

  const add = async () => {
    if (!currentBook) return;
    const pos = chapterPos(currentBook, chapterIndex);
    // In scroll layout `pages`/`page` still describe the last chapter that was
    // *navigated* to, not the one scrolled into view - don't record from them.
    const paged = layout === "paged";
    await addBookmark({
      bookId: currentBook.id,
      chapterIndex,
      chapterLabel: currentBook.chapters[pos]?.label || currentBook.title,
      page: paged ? page : 0,
      note: note.trim(),
      excerpt: paged ? (pages[page]?.text || "").replace(/\s+/g, "").slice(0, 60) : "",
      createdAt: Date.now(),
    });
    setNote("");
    refresh();
  };

  const jump = async (b: Bookmark) => {
    await selectChapter(b.chapterIndex);
    setPage(b.page);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 bg-black/40 z-40" onClick={onClose} aria-hidden="true" />
      <div className="fixed inset-y-0 right-0 z-50 w-full max-w-sm bg-white dark:bg-[#3b4252] shadow-2xl flex flex-col">
        <div className="px-4 py-3 border-b border-gray-200 dark:border-[#4c566a] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-[#eceff4] flex items-center gap-2">
            <BookmarkIcon className="h-5 w-5" /> Bookmarks &amp; notes
          </h3>
          <button onClick={onClose} aria-label="Close" className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        {/* Add current position */}
        <div className="p-4 border-b border-gray-100 dark:border-[#434c5e]">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Add a note for this page (optional)…"
            rows={2}
            className="w-full text-sm rounded-lg border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#2e3440] text-gray-900 dark:text-[#eceff4] p-2 resize-none focus:outline-none focus:ring-1 focus:ring-[#88c0d0] dark:focus:ring-[#88c0d0]"
          />
          <button
            onClick={add}
            className="mt-2 w-full inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg text-sm font-medium text-white bg-[#5e81ac] dark:bg-[#5e81ac] hover:bg-[#81a1c1] dark:hover:bg-[#81a1c1]"
          >
            <PlusIcon className="h-4 w-4" /> Bookmark this page
          </button>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto divide-y divide-gray-100 dark:divide-[#434c5e]">
          {list.length === 0 ? (
            <p className="p-4 text-sm text-gray-400 dark:text-[#81a1c1]">No bookmarks yet.</p>
          ) : (
            list.map((b) => (
              <div key={b.id} className="p-3 flex items-start gap-2 hover:bg-gray-50 dark:hover:bg-[#434c5e]">
                <button onClick={() => jump(b)} className="flex-1 text-left min-w-0">
                  <p className="text-xs font-medium text-[#5e81ac] dark:text-[#88c0d0] truncate">
                    {b.chapterLabel} · p.{b.page + 1}
                  </p>
                  {b.note && <p className="text-sm text-gray-700 dark:text-[#d8dee9] mt-0.5">{b.note}</p>}
                  {b.excerpt && (
                    <p className="text-xs text-gray-400 dark:text-[#81a1c1] mt-0.5 line-clamp-1">{b.excerpt}…</p>
                  )}
                </button>
                <button
                  onClick={() => b.id != null && deleteBookmark(b.id).then(refresh)}
                  aria-label="Delete bookmark"
                  className="flex-shrink-0 text-gray-300 dark:text-[#4c566a] hover:text-red-500 dark:hover:text-[#bf616a]"
                >
                  <TrashIcon className="h-4 w-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}
