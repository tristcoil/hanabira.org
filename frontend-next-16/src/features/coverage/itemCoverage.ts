/**
 * Per-item coverage history (plan C2).
 *
 * Coverage was recomputed on every visit and remembered nowhere, so the number
 * a learner feels - "this went from 71% to 84% since you last opened it" - was
 * thrown away on every page load. This module records each measurement and
 * hands back the baseline to compare it against.
 *
 * Authenticated users get the server store (POST /f-api/v1/item-coverage), so
 * the history follows them across devices. Anonymous visitors get the same
 * behaviour from localStorage: the delta is one of the few places the product
 * can demonstrate its value before signup, so it must not require an account.
 *
 * Baselines are per visit, not per measurement (see modules/item_coverage.py):
 * within one visit the delta stays put instead of shrinking as the learner
 * improves, and a re-render never collapses it to zero.
 */
import { makeAuthenticatedRequest, fetchTokensCached, pickBestToken } from "@/utils/api";
import { API_LANG, type StudyLang } from "@/lib/studyLang";

export type CoverageContentType =
  | "video"
  | "book"
  | "manga"
  | "reading"
  | "subtitle"
  | "text"
  | "stream";

/** "stream" = a Netflix / Disney+ episode measured by the browser extension
 *  (contentId "netflix:<id>" / "disney:<id>"; docs/WATCH_READINESS.md). */
const CONTENT_TYPES: readonly string[] = [
  "video",
  "book",
  "manga",
  "reading",
  "subtitle",
  "text",
  "stream",
];

/** True when a caller's contentType is one the store accepts. Components take
 *  a loose string prop, and an unrecognised one must skip recording rather
 *  than post something the server will reject. */
export function isCoverageContentType(v: string): v is CoverageContentType {
  return CONTENT_TYPES.includes(v);
}

export interface ItemCoverageInput {
  contentType: CoverageContentType;
  /** Stable id for this piece of content, e.g. "yt:dQw4w9WgXcQ", "book:<hash>". */
  contentId: string;
  /** Human title, used in notification and tooltip copy. Optional. */
  label?: string;
  pct: number;
  seenPct?: number;
  uniqueTotal?: number;
  /** The item's study language; the server stores "ja" when omitted. */
  lang?: StudyLang;
}

export interface CoverageBaseline {
  /** Coverage when this content was last opened, or null on a first visit. */
  prevPct: number | null;
  prevAt: string | null;
}

/** Deltas below this are noise rather than progress, so nothing is rendered. */
export const MIN_DISPLAY_DELTA = 1;

/** Same visit window as the server (SESSION_GAP_HOURS). */
const SESSION_GAP_MS = 12 * 60 * 60 * 1000;

const localKey = (type: string, id: string) => `itemCov:${type}:${id}`;

/**
 * One request per MEASUREMENT per page session: a re-render or a subtitle
 * re-tokenize that lands on the same percentage must not post twice, but a
 * genuinely new value (the learner closed a gap mid-visit, 84 -> 91) must
 * reach the server - the completion job quotes the stored value as what the
 * learner will actually see. The baseline is stable either way; the server
 * holds it per visit.
 */
const inflight = new Map<string, Promise<CoverageBaseline | null>>();

const measurementKey = (input: ItemCoverageInput) =>
  `${input.contentType}:${input.contentId}:${Math.round(input.pct * 10) / 10}`;

interface StoredLocal {
  pct: number;
  at: number;
  baselinePct: number | null;
  baselineAt: number | null;
}

/** Anonymous path: the server's visit logic, kept in localStorage. */
function recordLocal(input: ItemCoverageInput): CoverageBaseline | null {
  const key = localKey(input.contentType, input.contentId);
  const now = Date.now();
  let prev: StoredLocal | null = null;
  try {
    const raw = localStorage.getItem(key);
    prev = raw ? (JSON.parse(raw) as StoredLocal) : null;
  } catch {
    return null;
  }

  let baselinePct: number | null = null;
  let baselineAt: number | null = null;
  if (prev) {
    const newVisit = !prev.at || now - prev.at > SESSION_GAP_MS;
    if (newVisit) {
      baselinePct = prev.pct ?? null;
      baselineAt = prev.at ?? null;
    } else {
      baselinePct = prev.baselinePct ?? null;
      baselineAt = prev.baselineAt ?? null;
    }
  }

  try {
    localStorage.setItem(
      key,
      JSON.stringify({ pct: input.pct, at: now, baselinePct, baselineAt })
    );
  } catch {
    /* quota or private mode - the delta is a nicety, never an error */
  }

  return {
    prevPct: baselinePct,
    prevAt: baselineAt ? new Date(baselineAt).toISOString() : null,
  };
}

/**
 * Record one coverage measurement and return the baseline to compare against.
 * Never throws and never blocks rendering: on any failure the caller simply
 * shows the plain coverage chip it showed before.
 */
