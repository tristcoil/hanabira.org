"use client";

/**
 * "Ready for you" - the library ranked by what you can understand
 * (BEST_ON_MARKET_INSIGHTS §2).
 *
 * The question every intermediate learner has and no app answers well: *what
 * should I watch next?* jpdb answers it for text; nothing answers it inside a
 * player, against a live vocabulary profile, with the words that close the gap
 * one click away. That is this screen.
 *
 * Ranking comes from /f-api/v1/comprehensible-content, which scores every
 * cached word list server-side in one pass - the client used to score videos
 * two at a time, which could never rank a whole library.
 *
 * Bonsai: the "just right" shelf is the hero. Everything easier or harder is
 * demoted into collapsed shelves below, so the eye lands on the one thing the
 * learner should actually press play on.
 *
 * With no known words yet, the library is shown easiest first by the
 * difficulty score (components/coverage/LibraryByDifficulty.tsx,
 * docs/WATCH_READINESS.md) instead of a sign-in wall.
 */

import AlmostReadyShelf from "@/components/coverage/AlmostReadyShelf";
import LibraryByDifficulty from "@/components/coverage/LibraryByDifficulty";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useUser } from "@/lib/localUser";
import {
  SparklesIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ArrowPathIcon,
  PlayCircleIcon,
  BookOpenIcon,
  BookmarkIcon,
  FolderIcon,
  Squares2X2Icon,
  FilmIcon,
  CheckIcon,
} from "@heroicons/react/24/outline";
import { useWatchedVideos, type WatchedVideoState } from "@/features/today/useWatchedVideos";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";
import { getPersonalIdealPct } from "@/features/knowledge/comprehensibility";
import { getAllBookMeta, getScan } from "@/features/epub/db";
import { getAllVolumes } from "@/features/manga/db";
import { computeCoverage } from "@/features/coverage/coverage";
import { getKnownWords } from "@/features/coverage/knownWords";
import { getBookCoverage, scanHasWords } from "@/features/coverage/bookCoverage";
import { extractKanji, getKnownKanji, type KnownKanji } from "@/features/coverage/knownKanji";
import { READING_KANJI } from "@/data/readingKanji";
import { extractYouTubeVideoId } from "@/lib/youtube-utils";
import * as videoLibrary from "@/data/videoLibrary";
import type { LibraryVideo } from "@/data/videoLibrary";

type ContentKind = "video" | "reading" | "book" | "manga";

/** A volume read for fewer pages than this has too thin a sample to rank. */
const MANGA_MIN_PAGES = 5;

interface RankedItem {
  type: ContentKind;
  /** videoId, reading key, or local book id depending on `type`. */
  id: string;
  pct: number;
  /** Additive exposure tier - flips, never counted into pct. */
  seenPct?: number;
  newWords: number;
  /** Server-supplied for readings; built locally for books. */
  title?: string;
  level?: string;
  /** Share of the content's distinct kanji the user knows (kanji plane).
   *  Absent when no kanji source exists for the item (e.g. videos). */
  kanjiPct?: number;
}

/** % of `chars` (a string of distinct kanji) in the user's known set. */
function kanjiPctFor(chars: string, kk: KnownKanji): number | undefined {
  if (!chars) return undefined;
  let known = 0;
  for (const ch of chars) if (kk.known.has(ch)) known += 1;
  return Math.round((known / chars.length) * 100);
}

interface CatalogEntry {
  videoId: string;
  title: string;
  channel: string;
  category: string;
}

/** videoId -> catalogue metadata, built once from the shared video library. */
type Lang = "jp";

/** Every video-library shelf is Japanese. */
const shelfLang = (_key: string): Lang => "jp";

