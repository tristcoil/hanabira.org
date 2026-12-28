"use client";

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import he from "he";
import {
  ArrowDownIcon,
  ArrowDownTrayIcon,
  ChevronDownIcon,
  MagnifyingGlassIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import TranscriptLineWords from "@/components-parser/TranscriptLineWords";
import type { StudyLang } from "@/lib/studyLang";
import { alignEnglish } from "@/features/parser/alignEnglish";
import IchiranModal from "@/components/IchiranModal";
import type { PhoneEnMode } from "./PhoneSettingsSheet";

type Cue = { text: string; offset: number; duration: number };

interface PhoneTranscriptProps {
  lines: Cue[];
  enLines: Cue[];
  currentIndex: number;
  onSeekLine: (index: number) => void;
  targetLanguage: StudyLang;
  enMode: PhoneEnMode;
  showFurigana: boolean;
  isPlaying: boolean;
  /** The pinned player block - its bottom edge is where readable space starts. */
  pinnedRef: React.RefObject<HTMLElement | null>;
  exportName?: string;
  /** Subtitles are still being fetched: show placeholder rows in the list's place. */
  loading?: boolean;
  /** Extra px under the pinned player that the readable band must clear
      (a status pill hanging from its bottom edge). */
  topInset?: number;
  /** Scroll along with playback (player setting). Off: never auto-scrolls. */
  follow?: boolean;
  /** User's subtitle timing offset (s) - cue times + this = video time. */
  timeShift?: number;
  /** Listening mode: rows from this index on are not heard yet (blurred). */
  spoilerFrom?: number | null;
  /** The player's controls sit in a bar fixed to the bottom edge (portrait
      phones): the readable band ends at it and the jump pill floats above it. */
  aboveBar?: boolean;
}

// A scroll within this long of a touch/wheel gesture is the learner's own.
const GESTURE_MS = 1000;

function formatStamp(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const mm = String(m).padStart(h ? 2 : 1, "0");
  return `${h ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`;
}

interface RowProps {
  index: number;
  text: string;
  cue: Cue;
  en: string;
  isCurrent: boolean;
  expanded: boolean;
  enMode: PhoneEnMode;
  targetLanguage: StudyLang;
  showFurigana: boolean;
  onSeek: (index: number) => void;
  onToggle: (index: number) => void;
  onAnalyze: (text: string) => void;
  timeShift: number;
  /** Listening mode: the line has not been heard yet - blur it. */
  spoiler?: boolean;
  /** Already heard - the row steps back. */
  past?: boolean;
}

const TranscriptRow = memo(function TranscriptRow({
  index, text, cue, en, isCurrent, expanded, enMode, targetLanguage, showFurigana, onSeek, onToggle, onAnalyze, timeShift, spoiler, past,
}: RowProps) {
  // Every row has ONE shape, playing or not: the playing row only changes its
  // tint. It used to collapse into the line's tools (and the previous one
  // grew back) on every cue, which moved every row under it.
  return (
    <li data-line={index} className="scroll-mt-2">
      <div
        className={`flex items-start gap-1 pl-3 pr-1 transition-colors ${
          isCurrent ? "bg-gray-100/80 dark:bg-[#3b4252]" : ""
        }`}
      >
        <button type="button" onClick={() => onSeek(index)} className={`flex-1 min-w-0 py-2.5 text-left transition-opacity ${past ? "opacity-50" : ""}`}>
          <span className={`block subtitle-cjk text-[15px] leading-relaxed ${isCurrent ? "text-gray-900 dark:text-[#eceff4]" : "text-gray-700 dark:text-[#d8dee9]"} ${spoiler ? "blur-[5px] select-none" : ""}`}>
            {text}
          </span>
          {en && enMode !== "hidden" && (
            <span className={`block mt-0.5 text-xs leading-snug text-gray-500 dark:text-[#81a1c1] ${enMode === "peek" ? "blur-[3px] select-none" : ""}`}>
              {en}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => onToggle(index)}
          aria-expanded={expanded}
          aria-label={expanded ? "Hide words" : "Tap words in this line"}
          className="mt-1 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-gray-300 dark:text-[#4c566a] hover:text-gray-500 dark:hover:text-[#81a1c1] transition-colors"
        >
          <ChevronDownIcon className={`w-4 h-4 transition-transform ${expanded ? "rotate-180 text-gray-500 dark:text-[#81a1c1]" : ""}`} />
        </button>
      </div>
      {expanded && (
        // Same words, card and mining as the player line - with this row's
        // own cue timing + English as the tap context.
        <div className="px-3 pt-1 pb-3 bg-gray-100/60 dark:bg-[#3b4252]/60">
          <TranscriptLineWords
            text={text}
            offset={cue.offset + timeShift}
            duration={cue.duration}
            en={en}
            lang={targetLanguage}
            showFurigana={showFurigana}
            onBreakdown={targetLanguage === "ja" ? onAnalyze : undefined}
          />
        </div>
      )}
    </li>
  );
});

/**
 * Phone transcript: the scrolling surface under the pinned player (the
 * YouTube-app layout). Current line highlighted and followed, tap a line to
 * jump there, open a line to tap its words. Page scroll only - no nested
 * scroll box. Replaces the phone's "All Subtitles" text dump and the
 * separate Sentence Breakdown list.
 */
function PhoneTranscript({
  lines, enLines, currentIndex, onSeekLine, targetLanguage, enMode, showFurigana, isPlaying, pinnedRef, exportName, loading = false, topInset = 0, follow = true, timeShift = 0, spoilerFrom = null, aboveBar = false,
}: PhoneTranscriptProps) {
  const listRef = useRef<HTMLOListElement>(null);
  const userScrolledAt = useRef(0);
  // Follow the playhead only while the learner is with it. Scrolling the
  // playing line out of view stops following until it is back in view (or
  // "Current line" is tapped). It used to be a 5s timer, so closing a word
  // card read further down (which resumes playback) yanked the page back.
  const followingRef = useRef(true);
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [analyze, setAnalyze] = useState<string | null>(null);
  // Which side of the readable band the playing line is on (false = in it)
  const [offBand, setOffBand] = useState<false | "above" | "below">(false);

  const texts = useMemo(() => lines.map((l) => he.decode(l.text)), [lines]);
  const en = useMemo(() => alignEnglish(lines, enLines), [lines, enLines]);
  useEffect(() => { setExpanded(new Set()); }, [lines]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    const hits = new Set<number>();
    texts.forEach((t, i) => {
      if (t.toLowerCase().includes(q) || en[i]?.toLowerCase().includes(q)) hits.add(i);
    });
    return hits;
  }, [query, texts, en]);

  // Real gestures only - programmatic follow scrolls must not pause following.
  useEffect(() => {
    const mark = () => { userScrolledAt.current = Date.now(); };
    window.addEventListener("touchmove", mark, { passive: true });
    window.addEventListener("wheel", mark, { passive: true });
    return () => {
      window.removeEventListener("touchmove", mark);
      window.removeEventListener("wheel", mark);
    };
  }, []);

  const rowEl = useCallback((i: number) => listRef.current?.querySelector<HTMLElement>(`[data-line="${i}"]`) ?? null, []);

  // Is the current row outside the readable band (below the pinned player,
  // above the bottom edge)?
  const measureOffBand = useCallback((): false | "above" | "below" => {
    const el = currentIndex >= 0 ? rowEl(currentIndex) : null;
    if (!el) return false;
    const r = el.getBoundingClientRect();
    // -1 / +1: a row resting exactly on the band's edge is in it.
    const top = (pinnedRef.current?.getBoundingClientRect().bottom ?? 0) + topInset - 1;
    const bar = aboveBar ? document.querySelector<HTMLElement>("[data-player-bar]") : null;
    const bottom = (bar ? bar.getBoundingClientRect().top : window.innerHeight) - 8;
    return r.top < top ? "above" : r.bottom > bottom ? "below" : false;
  }, [currentIndex, pinnedRef, rowEl, aboveBar, topInset]);

  const scrollToCurrent = useCallback((smooth: boolean) => {
    const el = currentIndex >= 0 ? rowEl(currentIndex) : null;
    if (!el) return;
    // The pinned player is sticky: once the page has scrolled it sits at the
    // top edge, so its height is where the readable band starts.
    const pinnedHeight = pinnedRef.current?.getBoundingClientRect().height ?? 0;
    const target = window.scrollY + el.getBoundingClientRect().top - pinnedHeight - topInset - 8;
    window.scrollTo({ top: Math.max(0, target), behavior: smooth ? "smooth" : "auto" });
  }, [currentIndex, pinnedRef, rowEl, topInset]);

  // Follow the playhead while playing, a page at a time: the highlight walks
  // down the rows on screen and nothing scrolls until the playing line leaves
  // the readable band - then one scroll brings it to the top. (It used to
  // scroll on every cue: motion under the line being read, every few seconds.)
  // Not while the learner is reading elsewhere (scrolled the playing line out
  // of view, or mid-gesture) or searching.
  useEffect(() => {
    if (!isPlaying || matches || currentIndex < 0) return;
    if (!follow || !followingRef.current || Date.now() - userScrolledAt.current < GESTURE_MS) {
      const off = measureOffBand();
      setOffBand(off);
      // Playback caught up with where they are reading: rejoin quietly,
      // without moving the page this time.
      if (!off) followingRef.current = true;
      return;
    }
    if (measureOffBand()) scrollToCurrent(true);
    setOffBand(false);
  }, [currentIndex, isPlaying, matches, measureOffBand, scrollToCurrent, follow]);

  // Keep the "Current line" pill honest while the learner scrolls.
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const off = measureOffBand();
        setOffBand(off);
        // Only the learner's own scrolling decides whether to follow - a
        // smooth follow scroll passes through "off band" on its way.
        if (Date.now() - userScrolledAt.current < GESTURE_MS) followingRef.current = !off;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, [measureOffBand]);

  const toggle = useCallback((i: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  }, []);

  const exportText = () => {
    const body = texts
      .map((t, i) => `[${formatStamp(lines[i].offset)}]\n${t}${en[i] ? `\n${en[i]}` : ""}`)
      .join("\n\n");
    const blob = new Blob([body], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${exportName || "transcript"}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (lines.length === 0) {
    // Placeholder rows hold the list's place while subtitles load, so the
    // page below the player has its final shape from the first frame.
    return loading ? <TranscriptSkeleton /> : null;
  }

  return (
    <section aria-label="Transcript">
      <div className="flex items-center gap-1 px-3 min-h-[44px]">
        <h2 className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">Transcript</h2>
        <span className="ml-1.5 text-xs text-gray-400 dark:text-[#81a1c1] tabular-nums">
          {currentIndex >= 0 ? currentIndex + 1 : "–"} / {lines.length}
        </span>
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => { setSearchOpen((v) => !v); if (searchOpen) setQuery(""); }}
          aria-label={searchOpen ? "Close search" : "Search transcript"}
          aria-pressed={searchOpen}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
        >
          {searchOpen ? <XMarkIcon className="w-4 h-4" /> : <MagnifyingGlassIcon className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={exportText}
          aria-label="Download transcript"
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
        >
          <ArrowDownTrayIcon className="w-4 h-4" />
        </button>
      </div>
      {searchOpen && (
        <div className="px-3 pb-2">
          <div className="relative rounded-md shadow-sm">
            <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 dark:text-[#81a1c1]" />
            <input
              autoFocus
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search this video"
              className="block w-full rounded-md py-2 pl-10 pr-3 text-sm border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
            />
          </div>
          {matches && (
            <p className="mt-1 text-xs text-gray-400 dark:text-[#81a1c1]">
              {matches.size} line{matches.size !== 1 ? "s" : ""}
            </p>
          )}
        </div>
      )}
      <ol ref={listRef}>
        {texts.map((t, i) =>
          matches && !matches.has(i) ? null : (
            <TranscriptRow
              key={i}
              index={i}
              text={t}
              cue={lines[i]}
              en={en[i]}
              isCurrent={i === currentIndex}
              expanded={expanded.has(i)}
              enMode={enMode}
              targetLanguage={targetLanguage}
              showFurigana={showFurigana}
              onSeek={onSeekLine}
              onToggle={toggle}
              onAnalyze={setAnalyze}
              timeShift={timeShift}
              spoiler={spoilerFrom !== null && !matches && i >= spoilerFrom}
              past={!matches && currentIndex >= 0 && i < currentIndex}
            />
          ),
        )}
      </ol>

      {offBand && currentIndex >= 0 && !matches && (
        <button
          type="button"
          onClick={() => { userScrolledAt.current = 0; followingRef.current = true; scrollToCurrent(true); }}
          className={`fixed z-40 left-1/2 -translate-x-1/2 ${aboveBar ? "bottom-[calc(4.25rem+env(safe-area-inset-bottom))]" : "bottom-[calc(1rem+env(safe-area-inset-bottom))]"} inline-flex items-center gap-1 pl-2.5 pr-3 py-1.5 rounded-full text-xs font-medium shadow-md backdrop-blur-md bg-white/90 dark:bg-[#434c5e]/90 text-indigo-600 dark:text-[#88c0d0] ring-1 ring-gray-200/80 dark:ring-[#4c566a]`}
        >
          <ArrowDownIcon className={`w-3.5 h-3.5 ${offBand === "above" ? "rotate-180" : ""}`} aria-hidden="true" />
          Current line
        </button>
      )}

      {targetLanguage === "ja" && (
        <IchiranModal isOpen={analyze !== null} onClose={() => setAnalyze(null)} sentence={analyze ?? ""} />
      )}
    </section>
  );
}

/** The transcript's shape while its lines load: header row + quiet bars. Also
    the page-level loading skeleton's lower half (PlayerSkeleton). */
export function TranscriptSkeleton() {
  return (
    <div aria-hidden="true" className="min-h-[100dvh]">
      <div className="flex items-center px-3 min-h-[44px]">
        <span className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">Transcript</span>
      </div>
      <div className="animate-pulse">
        {[78, 92, 64, 85, 70, 88, 60].map((w, i) => (
          <div key={i} className="px-3 py-2.5">
            <div className="h-[15px] my-[5px] rounded bg-gray-200 dark:bg-[#434c5e]" style={{ width: `${w}%` }} />
            <div className="mt-1.5 h-3 rounded bg-gray-200/70 dark:bg-[#434c5e]/70" style={{ width: `${Math.round(w * 0.7)}%` }} />
          </div>
        ))}
      </div>
    </div>
  );
}

export default memo(PhoneTranscript);
