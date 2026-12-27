"use client";

import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";
import FlashcardDeck from "./FlashcardDeck";
import {
  getMiningSource,
  miningSourceKey,
  MiningSource,
  TEXT_PARSER_S_TAGS,
} from "./miningSources";
import {
  EMPTY_MINING_SUMMARY,
  MiningDeckSummary,
  MiningSummaryState,
  mergeMiningSummaries,
} from "./useMiningSummary";

export type MiningLang = "jp";

export interface MiningDeckSpec {
  /** MINING_SOURCES key (label, icon, empty-state link). */
  key: string;
  /** One s_tag, or a comma-joined list for a merged deck (Text Parser). */
  sTag: string;
  lang?: MiningLang;
}

/** Japanese mining decks, in default (pre-count) order. */
const JA_MINING_DECKS: MiningDeckSpec[] = [
  { key: "youtube", sTag: "youtube", lang: "jp" },
  { key: "netflix", sTag: "netflix", lang: "jp" },
  { key: "disney", sTag: "disney", lang: "jp" },
  { key: "manga", sTag: "manga", lang: "jp" },
  { key: "text-parser", sTag: TEXT_PARSER_S_TAGS.join(",") },
  // Words added from /season-check.
  { key: "subtitles", sTag: "subtitles", lang: "jp" },
];

/** Each language's listed mining decks (the flashcards page and the Anki export list). */
export const MINING_DECKS_BY_LANG: Record<MiningLang, MiningDeckSpec[]> = {
  jp: JA_MINING_DECKS,
};

/** Deck summary for one mining tile (merged decks sum their buckets). */
export function deckSummary(
  decks: Record<string, MiningDeckSummary> | null,
  sTag: string
): MiningDeckSummary | null {
  if (!decks) return null;
  if (sTag.includes(",")) return mergeMiningSummaries(decks, sTag.split(","));
  return decks[sTag] ?? EMPTY_MINING_SUMMARY;
}

/**
 * The decks to show: the language's listed decks, plus a deck for every
 * other s_tag the summary reports cards for - words saved from the guided
 * lessons, readers, news, Interview Dojo or a game land in their own s_tag,
 * and a fixed list left those cards with no deck (reviewable only through
 * the due queue). Listed decks that are empty stay as "start here" tiles;
 * unlisted ones appear once they have cards. Most-mined first.
 */
export function orderMiningDecks(
  listed: MiningDeckSpec[],
  decks: Record<string, MiningDeckSummary> | null,
  lang: MiningLang
): MiningDeckSpec[] {
  if (!decks) return listed;
  const covered = new Set(listed.flatMap((d) => d.sTag.split(",")));
  const extra = Object.entries(decks)
    .filter(([tag, d]) => tag && !covered.has(tag) && d.total > 0)
    .map(([tag]) => ({ key: miningSourceKey(tag, lang), sTag: tag, lang }));
  const total = (d: MiningDeckSpec) => deckSummary(decks, d.sTag)?.total ?? 0;
  return [...listed, ...extra].sort((a, b) => total(b) - total(a));
}

/** Quiet stand-in for a tile while a first-ever summary loads: same box,
 *  not clickable (an empty deck must not open an empty session). */
function MiningTilePlaceholder() {
  return (
    <div
      className="flex h-full min-h-[15.5rem] w-full flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg dark:border-[#4c566a] dark:bg-[#3b4252]"
      aria-hidden
    >
      <div className="h-24 w-full bg-gray-100 dark:bg-[#2e3440] sm:h-28" />
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="h-4 w-1/3 rounded bg-gray-100 dark:bg-[#434c5e]" />
        <div className="h-3 w-1/4 rounded bg-gray-100 dark:bg-[#434c5e]" />
        <div className="mt-auto h-3 w-1/5 rounded bg-gray-100 dark:bg-[#434c5e]" />
      </div>
    </div>
  );
}

interface MiningDeckGridProps {
  /** The language's listed decks, in default order. */
  decks: MiningDeckSpec[];
  lang: MiningLang;
  summary: MiningSummaryState;
  userId: string;
  /** Tile description; sources with their own description use that. */
  describe: (key: string, source: MiningSource) => string;
  /** Open this s_tag's deck once (a deep link from a reader). */
  openRequestedSTag?: string;
  onOpenHandled?: () => void;
}

/** One language's sentence-mining tiles: counts, order and extra decks from one summary. */
export default function MiningDeckGrid({
  decks,
  lang,
  summary,
  userId,
  describe,
  openRequestedSTag,
  onOpenHandled,
}: MiningDeckGridProps) {
  const grid = "grid grid-cols-1 gap-4 px-4 py-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-3";

  if (!summary.decks && !summary.failed) {
    return (
      <div className={grid} aria-busy="true">
        {decks.map((d) => (
          <MiningTilePlaceholder key={d.key} />
        ))}
      </div>
    );
  }

  return (
    <div className={grid}>
      {orderMiningDecks(decks, summary.decks, lang).map(({ key, sTag, lang: deckLang }) => {
        const source = getMiningSource(key);
        return (
          <FlashcardDeck
            key={`${key}|${sTag}`}
            openRequested={openRequestedSTag === sTag}
            onOpenHandled={onOpenHandled}
            deckType="mining"
            userId={userId}
            collectionName="vocabulary"
            p_tag="sentence_mining"
            s_tag={sTag}
            lang={deckLang}
            exportLang={lang}
            tileTitle={source.label}
            iconNode={source.iconNode}
            source={source}
            summary={deckSummary(summary.decks, sTag)}
            description={source.description ?? describe(key, source)}
            // The tile's due/new counts come from this summary - refetch it
            // when a session rated cards, or the tile keeps its old "N due".
            // Ratings also move the words' knowledge tiers, so the dots and
            // captions elsewhere refetch too.
            onSessionClosed={() => {
              summary.refresh();
              notifyWordStatusWritten();
            }}
          />
        );
      })}
    </div>
  );
}
