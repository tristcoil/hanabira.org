/**
 * The Today loop's order (spec T1): which of the day's actions leads and
 * what each row says. Pure, so the urgency rules are pinned by
 * orderToday.test.ts; useTodayLoop gathers the facts, the cards render them.
 *
 * Lead order: flashcard reviews, the path lesson, new cards, then the video
 * to resume. Two status rows sit in the
 * reviews slot and never lead: the counts could not load, or all caught up.
 *
 * The payoff row ("You can watch <title>" once a close-the-gap plan is
 * complete, owner decision 2) ships behind TODAY_PAYOFF_ENABLED: at most one,
 * right after the review rows, never above them.
 */

import { bareContentId, contentHref, displayDelta, type RecentItem } from "@/features/coverage/itemCoverage";
import { videoContentId } from "@/features/knowledge/encounterSync";
import { parseStudyLang, type StudyLang } from "@/lib/studyLang";

/** DueReviewHero's CATCH_UP_THRESHOLD: above it a comeback starts with the oldest few. */
export const CATCH_UP_THRESHOLD = 150;
/** The flashcards page's capped session ("Review 50 oldest"). */
export const CATCH_UP_SESSION = 50;
/** About this long per review (seconds): 50 reviews are about 15 minutes. */
const SECONDS_PER_REVIEW = 18;
/** The flashcards page's batch of new cards. */
export const LEARN_BATCH = 10;

/** srs-due-cards deck names, in the order the subtitle lists them. */
const DECKS: [deck: string, label: string][] = [
  ["words", "Vocabulary"],
  ["kanji", "Kanji"],
  ["grammars", "Grammar"],
  ["mining", "Saved words"],
];

/** Owner decision 2: the payoff row stays off until the owner turns it on. */
export const TODAY_PAYOFF_ENABLED = false;

/** Progress > Detailed stats > Leech clusters (Japanese only: the clusters group by kanji). */
export const LEECHES_HREF = "/user-dashboard?tab=progress#stat-leeches";
const LEECH_NOTE: Record<StudyLang, boolean> = { ja: true, };

export interface ReviewCounts {
  /** Flashcard reviews due: useSrsDue().data.due; the top-bar badge (reviewDebt). */
  due: number;
  /** Cards owned. */
  total: number;
  /** Never-studied cards. */
  newCards: number;
  /** Reviews scheduled in the next 24 h. */
  next24h: number;
  /** Due per deck (srs-due-cards byDeck). */
  byDeck: Record<string, number>;
  /** Leech cards (srs-due-cards leeches); absent when unknown. */
  leeches?: number;
}

export interface PathStep {
  unitId: string;
  title: string;
  minutes: number;
  /** Deep link to the unit's first step. */
  href: string;
}

export interface ResumeVideo {
  /** "" when unknown. */
  title: string;
  href: string;
  /** Share watched; null when unknown (a video from the account's history). */
  pct: number | null;
  /** Share of its words the learner knows, from item coverage (rounded); absent when never measured. */
  knownPct?: number | null;
  /** Rise since the measurement before (displayDelta: gains of 1 or more only). */
  knownDelta?: number | null;
}

/** A close-the-gap plan that is complete and not yet seen (GET /f-api/v1/coverage-plans/recent). */
export interface PayoffPlan {
  contentType: string;
  contentId: string;
  /** The item's title; null when the plan has none. */
  label: string | null;
  lang: StudyLang;
  /** Coverage when the plan was made and when it completed (0-100). */
  fromPct: number | null;
  toPct: number | null;
}

export interface TodayFacts {
  /** null: not loaded, or failed (then `reviewsError`). */
  reviews: ReviewCounts | null;
  /** The flashcard-due request failed and there are no counts to show. */
  reviewsError: boolean;
  path: PathStep | null;
  resume: ResumeVideo | null;
  /** The Review door for the study language (langTables.reviewHref). */
  reviewHref: string;
  /** The study language, when the surface has one (the leech note is Japanese only). */
  lang?: StudyLang;
  /** A completed plan to celebrate (only read while TODAY_PAYOFF_ENABLED). */
  payoff?: PayoffPlan | null;
}

/** The day's actions, in urgency order. */
export type TodayItemKind =
  | "reviews" // flashcard reviews due (useSrsDue().data.due)
  | "catchUp" // more than CATCH_UP_THRESHOLD due: start with the oldest 50
  | "reviewsError" // status: the due counts could not load (never "nothing due")
  | "caughtUp" // status: nothing due (the account owns cards)
  | "path" // continue the guided path
  | "newCards" // nothing due, new cards ready
  | "resume" // resume a video
  | "payoff"; // "You can watch <title>": a completed plan (behind TODAY_PAYOFF_ENABLED)

