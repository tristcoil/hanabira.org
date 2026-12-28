"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChartBarIcon, XMarkIcon, FireIcon } from "@heroicons/react/24/outline";
import { useUser } from "@/lib/localUser";
import { useEpubStore } from "@/features/epub/store";
import { useParserStore } from "@/features/parser/store";
import { getAllReadingStats, statDate, type ReadingStat } from "@/features/epub/db";
import { getBookCoverage, scanHasWords } from "@/features/coverage/bookCoverage";
import CloseTheGapPanel from "@/components/coverage/CloseTheGapPanel";
import GapClosedBanner from "@/components/coverage/GapClosedBanner";
import { fetchLexemeFlags, type LexemeFlags } from "@/features/knowledge/encounterSync";
import type { Coverage } from "@/features/coverage/coverage";
import { useToast } from "@/components/ui/ToastProvider";
import { useKnownKanji } from "@/features/coverage/useKnownKanji";
import { extractKanji } from "@/features/coverage/knownKanji";
import LearnKanjiHere from "@/features/coverage/LearnKanjiHere";
import {
  recordItemCoverage,
  displayDelta,
  baselineTooltip,
  type CoverageBaseline,
} from "@/features/coverage/itemCoverage";

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

const FALLBACK_CPM = 400; // chars/min assumed until the reader has real history

function fmtDuration(ms: number): string {
  const min = Math.round(ms / 60000);
  if (min < 1) return ms > 0 ? "<1m" : "0m";
  if (min < 60) return `${min}m`;
  return `${Math.floor(min / 60)}h ${min % 60}m`;
}

function fmtNum(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

/** Last `days` local calendar dates, ascending, as YYYY-MM-DD. */
function lastDates(days: number): string[] {
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    out.push(statDate(d));
  }
  return out;
}

