"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useUser } from "@/lib/localUser";
import { BookOpenIcon, PlayCircleIcon } from "@heroicons/react/24/solid";
import { getAllBookMeta, getScan, type BookScan } from "@/features/epub/db";
import { getBookCoverage, scanHasWords } from "@/features/coverage/bookCoverage";
import { bareContentId, contentHref, displayDelta, fetchRecentItems, type RecentItem } from "@/features/coverage/itemCoverage";
import { fetchLexemeFlags, videoContentId } from "@/features/knowledge/encounterSync";
import { getPersonalIdealPct } from "@/features/knowledge/comprehensibility";
import { readWatchEntry } from "@/features/today/watchEntry";
import { htmlLang, type StudyLang } from "@/lib/studyLang";

/** Comprehensibility sweet spot (blueprint §6.7): within SWEET_BAND of the
 *  user's personal ideal (§5b, ~93% fallback, so [85, 98) by default) and
 *  below PCT_MAX, ranked by closeness to that ideal. */
const SWEET_BAND = 8;
const PCT_MAX = 98;
const MAX_BOOKS_CHECKED = 12; // bound the per-mount IndexedDB/coverage work
const DUE_CHECK_WORD_CAP = 300; // top scan words sent to lexeme-status
const MAX_CARDS = 2; // bonsai: two cards at most
const RECENT_LIMIT = 50;

export const inSweetSpot = (pct: number, ideal: number): boolean => pct < PCT_MAX && Math.abs(pct - ideal) <= SWEET_BAND;

/** The reader opens this book once its library loads (epub-reader ?book=, same own-book gate). */
export const bookHref = (id: string): string => `/epub-reader?book=${encodeURIComponent(id)}`;

interface BookCandidate {
  id: string;
  title: string;
  pct: number; // rounded token coverage %
  seenPct: number; // additive "warming up" share from Quick Vocab flips
}

/**
 * Sweet-spot books from the learner's own library, closest to their ideal
 * first: cached scans + known words, all local reads (IndexedDB, the
 * known-words cache). `ids` lists every book on this device.
 */
async function findSweetSpotBooks(limit: number): Promise<{ books: BookCandidate[]; scans: Map<string, BookScan>; ids: Set<string> }> {
  const idealPct = getPersonalIdealPct(); // §5b: personalized, 93 fallback
  const metas = await getAllBookMeta();
  const candidates: BookCandidate[] = [];
  const scans = new Map<string, BookScan>();
  for (const meta of metas.slice(0, MAX_BOOKS_CHECKED)) {
    const scan = await getScan(meta.id);
    if (!scanHasWords(scan)) continue;
    const cov = await getBookCoverage(scan);
    if (!cov) continue; // anonymous without local statuses lands here
    if (!inSweetSpot(cov.tokenPct, idealPct)) continue;
    candidates.push({
      id: meta.id,
      title: meta.title,
      pct: Math.round(cov.tokenPct),
      seenPct: Math.round(cov.seenPct),
    });
    scans.set(meta.id, scan!);
  }
  candidates.sort(
    (a, b) => Math.abs(a.pct - idealPct) - Math.abs(b.pct - idealPct)
  );
  return { books: candidates.slice(0, limit), scans, ids: new Set(metas.map((m) => m.id)) };
}

// One item-coverage/recent read per account, shared with TodayHero's resume
// row (both sit on /). Kept a few minutes, so coming back to / after watching
// or reading something reads the new measurement.
const RECENT_TTL_MS = 5 * 60_000;
let recentShared: { sub: string; at: number; items: Promise<RecentItem[]> } | null = null;

/** The account's recently measured items, every device (newest first); [] signed out or on failure. */
export function recentItemsOnce(sub: string): Promise<RecentItem[]> {
  if (!sub) return Promise.resolve([]);
  if (recentShared?.sub !== sub || Date.now() - recentShared.at > RECENT_TTL_MS) {
    recentShared = { sub, at: Date.now(), items: fetchRecentItems(RECENT_LIMIT) };
  }
  return recentShared.items;
}

/** Graded stories live at /japanese/reading/<slug>; other languages' readers record their own ids. */
const READING_ROUTE: Record<StudyLang, boolean> = { ja: true, };

