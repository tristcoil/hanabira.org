// How much manga you have actually read.
//
// The reader already knew all of this - it counts page turns for the
// leaderboard, tokenizes every OCR'd page for the coverage chip, and runs an
// active-reading clock - and showed the reader none of it. Characters read
// (文字数) is the number this community tracks, so it is the one to surface.
//
// Per-day totals live in localStorage (this is a per-device reading habit, not
// account data); per-volume totals live on the volume record next to the OCR.

const KEY = "mangaReadingStats.v1";
/** Two months of history: enough for a week/month view, still tiny. */
const KEEP_DAYS = 60;

export interface DayStats {
  date: string;
  pages: number;
  chars: number;
  ms: number;
}

export interface ReadingDelta {
  pages?: number;
  chars?: number;
  ms?: number;
}

/** Local calendar day, matching the reader's own `localDay()`. Using UTC here
 *  rolled "today" over at 09:00 in Japan and split an evening's reading in two. */
function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

function today(): string {
  return dayKey(new Date());
}

function read(): DayStats[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(parsed) ? (parsed as DayStats[]).filter((d) => d && d.date) : [];
  } catch {
    return [];
  }
}

function write(days: DayStats[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(days.slice(-KEEP_DAYS)));
  } catch {
    // private mode - stats are a nicety, never a failure
  }
}

/** Add to today's totals. Called as pages are read, not on unload. */
export function recordReading(delta: ReadingDelta): void {
  if (!delta.pages && !delta.chars && !delta.ms) return;
  recordSession(delta);
  const days = read();
  const date = today();
  const existing = days.find((d) => d.date === date);
  if (existing) {
    existing.pages += delta.pages ?? 0;
    existing.chars += delta.chars ?? 0;
    existing.ms += delta.ms ?? 0;
  } else {
    days.push({ date, pages: delta.pages ?? 0, chars: delta.chars ?? 0, ms: delta.ms ?? 0 });
  }
  write(days);
}

// ── The session ──────────────────────────────────────────────────────────────
// A reading run, so the reader can be told what they just did. Everything here
// is already counted elsewhere; what was missing was a moment to show it.

const SESSION_KEY = "mangaSession.v1";
/** Half an hour of nothing ends a session. */
const SESSION_GAP_MS = 30 * 60_000;

export interface SessionStats {
  startedAt: number;
  lastAt: number;
  pages: number;
  chars: number;
  ms: number;
  mined: number;
}

export function getSession(): SessionStats | null {
  if (typeof window === "undefined") return null;
  try {
    const parsed = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    return parsed && typeof parsed.startedAt === "number" ? (parsed as SessionStats) : null;
  } catch {
    return null;
  }
}

/** Add to the current run, starting a new one after a long enough gap. */
export function recordSession(delta: ReadingDelta & { mined?: number }): void {
  if (!delta.pages && !delta.chars && !delta.ms && !delta.mined) return;
  const now = Date.now();
  const current = getSession();
  const session: SessionStats =
    current && now - current.lastAt < SESSION_GAP_MS
      ? current
      : { startedAt: now, lastAt: now, pages: 0, chars: 0, ms: 0, mined: 0 };
  session.lastAt = now;
  session.pages += delta.pages ?? 0;
  session.chars += delta.chars ?? 0;
  session.ms += delta.ms ?? 0;
  session.mined += delta.mined ?? 0;
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    /* private mode */
  }
}

/** Words mined count towards the session, but not towards pages or characters. */
export function recordMined(count = 1): void {
  recordSession({ mined: count });
}

export function getTodayStats(): DayStats {
  const date = today();
  return read().find((d) => d.date === date) ?? { date, pages: 0, chars: 0, ms: 0 };
}

/** Lifetime totals from the library records (survives a cleared localStorage). */
export function sumVolumes(
  volumes: { charsRead?: number; pagesRead?: number; activeMs?: number }[]
): DayStats {
  return volumes.reduce(
    (acc, v) => ({
      date: acc.date,
      pages: acc.pages + (v.pagesRead ?? 0),
      chars: acc.chars + (v.charsRead ?? 0),
      ms: acc.ms + (v.activeMs ?? 0),
    }),
    { date: "all", pages: 0, chars: 0, ms: 0 }
  );
}

/** "8,420" under 10k, "12.4k" above - a card is not a spreadsheet. */
export function formatChars(chars: number): string {
  if (chars >= 1_000_000) return `${(chars / 1_000_000).toFixed(1)}M`;
  if (chars >= 10_000) return `${(chars / 1000).toFixed(1)}k`;
  return chars.toLocaleString();
}

export function formatReadingTime(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

/** Characters that count as reading: kana, kanji and CJK punctuation-free text. */
export function countCharacters(text: string): number {
  return text.replace(/\s+/g, "").length;
}

/**
 * Reading speed in characters per hour (字/h) - the speed this community
 * tracks. Null until there is enough reading to say anything: a burst of page
 * flipping would otherwise report a heroic number.
 */
export function charsPerHour(chars: number, ms: number): number | null {
  if (ms < 120_000 || chars < 50) return null;
  return Math.round(chars / (ms / 3_600_000));
}

export function formatSpeed(perHour: number): string {
  return `${formatChars(perHour)}字/h`;
}