/** Consecutive reading days ending today (or yesterday if today is untouched). */
function calcStreak(activeDates: Set<string>): number {
  let streak = 0;
  const d = new Date();
  if (!activeDates.has(statDate(d))) d.setDate(d.getDate() - 1);
  while (activeDates.has(statDate(d))) {
    streak += 1;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

/**
 * Reading stats side panel: progress + time/characters for the open book,
 * daily activity for the last 14 days, streak, and whole-book insights
 * (length, time-to-finish estimate, kanji frequency). All data is local.
 */
export default function EpubStatsPanel({ isOpen, onClose }: Props) {
  const currentBook = useEpubStore((s) => s.currentBook);
  const scan = useEpubStore((s) => s.scan);
  // Unified portal kanji knowledge - tints the most-frequent-kanji chips.
  const knownKanji = useKnownKanji();
  const topKanjiKnownCount = useMemo(() => {
    if (!knownKanji || !scan?.topKanji?.length) return null;
    return scan.topKanji.slice(0, 30).filter(([k]) => knownKanji.known.has(k)).length;
  }, [knownKanji, scan]);
  // Book-wide known-kanji count: exact from kanjiChars (newer scans), else a
  // lower bound derived from the stored word list (older cached scans).
  const bookKanjiKnown = useMemo(() => {
    if (!knownKanji || !scan) return null;
    const chars = scan.kanjiChars
      ? Array.from(scan.kanjiChars)
      : scan.words?.length
        ? extractKanji(scan.words.map(([w]) => w).join(""))
        : null;
    if (!chars || chars.length === 0) return null;
    let known = 0;
    for (const ch of chars) if (knownKanji.known.has(ch)) known += 1;
    return { known, exact: Boolean(scan.kanjiChars) };
  }, [knownKanji, scan]);
  const progressById = useEpubStore((s) => s.progressById);
  const selectWord = useParserStore((s) => s.selectWord);
  const { user } = useUser();
  const { showToast } = useToast();

  const [stats, setStats] = useState<ReadingStat[]>([]);
  const [coverage, setCoverage] = useState<Coverage | null>(null);
  // Leech/due words in this book (P2.2) - null while anonymous/unfetched.
  const [bookFlags, setBookFlags] = useState<LexemeFlags | null>(null);
  const [covBaseline, setCovBaseline] = useState<CoverageBaseline | null>(null);

  useEffect(() => {
    if (isOpen) getAllReadingStats().then(setStats).catch(() => {});
  }, [isOpen]);

  // Leech/due flags over the book's scan words (logged-in only; uncached -
  // `due` is time-sensitive). scan.words is already frequency-sorted.
  useEffect(() => {
    if (!isOpen || !scan?.words?.length) {
      setBookFlags(null);
      return;
    }
    let cancelled = false;
    fetchLexemeFlags(scan.words.map(([w]) => w))
      .then((f) => {
        if (!cancelled) setBookFlags(f);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen, user, scan]);

  // Comprehension coverage for the open book (scan v2 words + known words).
  useEffect(() => {
    if (!isOpen || !scan) {
      setCoverage(null);
      return;
    }
    let cancelled = false;
    getBookCoverage(scan)
      .then((c) => {
        if (!cancelled) setCoverage(c);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen, scan]);

  // Measurement: one coverage_badge_seen per panel-open, once real coverage renders.
  const covBadgeSeenRef = useRef(false);
  useEffect(() => {
    if (!isOpen) {
      covBadgeSeenRef.current = false;
      return;
    }
    if (covBadgeSeenRef.current || !currentBook || !coverage || !scanHasWords(scan)) return;
    covBadgeSeenRef.current = true;
  }, [isOpen, coverage, currentBook, scan]);

  // Per-item coverage history (plan C2/C3): record this measurement and pick
  // up how much the book has risen since it was last opened.
  useEffect(() => {
    if (!coverage || !currentBook) return;
    let cancelled = false;
    recordItemCoverage({
      contentType: "book",
      contentId: `book:${currentBook.id}`,
      label: currentBook.title,
      pct: coverage.tokenPct,
      seenPct: coverage.seenPct,
      uniqueTotal: coverage.uniqueTotal,
    }).then((b) => {
      if (!cancelled) setCovBaseline(b);
    });
    return () => {
      cancelled = true;
    };
  }, [coverage, currentBook]);

  const covDelta = coverage ? displayDelta(coverage.tokenPct, covBaseline) : null;

  // Milestone floors: one toast per 80/90/95/98 crossing; never re-fires or
  // fires downward (the stored floor only ever increases).
  useEffect(() => {
    if (!coverage || !currentBook) return;
    const key = `covMilestone:${currentBook.id}`;
    let stored = 0;
    try {
      stored = Number(window.localStorage.getItem(key)) || 0;
    } catch {
      /* ignore */
    }
    const reached = [98, 95, 90, 80].find((f) => coverage.tokenPct >= f) || 0;
    if (reached > stored) {
      try {
        window.localStorage.setItem(key, String(reached));
      } catch {
        /* ignore */
      }
      showToast({
        type: "success",
        message: `This book is now ${reached}% readable`,
        description: "Reviews and reading keep moving this number up.",
        duration: 7000,
      });
    }
  }, [coverage, currentBook, showToast]);

  const derived = useMemo(() => {
    const today = statDate();
    let totalMs = 0;
    let totalChars = 0;
    let bookMs = 0;
    let bookChars = 0;
    let todayMs = 0;
    let todayChars = 0;
    const activeDates = new Set<string>();
    const byDate = new Map<string, { ms: number; chars: number }>();

    for (const s of stats) {
      totalMs += s.ms;
      totalChars += s.chars;
      if (s.ms > 0 || s.chars > 0) activeDates.add(s.date);
      if (currentBook && s.bookId === currentBook.id) {
        bookMs += s.ms;
        bookChars += s.chars;
      }
      if (s.date === today) {
        todayMs += s.ms;
        todayChars += s.chars;
      }
      const d = byDate.get(s.date) || { ms: 0, chars: 0 };
      d.ms += s.ms;
      d.chars += s.chars;
      byDate.set(s.date, d);
    }

    // Reading speed from real history (all books - more stable than one book).
    const cpm = totalMs >= 60000 && totalChars > 0 ? totalChars / (totalMs / 60000) : 0;
    const days = lastDates(14).map((date) => {
      const d = byDate.get(date) || { ms: 0, chars: 0 };
      return { date, ms: d.ms, chars: d.chars };
    });
    return { bookMs, bookChars, todayMs, todayChars, cpm, days, streak: calcStreak(activeDates) };
  }, [stats, currentBook]);

  const pct = currentBook ? progressById[currentBook.id]?.pct ?? 0 : 0;
  const effectiveCpm = derived.cpm || FALLBACK_CPM;
  const remainingChars = scan ? scan.totalChars * (1 - pct / 100) : 0;
  const remainingMs = (remainingChars / effectiveCpm) * 60000;

  const maxDayMs = Math.max(...derived.days.map((d) => d.ms), 1);
  const maxDayIdx = derived.days.reduce((m, d, i) => d.ms > derived.days[m].ms ? i : m, 0);
  const hasActivity = derived.days.some((d) => d.ms > 0);

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 bg-black/40 z-40" onClick={onClose} aria-hidden="true" />
      <div className="fixed inset-y-0 right-0 z-50 w-full max-w-sm bg-white dark:bg-[#3b4252] shadow-2xl flex flex-col">
        <div className="px-4 py-3 border-b border-gray-200 dark:border-[#4c566a] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-[#eceff4] flex items-center gap-2">
            <ChartBarIcon className="h-5 w-5" /> Reading stats
          </h3>
          <button
            onClick={onClose}
            aria-label="Close"
            className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          {/* ---- This book ---- */}
          {currentBook && (
            <section>
              <div className="flex items-baseline justify-between mb-1.5">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-[#81a1c1]">
                  This book
                </h4>
                <span className="text-xs tabular-nums text-gray-500 dark:text-[#81a1c1]">
                  {pct.toFixed(1)}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-gray-100 dark:bg-[#2e3440] overflow-hidden mb-3">
                <div
                  className="h-full rounded-full bg-[#5e81ac] dark:bg-[#88c0d0]"
                  style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                />
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-blue-50 dark:bg-[#5e81ac]/30 p-2 rounded">
                  <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Time:</span>{" "}
                  <span className="text-gray-700 dark:text-[#d8dee9]">{fmtDuration(derived.bookMs)}</span>
                </div>
                <div className="bg-green-50 dark:bg-[#a3be8c]/30 p-2 rounded">
                  <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Read:</span>{" "}
                  <span className="text-gray-700 dark:text-[#d8dee9]">{fmtNum(derived.bookChars)} 字</span>
                </div>
                <div className="bg-purple-50 dark:bg-[#b48ead]/30 p-2 rounded">
                  <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Speed:</span>{" "}
                  <span className="text-gray-700 dark:text-[#d8dee9]">
                    {derived.cpm ? `${fmtNum(derived.cpm)} 字/min` : "-"}
                  </span>
                </div>
                <div className="bg-yellow-50 dark:bg-[#ebcb8b]/30 p-2 rounded">
                  <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Left:</span>{" "}
                  <span className="text-gray-700 dark:text-[#d8dee9]">
                    {scan ? `~${fmtDuration(remainingMs)}` : "…"}
                  </span>
                </div>
              </div>
            </section>
          )}

          {/* ---- Comprehension ---- */}
          {currentBook && (
            <section>
              <div className="flex items-baseline justify-between mb-1.5">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-[#81a1c1]">
                  Comprehension
                </h4>
                {coverage && (
                  <span
                    className="text-xs tabular-nums text-gray-500 dark:text-[#81a1c1]"
                    title={
                      [
                        coverage.seenPct >= 1
                          ? `Known ${coverage.tokenPct.toFixed(1)}% · +${Math.round(coverage.seenPct)}% warming up from Quick Vocab flips`
                          : "",
                        baselineTooltip(covBaseline) ?? "",
                      ]
                        .filter(Boolean)
                        .join(" · ") || undefined
                    }
                  >
                    {coverage.tokenPct.toFixed(1)}%
                    {coverage.seenPct >= 1 ? ` · +${Math.round(coverage.seenPct)}% warming up` : ""}
                    {covDelta !== null && (
                      <span className="ml-1.5 text-green-700 dark:text-[#a3be8c]">
                        ↑{covDelta}
                      </span>
                    )}
                  </span>
                )}
              </div>
              {!scanHasWords(scan) ? (
                <p className="text-sm text-gray-400 dark:text-[#81a1c1] italic">
                  Comprehension analysis pending…
                </p>
              ) : !coverage ? (
                <p className="text-sm text-gray-400 dark:text-[#81a1c1] italic">-</p>
              ) : (
                <>
                  {/* Known (solid), lighter up to known+learning, faintest out
                      to +seen (flip-exposed "warming up" tier) */}
                  <div className="relative h-1.5 rounded-full bg-gray-100 dark:bg-[#2e3440] overflow-hidden mb-3">
                    <div
                      className="absolute inset-y-0 left-0 rounded-full bg-[#a3be8c]/20"
                      style={{
                        width: `${Math.min(100, Math.max(0, coverage.tokenPctWithLearning + coverage.seenPct))}%`,
                      }}
                    />
                    <div
                      className="absolute inset-y-0 left-0 rounded-full bg-[#a3be8c]/40"
                      style={{
                        width: `${Math.min(100, Math.max(0, coverage.tokenPctWithLearning))}%`,
                      }}
                    />
                    <div
                      className="absolute inset-y-0 left-0 rounded-full bg-[#a3be8c]"
                      style={{ width: `${Math.min(100, Math.max(0, coverage.tokenPct))}%` }}
                    />
                  </div>
                  {/* D4: the payoff - shown once when a plan for this book has
                      been completed and not yet seen. */}
                  {currentBook && (
                    <GapClosedBanner
                      contentType="book"
                      contentId={`book:${currentBook.id}`}
                      className="mb-3"
                    />
                  )}
                  {/* §2: coverage becomes an action here too - the smallest set
                      of words that makes this book readable. */}
                  {scanHasWords(scan) && currentBook && (
                    <div className="mb-3">
                      <CloseTheGapPanel
                        words={scan!.words!}
                        totalTokens={scan!.totalTokens!}
                        contentLabel="this book"
                        contentId={`book:${currentBook.id}`}
                        contentType="book"
                        contentTitle={currentBook.title}
                      />
                    </div>
                  )}
                  {bookFlags && (bookFlags.leeches.length > 0 || bookFlags.due.length > 0) && (
                    <p
                      className="text-xs text-gray-500 dark:text-[#81a1c1] -mt-1.5 mb-3"
                      title={[
                        bookFlags.leeches.length
                          ? `Leeches: ${bookFlags.leeches.slice(0, 10).join("、")}`
                          : "",
                        bookFlags.due.length
                          ? `Due: ${bookFlags.due.slice(0, 10).join("、")}`
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    >
                      This book: {bookFlags.leeches.length} leech
                      {bookFlags.leeches.length !== 1 ? "es" : ""} · {bookFlags.due.length} due word
                      {bookFlags.due.length !== 1 ? "s" : ""}
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-2 text-xs mb-3">
                    <div className="bg-green-50 dark:bg-[#a3be8c]/30 p-2 rounded">
                      <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Known:</span>{" "}
                      <span className="text-gray-700 dark:text-[#d8dee9]">
                        {coverage.tokenPct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="bg-blue-50 dark:bg-[#5e81ac]/30 p-2 rounded">
                      <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Words:</span>{" "}
                      <span className="text-gray-700 dark:text-[#d8dee9]">
                        {fmtNum(coverage.uniqueKnown)} / {fmtNum(coverage.uniqueTotal)}
                      </span>
                    </div>
                  </div>
                  {coverage.topUnknown.length > 0 && (
                    <>
                      <p className="text-[11px] text-gray-400 dark:text-[#81a1c1] mb-1.5">
                        Top unknown words - tap to look up
                      </p>
                      <div className="flex flex-wrap gap-1 mb-3">
                        {coverage.topUnknown.slice(0, 20).map(([w, count]) => (
                          <button
                            key={w}
                            onClick={() =>
                              selectWord(
                                { original: w, dictionary: w, furigana: "", status: "unknown" } as any,
                                [] as any
                              )
                            }
                            title={`${w} - ${fmtNum(count)}×`}
                            className="px-1.5 py-0.5 rounded-md text-sm bg-gray-50 dark:bg-[#2e3440] border border-gray-200 dark:border-[#4c566a] text-gray-800 dark:text-[#eceff4] hover:border-[#5e81ac] dark:hover:border-[#88c0d0] hover:bg-blue-50 dark:hover:bg-[#5e81ac]/30 transition-colors"
                          >
                            {w}
                            <span className="ml-1 text-[9px] text-gray-400 dark:text-[#81a1c1] tabular-nums">
                              {count}
                            </span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </>
              )}
            </section>
          )}

          {/* ---- Today + streak ---- */}
          <section>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-[#81a1c1] mb-2">
              Today
            </h4>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="bg-blue-50 dark:bg-[#5e81ac]/30 p-2 rounded">
                <p className="font-semibold text-gray-900 dark:text-[#eceff4]">{fmtDuration(derived.todayMs)}</p>
                <p className="text-gray-500 dark:text-[#81a1c1]">reading</p>
              </div>
              <div className="bg-green-50 dark:bg-[#a3be8c]/30 p-2 rounded">
                <p className="font-semibold text-gray-900 dark:text-[#eceff4]">{fmtNum(derived.todayChars)}</p>
                <p className="text-gray-500 dark:text-[#81a1c1]">characters</p>
              </div>
              <div className="bg-yellow-50 dark:bg-[#ebcb8b]/30 p-2 rounded">
                <p className="font-semibold text-gray-900 dark:text-[#eceff4] flex items-center gap-1">
                  <FireIcon className="h-3.5 w-3.5 text-[#d08770]" /> {derived.streak}
                </p>
                <p className="text-gray-500 dark:text-[#81a1c1]">day streak</p>
              </div>
            </div>
          </section>

          {/* ---- Last 14 days ---- */}
          <section>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-[#81a1c1] mb-2">
              Last 14 days · minutes read
            </h4>
            {hasActivity ? (
              <div className="flex items-end gap-[3px] h-20" role="img" aria-label="Reading minutes per day, last 14 days">
                {derived.days.map((d, i) => {
                  const date = new Date(`${d.date}T00:00:00`);
                  const label = date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
                  const min = Math.round(d.ms / 60000);
                  return (
                    <div key={d.date} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                      {i === maxDayIdx && d.ms > 0 && (
                        <span className="text-[9px] leading-none text-gray-500 dark:text-[#81a1c1] tabular-nums">
                          {min}m
                        </span>
                      )}
                      <div
                        title={`${label} · ${fmtDuration(d.ms)} · ${fmtNum(d.chars)} 字`}
                        className="w-full rounded-t-[3px] bg-[#5e81ac] dark:bg-[#88c0d0] min-h-[2px]"
                        style={{
                          height: `${d.ms > 0 ? Math.max(4, (d.ms / maxDayMs) * 56) : 2}px`,
                          opacity: d.ms > 0 ? 1 : 0.25,
                        }}
                      />
                      <span className="text-[9px] leading-none text-gray-400 dark:text-[#81a1c1]">
                        {"SMTWTFS"[date.getDay()]}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-gray-400 dark:text-[#81a1c1] italic">
                No reading activity yet - stats build up as you read.
              </p>
            )}
          </section>

          {/* ---- Book insights ---- */}
          {currentBook && (
            <section>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-[#81a1c1] mb-2">
                Book insights
              </h4>
              {!scan ? (
                <p className="text-sm text-blue-500 dark:text-[#88c0d0]">Analyzing book…</p>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2 text-xs mb-3">
                    <div className="bg-blue-50 dark:bg-[#5e81ac]/30 p-2 rounded">
                      <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Length:</span>{" "}
                      <span className="text-gray-700 dark:text-[#d8dee9]">{fmtNum(scan.totalChars)} 字</span>
                    </div>
                    <div className="bg-green-50 dark:bg-[#a3be8c]/30 p-2 rounded">
                      <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Est. total:</span>{" "}
                      <span className="text-gray-700 dark:text-[#d8dee9]">
                        ~{fmtDuration((scan.totalChars / effectiveCpm) * 60000)}
                      </span>
                    </div>
                    <div className="bg-purple-50 dark:bg-[#b48ead]/30 p-2 rounded col-span-2">
                      <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Unique kanji:</span>{" "}
                      <span className="text-gray-700 dark:text-[#d8dee9]">{fmtNum(scan.uniqueKanji)}</span>
                      {bookKanjiKnown && bookKanjiKnown.known > 0 && (
                        <span
                          className="text-green-700 dark:text-[#a3be8c] font-medium"
                          title={
                            bookKanjiKnown.exact
                              ? "Distinct kanji in this book you already know - flashcards and drawing combined"
                              : "Approximate - counted from this book's word list (older scan); newly scanned books show an exact count"
                          }
                        >
                          {" "}&middot; {bookKanjiKnown.exact ? "" : "~"}{fmtNum(bookKanjiKnown.known)} known
                        </span>
                      )}
                    </div>
                  </div>
                  {scan.topKanji.length > 0 && (
                    <LearnKanjiHere
                      className="mb-2"
                      label="in this book"
                      compact
                      text=""
                      characters={scan.topKanji.map(([k]) => k)}
                    />
                  )}
                  {scan.topKanji.length > 0 && (
                    <>
                      <p className="text-[11px] text-gray-400 dark:text-[#81a1c1] mb-1.5">
                        Most frequent kanji - tap to look up
                        {topKanjiKnownCount !== null && topKanjiKnownCount > 0 && (
                          <span
                            className="text-green-700 dark:text-[#a3be8c]"
                            title="Kanji you know - flashcards and drawing combined"
                          >
                            {" "}&middot; you know {topKanjiKnownCount}/{Math.min(scan.topKanji.length, 30)}
                          </span>
                        )}
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {scan.topKanji.slice(0, 30).map(([k, count]) => {
                          const status = knownKanji
                            ? knownKanji.known.has(k)
                              ? ("known" as const)
                              : knownKanji.learning.has(k)
                                ? ("learning" as const)
                                : null
                            : null;
                          return (
                            <button
                              key={k}
                              onClick={() =>
                                selectWord(
                                  { original: k, dictionary: k, furigana: "", status: "unknown" } as any,
                                  [] as any
                                )
                              }
                              title={`${k} - ${fmtNum(count)}×${status === "known" ? " · known" : status === "learning" ? " · learning" : ""}`}
                              className={`px-1.5 py-0.5 rounded-md text-sm border transition-colors hover:border-[#5e81ac] dark:hover:border-[#88c0d0] hover:bg-blue-50 dark:hover:bg-[#5e81ac]/30 ${
                                status === "known"
                                  ? "bg-green-50 dark:bg-[#a3be8c]/20 border-green-200 dark:border-[#a3be8c]/40 text-green-900 dark:text-[#a3be8c]"
                                  : status === "learning"
                                    ? "bg-yellow-50 dark:bg-[#ebcb8b]/15 border-yellow-200 dark:border-[#ebcb8b]/40 text-yellow-900 dark:text-[#ebcb8b]"
                                    : "bg-gray-50 dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] text-gray-800 dark:text-[#eceff4]"
                              }`}
                            >
                              {k}
                              <span className="ml-1 text-[9px] text-gray-400 dark:text-[#81a1c1] tabular-nums">
                                {count}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </>
              )}
            </section>
          )}
        </div>
      </div>
    </>
  );
}