export interface ForYouCard {
  key: string;
  kind: "video" | "read";
  title: string;
  href: string;
  pct: number;
  /** One muted line: why it was picked. */
  why: string;
  /** The title's language (glyph shapes); absent when unknown. */
  lang?: StudyLang;
  /** A local book (its scan words feed the due-word teaser). */
  bookId?: string;
}

const whyLine = (pct: number, gain: string | null) => [`${pct}% known`, gain].filter(Boolean).join(" · ");

/**
 * Where a recently measured item opens, or null when it cannot be opened
 * from here: a pasted text, a show on a streaming site, a book that is not
 * on this device (books never leave it), the resume video TodayHero already
 * offers.
 */
export function recentCard(item: RecentItem, opts: { localBooks: Set<string>; resumeVideoId: string | null }): ForYouCard | null {
  const lang = item.lang ?? "ja";
  const pct = Math.round(item.pct);
  const delta = displayDelta(item.pct, { prevPct: item.prevPct ?? null, prevAt: null });
  const why = whyLine(pct, delta !== null ? `+${Math.round(delta)} since last time` : null);
  const title = item.label?.trim() || "";
  const base = { key: `${item.contentType}:${item.contentId}`, pct, why, lang };
  if (item.contentId.startsWith("library:")) {
    return { ...base, kind: "read", title: title || "Your library book", href: contentHref(item.contentType, item.contentId, lang) };
  }
  switch (item.contentType) {
    case "video": {
      const id = bareContentId("video", item.contentId);
      if (id === opts.resumeVideoId) return null;
      return { ...base, kind: "video", title: title || "A video you watched", href: contentHref("video", item.contentId, lang) };
    }
    case "book": {
      const id = bareContentId("book", item.contentId);
      if (!opts.localBooks.has(id)) return null;
      return { ...base, kind: "read", title: title || "Your book", href: bookHref(id), bookId: id };
    }
    case "reading":
      if (!item.contentId.startsWith("reading:") || !READING_ROUTE[lang]) return null;
      return { ...base, kind: "read", title: title || "A story", href: contentHref("reading", item.contentId, lang) };
    default:
      return null;
  }
}

/**
 * The cards: local sweet-spot books and the account's recently measured
 * items (any device) in the sweet spot, closest to the personal ideal
 * first, one card per item, at most MAX_CARDS.
 */
export function rankForYou(local: ForYouCard[], recent: ForYouCard[], ideal: number): ForYouCard[] {
  const seen = new Set<string>();
  const merged: ForYouCard[] = [];
  // a local scan is fresher than the row its last opening recorded
  for (const card of [...local, ...recent]) {
    const key = card.bookId ? `book:${card.bookId}` : card.key;
    if (seen.has(key) || !inSweetSpot(card.pct, ideal)) continue;
    seen.add(key);
    merged.push(card);
  }
  return merged.sort((a, b) => Math.abs(a.pct - ideal) - Math.abs(b.pct - ideal)).slice(0, MAX_CARDS);
}

/**
 * The dashboard's done state: the one book from the learner's own library
 * they can follow next, or null. Local reads only (no lexeme-status call).
 */
