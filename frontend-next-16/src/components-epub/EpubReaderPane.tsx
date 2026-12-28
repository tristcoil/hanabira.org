"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  MagnifyingGlassIcon,
  BookmarkIcon,
  ChartBarIcon,
  ArrowsPointingOutIcon,
  ArrowsPointingInIcon,
  CheckCircleIcon,
} from "@heroicons/react/24/outline";
import JapaneseTextParser from "@/components-parser/JapaneseTextParser";
import IchiranSubtitlesView from "@/components-parser/IchiranSubtitlesView";
import EpubFuriganaView from "./EpubFuriganaView";
import EpubSettingsMenu from "./EpubSettingsMenu";
import EpubTTS from "./EpubTTS";
import EpubSearchModal from "./EpubSearchModal";
import EpubBookmarksPanel from "./EpubBookmarksPanel";
import EpubStatsPanel from "./EpubStatsPanel";
import EpubAiTools from "./EpubAiTools";
import { useEpubStore, chapterPos, type ReaderSettings } from "@/features/epub/store";
import { getChapterPages, type ChapterBlock, type ChapterPage } from "@/features/epub/parseEpub";
import { charsBefore, charCount } from "@/features/epub/bookScan";
import { useReadingTracker } from "@/features/epub/tracking";
import { getAllReadingStats, statDate } from "@/features/epub/db";
import { isEncounterSyncEnabled, sendLexemeEncounters } from "@/features/knowledge/encounterSync";
import { useParserStore } from "@/features/parser/store";
import { jpColorSchemeLabels, jpColorSchemeOptions } from "@/features/parser/jp-color-schemes";

const FONT_CLASS: Record<string, string> = {
  small: "fs-small",
  medium: "fs-medium",
  large: "fs-large",
  xlarge: "fs-xlarge",
};

/** Flatten a chapter's pages into blocks, merging adjacent text runs so the
 *  parser gets a few large segments instead of one per page. */
function mergeBlocks(pages: ChapterPage[]): ChapterBlock[] {
  const out: ChapterBlock[] = [];
  for (const p of pages) {
    for (const b of p.blocks) {
      const last = out[out.length - 1];
      if (b.type === "text" && last?.type === "text") {
        out[out.length - 1] = { type: "text", text: `${last.text}\n\n${b.text}` };
      } else {
        out.push(b);
      }
    }
  }
  return out;
}

/** Render a run of chapter blocks with the selected engine; images keep their
 *  place in the reading flow. */
function EpubBlocks({ blocks, settings }: { blocks: ChapterBlock[]; settings: ReaderSettings }) {
  return (
    <>
      {blocks.map((b, i) =>
        b.type === "image" ? (
          <figure key={i} className="epub-illustration">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={b.src} alt={b.alt || "Illustration"} loading="lazy" />
          </figure>
        ) : settings.engine === "mecab" ? (
          <JapaneseTextParser
            key={i}
            inputText={b.text}
            inputMode="book"
            hideColorPicker
            standalone
            alwaysFurigana={settings.showFurigana}
          />
        ) : settings.engine === "ichiran" ? (
          <IchiranSubtitlesView
            key={i}
            japaneseSubtitlesPlainText={b.text}
            defaultOpen
            furigana={settings.showFurigana}
          />
        ) : (
          <EpubFuriganaView
            key={i}
            text={b.text}
            vertical={settings.vertical}
            showFurigana={settings.showFurigana}
          />
        )
      )}
    </>
  );
}

interface ScrollSection {
  spineIndex: number;
  label: string;
  blocks: ChapterBlock[];
  text: string;
}