export interface TodayItem {
  kind: TodayItemKind;
  /** Stable React key. */
  key: string;
  /** What the row says (for a row with a `name`, the words before it: "Continue your path:"). */
  title: string;
  /** A title in its own right after `title`: a unit, a video. */
  name?: { text: string; lang?: StudyLang };
  subtitle?: string;
  /**
   * The part of `subtitle` that is a door of its own ("4 tricky" opens the
   * leech clusters). A renderer whose row is not itself a link may link it.
   */
  subtitleLink?: { text: string; href: string };
  href: string;
  /** The number the title states (reviews due, characters to write), when there is one. */
  count?: number;
  /** The button label when the row leads. Status rows have none and never lead. */
  action?: string;
}

const plural = (n: number, one: string, many: string) => `${fmt(n)} ${n === 1 ? one : many}`;
const fmt = (n: number) => n.toLocaleString("en-US");

/** " · 4 tricky": the leeches, a muted tail of the reviews subtitle (Japanese only). */
function leechTail(r: ReviewCounts, lang: StudyLang | undefined): { text: string; href: string } | null {
  const leeches = r.leeches ?? 0;
  if (!lang || !LEECH_NOTE[lang] || leeches <= 0) return null;
  return { text: `${fmt(leeches)} tricky`, href: LEECHES_HREF };
}

function reviewsRow(r: ReviewCounts, href: string, lang: StudyLang | undefined): TodayItem {
  const decks = DECKS.filter(([deck]) => (r.byDeck[deck] ?? 0) > 0).map(([deck, label]) => `${label} ${fmt(r.byDeck[deck])}`);
  for (const [deck, due] of Object.entries(r.byDeck)) {
    if (due > 0 && !DECKS.some(([known]) => known === deck)) decks.push(`${deck} ${fmt(due)}`);
  }
  if (r.next24h > 0) decks.push(`next 24 h: ${fmt(r.next24h)} more`);
  const tail = leechTail(r, lang);
  if (tail) decks.push(tail.text);
  return {
    kind: "reviews",
    key: "reviews",
    title: `${plural(r.due, "review", "reviews")} due`,
    subtitle: decks.join(" · ") || undefined,
    ...(tail ? { subtitleLink: tail } : {}),
    href,
    count: r.due,
    action: "Review",
  };
}

/** "Watch" for video, "Read" for everything you read. */
const PAYOFF_VERB: Record<string, { title: string; action: string }> = {
  video: { title: "You can watch", action: "Watch" },
  stream: { title: "You can watch", action: "Watch" },
};
const READ_VERB = { title: "You can read", action: "Read" };

/** The completed plan's row: "You can watch <title>", muted "62% → 91% known". */
export function payoffRow(plan: PayoffPlan): TodayItem {
  const verb = PAYOFF_VERB[plan.contentType] ?? READ_VERB;
  const from = plan.fromPct === null ? null : Math.round(plan.fromPct);
  const to = plan.toPct === null ? null : Math.round(plan.toPct);
  const subtitle = from !== null && to !== null && to > from ? `${from}% → ${to}% known` : to !== null ? `${to}% known` : undefined;
  return {
    kind: "payoff",
    key: "payoff",
    title: `${verb.title}${plan.label ? "" : " this now"}`,
    ...(plan.label ? { name: { text: plan.label, lang: plan.lang } } : {}),
    subtitle,
    href: contentHref(plan.contentType, plan.contentId, plan.lang),
    action: verb.action,
  };
}

/** The resume row's subtitle: "42% watched · 91% of words known (+4)". */
function resumeSubtitle(v: ResumeVideo): string | undefined {
  const parts: string[] = [];
  if (v.pct) parts.push(`${v.pct}% watched`);
  if (typeof v.knownPct === "number") {
    const delta = typeof v.knownDelta === "number" && v.knownDelta >= 1 ? ` (+${Math.round(v.knownDelta)})` : "";
    parts.push(`${Math.round(v.knownPct)}% of words known${delta}`);
  }
  return parts.join(" · ") || undefined;
}

/**
 * The resume video's own coverage: its newest row in item-coverage/recent
 * (newest first), matched on the YouTube id. Null when it was never measured.
 */
export function resumeCoverage(
  items: readonly RecentItem[] | null | undefined,
  url: string | null | undefined,
): { knownPct: number; knownDelta: number | null } | null {
  if (!items || !url) return null;
  const id = bareContentId("video", videoContentId(url));
  const row = items.find((item) => item.contentType === "video" && bareContentId("video", item.contentId) === id);
  if (!row) return null;
  return { knownPct: Math.round(row.pct), knownDelta: displayDelta(row.pct, { prevPct: row.prevPct ?? null, prevAt: null }) };
}