export async function recordItemCoverage(
  input: ItemCoverageInput
): Promise<CoverageBaseline | null> {
  if (typeof window === "undefined") return null;
  if (!input.contentId || !isFinite(input.pct)) return null;

  const key = measurementKey(input);
  const existing = inflight.get(key);
  if (existing) return existing;

  const run = (async (): Promise<CoverageBaseline | null> => {
    let token = "";
    try {
      token = pickBestToken(await fetchTokensCached());
    } catch {
      token = "";
    }
    if (!token) return recordLocal(input);

    try {
      const res = await makeAuthenticatedRequest(
        "POST",
        "/f-api/v1/item-coverage",
        token,
        {
          contentType: input.contentType,
          contentId: input.contentId,
          label: input.label ?? "",
          pct: input.pct,
          seenPct: input.seenPct ?? 0,
          uniqueTotal: input.uniqueTotal ?? 0,
          lang: input.lang ?? "ja",
        }
      );
      return {
        prevPct: typeof res?.prevPct === "number" ? res.prevPct : null,
        prevAt: typeof res?.prevAt === "string" ? res.prevAt : null,
      };
    } catch {
      // Logged-in but offline or the endpoint is down: fall back to the local
      // store so the learner still sees their own progress.
      return recordLocal(input);
    }
  })();

  inflight.set(key, run);
  return run;
}

/**
 * The delta to render, or null when there is nothing worth showing.
 *
 * Down-moves return null on purpose: coverage falls when a learner honestly
 * declares a word unknown, and punishing that would teach them to lie to the
 * system (see the plan's non-goals).
 */
export function displayDelta(
  pct: number,
  baseline: CoverageBaseline | null
): number | null {
  if (!baseline || baseline.prevPct === null) return null;
  const delta = pct - baseline.prevPct;
  if (delta < MIN_DISPLAY_DELTA) return null;
  return Math.round(delta * 10) / 10;
}

/** "71% when you last opened this, on 12 August" - the chip's tooltip line. */
export function baselineTooltip(baseline: CoverageBaseline | null): string | null {
  if (!baseline || baseline.prevPct === null) return null;
  const when = baseline.prevAt
    ? new Date(baseline.prevAt).toLocaleDateString(undefined, {
        day: "numeric",
        month: "long",
      })
    : null;
  return when
    ? `${Math.round(baseline.prevPct)}% when you last opened this, on ${when}`
    : `${Math.round(baseline.prevPct)}% when you last opened this`;
}


/**
 * Record a plan the learner just accepted (plan D1).
 *
 * Without this the gap loop cannot close: nothing knows a promise was made, so
 * nothing can ever report that it was kept. Fire-and-forget - a failure here
 * must never make the cards the learner just added look like they failed.
 *
 * Takes the caller's token because the panel has already fetched one.
 */
export async function recordCoveragePlan(
  token: string,
  input: {
    contentType: string;
    contentId: string;
    label?: string;
    words: string[];
    pctAtPlan: number;
    projectedPct: number;
    /** The plan's study language; the server stores "ja" when omitted. */
    lang?: StudyLang;
  }
): Promise<void> {
  if (!token || !isCoverageContentType(input.contentType)) return;
  if (!input.contentId || input.words.length === 0) return;
  try {
    await makeAuthenticatedRequest("POST", "/f-api/v1/coverage-plan", token, {
      contentType: input.contentType,
      contentId: input.contentId,
      label: input.label ?? "",
      words: input.words,
      pctAtPlan: input.pctAtPlan,
      projectedPct: input.projectedPct,
      lang: input.lang ?? "ja",
    });
  } catch {
    /* the plan is a bonus loop, never a reason to surface an error */
  }
}


/** Strip the type prefix from a stored content id ("yt:abc" -> "abc"). */
export function bareContentId(contentType: string, contentId: string): string {
  const prefix: Record<string, string> = {
    video: "yt:",
    book: "book:",
    manga: "manga:",
    reading: "reading:",
    text: "text:",
    subtitle: "sub:",
  };
  const p = prefix[contentType];
  return p && contentId.startsWith(p) ? contentId.slice(p.length) : contentId;
}

const enc = encodeURIComponent;

/**
 * Content-id prefix (the WRITE-3 convention, CONTENT_ID in
 * features/knowledge/encounterSync) -> the page that shows that content
 * again. The one table behind both contentHref (coverage rows, plan pushes)
 * and encounterHref (where a word was met); mirrored by _PLACE_ROUTES in
 * modules/notifications.py. Routing by id, not by source or type, matters:
 * stories log as "reading".
 */
