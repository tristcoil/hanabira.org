"use client";

/**
 * The Today loop, shared by the dashboard's Today card and TodayHero on /:
 * the day's facts (reviews due, the next path unit, the video to resume) and
 * their urgency order (orderToday.ts). Both read the same caches as the
 * top-bar and bottom-nav badges (useSrsDue), so every number agrees.
 *
 * The dashboard-only work is opt-in, so / makes no request it did not make
 * before: `syncPath` pulls every language's path progress from the account
 * first (a new device still shows the real next unit), `videoFallback` falls
 * back to the account's own watch history.
 *
 * With a dashboard session, the resume row also says how much of the video
 * the learner understands: one item-coverage/recent read per page session
 * (the shared cache), made only when there is a video to resume. The payoff
 * row's read (coverage-plans/recent) runs only while TODAY_PAYOFF_ENABLED.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { useUser } from "@/lib/localUser";
import { refreshSrsDue, useSrsDue } from "@/hooks/useSrsDue";
import { getPathLang } from "@/content/curriculum/registry";
import { syncPathWithAccount } from "@/lib/path-progress";
import { API_LANG, STUDY_LANGS, type StudyLang } from "@/lib/studyLang";
import { useCached } from "@/features/dashboard/shared/cachedRequest";
import { useOptionalDashboardSession } from "@/features/dashboard/shared/session";
import {
  leadOf,
  orderToday,
  parsePayoff,
  parseRecentItems,
  resumeCoverage,
  TODAY_PAYOFF_ENABLED,
  type PathStep,
  type ResumeVideo,
  type ReviewCounts,
  type TodayFacts,
  type TodayItem,
} from "./orderToday";
import { hasPathProgress, nextPathUnit, unitHref } from "./pathStep";
import { parseVideoHistory, readWatchEntry, recentVideo, watchedPct, watchHref } from "./watchEntry";

export type { TodayItem, TodayItemKind, TodayFacts } from "./orderToday";

export interface TodayLoopOptions {
  /** The study language: its path and its Review door. Omitted: the guided path's language (TodayHero). */
  lang?: StudyLang;
  /** The Review door (langTables.reviewHref[lang]); defaults to the flashcards page. */
  reviewHref?: string;
  /** Dashboard only: pull + merge path progress with the account before reading it. */
  syncPath?: boolean;
  /** Dashboard only: fall back to the newest GET /f-api/v1/video-progress entry for the Resume row. */
  videoFallback?: boolean;
}

export interface TodayLoop {
  /** Every source the order depends on has answered or failed. */
  ready: boolean;
  /** The due counts are being (re)fetched, even with counts on screen. */
  reviewsLoading: boolean;
  /** In urgency order; status rows first, then `lead`, then the rest. */
  items: TodayItem[];
  /** The row that holds the filled button (the first item with an action), or null. */
  lead: TodayItem | null;
  /** The flashcard-due request failed: "Couldn't load your reviews · Retry", never "nothing due". */
  reviewsError: boolean;
  retry: () => void;
  /** The facts behind `items`, for a surface that renders its own rows (TodayHero). */
  facts: TodayFacts;
  /** The account has a guided path, a video or cards to its name: not a brand-new learner. */
  started: boolean;
}

interface LocalFacts {
  path: PathStep | null;
  resume: ResumeVideo | null;
  /** The resume entry's video URL, to find its coverage. */
  resumeUrl: string | null;
  /** Unfinished or not, the device has a video this account watched. */
  watched: boolean;
  anyPath: boolean;
}

const DEFAULT_REVIEW_HREF = "/japanese/flashcards";
const VIDEO_PROGRESS = "/f-api/v1/video-progress";
/** Newest first; the resume video was watched lately, so it sits near the top. */
const RECENT_ITEMS = "/f-api/v1/item-coverage/recent?limit=50";
const payoffEndpoint = (lang: StudyLang) => `/f-api/v1/coverage-plans/recent?lang=${API_LANG[lang]}`;

// One pull per account per page session: revisiting Today costs nothing.
let pathSync: { sub: string; done: Promise<void> } | null = null;

function syncAllPaths(sub: string): Promise<void> {
  if (pathSync?.sub !== sub) {
    pathSync = {
      sub,
      done: Promise.all(STUDY_LANGS.map((lang) => syncPathWithAccount(lang, sub).catch(() => "anonymous"))).then(() => undefined),
    };
  }
  return pathSync.done;
}