/** The parser's ?lang= value for each ranking language. */
const PARSER_LANG: Record<Lang, string> = { jp: "ja" };
/** Named in the header. */
const LANG_NAME: Record<Lang, string> = { jp: "Japanese" };
function buildCatalog(lang: Lang): Map<string, CatalogEntry> {
  const map = new Map<string, CatalogEntry>();
  for (const [key, value] of Object.entries(videoLibrary)) {
    if (!Array.isArray(value)) continue;
    // Each language ranks its own shelves.
    if (shelfLang(key) !== lang) continue;
    const category = key
      .replace(/([A-Z])/g, " $1")
      .replace(/^./, (c) => c.toUpperCase())
      .trim();
    for (const video of value as LibraryVideo[]) {
      if (!video?.url) continue;
      const id = extractYouTubeVideoId(video.url);
      if (!id || map.has(id)) continue;
      map.set(id, {
        videoId: id,
        title: video.customTitle || "Untitled",
        channel: video.customDescription || "",
        category,
      });
    }
  }
  return map;
}

/**
 * The server ranks every cached word list regardless of where the video came
 * from, but only the general library ships a static catalogue - a ranked
 * personal video (added via /my-podcasts) had no title to render with, so it
 * silently vanished from the page. This builds the matching catalogue entry
 * from the user's own custom-videos so personal uploads show up alongside
 * the general library, tagged "My video" the same way categories already work.
 */
function buildPersonalCatalog(videos: { url?: string; customTitle?: string; customDescription?: string }[]): Map<string, CatalogEntry> {
  const map = new Map<string, CatalogEntry>();
  for (const video of videos ?? []) {
    // The shared extractor, not a "v=" split: a video saved as youtu.be/ID or
    // a /shorts/ link has no "v=" at all, and one that cannot be named here is
    // one this page can never rank.
    const id = extractYouTubeVideoId(video?.url ?? "");
    if (!id || map.has(id)) continue;
    map.set(id, {
      videoId: id,
      title: video.customTitle || "Untitled",
      channel: video.customDescription || "",
      category: "My video",
    });
  }
  return map;
}

/** Why the page looks the way it does, straight from the ranking endpoint. */
interface Diagnostics {
  reason: "ok" | "all_below_floor" | "nothing_measured" | "no_known_words";
  /** Flipped/mined words. Exposure, never counted into a coverage percent. */
  warmingWords: number;
  /** Coverage below this is not offered as watchable. */
  floor: number;
  belowFloor?: boolean;
  scored?: number;
  videosScored?: number;
  readingsScored?: number;
  bestPct?: number | null;
  /** Platform-wide: cached Japanese subtitle tracks, and how many are measured. */
  subtitlesCached?: number;
  measured?: number;
  pending?: number;
}

const CHIP_TINT = {
  blue: "bg-blue-50 dark:bg-[#5e81ac]/30 text-gray-700 dark:text-[#d8dee9]",
  yellow: "bg-yellow-50 dark:bg-[#ebcb8b]/30 text-gray-700 dark:text-[#d8dee9]",
  green: "bg-green-50 dark:bg-[#a3be8c]/30 text-gray-700 dark:text-[#d8dee9]",
  purple: "bg-purple-50 dark:bg-[#b48ead]/30 text-gray-700 dark:text-[#d8dee9]",
} as const;