export function useForYouPick(): { book: Pick<BookCandidate, "id" | "title" | "pct"> | null; ready: boolean } {
  const [state, setState] = useState<{ book: BookCandidate | null; ready: boolean }>({ book: null, ready: false });
  useEffect(() => {
    let cancelled = false;
    findSweetSpotBooks(1)
      .then(({ books }) => {
        if (!cancelled) setState({ book: books[0] ?? null, ready: true });
      })
      .catch(() => {
        /* no library / IndexedDB unavailable */
        if (!cancelled) setState({ book: null, ready: true });
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return state;
}

/**
 * Client-side candidate assembly: local EPUB scans and the known-words cache
 * (IndexedDB), plus, signed in, the account's recently measured items from
 * every device (one item-coverage/recent read, shared with TodayHero) and one
 * capped lexeme-status call for the top book's due-word teaser. Guests get
 * the local books only. Renders nothing until at least one real candidate
 * exists (progressive disclosure §8.5).
 */
function useForYou() {
  const { user } = useUser();
  const [cards, setCards] = useState<ForYouCard[]>([]);
  const [dueCount, setDueCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const sub = user?.sub ?? "";

    (async () => {
      const ideal = getPersonalIdealPct();
      // Books: sweet-spot coverage from cached scans + known words.
      let local: ForYouCard[] = [];
      let scans = new Map<string, BookScan>();
      let localBooks = new Set<string>();
      try {
        const found = await findSweetSpotBooks(MAX_CARDS);
        scans = found.scans;
        localBooks = found.ids;
        local = found.books.map((b) => ({
          key: `book:${b.id}`,
          kind: "read" as const,
          title: b.title,
          href: bookHref(b.id),
          pct: b.pct,
          why: whyLine(b.pct, b.seenPct >= 1 ? `+${b.seenPct}% warming up` : null),
          bookId: b.id,
          lang: "ja" as const,
        }));
      } catch {
        /* no library / IndexedDB unavailable - local books stay empty */
      }

      // Signed in: what the account measured on any device, minus the video
      // TodayHero already offers to resume (never another account's entry).
      let recent: ForYouCard[] = [];
      if (sub) {
        let resumeVideoId: string | null = null;
        try {
          const entry = readWatchEntry(sub);
          resumeVideoId = entry ? bareContentId("video", videoContentId(entry.url)) : null;
        } catch {
          /* storage blocked - nothing to leave out */
        }
        const items = await recentItemsOnce(sub);
        recent = items
          .map((item) => recentCard(item, { localBooks, resumeVideoId }))
          .filter((card): card is ForYouCard => card !== null);
      }

      const picked = rankForYou(local, recent, ideal);
      if (cancelled) return;
      setCards(picked);

      // Due-word teaser for the top card when it is a book on this device
      // (skipped for anonymous - fetchLexemeFlags returns null without a token).
      const top = picked[0];
      if (top?.bookId && sub) {
        try {
          const words = (scans.get(top.bookId)?.words ?? []).slice(0, DUE_CHECK_WORD_CAP).map(([w]) => w);
          const flags = words.length > 0 ? await fetchLexemeFlags(words) : null;
          if (!cancelled && flags) setDueCount(flags.due.length);
        } catch {
          /* the teaser is optional */
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user]);

  return { cards, dueCount };
}


const cardClass =
  "flex flex-1 basis-56 min-w-0 items-center gap-2.5 rounded-lg border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] px-3 py-2.5 shadow-sm hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors";

const ICON: Record<ForYouCard["kind"], { Icon: typeof BookOpenIcon; tile: string; glyph: string }> = {
  read: { Icon: BookOpenIcon, tile: "bg-indigo-50 dark:bg-[#5e81ac]/30", glyph: "text-indigo-600 dark:text-[#88c0d0]" },
  video: { Icon: PlayCircleIcon, tile: "bg-purple-50 dark:bg-[#b48ead]/30", glyph: "text-purple-600 dark:text-[#b48ead]" },
};

/**
 * "For you" content recommendations under TodayHero (blueprint §6.7): at
 * most two things in the learner's sweet spot - a book on this device, or
 * signed in, a video, story or library book measured on any device - each
 * with one muted line saying why it was picked. Renders nothing without
 * real candidate data - no empty shells, no spinners.
 */
export default function ForYouRow() {
  const { cards, dueCount } = useForYou();

  if (cards.length === 0) return null;

  return (
    <section className="mt-4 max-w-xl">
      <div className="mb-2 flex items-baseline gap-2">
        <h2 className="text-sm font-semibold text-gray-900 dark:text-[#eceff4]">For you</h2>
        <span className="text-xs text-gray-500 dark:text-[#81a1c1]">
          in your sweet spot
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {cards.map((card, i) => {
          const { Icon, tile, glyph } = ICON[card.kind];
          return (
            <Link key={card.key} href={card.href} className={cardClass}>
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tile}`}>
                <Icon className={`h-4 w-4 ${glyph}`} />
              </span>
              <span className="min-w-0">
                <span lang={card.lang ? htmlLang(card.lang) : undefined} className="block text-sm font-medium text-gray-900 dark:text-[#eceff4] line-clamp-1">
                  {card.title}
                </span>
                <span className="block text-xs text-gray-500 dark:text-[#81a1c1] line-clamp-1">
                  {card.why}
                  {i === 0 && card.bookId && dueCount > 0 && (
                    <> · {dueCount} due word{dueCount !== 1 ? "s" : ""} inside</>
                  )}
                </span>
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