function reviewCounts(data: ReturnType<typeof useSrsDue>["data"]): ReviewCounts | null {
  if (!data) return null;
  const byDeck: Record<string, number> = {};
  for (const [deck, info] of Object.entries(data.byDeck ?? {})) {
    if (info && typeof info.due === "number") byDeck[deck] = info.due;
  }
  return {
    due: data.due,
    total: data.total,
    newCards: data.newCards ?? 0,
    next24h: data.forecast?.next24h ?? 0,
    byDeck,
    leeches: data.leeches ?? 0,
  };
}

export function useTodayLoop(options: TodayLoopOptions = {}): TodayLoop {
  const { lang, reviewHref = DEFAULT_REVIEW_HREF, syncPath = false, videoFallback = false } = options;
  const { user } = useUser();
  const sub = user?.sub ?? "";
  const srs = useSrsDue();
  const session = useOptionalDashboardSession();
  const [synced, setSynced] = useState(!syncPath);
  const [local, setLocal] = useState<LocalFacts | null>(null);

  useEffect(() => {
    if (!syncPath || !sub) return;
    let alive = true;
    syncAllPaths(sub).then(() => {
      if (alive) setSynced(true);
    });
    return () => {
      alive = false;
    };
  }, [syncPath, sub]);

  // Device-local facts, read once the account (and, on the dashboard, its synced path) is known.
  useEffect(() => {
    if (!synced) return;
    const pathLang = lang ?? getPathLang();
    const unit = nextPathUnit(pathLang, sub);
    const entry = readWatchEntry(sub);
    setLocal({
      path: unit ? { unitId: unit.id, title: unit.title, minutes: unit.minutes, href: unitHref(unit) } : null,
      resume: entry ? { title: entry.title, href: watchHref(entry), pct: watchedPct(entry) } : null,
      resumeUrl: entry?.url ?? null,
      watched: entry !== null,
      anyPath: hasPathProgress(sub),
    });
  }, [user, sub, lang, synced]);

  const needHistory = videoFallback && local !== null && !local.watched;
  const history = useCached(needHistory ? VIDEO_PROGRESS : null, { parse: parseVideoHistory, session });

  const reviewsError = srs.error && !srs.data;
  const historyVideos = history.data;
  const historyResume = !local?.resume && needHistory ? recentVideo(historyVideos) : null;
  const resumeUrl = local?.resume ? local.resumeUrl : (historyResume?.url ?? null);

  // How much of the resume video the learner understands (item coverage), once per page session.
  const recentItems = useCached(resumeUrl ? RECENT_ITEMS : null, { parse: parseRecentItems, session });
  // Owner decision 2: no request at all while the payoff row is off.
  const payoff = useCached(TODAY_PAYOFF_ENABLED && lang ? payoffEndpoint(lang) : null, { parse: parsePayoff, session });

  const facts = useMemo<TodayFacts>(() => {
    let resume = local?.resume ?? null;
    if (!resume && historyResume) {
      resume = { title: historyResume.title, href: watchHref({ url: historyResume.url, lang: lang ?? "ja" }), pct: null };
    }
    const coverage = resume ? resumeCoverage(recentItems.data, resumeUrl) : null;
    if (resume && coverage) resume = { ...resume, knownPct: coverage.knownPct, knownDelta: coverage.knownDelta };
    return {
      reviews: reviewCounts(srs.data),
      reviewsError,
      path: local?.path ?? null,
      resume,
      reviewHref,
      lang,
      payoff: payoff.data?.plan ?? null,
    };
  }, [
    srs.data,
    reviewsError,
    local,
    historyResume,
    resumeUrl,
    recentItems.data,
    payoff.data,
    reviewHref,
    lang,
  ]);

  const items = useMemo(() => orderToday(facts), [facts]);
  // A refetch with counts on screen keeps them there; only a first load waits.
  const reviewsSettled = !srs.loading || srs.data !== null;
  const ready = local !== null && reviewsSettled && (!needHistory || !history.loading);
  const started =
    Boolean(local?.anyPath || local?.watched) ||
    (historyVideos?.length ?? 0) > 0 ||
    Boolean(facts.reviews && facts.reviews.total > 0);

  const retry = useCallback(() => {
    void refreshSrsDue();
  }, []);

  return { ready, reviewsLoading: srs.loading, items, lead: leadOf(items), reviewsError, retry, facts, started };
}