function Chip({ tint, label, value }: {
  tint: keyof typeof CHIP_TINT;
  label: string;
  value: number | string;
}) {
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-medium ${CHIP_TINT[tint]}`}>
      <span className="font-semibold tabular-nums">{value}</span>
      {label}
    </span>
  );
}

/**
 * The page explaining itself.
 *
 * A screen that measures your whole library against your vocabulary has three
 * ways to come back with nothing, and they need completely different things
 * from the learner: no words marked known, a library nobody has measured yet,
 * or a library that is simply still too hard. Rendering the same blank panel
 * for all three reads as a broken feature - which is exactly how it was read.
 * So: name the wall, show the numbers behind it, and offer the one action that
 * moves it.
 */
function StatusPanel({
  diagnostics,
  knownWords,
  shown,
  lang,
}: {
  diagnostics: Diagnostics | null;
  knownWords: number;
  shown: number;
  lang: Lang;
}) {
  if (!diagnostics) return null;
  const d = diagnostics;
  if (d.reason === "ok" && shown > 0) return null;

  const chips = (
    <div className="mt-4 flex flex-wrap gap-2 justify-center">
      <Chip tint="blue" label="words known" value={knownWords.toLocaleString()} />
      {d.warmingWords > 0 && (
        <Chip tint="yellow" label="warming up" value={d.warmingWords.toLocaleString()} />
      )}
      {typeof d.measured === "number" && (
        <Chip tint="green" label="videos measured" value={d.measured.toLocaleString()} />
      )}
      {(d.pending ?? 0) > 0 && (
        <Chip tint="purple" label="awaiting measurement" value={(d.pending as number).toLocaleString()} />
      )}
    </div>
  );

  let title: string;
  let body: React.ReactNode;
  const actions: React.ReactNode[] = [];

  if (d.reason === "no_known_words") {
    title = `No ${LANG_NAME[lang]} words marked known yet`;
    body =
      d.warmingWords > 0 ? (
        <>
          Coverage counts only the words you <em>know</em>. You have{" "}
          <strong>{d.warmingWords.toLocaleString()}</strong> warming up from
          flips and mining, and those are exposure, not knowledge - so nothing
          here can be scored against them yet. Mark the ones you actually know
          and this page fills up immediately.
        </>
      ) : (
        <>
          Once you have learned some {LANG_NAME[lang]} words, this page ranks
          the {LANG_NAME[lang]} library by how much of it you understand.
        </>
      );
    actions.push(
        <Link key="vocab" href="/my-vocabulary" className="text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
          Mark what you know &rarr;
        </Link>,
        <Link key="head" href="/user-dashboard?tab=words#head-start" className="text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
          Already know Japanese? Import your level &rarr;
        </Link>
      );
  } else if (d.reason === "nothing_measured") {
    title = "The library has not been measured yet";
    body = (d.subtitlesCached ?? 0) > 0 ? (
      <>
        <strong>{(d.pending ?? 0).toLocaleString()}</strong> of{" "}
        {(d.subtitlesCached ?? 0).toLocaleString()} cached videos are still
        waiting to be measured against your vocabulary. That runs on its own in
        the background - or open any video and it is measured while you watch.
      </>
    ) : (
      <>
        No subtitles are cached yet, so there is nothing to measure. Open a
        video from the library: its subtitles are fetched and measured while you
        study it, and it shows up here afterwards.
      </>
    );
    actions.push(
      <Link key="lib" href="/podcasts" className="text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
        Open the video library &rarr;
      </Link>
    );
  } else if (d.reason === "all_below_floor") {
    title = "Nothing is in your comfortable range yet";
    body = (
      <>
        We measured{" "}
        <strong>{(d.scored ?? 0).toLocaleString()}</strong>{" "}
        {d.scored === 1 ? "item" : "items"} against your vocabulary. The closest
        is <strong>{d.bestPct ?? 0}%</strong>, below the {d.floor}% that makes
        something followable - so these are shown as the closest available, not
        as ready for you.
        {d.warmingWords > 0 && (
          <>
            {" "}
            Your quickest lift: <strong>{d.warmingWords.toLocaleString()}</strong>{" "}
            words are warming up but not yet counted as known.
          </>
        )}
      </>
    );
    actions.push(
      <Link key="vocab" href="/my-vocabulary" className="text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
        Mark what you know &rarr;
      </Link>
    );
  } else {
    // Scored fine, but nothing survived the "can we name it?" filter.
    title = "Nothing to show for your library";
    body = (
      <>
        {(d.scored ?? 0).toLocaleString()} items were measured, but none of them
        are in your library. Browse the full catalogue and open something - it
        gets measured as you study it.
      </>
    );
    actions.push(
      <Link key="lib" href="/podcasts" className="text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
        Browse the library &rarr;
      </Link>
    );
  }


  return (
    <div className="mb-8 bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg px-4 py-6 sm:p-8 text-center">
      <SparklesIcon className="w-8 h-8 mx-auto mb-3 text-gray-400 dark:text-[#81a1c1]" />
      <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">{title}</h2>
      <p className="mt-2 mx-auto max-w-xl text-sm text-gray-600 dark:text-[#d8dee9]">
        {body}
      </p>
      {chips}
      {actions.length > 0 && (
        <div className="mt-5 flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-6">
          {actions}
        </div>
      )}
    </div>
  );
}

const bandTint = (pct: number, ideal: number) => {
  if (pct >= ideal + 4) return "bg-[#a3be8c]/90 text-white";
  if (pct >= ideal - 5) return "bg-[#5e81ac]/90 text-white";
  if (pct >= ideal - 15) return "bg-[#ebcb8b]/90 text-gray-900";
  return "bg-[#d08770]/90 text-white";
};

/** Where each content type lives, and how it presents itself. */
const KIND = {
  video: { label: "Video", Icon: PlayCircleIcon, glyph: "" },
  reading: { label: "Story", Icon: BookOpenIcon, glyph: "文" },
  book: { label: "Your book", Icon: BookmarkIcon, glyph: "本" },
  manga: { label: "Your manga", Icon: BookmarkIcon, glyph: "漫" },
} as const;

function hrefFor(item: RankedItem, lang: Lang): string {
  if (item.type === "video")
    return `/text-parser?type=youtube&url=https://www.youtube.com/watch?v=${item.id}&lang=${PARSER_LANG[lang]}`;
  if (item.type === "reading") return `/japanese/reading/${item.id}`;
  if (item.type === "manga") return "/manga-reader";
  return "/epub-reader";
}