/** Shape guard for GET /f-api/v1/item-coverage/recent: {items: [...]}, rows without a pct dropped. */
export function parseRecentItems(raw: unknown): RecentItem[] | null {
  const items = (raw as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return null;
  return items.filter(
    (item): item is RecentItem =>
      Boolean(item) && typeof (item as RecentItem).pct === "number" && typeof (item as RecentItem).contentId === "string",
  );
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * Shape guard for GET /f-api/v1/coverage-plans/recent: {plans: [row]} with at
 * most one row. `plan` is null when nothing completed since the last look.
 */
export function parsePayoff(raw: unknown): { plan: PayoffPlan | null } | null {
  const plans = (raw as { plans?: unknown } | null)?.plans;
  if (!Array.isArray(plans)) return null;
  const row = plans[0] as Record<string, unknown> | undefined;
  if (!row || typeof row.contentType !== "string" || typeof row.contentId !== "string" || !row.contentId) return { plan: null };
  return {
    plan: {
      contentType: row.contentType,
      contentId: row.contentId,
      label: typeof row.label === "string" && row.label.trim() ? row.label.trim() : null,
      lang: parseStudyLang(typeof row.lang === "string" ? row.lang : null) ?? "ja",
      fromPct: num(row.pctAtPlan),
      toPct: num(row.pctAtCompletion) ?? num(row.projectedPct),
    },
  };
}

export interface OrderOptions {
  /** Defaults to TODAY_PAYOFF_ENABLED; tests turn it on to pin the row. */
  payoffEnabled?: boolean;
}

function catchUpRow(r: ReviewCounts, href: string): TodayItem {
  const minutes = Math.round((CATCH_UP_SESSION * SECONDS_PER_REVIEW) / 60);
  return {
    kind: "catchUp",
    key: "reviews",
    title: `Start with the ${CATCH_UP_SESSION} oldest reviews`,
    subtitle: `About ${minutes} min · ${fmt(r.due)} waiting in all - the rest can wait`,
    href,
    count: r.due,
    action: "Start",
  };
}

export function orderToday(f: TodayFacts, { payoffEnabled = TODAY_PAYOFF_ENABLED }: OrderOptions = {}): TodayItem[] {
  const r = f.reviews;
  const items: TodayItem[] = [];

  if (r && r.due > CATCH_UP_THRESHOLD) items.push(catchUpRow(r, f.reviewHref));
  else if (r && r.due > 0) items.push(reviewsRow(r, f.reviewHref, f.lang));

  // The payoff: one row, after every review row, never above them.
  if (payoffEnabled && f.payoff) items.push(payoffRow(f.payoff));

  if (f.path) {
    items.push({
      kind: "path",
      key: "path",
      title: "Continue your path:",
      name: { text: f.path.title },
      subtitle: `about ${f.path.minutes} min`,
      href: f.path.href,
      action: "Continue",
    });
  }

  if (r && r.due === 0 && r.newCards > 0) {
    const leads = items.length === 0;
    items.push({
      kind: "newCards",
      key: "new-cards",
      title: `${leads ? "Nothing due · " : ""}${plural(r.newCards, "new card", "new cards")} ready`,
      href: f.reviewHref,
      count: r.newCards,
      action: `Learn ${Math.min(r.newCards, LEARN_BATCH)}`,
    });
  }

  if (f.resume) {
    items.push({
      kind: "resume",
      key: "resume",
      title: "Resume:",
      name: { text: f.resume.title || "your last video" },
      subtitle: resumeSubtitle(f.resume),
      href: f.resume.href,
      action: "Watch",
    });
  }

  // The reviews slot: an honest "couldn't load", or "all caught up" unless new cards lead instead.
  if (f.reviewsError) {
    items.unshift({ kind: "reviewsError", key: "reviews", title: "Couldn't load your reviews", href: f.reviewHref });
  } else if (r && r.due === 0 && r.total > 0 && items[0]?.kind !== "newCards") {
    items.unshift({
      kind: "caughtUp",
      key: "reviews",
      title: "All caught up",
      subtitle: r.next24h > 0 ? `${plural(r.next24h, "review", "reviews")} in the next 24 h` : undefined,
      href: f.reviewHref,
    });
  }
  return items;
}

/** The row that holds the filled button: the first one with an action. */
export function leadOf(items: TodayItem[]): TodayItem | null {
  return items.find((item) => item.action !== undefined) ?? null;
}