export default function EpubReaderPane() {
  const currentBook = useEpubStore((s) => s.currentBook);
  const scan = useEpubStore((s) => s.scan);
  const chapterIndex = useEpubStore((s) => s.chapterIndex);
  const chapterLoadId = useEpubStore((s) => s.chapterLoadId);
  const pages = useEpubStore((s) => s.pages);
  const page = useEpubStore((s) => s.page);
  const setPage = useEpubStore((s) => s.setPage);
  const selectChapter = useEpubStore((s) => s.selectChapter);
  const syncScrollPosition = useEpubStore((s) => s.syncScrollPosition);
  const pendingScrollPct = useEpubStore((s) => s.pendingScrollPct);
  const clearPendingScroll = useEpubStore((s) => s.clearPendingScroll);
  const progressById = useEpubStore((s) => s.progressById);
  const loadingChapter = useEpubStore((s) => s.loadingChapter);
  const settings = useEpubStore((s) => s.settings);
  const setSetting = useEpubStore((s) => s.setSetting);
  const zen = useEpubStore((s) => s.zen);
  const setZen = useEpubStore((s) => s.setZen);
  const jpColorScheme = useParserStore((s) => s.jpColorScheme);
  const setJpColorScheme = useParserStore((s) => s.setJpColorScheme);

  const cardRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [isFs, setIsFs] = useState(false);

  const pos = useMemo(() => chapterPos(currentBook, chapterIndex), [currentBook, chapterIndex]);
  const chapters = useMemo(() => currentBook?.chapters || [], [currentBook]);

  const paged = settings.layout === "paged";
  const currentPage: ChapterPage | undefined = pages[page];

  // ---------- Reading tracker: active time + characters read ----------
  const trackerRef = useReadingTracker(currentBook?.id ?? null);

  // Any interaction with the reading surface counts as activity.
  useEffect(() => {
    const el = scrollRef.current;
    const mark = () => trackerRef.current?.markActivity();
    el?.addEventListener("pointerdown", mark, { passive: true });
    el?.addEventListener("scroll", mark, { passive: true });
    window.addEventListener("keydown", mark);
    return () => {
      el?.removeEventListener("pointerdown", mark);
      el?.removeEventListener("scroll", mark);
      window.removeEventListener("keydown", mark);
    };
  }, [trackerRef]);

  // Paged mode: report the absolute char offset after every page/chapter move.
  useEffect(() => {
    if (!paged || !scan || !currentBook || chapterIndex < 0) return;
    let within = 0;
    for (let j = 0; j < page && j < pages.length; j++) within += charCount(pages[j].text);
    trackerRef.current?.commitOffset(charsBefore(currentBook, scan, chapterIndex) + within);
  }, [paged, scan, currentBook, chapterIndex, page, pages, trackerRef]);

  // Once ≥5 minutes of reading is tracked today, credit the account streak
  // via track-activity - at most once per local day (localStorage guard).
  // Anonymous users are skipped entirely; failures never disturb the reader.
  useEffect(() => {
    if (!currentBook) return;
    let cancelled = false;
    const maybeCredit = async () => {
      try {
        const today = statDate();
        const guard = `actCredit:reading:${today}`;
        if (localStorage.getItem(guard)) return;
        const stats = await getAllReadingStats();
        const msToday = stats.reduce((sum, s) => (s.date === today ? sum + s.ms : sum), 0);
        const minutes = Math.floor(msToday / 60000);
        if (minutes < 5 || cancelled) return;
        const { fetchTokensCached, pickBestToken, makeAuthenticatedRequest } = await import("@/utils/api");
        const token = pickBestToken(await fetchTokensCached());
        if (!token || cancelled) return;
        localStorage.setItem(guard, "1");
        makeAuthenticatedRequest("POST", "/f-api/v1/track-activity", token, {
          activityType: "reading",
          duration: minutes,
        }).catch(() => {});
      } catch {
        // Anonymous (token fetch 401) or storage/IDB hiccup - never surface.
      }
    };
    maybeCredit();
    const id = window.setInterval(maybeCredit, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [currentBook]);

  // Encounter sync (blueprint §5.2): once per book per local day, after ≥5 min
  // reading this book today and once the v2 word scan exists, upsert the
  // book's top words to the exposure log. Words + counts only - never text.
  // Logged-in only; the reader-settings "Sync word encounters" toggle opts out.
  useEffect(() => {
    if (!currentBook || !scan?.words?.length) return;
    const bookId = currentBook.id;
    const title = currentBook.title;
    const words = scan.words;
    let cancelled = false;
    const maybeSend = async () => {
      try {
        if (!isEncounterSyncEnabled()) return;
        const today = statDate();
        const guard = `encSent:${bookId}:${today}`;
        if (localStorage.getItem(guard)) return;
        const stats = await getAllReadingStats();
        const msToday = stats.reduce(
          (sum, s) => (s.date === today && s.bookId === bookId ? sum + s.ms : sum),
          0
        );
        if (msToday < 5 * 60_000 || cancelled) return;
        const sent = await sendLexemeEncounters({
          source: "book",
          contentId: `epub:${bookId}`,
          contentTitle: title,
          words,
        });
        if (sent && !cancelled) localStorage.setItem(guard, "1");
      } catch {
        // Anonymous or storage/IDB hiccup - never disturb the reader.
      }
    };
    maybeSend();
    const id = window.setInterval(maybeSend, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [currentBook, scan]);

  // ---------- Continuous scroll: chapters stack up as you read ----------
  const [sections, setSections] = useState<ScrollSection[]>([]);
  const [appending, setAppending] = useState(false);
  // All remaining chapters turned out empty - nothing left to append.
  const [exhausted, setExhausted] = useState(false);
  // Re-armed only after the appended chapter has actually grown the scroll
  // height - otherwise short "Parsing…" placeholders would keep the sentinel
  // visible and cascade-load the whole book.
  const [armed, setArmed] = useState(true);
  const appendingRef = useRef(false);
  const heightAtAppendRef = useRef(0);

  const sectionFromStore = useCallback((): ScrollSection[] => {
    const s = useEpubStore.getState();
    if (!s.currentBook || s.chapterIndex < 0) return [];
    const p = chapterPos(s.currentBook, s.chapterIndex);
    return [
      {
        spineIndex: s.chapterIndex,
        label: s.currentBook.chapters[p]?.label || "",
        blocks: mergeBlocks(s.pages),
        text: s.pages.map((pg) => pg.text).join("\n\n"),
      },
    ];
  }, []);

  // Reset the stack on real navigation (open, TOC jump, chapter buttons) or
  // when switching into scroll layout - not on scroll-position sync.
  useEffect(() => {
    if (paged) return;
    setSections(sectionFromStore());
    setArmed(true);
    setExhausted(false);
    appendingRef.current = false;
    setAppending(false);
    scrollRef.current?.scrollTo({ top: 0 });
  }, [paged, chapterLoadId, sectionFromStore]);

  // Restore the saved reading position once after opening in scroll layout.
  // Applied twice: parser content streams in and heights settle late.
  useEffect(() => {
    if (pendingScrollPct == null) return;
    if (useEpubStore.getState().settings.layout === "paged") {
      clearPendingScroll();
      return;
    }
    const target = pendingScrollPct;
    const apply = () => {
      const el = scrollRef.current;
      if (!el) return;
      const ci = useEpubStore.getState().chapterIndex;
      const node =
        el.querySelector<HTMLElement>(`[data-spine="${ci}"]`) ||
        el.querySelector<HTMLElement>("[data-spine]");
      if (!node) return;
      const top = node.offsetTop + (node.offsetHeight * target) / 100 - el.clientHeight * 0.4;
      el.scrollTo({ top: Math.max(0, top) });
    };
    const t1 = window.setTimeout(apply, 500);
    const t2 = window.setTimeout(() => {
      apply();
      clearPendingScroll();
    }, 2200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [pendingScrollPct, clearPendingScroll]);

  const lastSectionPos = sections.length
    ? chapterPos(currentBook, sections[sections.length - 1].spineIndex)
    : -1;
  const reachedEnd =
    !paged && sections.length > 0 && (exhausted || lastSectionPos >= chapters.length - 1);

  const appendNextChapter = useCallback(async () => {
    if (appendingRef.current || !currentBook) return;
    const lastSpine = sections[sections.length - 1]?.spineIndex;
    let p = chapterPos(currentBook, lastSpine ?? -1);
    if (p < 0 || p >= chapters.length - 1) return;
    appendingRef.current = true;
    setAppending(true);
    setArmed(false);
    heightAtAppendRef.current = scrollRef.current?.scrollHeight ?? 0;
    try {
      // Skip chapters with no content (styling-only spine items).
      while (p < chapters.length - 1) {
        const next = chapters[p + 1];
        const nextPages = await getChapterPages(currentBook, next.index);
        if (nextPages.length) {
          setSections((prev) => [
            ...prev,
            {
              spineIndex: next.index,
              label: next.label,
              blocks: mergeBlocks(nextPages),
              text: nextPages.map((pg) => pg.text).join("\n\n"),
            },
          ]);
          return;
        }
        p += 1;
      }
      setExhausted(true);
    } catch {
      /* leave the stack as is; the sentinel will retry when re-armed */
    } finally {
      appendingRef.current = false;
      setAppending(false);
    }
  }, [currentBook, sections, chapters]);

  // Sentinel at the bottom of the stack auto-loads the next chapter.
  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (paged || !armed || reachedEnd) return;
    const root = scrollRef.current;
    const target = sentinelRef.current;
    if (!root || !target) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) appendNextChapter();
      },
      { root, rootMargin: "600px 0px" }
    );
    io.observe(target);
    return () => io.disconnect();
  }, [paged, armed, reachedEnd, appendNextChapter]);

  // Re-arm once the appended content has rendered enough to move the sentinel.
  useEffect(() => {
    if (paged || armed) return;
    const started = Date.now();
    const t = setInterval(() => {
      const el = scrollRef.current;
      const grown = el && el.scrollHeight > heightAtAppendRef.current + 200;
      if (grown || Date.now() - started > 15000) setArmed(true);
    }, 700);
    return () => clearInterval(t);
  }, [paged, armed]);

  // Track which chapter (and where within it) is under the reader's eyes;
  // keeps the toolbar/TOC in sync, persists position, and feeds char tracking.
  useEffect(() => {
    if (paged) return;
    const el = scrollRef.current;
    if (!el) return;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      setTimeout(() => {
        ticking = false;
        const nodes = el.querySelectorAll<HTMLElement>("[data-spine]");
        const anchor = el.scrollTop + el.clientHeight * 0.4;
        let current: number | null = null;
        let node: HTMLElement | null = null;
        nodes.forEach((n) => {
          if (n.offsetTop <= anchor) {
            current = Number(n.dataset.spine);
            node = n;
          }
        });
        if (current == null || !node) return;
        const frac = Math.max(
          0,
          Math.min(1, (anchor - node.offsetTop) / Math.max(1, node.offsetHeight))
        );
        syncScrollPosition(current, Math.round(frac * 100));
        const s = useEpubStore.getState();
        if (s.scan && s.currentBook) {
          const offset =
            charsBefore(s.currentBook, s.scan, current) +
            (s.scan.chapterChars[current] || 0) * frac;
          trackerRef.current?.commitOffset(Math.round(offset));
        }
      }, 400);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [paged, syncScrollPosition, trackerRef]);

  // ---------- Navigation ----------
  const atStart = page === 0 && pos <= 0;
  const atEnd = page >= pages.length - 1 && pos >= chapters.length - 1;

  const goPrev = useCallback(() => {
    if (paged && page > 0) return setPage(page - 1);
    if (pos > 0) selectChapter(chapters[pos - 1].index);
  }, [paged, page, pos, chapters, setPage, selectChapter]);

  const goNext = useCallback(() => {
    if (paged && page < pages.length - 1) return setPage(page + 1);
    if (pos >= 0 && pos < chapters.length - 1) selectChapter(chapters[pos + 1].index);
  }, [paged, page, pages.length, pos, chapters, setPage, selectChapter]);

  // Reset scroll to top on page turn (paged mode).
  useEffect(() => {
    if (paged) scrollRef.current?.scrollTo({ top: 0 });
  }, [paged, page, chapterLoadId]);

  // Keyboard: arrows everywhere; Space / Shift+Space page-turn in paged mode.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (e.key === "ArrowRight" || (paged && e.key === " " && !e.shiftKey)) {
        e.preventDefault();
        goNext();
      } else if (e.key === "ArrowLeft" || (paged && e.key === " " && e.shiftKey)) {
        e.preventDefault();
        goPrev();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paged, goNext, goPrev]);

  // Touch: horizontal swipe turns the page (paged mode).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !paged) return;
    let sx = 0;
    let sy = 0;
    let at = 0;
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      sx = t.clientX;
      sy = t.clientY;
      at = Date.now();
    };
    const onEnd = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      const dx = t.clientX - sx;
      const dy = t.clientY - sy;
      if (Date.now() - at < 600 && Math.abs(dx) > 60 && Math.abs(dy) < 50) {
        if (dx < 0) goNext();
        else goPrev();
      }
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchend", onEnd, { passive: true });
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchend", onEnd);
    };
  }, [paged, goNext, goPrev]);

  // ---------- Zen mode + fullscreen ----------
  const enterZen = useCallback(() => {
    setZen(true);
    cardRef.current?.requestFullscreen?.().catch(() => {});
  }, [setZen]);

  const exitZen = useCallback(() => {
    setZen(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }, [setZen]);

  useEffect(() => {
    const onFsChange = () => {
      const fs = !!document.fullscreenElement;
      setIsFs(fs);
      if (!fs) setZen(false); // browser-initiated exit (Esc) leaves zen too
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, [setZen]);

  // Esc exits zen mode (when not fullscreen - fullscreen Esc is handled above).
  useEffect(() => {
    if (!zen) return;
    const onEsc = (e: KeyboardEvent) => e.key === "Escape" && exitZen();
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [zen, exitZen]);

  // ---------- Progress + time estimates ----------
  // Char-weighted book % once saved progress carries it; chapter-uniform fallback.
  const storedPct = currentBook ? progressById[currentBook.id]?.pct : undefined;
  const bookPct =
    storedPct ??
    (chapters.length
      ? ((pos + (paged && pages.length ? (page + 1) / pages.length : 1)) / chapters.length) * 100
      : 0);

  // Reader's measured speed (chars/min over all history) for "time left".
  const [cpm, setCpm] = useState(0);
  useEffect(() => {
    getAllReadingStats()
      .then((stats) => {
        let ms = 0;
        let chars = 0;
        for (const s of stats) {
          ms += s.ms;
          chars += s.chars;
        }
        if (ms >= 60000 && chars > 0) setCpm(chars / (ms / 60000));
      })
      .catch(() => {});
  }, [chapterLoadId]);

  const chapterMinutesLeft = useMemo(() => {
    if (!paged || !pages.length) return 0;
    let remaining = 0;
    for (let j = page; j < pages.length; j++) remaining += charCount(pages[j].text);
    return Math.round(remaining / (cpm || 400));
  }, [paged, pages, page, cpm]);

  // Text scoped to what's being read - current page (paged) or the chapter
  // currently in view (scroll) - for TTS and the AI tools.
  const activeText = paged
    ? currentPage?.text || ""
    : sections.find((s) => s.spineIndex === chapterIndex)?.text ?? sections[0]?.text ?? "";

  const hasPagedContent = !!currentPage && currentPage.blocks.length > 0;

  const surfaceClass = [
    "epub-surface",
    `theme-${settings.theme}`,
    `size-${settings.fontSize}`,
    `leading-${settings.lineHeight}`,
    settings.fontFamily === "mincho" ? "font-mincho" : settings.fontFamily === "gothic" ? "font-gothic" : "",
    settings.proseFlow ? "prose-flow" : "",
  ].join(" ");

  const sheetClass = `epub-sheet width-${settings.pageWidth} text-parser-container ${
    FONT_CLASS[settings.fontSize]
  }`;

  const toolbarBtn =
    "p-2 rounded-lg text-gray-500 dark:text-[#d8dee9] hover:bg-white dark:hover:bg-[#434c5e] hover:text-gray-700 dark:hover:text-[#eceff4] transition-colors";

  return (
    <>
    <div
      ref={cardRef}
      className={`bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg flex flex-col min-h-[60vh] overflow-hidden ${
        isFs ? "h-screen rounded-none" : "rounded-xl"
      }`}
    >
      {/* Whole-book progress */}
      <div className="h-1 w-full bg-gray-100 dark:bg-[#2e3440]">
        <div
          className="h-full bg-[#5e81ac] dark:bg-[#88c0d0] transition-[width] duration-300"
          style={{ width: `${Math.min(100, Math.max(0, bookPct))}%` }}
        />
      </div>

      {/* Toolbar */}
      {!zen && (
        <div className="px-4 sm:px-5 py-3 border-b border-gray-100 dark:border-[#434c5e] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-[#eceff4] truncate">
              {chapters[pos]?.label || currentBook?.title}
            </h2>
            <p className="text-[11px] text-gray-400 dark:text-[#81a1c1]">
              Chapter {pos + 1} of {chapters.length}
              {paged && pages.length > 1 ? ` · Page ${page + 1}/${pages.length}` : ""}
              {paged && chapterMinutesLeft >= 1 ? ` · ~${chapterMinutesLeft} min left` : ""}
            </p>
          </div>

          {settings.engine === "mecab" && (
            <select
              value={jpColorScheme}
              onChange={(e) => setJpColorScheme(e.target.value as any)}
              aria-label="Word color scheme"
              className="text-xs rounded-lg border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] text-gray-600 dark:text-[#d8dee9] px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-[#88c0d0] transition-colors"
            >
              {jpColorSchemeOptions.map((s) => (
                <option key={s} value={s}>{jpColorSchemeLabels[s]}</option>
              ))}
            </select>
          )}

          <div className="flex items-center gap-0.5 flex-shrink-0 rounded-xl bg-gray-50 dark:bg-[#2e3440] p-0.5">
            <button
              onClick={() => setSetting("showFurigana", !settings.showFurigana)}
              aria-label="Toggle furigana"
              aria-pressed={settings.showFurigana}
              title={settings.showFurigana ? "Hide furigana" : "Show furigana on all words"}
              className={
                settings.showFurigana
                  ? "p-2 rounded-lg bg-white dark:bg-[#434c5e] text-[#5e81ac] dark:text-[#88c0d0] shadow-sm transition-colors"
                  : toolbarBtn
              }
            >
              <span className="block h-4 w-4 text-[13px] leading-4 font-semibold text-center">ふ</span>
            </button>
            <EpubTTS text={activeText} onActivity={() => trackerRef.current?.markActivity()} />
            <button
              onClick={() => setSearchOpen(true)}
              aria-label="Search book"
              title="Search this book"
              className={toolbarBtn}
            >
              <MagnifyingGlassIcon className="h-4 w-4" />
            </button>
            <button
              onClick={() => setBookmarksOpen(true)}
              aria-label="Bookmarks"
              title="Bookmarks & notes"
              className={toolbarBtn}
            >
              <BookmarkIcon className="h-4 w-4" />
            </button>
            <button
              onClick={() => setStatsOpen(true)}
              aria-label="Reading stats"
              title="Reading stats & book insights"
              className={toolbarBtn}
            >
              <ChartBarIcon className="h-4 w-4" />
            </button>
            <button
              onClick={enterZen}
              aria-label="Zen mode"
              title="Distraction-free reading"
              className={toolbarBtn}
            >
              <ArrowsPointingOutIcon className="h-4 w-4" />
            </button>
            <EpubSettingsMenu />
          </div>
        </div>
      )}

      {/* Reading surface (wrapper hosts the gutter tap zones) */}
      <div className="relative flex flex-col flex-1 min-h-0">
        <div
          ref={scrollRef}
          className={`flex-1 overflow-y-auto px-3 sm:px-6 lg:px-10 py-6 ${
            zen ? (isFs ? "max-h-screen" : "max-h-[calc(100vh-1rem)]") : "max-h-[calc(100vh-220px)]"
          } ${surfaceClass}`}
        >
          {zen && (
            <button
              onClick={exitZen}
              aria-label="Exit zen mode"
              title="Exit (Esc)"
              className="fixed top-4 right-4 z-30 p-2 rounded-full bg-black/10 dark:bg-white/10 text-gray-600 dark:text-[#d8dee9] hover:bg-black/20 dark:hover:bg-white/20 backdrop-blur-sm transition-colors"
            >
              <ArrowsPointingInIcon className="h-5 w-5" />
            </button>
          )}

          {paged ? (
            <div key={`${chapterIndex}-${page}`} className={`epub-page-enter epub-sheet-paged ${sheetClass}`}>
              {loadingChapter ? (
                <p className="text-sm opacity-60">Loading chapter…</p>
              ) : !hasPagedContent ? (
                <p className="text-sm opacity-60">This chapter has no readable text.</p>
              ) : (
                <EpubBlocks blocks={currentPage.blocks} settings={settings} />
              )}
            </div>
          ) : (
            <div className={`epub-page-enter ${sheetClass}`}>
              {loadingChapter && sections.length === 0 ? (
                <p className="text-sm opacity-60">Loading chapter…</p>
              ) : (
                sections.map((sec, i) => (
                  <section key={sec.spineIndex} data-spine={sec.spineIndex} className="epub-scroll-section">
                    {i > 0 && (
                      <div className="epub-chapter-divider" aria-hidden="true">
                        <span>{sec.label}</span>
                      </div>
                    )}
                    {sec.blocks.length === 0 ? (
                      <p className="text-sm opacity-60">This chapter has no readable text.</p>
                    ) : (
                      <EpubBlocks blocks={sec.blocks} settings={settings} />
                    )}
                  </section>
                ))
              )}

              {/* Auto-load sentinel / end-of-book marker */}
              {sections.length > 0 && !reachedEnd && (
                <div ref={sentinelRef} className="py-6 text-center">
                  <span className="text-xs font-sans opacity-50">
                    {appending ? "Loading next chapter…" : ""}
                  </span>
                </div>
              )}
              {reachedEnd && (
                <div className="py-10 flex flex-col items-center gap-2 font-sans opacity-60">
                  <CheckCircleIcon className="h-6 w-6" />
                  <span className="text-sm">End of book · 終わり</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Desktop gutter tap zones (paged mode): click the margins to turn pages */}
        {paged && (
          <>
            <button
              onClick={goPrev}
              disabled={atStart}
              aria-label="Previous page"
              className="epub-tap-zone hidden lg:flex left-0 text-gray-500 dark:text-[#d8dee9]"
            >
              <ChevronLeftIcon className="h-6 w-6" />
            </button>
            <button
              onClick={goNext}
              disabled={atEnd}
              aria-label="Next page"
              className="epub-tap-zone hidden lg:flex right-0 text-gray-500 dark:text-[#d8dee9]"
            >
              <ChevronRightIcon className="h-6 w-6" />
            </button>
          </>
        )}
      </div>

      {/* Pager (paged mode only) */}
      {paged && !zen && (
        <div className="px-5 py-3 border-t border-gray-100 dark:border-[#434c5e] flex items-center gap-4 bg-white dark:bg-[#3b4252]">
          <button
            onClick={goPrev}
            disabled={atStart}
            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg text-sm font-medium border border-gray-200 dark:border-[#4c566a] text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <ChevronLeftIcon className="h-4 w-4" /> Prev
          </button>
          <div className="flex-1 flex items-center gap-3 min-w-0">
            <input
              type="range"
              min={1}
              max={Math.max(1, pages.length)}
              value={page + 1}
              onChange={(e) => setPage(Number(e.target.value) - 1)}
              disabled={pages.length <= 1}
              aria-label="Go to page"
              className="flex-1 min-w-0 h-1.5 cursor-pointer accent-[#5e81ac] dark:accent-[#88c0d0] disabled:opacity-30"
            />
            <span className="text-xs text-gray-400 dark:text-[#81a1c1] tabular-nums whitespace-nowrap">
              {pages.length > 0 ? `${page + 1} / ${pages.length}` : ""}
            </span>
          </div>
          <button
            onClick={goNext}
            disabled={atEnd}
            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg text-sm font-medium border border-transparent text-white bg-[#5e81ac] dark:bg-[#5e81ac] hover:bg-[#81a1c1] dark:hover:bg-[#81a1c1] disabled:opacity-30 disabled:cursor-not-allowed"
          >
            Next <ChevronRightIcon className="h-4 w-4" />
          </button>
        </div>
      )}

      <EpubSearchModal isOpen={searchOpen} onClose={() => setSearchOpen(false)} />
      <EpubBookmarksPanel isOpen={bookmarksOpen} onClose={() => setBookmarksOpen(false)} />
      <EpubStatsPanel isOpen={statsOpen} onClose={() => setStatsOpen(false)} />
    </div>

    {/* AI analysis tools - scoped to the text currently being read */}
    {!zen && !loadingChapter && activeText && <EpubAiTools text={activeText} />}
    </>
  );
}
