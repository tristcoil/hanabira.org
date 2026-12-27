// Reading-session tracker: active time + characters read, persisted per day
// and per book (features/epub/db.ts "stats" store). Entirely client-side.
//
// Time  - a heartbeat counts a tick as "reading" only if the user interacted
//         (scroll / click / key / page turn / TTS) within the idle window, so
//         a tab left open overnight doesn't inflate the stats.
// Chars - the reader reports its absolute character offset in the book after
//         every page turn / scroll settle. Small forward deltas are credited
//         as characters read; jumps (TOC, bookmarks, search) just move the
//         baseline without credit.

import { useEffect, useRef } from "react";
import { addReadingStat } from "./db";

const TICK_MS = 10_000; // heartbeat granularity
const IDLE_MS = 60_000; // no interaction for this long → not reading
const FLUSH_MS = 30_000; // persist cadence
const MAX_CREDIT = 4_000; // biggest believable single reading step (chars)

export interface ReadingTracker {
  /** Any user interaction with the reader (scroll, tap, key, TTS progress). */
  markActivity: () => void;
  /**
   * Report the reader's absolute char offset. Forward moves ≤ MAX_CREDIT are
   * credited as characters read; anything else (jump/backwards) resets the
   * baseline silently.
   */
  commitOffset: (offset: number) => void;
  /** Forget the current position without crediting (chapter jumps etc.). */
  resetBaseline: () => void;
  flush: () => void;
  dispose: () => void;
}

export function createReadingTracker(bookId: string): ReadingTracker {
  let lastActivity = Date.now();
  let baseline: number | null = null;
  let pendingChars = 0;
  let pendingMs = 0;

  const flush = () => {
    if (pendingChars <= 0 && pendingMs <= 0) return;
    const chars = pendingChars;
    const ms = pendingMs;
    pendingChars = 0;
    pendingMs = 0;
    addReadingStat(bookId, chars, ms).catch(() => {});
  };

  const heartbeat = window.setInterval(() => {
    if (Date.now() - lastActivity <= IDLE_MS) pendingMs += TICK_MS;
  }, TICK_MS);
  const flusher = window.setInterval(flush, FLUSH_MS);

  return {
    markActivity: () => {
      lastActivity = Date.now();
    },
    commitOffset: (offset) => {
      if (baseline != null) {
        const delta = offset - baseline;
        if (delta > 0 && delta <= MAX_CREDIT && Date.now() - lastActivity <= IDLE_MS) {
          pendingChars += delta;
        }
      }
      baseline = offset;
    },
    resetBaseline: () => {
      baseline = null;
    },
    flush,
    dispose: () => {
      window.clearInterval(heartbeat);
      window.clearInterval(flusher);
      flush();
    },
  };
}

/** Tracker bound to the open book; flushes on tab hide and unmount. */
export function useReadingTracker(bookId: string | null): React.MutableRefObject<ReadingTracker | null> {
  const ref = useRef<ReadingTracker | null>(null);

  useEffect(() => {
    if (!bookId) return;
    const tracker = createReadingTracker(bookId);
    ref.current = tracker;
    const onHide = () => {
      if (document.visibilityState === "hidden") tracker.flush();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", tracker.flush);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", tracker.flush);
      tracker.dispose();
      ref.current = null;
    };
  }, [bookId]);

  return ref;
}