const PLACE_ROUTES: Array<[prefix: string, href: (rest: string, contentId: string, lang: StudyLang) => string | null]> = [
  ["yt:", (_rest, id, lang) => contentHref("video", id, lang)],
  ["reading:", (slug) => (slug ? `/japanese/reading/${enc(slug)}` : null)],
  // Korean and Chinese readings (server-build records) have no page here.
  ["reading-ko:", () => null],
  ["reading-zh:", () => null],
  // Poetry and the classics library were removed; old records have no page.
  ["poetry:", () => null],
  ["poetry-ko:", () => null],
  ["library:", () => null],
  ["ln:", (_rest, id) => contentHref("book", id)],
  // Removed in the Community Edition; old records land on /comprehensible.
  ["news:", () => null],
  ["theater:", () => null],
  ["monogatari:", () => null],
  ["kirie:", () => "/kirie"],
  ["book:", () => "/epub-reader"],
  ["epub:", () => "/epub-reader"],
  ["sublib:", () => "/subtitle-library"],
  ["sub:", (_rest, id) => contentHref("subtitle", id)],
];

/**
 * The page for a prefixed content id: a path; null when the place has no
 * page; undefined when no prefix in PLACE_ROUTES matches. Pasted or
 * generated text (text:, custom:, text-zh:) is not in the table.
 */
export function placeHref(contentId: string, lang: StudyLang = "ja"): string | null | undefined {
  for (const [prefix, href] of PLACE_ROUTES) {
    if (contentId.startsWith(prefix)) return href(contentId.slice(prefix.length), contentId, lang);
  }
  return undefined;
}

/** Text that lives only on the device (pasted, imported): it has no page of
 *  its own, so a link opens the custom-text reader's landing. */
const DEVICE_TEXT_PREFIXES = ["custom:", "text:"];

/**
 * Where to send someone to reopen a measured item. Mirrors the server's
 * plan_link in modules/notifications.py so a push and a shelf row land in
 * the same place. Light-novel ids ("ln:<id>") open their reader whatever
 * the type; an id prefixed for
 * another place ("news:", "poetry:"...) routes by its prefix
 * (PLACE_ROUTES); device-only text opens /custom-text. `lang` picks the
 * video player's language (default Japanese).
 */
export function contentHref(contentType: string, contentId: string, lang: StudyLang = "ja"): string {
  // The classics library was removed; old library records land on /comprehensible.
  if (contentId.startsWith("library:")) return "/comprehensible";
  if (contentId.startsWith("ln:")) return "/light-novel-reader";
  if (DEVICE_TEXT_PREFIXES.some((p) => contentId.startsWith(p))) return "/custom-text";
  const id = bareContentId(contentType, contentId);
  if (id === contentId) {
    const place = placeHref(contentId, lang);
    if (place !== undefined) return place ?? "/comprehensible";
  }
  switch (contentType) {
    case "video":
      return `/text-parser?type=youtube&url=https://www.youtube.com/watch?v=${encodeURIComponent(id)}&lang=${lang}`;
    case "reading":
      return `/japanese/reading/${encodeURIComponent(id)}`;
    case "manga":
      return "/manga-reader";
    case "book":
      return "/epub-reader";
    case "subtitle":
      // Subtitle library titles have their own page; shows checked on
      // /season-check live in that browser's IndexedDB.
      if (id.startsWith("sublib:")) return "/subtitle-library";
      return `/season-check?show=${encodeURIComponent(id)}`;
    case "stream":
      // Only watchable on the service itself.
      if (id.startsWith("netflix:")) return `https://www.netflix.com/watch/${encodeURIComponent(id.slice(8))}`;
      if (id.startsWith("disney:")) return `https://www.disneyplus.com/play/${encodeURIComponent(id.slice(7))}`;
      return "/comprehensible";
    default:
      return "/comprehensible";
  }
}

export interface RecentItem {
  contentType: string;
  contentId: string;
  label: string | null;
  /** Study language ("ja" for rows from before the field; absent on older servers). */
  lang?: StudyLang;
  pct: number;
  seenPct: number | null;
  prevPct: number | null;
  at: string | null;
}

/**
 * The learner's recently measured items, newest first. Empty when anonymous.
 * With a language, only that language's items; a number as the first
 * argument is the legacy all-language call with a limit.
 */
export async function fetchRecentItems(langOrLimit?: StudyLang | number, limit = 100): Promise<RecentItem[]> {
  const lang = typeof langOrLimit === "string" ? langOrLimit : undefined;
  const max = typeof langOrLimit === "number" ? langOrLimit : limit;
  try {
    const token = pickBestToken(await fetchTokensCached());
    if (!token) return [];
    const res = await makeAuthenticatedRequest(
      "GET",
      `/f-api/v1/item-coverage/recent?limit=${max}${lang ? `&lang=${API_LANG[lang]}` : ""}`,
      token
    );
    const items = Array.isArray(res?.items) ? res.items : [];
    return items.filter(
      (i: RecentItem) => typeof i?.pct === "number" && typeof i?.contentId === "string"
    );
  } catch {
    return [];
  }
}
