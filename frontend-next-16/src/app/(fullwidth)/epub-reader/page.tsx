"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  ArrowLeftIcon,
  ListBulletIcon,
  SparklesIcon,
  ArrowTopRightOnSquareIcon,
  MagnifyingGlassIcon,
  ChevronRightIcon,
  BookOpenIcon,
} from "@heroicons/react/24/outline";

import { useUser } from "@/lib/localUser";

// Reuse the parser engine + word detail panels (all store-driven)
import { useParserStore } from "@/features/parser/store";
import WordAnalysisModal from "@/components-parser/WordAnalysisModal";
import WordAnalysisSidebar from "@/components-parser/WordAnalysisSidebar";
import WordBottomSheet from "@/components-parser/WordBottomSheet";
import "@/styles/text-parser.css";
import "@/styles/epub-reader.css";

import { useEpubStore } from "@/features/epub/store";
import { getScan, type BookSource } from "@/features/epub/db";
import { getBookCoverage } from "@/features/coverage/bookCoverage";
import EpubDropzone from "@/components-epub/EpubDropzone";
import EpubLibraryCard from "@/components-epub/EpubLibraryCard";
import EpubTOC from "@/components-epub/EpubTOC";
import EpubReaderPane from "@/components-epub/EpubReaderPane";

function EpubReaderPage() {
  const { user } = useUser();
  const userId = user?.sub || "";

  // Parser store wiring (drives JapaneseTextParser + word panels)
  const setStoreUserId = useParserStore((s) => s.setUserId);
  const setTargetLanguage = useParserStore((s) => s.setTargetLanguage);
  const selectWord = useParserStore((s) => s.selectWord);
  const showWordModal = useParserStore((s) => s.showWordModal);
  const closeWordPanel = useParserStore((s) => s.closeWordPanel);
  const wordDetailsDisplay = useParserStore((s) => s.wordDetailsDisplay);
  const isSidebarPinned = useParserStore((s) => s.isSidebarPinned);
  const toggleSidebarPin = useParserStore((s) => s.toggleSidebarPin);

  // EPUB store
  const library = useEpubStore((s) => s.library);
  const progressById = useEpubStore((s) => s.progressById);
  const currentBook = useEpubStore((s) => s.currentBook);
  const chapterIndex = useEpubStore((s) => s.chapterIndex);
  const loadingBook = useEpubStore((s) => s.loadingBook);
  const error = useEpubStore((s) => s.error);
  const loadLibrary = useEpubStore((s) => s.loadLibrary);
  const seedExampleBook = useEpubStore((s) => s.seedExampleBook);
  const addEpub = useEpubStore((s) => s.addEpub);
  const openBook = useEpubStore((s) => s.openBook);
  const selectChapter = useEpubStore((s) => s.selectChapter);
  const closeBook = useEpubStore((s) => s.closeBook);
  const removeBook = useEpubStore((s) => s.removeBook);
  const zen = useEpubStore((s) => s.zen);

  // TOC hidden by default; user opens it via the Contents button.
  const [tocOpen, setTocOpen] = useState(false);
  // The library has been read from IndexedDB once (for ?book= links).
  const [libraryLoaded, setLibraryLoaded] = useState(false);

  useEffect(() => {
    setTargetLanguage("ja");
    (async () => {
      await loadLibrary();
      setLibraryLoaded(true);
      await seedExampleBook();
    })();
  }, [setTargetLanguage, loadLibrary, seedExampleBook]);

  // The reader's standalone parser instances pick the user id up from the
  // store and re-enhance vocabulary statuses once it arrives.
  useEffect(() => {
    if (userId) setStoreUserId(userId);
  }, [userId, setStoreUserId]);

  const handleRecentWordClick = useCallback(
    (word: string, dictionary: string, furigana: string) => {
      selectWord({ original: word, dictionary, furigana, status: "unknown" } as any, [] as any);
    },
    [selectWord]
  );

  const handleAdd = useCallback(
    async (file: File, source: BookSource = "own") => {
      const id = await addEpub(file, source);
      if (id) openBook(id);
    },
    [addEpub, openBook]
  );

  const handleOwnFile = useCallback(
    (file: File) => void handleAdd(file),
    [handleAdd]
  );

  // /epub-reader?book=<id> (the landing "For you" card): open that book once
  // the library has loaded. A book that is not on this device leaves the library on screen.
  const bookLinkHandled = useRef(false);
  useEffect(() => {
    if (!libraryLoaded || bookLinkHandled.current) return;
    bookLinkHandled.current = true;
    const id = new URLSearchParams(window.location.search).get("book");
    if (id && library.some((b) => b.id === id)) openBook(id);
  }, [libraryLoaded, library, openBook]);

  const loadSample = useCallback(async () => {
    const res = await fetch("/sample/sample-japanese.epub");
    const blob = await res.blob();
    handleAdd(new File([blob], "sample-japanese.epub", { type: "application/epub+zip" }), "sample");
  }, [handleAdd]);

  // /epub-reader?sample=1 (class materials link here): open the sample book at once.
  useEffect(() => {
    if (typeof window === "undefined" || !/[?&]sample=1/.test(window.location.search)) return;
    const id = setTimeout(() => { loadSample(); }, 300);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- Library search / sort / continue-reading ----------
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<"recent" | "added" | "title" | "progress">("recent");

  // Most recently read, unfinished book → one-tap "Continue reading".
  const continueBook = useMemo(() => {
    let best: (typeof library)[number] | null = null;
    for (const b of library) {
      const p = progressById[b.id];
      if (!p || !(p.pct && p.pct > 0 && p.pct < 99.5)) continue;
      if (!best || p.updatedAt > (progressById[best.id]?.updatedAt ?? 0)) best = b;
    }
    return best;
  }, [library, progressById]);

  // Coverage badges - computed from CACHED scans only (never triggers a book
  // scan from the library grid). Re-runs when the library changes or a book
  // is closed (its fresh scan may have just landed).
  const [coverageById, setCoverageById] = useState<Record<string, number>>({});
  // Additive flip-exposure share per book, shown beside the coverage %.
  const [seenById, setSeenById] = useState<Record<string, number>>({});
  useEffect(() => {
    if (currentBook || library.length === 0) return;
    let cancelled = false;
    (async () => {
      const next: Record<string, number> = {};
      const nextSeen: Record<string, number> = {};
      for (const b of library) {
        try {
          const scan = await getScan(b.id);
          const cov = await getBookCoverage(scan);
          if (cov) {
            next[b.id] = cov.tokenPct;
            nextSeen[b.id] = cov.seenPct;
          }
        } catch {
          /* no cached scan / anonymous without local statuses - no badge */
        }
      }
      if (!cancelled) {
        setCoverageById(next);
        setSeenById(nextSeen);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [library, currentBook]);

  // Comprehensible-input sweet spot: highest coverage in [90, 98).
  const bestNextReadId = useMemo(() => {
    let bestId: string | null = null;
    let bestPct = -1;
    for (const [id, pct] of Object.entries(coverageById)) {
      if (pct >= 90 && pct < 98 && pct > bestPct) {
        bestPct = pct;
        bestId = id;
      }
    }
    return bestId;
  }, [coverageById]);

  const shownLibrary = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = library.filter(
      (b) => !q || b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q)
    );
    switch (sortBy) {
      case "title":
        return [...list].sort((a, b) => a.title.localeCompare(b.title, "ja"));
      case "progress":
        return [...list].sort(
          (a, b) => (progressById[b.id]?.pct ?? 0) - (progressById[a.id]?.pct ?? 0)
        );
      case "added":
        return [...list].sort((a, b) => b.addedAt - a.addedAt);
      default: {
        const rec = (b: (typeof library)[number]) => progressById[b.id]?.updatedAt ?? b.addedAt;
        return [...list].sort((a, b) => rec(b) - rec(a));
      }
    }
  }, [library, progressById, query, sortBy]);

  // ---------- Library view (no book open) ----------
  if (!currentBook) {
    return (
      <div className="text-parser-page max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        {/* Hero */}
        <div className="max-w-xl mx-auto text-center mb-10">
          <p className="text-[11px] font-semibold tracking-[0.22em] uppercase text-[#5e81ac] dark:text-[#88c0d0] mb-3">
            読書 · Immersion reading
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-[#eceff4]">
            Japanese EPUB Reader
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-gray-500 dark:text-[#81a1c1]">
            Open any Japanese ebook and read it with instant dictionary lookups, furigana, and
            one-tap sentence mining. Your books stay on this device.
          </p>
        </div>

        <div className="max-w-2xl mx-auto">
          {/* Continue reading - the returning reader's primary action */}
          {continueBook && (
            <button
              onClick={() => openBook(continueBook.id)}
              className="w-full mb-6 flex items-center gap-4 p-3 rounded-xl text-left border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all group"
            >
              <div className="flex-shrink-0 w-12 h-16 rounded-md overflow-hidden bg-gray-100 dark:bg-[#2e3440] flex items-center justify-center">
                {continueBook.coverDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={continueBook.coverDataUrl}
                    alt={continueBook.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <BookOpenIcon className="h-6 w-6 text-gray-300 dark:text-[#4c566a]" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[10px] font-semibold tracking-[0.18em] uppercase text-[#5e81ac] dark:text-[#88c0d0]">
                  Continue reading
                </p>
                <p className="text-sm font-semibold text-gray-900 dark:text-[#eceff4] truncate">
                  {continueBook.title}
                </p>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="flex-1 h-1 rounded-full bg-gray-100 dark:bg-[#2e3440] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#5e81ac] dark:bg-[#88c0d0]"
                      style={{ width: `${Math.min(100, progressById[continueBook.id]?.pct ?? 0)}%` }}
                    />
                  </div>
                  <span className="text-[10px] tabular-nums text-gray-400 dark:text-[#81a1c1]">
                    {Math.round(progressById[continueBook.id]?.pct ?? 0)}%
                  </span>
                </div>
              </div>
              <ChevronRightIcon className="h-5 w-5 flex-shrink-0 text-gray-300 dark:text-[#4c566a] group-hover:text-[#5e81ac] dark:group-hover:text-[#88c0d0] transition-colors" />
            </button>
          )}

          <EpubDropzone
            onFile={handleOwnFile}
            loading={loadingBook}
          />

          {error && (
            <p className="mt-4 text-sm text-center text-red-600 dark:text-[#bf616a]">{error}</p>
          )}

          <div className="mt-4 flex justify-center">
            <button
              onClick={loadSample}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium text-[#5e81ac] dark:text-[#88c0d0] bg-[#5e81ac]/10 dark:bg-[#5e81ac]/15 hover:bg-[#5e81ac]/20 dark:hover:bg-[#5e81ac]/25 transition-colors"
            >
              <SparklesIcon className="h-4 w-4" /> Try a sample Japanese book
            </button>
          </div>

          {/* Free & legal web novels - Syosetu / Kakuyomu, converted via WebToEpub */}
          <div className="mt-6 pt-6 border-t border-gray-100 dark:border-[#434c5e]">
            <div className="flex items-center gap-2 mb-2">
              <p className="text-sm font-semibold text-gray-800 dark:text-[#eceff4]">
                小説家になろう · カクヨム
              </p>
              <span className="text-[11px] text-gray-400 dark:text-[#81a1c1]">free web novels</span>
            </div>
            <p className="text-xs text-gray-500 dark:text-[#81a1c1] mb-3">
              Japan&apos;s biggest web-novel platforms - millions of stories published free by
              their authors, including the originals of many hit light novels. Neither site offers
              EPUB downloads itself, so save a series as an EPUB with the free WebToEpub browser
              extension, then drop the file in above.
            </p>
            <div className="flex flex-wrap gap-2">
              <a
                href="https://syosetu.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] text-gray-700 dark:text-[#d8dee9] hover:border-[#5e81ac]/60 dark:hover:border-[#88c0d0]/60 hover:text-[#5e81ac] dark:hover:text-[#88c0d0] transition-colors"
              >
                小説家になろう
                <ArrowTopRightOnSquareIcon className="h-3 w-3" />
              </a>
              <a
                href="https://kakuyomu.jp/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] text-gray-700 dark:text-[#d8dee9] hover:border-[#5e81ac]/60 dark:hover:border-[#88c0d0]/60 hover:text-[#5e81ac] dark:hover:text-[#88c0d0] transition-colors"
              >
                カクヨム
                <ArrowTopRightOnSquareIcon className="h-3 w-3" />
              </a>
              <a
                href="https://github.com/dteviot/WebToEpub"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] text-gray-700 dark:text-[#d8dee9] hover:border-[#5e81ac]/60 dark:hover:border-[#88c0d0]/60 hover:text-[#5e81ac] dark:hover:text-[#88c0d0] transition-colors"
              >
                WebToEpub converter
                <ArrowTopRightOnSquareIcon className="h-3 w-3" />
              </a>
            </div>
          </div>
        </div>

        {library.length > 0 && (
          <div className="mt-12">
            <div className="flex flex-wrap items-center gap-3 mb-4 pb-2 border-b border-gray-100 dark:border-[#434c5e]">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-[#eceff4] mr-auto">
                Your library
                <span className="ml-2 text-xs font-normal text-gray-400 dark:text-[#81a1c1]">
                  {library.length} {library.length === 1 ? "book" : "books"}
                </span>
              </h2>
              <div className="relative">
                <MagnifyingGlassIcon className="absolute inset-y-0 left-2.5 my-auto h-4 w-4 text-gray-400 dark:text-[#81a1c1] pointer-events-none" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search…"
                  aria-label="Search library"
                  className="w-40 sm:w-48 pl-8 pr-2 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#2e3440] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:outline-none focus:ring-1 focus:ring-[#88c0d0]"
                />
              </div>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                aria-label="Sort library"
                className="px-2 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#2e3440] text-gray-600 dark:text-[#d8dee9] focus:outline-none focus:ring-1 focus:ring-[#88c0d0]"
              >
                <option value="recent">Recently read</option>
                <option value="added">Recently added</option>
                <option value="title">Title</option>
                <option value="progress">Progress</option>
              </select>
            </div>
            {shownLibrary.length === 0 ? (
              <p className="text-sm text-gray-400 dark:text-[#81a1c1] italic">
                No books match &ldquo;{query}&rdquo;.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-5">
                {shownLibrary.map((b) => (
                  <EpubLibraryCard
                    key={b.id}
                    book={b}
                    progress={progressById[b.id]}
                    onOpen={openBook}
                    onDelete={removeBook}
                    coveragePct={coverageById[b.id] ?? null}
                    coverageSeenPct={seenById[b.id] ?? 0}
                    bestNextRead={b.id === bestNextReadId}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Cluster link: the OCR hub lists every reading tool we ship. */}
      </div>
    );
  }

  // ---------- Reader view (book open) ----------
  return (
    <div
      className={`text-parser-page w-full px-4 sm:px-6 lg:px-8 py-6 transition-[padding] duration-300 ${
        // When the vocabulary sidebar is pinned it docks as a fixed 480px panel
        // on the right; pad the reader so the text is never hidden beneath it.
        isSidebarPinned ? "lg:pr-[500px]" : ""
      }`}
    >
      {/* Top bar */}
      {!zen && (
      <div className="flex items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={closeBook}
            className="flex-shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-sm text-gray-600 dark:text-[#d8dee9] hover:bg-gray-100 dark:hover:bg-[#3b4252] transition-colors"
          >
            <ArrowLeftIcon className="h-4 w-4" /> Library
          </button>
          <span className="text-gray-300 dark:text-[#4c566a] flex-shrink-0">/</span>
          <div className="min-w-0">
            <h1 className="text-base font-semibold text-gray-900 dark:text-[#eceff4] truncate leading-tight">
              {currentBook.title}
            </h1>
            <p className="text-xs text-gray-400 dark:text-[#81a1c1] truncate">{currentBook.author}</p>
          </div>
        </div>
        <button
          onClick={() => setTocOpen((o) => !o)}
          aria-label={tocOpen ? "Hide contents" : "Show contents"}
          className={`flex-shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm border transition-colors ${
            tocOpen
              ? "border-[#5e81ac]/50 dark:border-[#5e81ac] text-[#5e81ac] dark:text-[#88c0d0] bg-[#5e81ac]/10 dark:bg-[#5e81ac]/20"
              : "border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#d8dee9] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
          }`}
        >
          <ListBulletIcon className="h-4 w-4" /> Contents
        </button>
      </div>
      )}

      {/* Mobile TOC backdrop */}
      {tocOpen && !zen && (
        <div
          className="fixed inset-0 bg-black/40 z-30 lg:hidden"
          onClick={() => setTocOpen(false)}
          aria-hidden="true"
        />
      )}

      <div className="flex flex-col lg:flex-row gap-6 lg:items-start">
        {/* TOC sidebar - sticky on desktop so chapters stay in reach while reading */}
        <aside
          className={
            tocOpen && !zen
              ? "w-full lg:w-72 lg:flex-shrink-0 lg:sticky lg:top-6 fixed inset-y-0 left-0 z-40 w-72 p-4 overflow-y-auto bg-gray-50 dark:bg-[#2e3440] lg:static lg:p-0 lg:bg-transparent"
              : "hidden" // toggled off (or zen) on every breakpoint → reading reclaims the width
          }
        >
          <EpubTOC
            chapters={currentBook.chapters}
            activeIndex={chapterIndex}
            onSelect={(idx) => {
              selectChapter(idx);
              setTocOpen(false);
            }}
            onClose={() => setTocOpen(false)}
          />
        </aside>

        {/* Reader */}
        <main className="w-full lg:flex-1 min-w-0">
          <EpubReaderPane />
        </main>
      </div>

      {/* Word detail panels - store-driven, shared with the text parser */}
      <WordBottomSheet
        isOpen={showWordModal}
        onClose={() => closeWordPanel()}
        onRecentWordClick={handleRecentWordClick}
      />
      {wordDetailsDisplay === "modal" ? (
        <WordAnalysisModal
          isOpen={showWordModal}
          onClose={() => closeWordPanel()}
          onRecentWordClick={handleRecentWordClick}
        />
      ) : (
        <WordAnalysisSidebar
          isOpen={showWordModal}
          onClose={() => closeWordPanel()}
          isPinned={isSidebarPinned}
          dockWhenPinned
          onTogglePin={toggleSidebarPin}
          onRecentWordClick={handleRecentWordClick}
        />
      )}
    </div>
  );
}

// epubjs touches browser globals; render client-only.
export default dynamic(() => Promise.resolve(EpubReaderPage), { ssr: false });
