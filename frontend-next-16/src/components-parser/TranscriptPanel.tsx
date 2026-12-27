"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  ArrowDownTrayIcon,
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  ChevronDownIcon,
  MagnifyingGlassIcon,
  PencilSquareIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import he from "he";
import TranscriptLineWords from "@/components-parser/TranscriptLineWords";
import IchiranModal from "@/components/IchiranModal";
import { alignEnglish } from "@/features/parser/alignEnglish";
import { htmlLang, type StudyLang } from "@/lib/studyLang";

interface Subtitle {
  offset: number;
  duration: number;
  text: string;
  lang?: string;
}

interface TranscriptPanelProps {
  japaneseSubtitles: Subtitle[];
  englishSubtitles: Subtitle[];
  /** The line playing (or previewed) now; -1 for none. */
  currentIndex: number;
  onSeek: (time: number) => void;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  onClose?: () => void;
  darkMode?: boolean;
  targetLanguage?: StudyLang;
  videoId?: string;
  /** Readings for lines opened into words (same settings as the player line). */
  showFurigana?: boolean;
  /** User's subtitle timing offset (s) - cue times + this = video time. */
  timeShift?: number;
  /** English under each line follows the player's English-line setting. */
  enMode?: 'shown' | 'peek' | 'hidden';
  /** Listening mode: rows from this index on are not heard yet (blurred). */
  spoilerFrom?: number | null;
  /** Subtitles are still being fetched: placeholder rows, not "No subtitles". */
  loading?: boolean;
  /** Scroll along with playback (player setting). Off: never auto-scrolls. */
  follow?: boolean;
}

// A scroll within this long of a wheel/touch/press is the learner's own.
const GESTURE_MS = 1000;

