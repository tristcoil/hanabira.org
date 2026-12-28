/**
 * Two-axis comprehensibility (COMPREHENSION_ENGINE_INSIGHTS §5).
 *
 * §5a blendComprehensibility: vocab coverage is an honest ceiling but not the
 * whole story - an unknown grammar point blocks parsing of the clause around
 * it, so each detected grammar point the user hasn't learned shaves the score.
 * §5b getPersonalIdealPct: replaces the hardcoded 93% "sweet spot" with the
 * coverage band this user actually reads fastest in, derived from their local
 * epub reading stats. Synchronous (reads a localStorage cache); a weekly
 * background recompute pairs cached book scans × reading speed. Never throws.
 */
import { getAllReadingStats, getScan } from "@/features/epub/db";
import { getBookCoverage, scanHasWords } from "@/features/coverage/bookCoverage";

// ---------- §5a: vocab × grammar blend --------------------------------------

/** Points subtracted per detected grammar point the user is still below
 *  (learning state or due) - a grammar gap costs more than one unknown noun. */
export const GRAMMAR_PENALTY_PER_POINT = 1.5;

/** Max total grammar penalty: grammar nudges the score, it never zeroes it.
 *  The blend is clamped to ≥ max(0, vocabPct − GRAMMAR_PENALTY_CAP). */
export const GRAMMAR_PENALTY_CAP = 12;

/**
 * Blend vocab coverage with detected unknown/learning grammar points.
 * Returns an unrounded percent; callers round for display.
 *
 * Hand cases:
 *   blendComprehensibility(93, 2, "video")   → 90   (93 − 3, floor 81 unused)
 *   blendComprehensibility(90, 10, "video")  → 78   (raw 75 clamped to 90 − 12)
 *   blendComprehensibility(6, 8, "reading")  → 0    (raw −6, floor max(0, −6) = 0)
 */
export function blendComprehensibility(
  vocabPct: number,
  unknownGrammarCount: number,
  contentType: "video" | "reading" | "book"
): number {
  void contentType; // reserved for per-type penalty tuning; same cap everywhere today
  const raw = vocabPct - GRAMMAR_PENALTY_PER_POINT * Math.max(0, unknownGrammarCount);
  const floor = Math.max(0, vocabPct - GRAMMAR_PENALTY_CAP);
  return Math.max(raw, floor);
}

// ---------- §5b: personalized sweet spot ------------------------------------

/** Fallback ideal when the user has no usable reading history. */
export const DEFAULT_IDEAL_PCT = 93;

const PERSONAL_FIT_KEY = "personalFitPct"; // JSON { pct, computedAt }
const RECOMPUTE_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000; // at most weekly
const PERSONAL_FIT_MIN = 88;
const PERSONAL_FIT_MAX = 96;
const MIN_BOOKS = 3; // need this many coverage×speed pairs to trust the signal
const MIN_BOOK_MS = 30 * 60 * 1000; // ≥30 min of active reading per book
const BAND_WIDTH_PCT = 3; // coverage bands: [87,90), [90,93), …

const clampIdeal = (pct: number) =>
  Math.min(PERSONAL_FIT_MAX, Math.max(PERSONAL_FIT_MIN, Math.round(pct)));

let recomputeInFlight = false;

/**
 * The user's personal comprehensibility ideal, 88–96 (default 93).
 * Synchronous: returns the cached value (or 93) immediately; when the cache
 * is missing or older than a week, kicks off one background recompute whose
 * result is picked up on the next call. Safe to call anywhere client-side.
 */