function ContentCard({
  item,
  meta,
  ideal,
  lang,
  watch,
}: {
  item: RankedItem;
  meta?: CatalogEntry;
  ideal: number;
  lang: Lang;
  /** The learner's watch history for this video (signed-in only). */
  watch?: WatchedVideoState;
}) {
  const href = hrefFor(item, lang);
  const kind = KIND[item.type];
  const title = meta?.title || item.title || "Untitled";
  const subtitle =
    item.type === "video"
      ? meta?.channel || meta?.category || ""
      : item.level || kind.label;

  return (
    <div className="rounded-xl shadow-lg overflow-hidden transition-all hover:shadow-xl hover:-translate-y-1 bg-white dark:bg-[#3b4252] dark:border dark:border-[#4c566a]">
      <Link href={href} className="block">
        <div className="aspect-video w-full overflow-hidden relative group cursor-pointer">
          {item.type === "video" ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={`https://img.youtube.com/vi/${item.id}/hqdefault.jpg`}
              alt={title}
              loading="lazy"
              className="w-full h-full object-cover saturate-[.85] dark:brightness-[.8] opacity-80 transition-all group-hover:opacity-100 group-hover:saturate-100 group-hover:scale-105"
            />
          ) : (
            /* Prose has no artwork - the brand's cheapest strong visual is a
               big CJK glyph on an inset panel (CLAUDE.md). */
            <div className="w-full h-full flex items-center justify-center bg-gray-50 dark:bg-[#2e3440]">
              <span className="text-5xl font-bold text-gray-300 dark:text-[#4c566a] transition-colors group-hover:text-gray-400 dark:group-hover:text-[#81a1c1]">
                {kind.glyph}
              </span>
            </div>
          )}
          <div
            className={`absolute top-2 right-2 px-2 py-1 rounded-md text-xs font-medium tabular-nums ${bandTint(
              item.pct,
              ideal
            )}`}
          >
            {Math.round(item.pct)}%
          </div>
          {item.kanjiPct != null && (
            <div
              className="absolute top-9 right-2 px-2 py-1 rounded-md text-[10px] font-medium tabular-nums bg-[#b48ead]/90 text-white"
              title="Share of this content's distinct kanji you know - flashcards and drawing combined"
            >
              {item.kanjiPct}% kanji
            </div>
          )}
          {/* Where this device left off: a 2px hairline, nothing louder */}
          {watch?.pos != null && watch.dur ? (
            <div className="absolute inset-x-0 bottom-0 h-0.5 bg-black/10" aria-hidden="true">
              <div
                className="h-full bg-indigo-400/80 dark:bg-[#88c0d0]/80"
                style={{ width: `${Math.min(100, Math.round((watch.pos / watch.dur) * 100))}%` }}
              />
            </div>
          ) : null}
          <div className="absolute top-2 left-2 px-2 py-1 rounded-md text-xs font-medium bg-white/90 dark:bg-[#3b4252]/90 text-gray-700 dark:text-[#d8dee9] flex items-center gap-1">
            <kind.Icon className="w-3 h-3" />
            {kind.label}
          </div>
        </div>
      </Link>
      <div className="p-4">
        <Link href={href}>
          <h3 className="text-base font-semibold mb-1 line-clamp-2 text-gray-900 dark:text-[#eceff4] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors">
            {title}
          </h3>
        </Link>
        {subtitle && (
          <p className="text-xs text-gray-500 dark:text-[#81a1c1] line-clamp-1">
            {subtitle}
          </p>
        )}
        <p className="mt-2 flex items-center gap-1 text-xs text-gray-600 dark:text-[#d8dee9]">
          <span>
            {item.newWords.toLocaleString()} new word
            {item.newWords === 1 ? "" : "s"} in this one
          </span>
          {watch && !(watch.pos != null && watch.dur) && (
            <span className="inline-flex items-center gap-0.5 text-gray-400 dark:text-[#81a1c1]" title="You have watched this">
              <span aria-hidden="true">·</span>
              <CheckIcon className="w-3 h-3" aria-label="Watched" />
              {watch.minutes > 0 && <span className="tabular-nums">{watch.minutes} min</span>}
            </span>
          )}
        </p>
        {(item.seenPct ?? 0) >= 1 && (
          <p className="text-xs text-gray-400 dark:text-[#81a1c1]">
            +{Math.round(item.seenPct as number)}% warming up
          </p>
        )}
      </div>
    </div>
  );
}