function formatStamp(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * Desktop transcript - the same calm look as the phone transcript: plain
 * rows, the current line marked with an accent bar, search and download
 * behind icons, row tools on hover. Lines open into tappable words (same
 * card + mining as the player line) and can carry a private note.
 */
const TranscriptPanel: React.FC<TranscriptPanelProps> = ({
  japaneseSubtitles,
  englishSubtitles,
  currentIndex,
  onSeek,
  isExpanded = false,
  onToggleExpand,
  onClose,
  darkMode = false,
  targetLanguage = 'ja',
  videoId,
  showFurigana = false,
  timeShift = 0,
  enMode = 'shown',
  spoilerFrom = null,
  loading = false,
  follow = true,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [notes, setNotes] = useState<Map<number, string>>(() => {
    if (typeof window === 'undefined' || !videoId) return new Map();
    try {
      const stored = localStorage.getItem(`transcript-notes-${videoId}`);
      if (stored) return new Map(JSON.parse(stored));
    } catch {}
    return new Map();
  });
  const [editingNoteIndex, setEditingNoteIndex] = useState<number>(-1);
  const [editingNoteText, setEditingNoteText] = useState<string>("");
  // Lines opened into tappable words (same card + mining as the player line)
  const [openLines, setOpenLines] = useState<Set<number>>(() => new Set());
  const [breakdown, setBreakdown] = useState<string | null>(null);
  const [offView, setOffView] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const userScrolledAt = useRef(0);
  const programmatic = useRef(false);
  // Follow the playhead only while the learner is with it: scrolling the
  // current line out of view stops following until it is back in view or
  // "Current line" is tapped (a 5 s timer pulled readers back mid-reading).
  const followingRef = useRef(true);

  // Persist notes to localStorage
  useEffect(() => {
    if (!videoId) return;
    try {
      if (notes.size === 0) localStorage.removeItem(`transcript-notes-${videoId}`);
      else localStorage.setItem(`transcript-notes-${videoId}`, JSON.stringify(Array.from(notes.entries())));
    } catch {}
  }, [notes, videoId]);

  const english = useMemo(() => alignEnglish(japaneseSubtitles, englishSubtitles), [japaneseSubtitles, englishSubtitles]);
  const rows = useMemo(
    () => japaneseSubtitles.map((sub, index) => ({ index, offset: sub.offset, duration: sub.duration, text: he.decode(sub.text), en: english[index] ?? "" })),
    [japaneseSubtitles, english],
  );

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => r.text.toLowerCase().includes(q) || r.en.toLowerCase().includes(q));
  }, [rows, searchQuery]);

  // Real gestures only - our own scrollTo must not pause following.
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const mark = () => { if (!programmatic.current) userScrolledAt.current = Date.now(); };
    el.addEventListener('wheel', mark, { passive: true });
    el.addEventListener('touchmove', mark, { passive: true });
    el.addEventListener('mousedown', mark, { passive: true });
    return () => {
      el.removeEventListener('wheel', mark);
      el.removeEventListener('touchmove', mark);
      el.removeEventListener('mousedown', mark);
    };
  }, []);

  const rowEl = useCallback((i: number) => listRef.current?.querySelector<HTMLElement>(`[data-line="${i}"]`) ?? null, []);

  const scrollToCurrent = useCallback(() => {
    const container = listRef.current;
    const el = currentIndex >= 0 ? rowEl(currentIndex) : null;
    if (!container || !el) return;
    programmatic.current = true;
    container.scrollTo({ top: el.offsetTop - container.offsetTop - 8, behavior: 'smooth' });
    window.setTimeout(() => { programmatic.current = false; }, 500);
  }, [currentIndex, rowEl]);

  const measureOffView = useCallback(() => {
    const container = listRef.current;
    const el = currentIndex >= 0 ? rowEl(currentIndex) : null;
    if (!container || !el) return false;
    const c = container.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return r.bottom < c.top || r.top > c.bottom;
  }, [currentIndex, rowEl]);

  // Page-turn follow: the highlight walks down the visible lines, and the
  // list turns a page (current line to the top) only when it nears the
  // bottom or leaves the view - a scroll on every line kept the corner of the
  // learner's eye busy next to the video. Not while the learner scrolled by
  // hand recently or is searching.
  const nearPageEnd = useCallback(() => {
    const container = listRef.current;
    const el = currentIndex >= 0 ? rowEl(currentIndex) : null;
    if (!container || !el) return false;
    const c = container.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return r.top < c.top || r.bottom > c.top + c.height * 0.75;
  }, [currentIndex, rowEl]);
  useEffect(() => {
    if (searchQuery || currentIndex < 0) return;
    if (!follow || !followingRef.current || Date.now() - userScrolledAt.current < GESTURE_MS) {
      const off = measureOffView();
      setOffView(off);
      // Playback caught up with where they are reading - rejoin quietly.
      if (!off) followingRef.current = true;
      return;
    }
    if (nearPageEnd()) scrollToCurrent();
    setOffView(false);
  }, [currentIndex, searchQuery, scrollToCurrent, measureOffView, nearPageEnd, follow]);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const off = measureOffView();
        setOffView(off);
        // Only the learner's own scrolling decides whether to follow.
        if (Date.now() - userScrolledAt.current < GESTURE_MS) followingRef.current = !off;
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => { el.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, [measureOffView]);

  const toggleLine = (index: number) => {
    setOpenLines((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const highlightText = (text: string): React.ReactNode => {
    const q = searchQuery.trim();
    if (!q) return text;
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return text.split(new RegExp(`(${escaped})`, "gi")).map((part, i) =>
      part.toLowerCase() === q.toLowerCase()
        ? <mark key={i} className="rounded bg-yellow-100 dark:bg-[#ebcb8b]/40 text-gray-900 dark:text-[#eceff4]">{part}</mark>
        : part,
    );
  };

  const exportAsText = () => {
    const body = rows
      .map((r) => {
        const note = notes.get(r.index);
        return `[${formatStamp(r.offset)}]\n${r.text}${r.en ? `\n${r.en}` : ""}${note ? `\nNote: ${note}` : ""}`;
      })
      .join("\n\n");
    const blob = new Blob([body], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `transcript_${videoId ? videoId.replace(/[^a-z0-9]+/gi, "_").slice(-24) : Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const saveNote = (index: number) => {
    const next = new Map(notes);
    if (editingNoteText.trim()) next.set(index, editingNoteText.trim());
    else next.delete(index);
    setNotes(next);
    setEditingNoteIndex(-1);
    setEditingNoteText("");
  };

  const iconBtn = "min-h-[32px] min-w-[32px] flex items-center justify-center rounded-md text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] hover:bg-gray-100 dark:hover:bg-[#434c5e] transition-colors";

  return (
    <div className={`relative flex flex-col h-full ${darkMode ? "dark bg-[#3b4252] text-[#eceff4]" : "bg-white text-gray-900"}`}>
      {/* Header: title + counter, tools behind icons */}
      <div className="flex items-center gap-1 pl-4 pr-2 min-h-[48px] border-b border-gray-100 dark:border-[#434c5e]">
        <h3 className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">Transcript</h3>
        <span className="ml-1.5 text-xs text-gray-400 dark:text-[#81a1c1] tabular-nums">
          {currentIndex >= 0 ? currentIndex + 1 : '–'} / {rows.length}
        </span>
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => { setSearchOpen((v) => !v); if (searchOpen) setSearchQuery(""); }}
          className={iconBtn}
          aria-label={searchOpen ? "Close search" : "Search transcript"}
          aria-pressed={searchOpen}
          title="Search"
        >
          {searchOpen ? <XMarkIcon className="w-4 h-4" /> : <MagnifyingGlassIcon className="w-4 h-4" />}
        </button>
        <button type="button" onClick={exportAsText} className={iconBtn} aria-label="Download transcript" title="Download (.txt)">
          <ArrowDownTrayIcon className="w-4 h-4" />
        </button>
        {onToggleExpand && (
          <button type="button" onClick={onToggleExpand} className={iconBtn} aria-label={isExpanded ? "Minimize transcript" : "Maximize transcript"} title={isExpanded ? "Minimize" : "Maximize"}>
            {isExpanded ? <ArrowsPointingInIcon className="w-4 h-4" /> : <ArrowsPointingOutIcon className="w-4 h-4" />}
          </button>
        )}
        {onClose && (
          <button type="button" onClick={onClose} className={iconBtn} aria-label="Close transcript" title="Close">
            <XMarkIcon className="w-4 h-4" />
          </button>
        )}
      </div>

      {searchOpen && (
        <div className="px-3 py-2 border-b border-gray-200 dark:border-[#4c566a]">
          <div className="relative rounded-md shadow-sm">
            <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 dark:text-[#81a1c1]" />
            <input
              autoFocus
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search this video"
              className="block w-full rounded-md py-2 pl-10 pr-3 text-sm border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
            />
          </div>
          {searchQuery.trim() && (
            <p className="mt-1 text-xs text-gray-400 dark:text-[#81a1c1]">{visibleRows.length} line{visibleRows.length !== 1 ? "s" : ""}</p>
          )}
        </div>
      )}

      {/* Lines */}
      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain py-1.5">
        {visibleRows.length === 0 && loading && !searchQuery ? (
          <div className="animate-pulse px-4 pt-2" aria-hidden="true">
            {[78, 92, 64, 85, 70, 88, 60, 82].map((w, i) => (
              <div key={i} className="py-2.5">
                <div className="h-3.5 rounded bg-gray-200 dark:bg-[#434c5e]" style={{ width: `${w}%` }} />
                <div className="mt-1.5 h-2.5 rounded bg-gray-200/70 dark:bg-[#434c5e]/70" style={{ width: `${Math.round(w * 0.7)}%` }} />
              </div>
            ))}
          </div>
        ) : visibleRows.length === 0 ? (
          <p className="p-6 text-center text-sm italic text-gray-400 dark:text-[#81a1c1]">
            {searchQuery ? "No lines match" : "No subtitles available"}
          </p>
        ) : (
          visibleRows.map((row) => {
            const isCurrent = row.index === currentIndex;
            // Lines already heard step back (they stay one hover away)
            const isPast = currentIndex >= 0 && row.index < currentIndex && !searchQuery;
            const note = notes.get(row.index);
            const editing = editingNoteIndex === row.index;
            const open = openLines.has(row.index);
            return (
              <div
                key={row.index}
                data-line={row.index}
                className={`group mx-1.5 rounded-lg overflow-hidden transition-colors ${
                  isCurrent ? "bg-gray-100/80 dark:bg-[#434c5e]/70" : "hover:bg-gray-50 dark:hover:bg-[#434c5e]/40"
                }`}
              >
                <div className="flex items-start gap-1 pl-3 pr-1">
                  <button type="button" onClick={() => onSeek(row.offset)} className={`flex-1 min-w-0 py-2.5 text-left transition-opacity ${isPast ? "opacity-50 group-hover:opacity-100" : ""}`}>
                    <span className={`block subtitle-cjk text-[15px] leading-relaxed ${isCurrent ? "text-gray-900 dark:text-[#eceff4]" : "text-gray-700 dark:text-[#d8dee9]"} ${spoilerFrom !== null && row.index >= spoilerFrom && !searchQuery ? "blur-[5px] select-none" : ""}`} lang={htmlLang(targetLanguage)}>
                      {highlightText(row.text)}
                    </span>
                    {row.en && enMode !== "hidden" && (
                      <span className={`block mt-0.5 text-xs leading-snug text-gray-500 dark:text-[#81a1c1] ${enMode === "peek" ? "blur-[3px] hover:blur-none transition-[filter]" : ""}`}>
                        {highlightText(row.en)}
                      </span>
                    )}
                  </button>
                  {/* Row tools - the words chevron always shows (it is how a
                      line becomes tappable words, and hidden it was never
                      found); timestamp and note stay quiet until hover/focus. */}
                  <div className="flex flex-col items-end pt-1.5">
                    <span className={`px-1 text-[10px] text-gray-400 dark:text-[#81a1c1] tabular-nums transition-opacity ${open || editing ? "" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"}`}>{formatStamp(row.offset + timeShift)}</span>
                    <div className="flex">
                      <button
                        type="button"
                        onClick={() => toggleLine(row.index)}
                        className={`${iconBtn} ${open || isCurrent ? "" : "!text-gray-300 dark:!text-[#4c566a] group-hover:!text-gray-500 dark:group-hover:!text-[#81a1c1]"}`}
                        aria-expanded={open}
                        aria-label={open ? "Hide words" : "Tap words in this line"}
                        title={open ? "Hide words" : "Tap words in this line"}
                      >
                        <ChevronDownIcon className={`w-4 h-4 transition-transform ${open ? "rotate-180" : ""}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => { setEditingNoteIndex(row.index); setEditingNoteText(note ?? ""); }}
                        className={`${iconBtn} transition-opacity ${open || editing || note ? "" : "opacity-0 group-hover:opacity-100 focus:opacity-100"}`}
                        aria-label={note ? "Edit note" : "Add a note"}
                        title={note ? "Edit note" : "Add a note"}
                      >
                        <PencilSquareIcon className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {open && (
                  <div className="px-3 pb-3 pt-1 bg-gray-50 dark:bg-[#2e3440]">
                    <TranscriptLineWords
                      text={row.text}
                      offset={row.offset + timeShift}
                      duration={row.duration}
                      en={row.en}
                      lang={targetLanguage}
                      showFurigana={showFurigana}
                      onBreakdown={targetLanguage === 'ja' ? setBreakdown : undefined}
                    />
                  </div>
                )}

                {editing ? (
                  <div className="px-3 pb-3 space-y-2">
                    <textarea
                      value={editingNoteText}
                      onChange={(e) => setEditingNoteText(e.target.value)}
                      placeholder="Your note on this line"
                      rows={2}
                      autoFocus
                      className="w-full px-2 py-1.5 text-sm rounded-md border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] resize-none"
                    />
                    <div className="flex items-center gap-3 text-xs">
                      <button type="button" onClick={() => saveNote(row.index)} className="font-medium text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">Save note</button>
                      <button type="button" onClick={() => { setEditingNoteIndex(-1); setEditingNoteText(""); }} className="text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#d8dee9]">Cancel</button>
                    </div>
                  </div>
                ) : note ? (
                  <p className="mx-3 mb-2.5 pl-2.5 border-l-2 border-yellow-300 dark:border-[#ebcb8b]/60 text-xs italic text-gray-600 dark:text-[#d8dee9]">{note}</p>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      {offView && currentIndex >= 0 && !searchQuery && (
        <button
          type="button"
          onClick={() => { userScrolledAt.current = 0; followingRef.current = true; scrollToCurrent(); setOffView(false); }}
          className="absolute left-1/2 -translate-x-1/2 bottom-3 inline-flex items-center px-3.5 py-1.5 rounded-full text-xs font-medium shadow-lg bg-white dark:bg-[#434c5e] text-indigo-600 dark:text-[#88c0d0] border border-gray-200 dark:border-[#4c566a]"
        >
          Current line
        </button>
      )}

      {targetLanguage === 'ja' && (
        <IchiranModal isOpen={breakdown !== null} onClose={() => setBreakdown(null)} sentence={breakdown ?? ''} />
      )}
    </div>
  );
};

export default TranscriptPanel;