export function getPersonalIdealPct(): number {
  if (typeof window === "undefined") return DEFAULT_IDEAL_PCT;
  let cached: { pct?: unknown; computedAt?: unknown } | null = null;
  try {
    cached = JSON.parse(window.localStorage.getItem(PERSONAL_FIT_KEY) ?? "null");
  } catch {
    cached = null;
  }
  const computedAt = typeof cached?.computedAt === "number" ? cached.computedAt : 0;
  if (Date.now() - computedAt >= RECOMPUTE_INTERVAL_MS && !recomputeInFlight) {
    recomputeInFlight = true;
    recomputePersonalIdealPct()
      .catch(() => {})
      .finally(() => {
        recomputeInFlight = false;
      });
  }
  return typeof cached?.pct === "number" && isFinite(cached.pct)
    ? clampIdeal(cached.pct)
    : DEFAULT_IDEAL_PCT;
}

function writePersonalFit(pct: number): void {
  try {
    window.localStorage.setItem(
      PERSONAL_FIT_KEY,
      JSON.stringify({ pct, computedAt: Date.now() })
    );
  } catch {
    /* storage full/blocked - recompute retries next call */
  }
}

/**
 * Pair each book's coverage (tokenPct from its cached v2 scan) with the
 * realized reading speed on that book (chars/min across all stat days).
 * Books group into BAND_WIDTH_PCT coverage bands; the band with the highest
 * time-weighted chars/min wins, and its time-weighted mean coverage becomes
 * the personal ideal (clamped 88–96). Requires ≥3 books with ≥30 min each;
 * otherwise the default 93 is cached so the scan reruns at most weekly.
 */
async function recomputePersonalIdealPct(): Promise<void> {
  try {
    const stats = await getAllReadingStats();
    const perBook = new Map<string, { chars: number; ms: number }>();
    for (const s of stats) {
      const agg = perBook.get(s.bookId) ?? { chars: 0, ms: 0 };
      agg.chars += s.chars;
      agg.ms += s.ms;
      perBook.set(s.bookId, agg);
    }
    const qualifying = [...perBook.entries()].filter(
      ([, agg]) => agg.ms >= MIN_BOOK_MS && agg.chars > 0
    );
    if (qualifying.length < MIN_BOOKS) {
      writePersonalFit(DEFAULT_IDEAL_PCT);
      return;
    }

    // coverage × speed pairs (skip books without a v2 scan / measurable coverage)
    const pairs: { pct: number; charsPerMin: number; ms: number }[] = [];
    for (const [bookId, agg] of qualifying) {
      try {
        const scan = await getScan(bookId);
        if (!scanHasWords(scan)) continue;
        const cov = await getBookCoverage(scan);
        if (!cov) continue;
        pairs.push({
          pct: cov.tokenPct,
          charsPerMin: agg.chars / (agg.ms / 60000),
          ms: agg.ms,
        });
      } catch {
        /* one unreadable book never blocks the rest */
      }
    }
    if (pairs.length < MIN_BOOKS) {
      writePersonalFit(DEFAULT_IDEAL_PCT);
      return;
    }

    // Fastest coverage band, weighted by time read in it.
    const bands = new Map<number, { cpmMs: number; pctMs: number; ms: number }>();
    for (const p of pairs) {
      const key = Math.floor(p.pct / BAND_WIDTH_PCT) * BAND_WIDTH_PCT;
      const b = bands.get(key) ?? { cpmMs: 0, pctMs: 0, ms: 0 };
      b.cpmMs += p.charsPerMin * p.ms;
      b.pctMs += p.pct * p.ms;
      b.ms += p.ms;
      bands.set(key, b);
    }
    let best: { speed: number; pct: number } | null = null;
    for (const b of bands.values()) {
      const speed = b.cpmMs / b.ms;
      if (!best || speed > best.speed) best = { speed, pct: b.pctMs / b.ms };
    }
    writePersonalFit(best ? clampIdeal(best.pct) : DEFAULT_IDEAL_PCT);
  } catch {
    // IndexedDB unavailable etc. - cache the fallback so we retry weekly, not per call.
    if (typeof window !== "undefined") writePersonalFit(DEFAULT_IDEAL_PCT);
  }
}