function Shelf({
  title,
  subtitle,
  items,
  catalog,
  ideal,
  defaultOpen,
  lang,
  watched,
}: {
  title: string;
  subtitle: string;
  items: RankedItem[];
  catalog: Map<string, CatalogEntry>;
  ideal: number;
  defaultOpen: boolean;
  lang: Lang;
  watched: Map<string, WatchedVideoState>;
}) {
  const [open, setOpen] = useState(defaultOpen);
  if (items.length === 0) return null;
  // Videos already watched over several sessions step back to the shelf's end
  // (Array.sort is stable, so the ranking holds within each group).
  const watchedOut = (i: RankedItem) => i.type === "video" && (watched.get(i.id)?.sessions ?? 0) >= 2 ? 1 : 0;
  const ordered = [...items].sort((a, b) => watchedOut(a) - watchedOut(b));

  return (
    <section className="mb-8">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex justify-between items-center p-4 rounded-lg transition-all bg-gray-100 hover:bg-gray-200 dark:bg-[#3b4252] dark:hover:bg-[#434c5e] dark:border dark:border-[#4c566a] mb-4"
      >
        <div className="text-left">
          <h2 className="text-xl font-bold text-gray-900 dark:text-[#eceff4]">
            {title}
            <span className="ml-2 text-sm font-normal text-gray-500 dark:text-[#81a1c1]">
              {items.length}
            </span>
          </h2>
          <p className="text-sm text-gray-600 dark:text-[#d8dee9]">{subtitle}</p>
        </div>
        {open ? (
          <ChevronDownIcon className="w-5 h-5 text-gray-400 dark:text-[#81a1c1]" />
        ) : (
          <ChevronRightIcon className="w-5 h-5 text-gray-400 dark:text-[#81a1c1]" />
        )}
      </button>

      {open && (
        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {ordered.map((item) => (
            <ContentCard
              key={`${item.type}:${item.id}`}
              item={item}
              meta={item.type === "video" ? catalog.get(item.id) : undefined}
              ideal={ideal}
              lang={lang}
              watch={item.type === "video" ? watched.get(item.id) : undefined}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export default function ComprehensibleClient() {
  const { user } = useUser();
  // Watched state by YouTube id (signed-in only; guests: empty, no request).
  const watched = useWatchedVideos();
  const [tokens, setTokens] = useState({ idToken: "", accessToken: "" });
  const [items, setItems] = useState<RankedItem[] | null>(null);
  const [knownWords, setKnownWords] = useState(0);
  /** Why the ranking looks the way it does, so the page can explain itself
   *  instead of rendering an unexplained blank. */
  const [diagnostics, setDiagnostics] = useState<Diagnostics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [personalCatalog, setPersonalCatalog] = useState<Map<string, CatalogEntry>>(new Map());

  const lang: Lang = "jp";

  const ideal = useMemo(() => getPersonalIdealPct(), []);
  const catalog = useMemo(() => buildCatalog(lang), [lang]);
  // General library first, personal videos fill in anything it doesn't cover.
  const combinedCatalog = useMemo(() => {
    const merged = new Map(catalog);
    for (const [id, entry] of personalCatalog) if (!merged.has(id)) merged.set(id, entry);
    return merged;
  }, [catalog, personalCatalog]);

  useEffect(() => {
    getTokens(setTokens);
  }, [user]);

  /**
   * The reader's own epub books and manga volumes live in IndexedDB, so the
   * server cannot rank them - they are scored here and merged into the same
   * shelves. This is what makes the ranking genuinely cross-format: video,
   * graded prose and the reader's own files against one vocabulary profile.
   */
  const loadLocalContent = useCallback(async (): Promise<RankedItem[]> => {
    if (!tokens.idToken) return [];
    const out: RankedItem[] = [];

    // Kanji plane is additive - a failure here only hides the kanji badges.
    let kk: KnownKanji | null = null;
    try {
      kk = await getKnownKanji(tokens.idToken);
    } catch {
      /* badges stay off */
    }

    try {
      const metas = await getAllBookMeta();
      const books = await Promise.all(
        metas.map(async (meta): Promise<RankedItem | null> => {
          try {
            const scan = await getScan(meta.id);
            if (!scanHasWords(scan)) return null;
            const cov = await getBookCoverage(scan);
            if (!cov) return null;
            const bookKanji =
              scan?.kanjiChars ??
              (scan?.words?.length ? extractKanji(scan.words.map(([w]) => w).join("")).join("") : "");
            return {
              type: "book",
              id: meta.id,
              pct: Math.round(cov.tokenPct * 10) / 10,
              seenPct: Math.round(cov.seenPct * 10) / 10,
              newWords: cov.uniqueTotal - cov.uniqueKnown,
              title: meta.title || "Untitled book",
              kanjiPct: kk ? kanjiPctFor(bookKanji, kk) : undefined,
            };
          } catch {
            return null;
          }
        })
      );
      out.push(...books.filter((b): b is RankedItem => b !== null));
    } catch {
      /* IndexedDB unavailable - the server ranking still stands */
    }

    try {
      const kw = await getKnownWords(tokens.idToken);
      const volumes = await getAllVolumes();
      for (const vol of volumes) {
        // Volumes stored before word lists were persisted, or barely read,
        // carry too weak a signal to rank.
        if (!vol.words?.length || !vol.totalTokens) continue;
        if ((vol.countedPages ?? 0) < MANGA_MIN_PAGES) continue;
        const cov = computeCoverage(vol.words, vol.totalTokens, kw);
        out.push({
          type: "manga",
          id: vol.id,
          pct: Math.round(cov.tokenPct * 10) / 10,
          seenPct: Math.round(cov.seenPct * 10) / 10,
          newWords: cov.uniqueTotal - cov.uniqueKnown,
          title: vol.title || "Untitled volume",
          kanjiPct: kk
            ? kanjiPctFor(extractKanji(vol.words.map(([w]) => w).join("")).join(""), kk)
            : undefined,
        });
      }
    } catch {
      /* no manga stored, or known-words unavailable */
    }

    return out;
  }, [tokens.idToken]);

  const load = useCallback(async () => {
    if (!tokens.idToken) return;
    setLoading(true);
    setError(null);
    try {
      // The personal catalogue has to resolve before the ranking request, not
      // beside it: the server scores every cached word list on the platform,
      // including videos other people pasted into the parser, and a video this
      // page cannot title is one it cannot show. Sending the ids we can name
      // stops the server's `limit` being spent on rows we then drop.
      const [books, personalVideos] = await Promise.all([
        // Books and manga are scored against the Japanese profile only.
        lang !== "jp" ? Promise.resolve([] as RankedItem[]) : loadLocalContent(),
        makeAuthenticatedRequest("GET", "/f-api/v1/custom-videos", tokens.idToken).catch(() => []),
      ]);
      const personal = buildPersonalCatalog(
        Array.isArray(personalVideos) ? personalVideos : []
      );
      setPersonalCatalog(personal);
      const query = `ideal=${ideal}&limit=120&min=35${lang !== "jp" ? `&lang=${lang}` : ""}`;
      let res;
      try {
        res = await makeAuthenticatedRequest(
          "POST",
          `/f-api/v1/comprehensible-content?${query}`,
          tokens.idToken,
          { ids: Array.from(new Set([...catalog.keys(), ...personal.keys()])) }
        );
      } catch (err) {
        // A flask that has not been restarted since this shipped answers 405
        // here. Fall back to the unscoped GET for that window rather than
        // showing an error page: the ranking is worse, not absent.
        if ((err as { statusCode?: number })?.statusCode !== 405) throw err;
        res = await makeAuthenticatedRequest(
          "GET",
          `/f-api/v1/comprehensible-content?${query}`,
          tokens.idToken
        );
      }
      // Graded stories carry no kanji data from the server - join the
      // generated per-story kanji map against the user's known set here.
      let kk: KnownKanji | null = null;
      try {
        if (lang === "jp") kk = await getKnownKanji(tokens.idToken);
      } catch {
        /* badges stay off */
      }
      const serverItems: RankedItem[] = (res?.items ?? []).map((it: RankedItem) =>
        it.type === "reading" && kk
          ? { ...it, kanjiPct: kanjiPctFor(READING_KANJI[it.id?.toLowerCase() ?? ""] ?? "", kk) }
          : it
      );
      setItems([...serverItems, ...books]);
      setKnownWords(res?.knownWords ?? 0);
      setDiagnostics(res?.diagnostics ?? null);
    } catch {
      // The server ranking failed, but local books can still carry the page.
      const books = lang !== "jp" ? [] : await loadLocalContent();
      if (books.length > 0) {
        setItems(books);
      } else {
        setError("Could not rank the library just now.");
      }
    } finally {
      setLoading(false);
    }
  }, [tokens.idToken, ideal, loadLocalContent, catalog, lang]);

  useEffect(() => {
    load();
  }, [load]);

  // Only rank what we can actually name - a card with no title is noise.
  // Videos need a catalogue entry; readings and books carry their own title.
  const known = (items ?? []).filter(
    (i) => i.type !== "video" || combinedCatalog.has(i.id)
  );
  // Local books arrive after the server's already-sorted list, so re-rank the
  // merged set by the same rule the server uses: distance from the personal
  // band, with overshoot penalised more than undershoot.
  const distance = (i: RankedItem) =>
    i.pct <= ideal ? ideal - i.pct : (i.pct - ideal) * 1.6;
  const ranked = [...known].sort((a, b) => distance(a) - distance(b));

  const justRight = ranked.filter((i) => i.pct >= ideal - 5 && i.pct < ideal + 4);
  const stretch = ranked.filter((i) => i.pct < ideal - 5);
  const easy = ranked.filter((i) => i.pct >= ideal + 4);



  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <header className="bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">
              Ready for you
            </h1>
            <p className="mt-0.5 text-sm text-gray-500 dark:text-[#81a1c1]">
              The {LANG_NAME[lang]} library, ranked by how much of it you understand today
            </p>
          </div>
          <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            aria-label="Refresh ranking"
            className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors disabled:cursor-not-allowed"
          >
            <ArrowPathIcon className={`w-5 h-5 ${loading ? "animate-spin" : ""}`} />
          </button>
          </div>
        </div>

        {/* Two doors into the raw library, for when ranking isn't what you want -
            kept to a slim chip row so the ranked shelves stay the hero. */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-3 flex gap-2">
          <Link
            href="/my-podcasts"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors bg-white dark:bg-[#434c5e] border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
          >
            <FolderIcon className="w-3.5 h-3.5" />
            My videos
          </Link>
          <Link
            href="/podcasts"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors bg-white dark:bg-[#434c5e] border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
          >
            <Squares2X2Icon className="w-3.5 h-3.5" />
            Browse library
          </Link>
          {lang === "jp" && <Link
            href="/subtitle-library"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors bg-white dark:bg-[#434c5e] border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
          >
            <FilmIcon className="w-3.5 h-3.5" />
            Movies at your level
          </Link>}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {loading && !items && (
          <p className="text-sm text-blue-500 dark:text-[#88c0d0]">
            Measuring the library against your vocabulary…
          </p>
        )}

        {error && (
          <p className="text-gray-500 dark:text-[#81a1c1] italic">{error}</p>
        )}

        {items && !loading && (
          <StatusPanel
            diagnostics={diagnostics}
            knownWords={knownWords}
            shown={known.length}
            lang={lang}
          />
        )}

        {/* No known words in this language: nothing can be ranked personally,
            but the library still has a difficulty order, so the page is
            never blank. */}
        {items && !loading && diagnostics?.reason === "no_known_words" && (
          <LibraryByDifficulty lang={lang} catalog={catalog} parserLang={PARSER_LANG[lang]} />
        )}

        {justRight.length > 0 && (
          <div className="mb-8 bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg px-4 py-5 sm:p-6">
            <p className="text-sm text-gray-700 dark:text-[#d8dee9]">
              You know{" "}
              <span className="font-semibold text-gray-900 dark:text-[#eceff4]">
                {knownWords.toLocaleString()} words
              </span>
              . Your comfortable band is around{" "}
              <span className="font-semibold text-gray-900 dark:text-[#eceff4]">
                {ideal}%
              </span>{" "}
              - hard enough to learn from, easy enough to enjoy.
            </p>
          </div>
        )}

        {items && (
          <>
          <Shelf
            title="Just right"
            subtitle="Hard enough to learn from, easy enough to follow"
            items={justRight}
            catalog={combinedCatalog}
            ideal={ideal}
            lang={lang}
            watched={watched}
            defaultOpen
          />
          {/* E3: the learner's own opened items sitting just under their
              target - secondary to "Just right", which stays the hero. */}
          {lang === "jp" && <AlmostReadyShelf
            ideal={ideal}
            titleFor={(type, id) => type === "video" ? combinedCatalog.get(id)?.title : undefined}
            excludeIds={new Set(justRight.map((i) => i.id))}
          />}
          <Shelf
            title="A stretch"
            subtitle={
              diagnostics?.belowFloor
                ? "The closest matches in your library - still a long way above your level"
                : "Learn a handful of words first - open one to see which"
            }
            items={stretch}
            catalog={combinedCatalog}
            ideal={ideal}
            lang={lang}
            watched={watched}
            defaultOpen={justRight.length === 0}
          />
          <Shelf
            title="Easy listening"
            subtitle="Comfortable - good for speed and confidence"
            items={easy}
            catalog={combinedCatalog}
            ideal={ideal}
            lang={lang}
            watched={watched}
            defaultOpen={false}
          />
          </>
        )}
      </main>
    </div>
  );
}
