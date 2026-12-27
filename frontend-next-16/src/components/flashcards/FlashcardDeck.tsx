"use client";

import { FC, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircleIcon, PlusIcon } from "@heroicons/react/24/outline";
import ClosedFlashcard from "@/components/ClosedFlashcard";
import FlashcardReviewModal from "./FlashcardReviewModal";
import { useReviewSession, type DeckSource, type QueueDeck } from "./useReviewSession";
import { DeckDescriptor } from "./types";
import { htmlLang, parseStudyLang } from "@/lib/studyLang";
import { MiningSource } from "./miningSources";
import { MiningDeckSummary } from "./useMiningSummary";
import { refreshSrsDue } from "@/hooks/useSrsDue";
import AnkiExportButton from "./AnkiExportButton";
import type { AnkiExportSpec } from "./ankiExport";

interface FlashcardDeckProps extends DeckDescriptor {
  /** Tile title override (defaults to p_tag). */
  tileTitle?: string;
  tileSubtitle?: string;
  description?: string;
  iconNode?: React.ReactNode;
  /** Per-deck due count (from srs-due-cards tags stats). */
  dueCount?: number;
  /** Per-deck never-studied count (from srs-due-cards tags stats). */
  newCount?: number;
  /** Mining decks: one-shot summary from useMiningSummary (null = loading). */
  summary?: MiningDeckSummary | null;
  /** Static decks: big glyph watermark on the tile. */
  watermark?: string;
  /** Mining decks: backdrop tint + empty-state deep link. */
  source?: MiningSource;
  /** Humanized modal title (defaults to the tile title). */
  modalTitle?: string;
  /** A reader can request this deck once, after sign-in resolves. */
  openRequested?: boolean;
  onOpenHandled?: () => void;
  /** Called when the modal closes after the session rated at least one card. */
  onSessionClosed?: () => void;
  /** Static decks: the user's card count - the tile offers Anki export when > 0. */
  cardCount?: number;
  /** Mined decks: the export's language when `lang` is unset (the merged Japanese Text Parser deck). */
  exportLang?: "jp";
}

const DEFAULT_DESCRIPTIONS: Record<DeckDescriptor["deckType"], string> = {
  kanji: "Kanji with readings and example words.",
  vocab: "Essential Japanese vocabulary.",
  grammar: "Essential grammar patterns with examples.",
  mining: "Flashcards from sentences you mined.",
};

/** Dashed empty-state tile deep-linking to the tool that feeds the deck. */
function EmptyDeckTile({ source, title }: { source: MiningSource; title: string }) {
  return (
    <Link
      href={source.emptyHref}
      className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 p-5 text-center transition-colors hover:border-blue-400 hover:bg-blue-50 dark:border-[#4c566a] dark:hover:border-[#5e81ac] dark:hover:bg-[#3b4252]"
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 text-gray-400 dark:bg-[#2e3440] dark:text-[#81a1c1]">
        {source.iconNode}
      </span>
      <span className="text-sm font-medium text-gray-700 dark:text-[#d8dee9]">{title}</span>
      <span className="inline-flex items-center gap-1 text-xs text-gray-600 dark:text-[#88c0d0]">
        <PlusIcon className="h-3.5 w-3.5" aria-hidden="true" />
        {source.emptyCta}
      </span>
    </Link>
  );
}

/** Mongo collection -> srs-review-queue deck name. */
const QUEUE_DECK: Record<string, QueueDeck> = {
  kanji: "kanji",
  words: "words",
  grammars: "grammars",
  vocabulary: "mining",
};

/** A tile's session came back empty: nothing due, nothing new. */
function CaughtUp({ title, onPractice }: { title: string; onPractice: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <CheckCircleIcon className="mb-3 h-10 w-10 text-green-600 dark:text-[#a3be8c]" aria-hidden="true" />
      <h3 className="mb-1 text-base font-semibold text-gray-900 dark:text-[#eceff4]">All caught up</h3>
      <p className="mb-5 max-w-xs text-sm text-gray-500 dark:text-[#81a1c1]">
        Nothing in {title} is due right now. Cards come back here when their review is due.
      </p>
      <button
        type="button"
        onClick={onPractice}
        className="inline-flex items-center rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 dark:border-[#4c566a] dark:bg-[#434c5e] dark:text-[#eceff4] dark:hover:bg-[#4c566a] dark:focus:ring-[#88c0d0]"
      >
        Practice anyway
      </button>
      <p className="mt-2 text-xs text-gray-400 dark:text-[#81a1c1]">Practice doesn&apos;t change your review schedule.</p>
    </div>
  );
}

/**
 * One flashcard deck: closed tile → opens the unified review modal.
 * Mining decks get their count/thumbnails/recent words from the page's
 * single mining-deck-summary fetch; empty mining decks render as a dashed
 * deep link to the tool that fills them instead of an inert tile.
 */
const FlashcardDeck: FC<FlashcardDeckProps> = (props) => {
  const {
    deckType,
    userId,
    collectionName,
    p_tag,
    s_tag,
    lang,
    tileTitle,
    tileSubtitle,
    description,
    iconNode,
    dueCount,
    newCount,
    summary,
    watermark,
    source,
    modalTitle,
  } = props;
  const [isOpen, setIsOpen] = useState(false);
  useEffect(() => {
    if (!props.openRequested || !userId) return;
    setIsOpen(true);
    props.onOpenHandled?.();
  }, [props.openRequested, props.onOpenHandled, userId]);

  // Study serves what the tile's badge counts: this tile's due cards, most
  // overdue first, then a capped batch of new ones - the review queue scoped
  // to the tile. Practice (opt-in, once caught up) runs the whole deck and
  // saves no ratings.
  const [practice, setPractice] = useState(false);
  const deck: DeckDescriptor = { deckType, userId, collectionName, p_tag, s_tag, lang };
  const queueDeck = QUEUE_DECK[collectionName];
  const sessionSource: DeckSource =
    practice || !queueDeck
      ? { kind: "deck", deck, practice: Boolean(queueDeck) }
      : {
          kind: "queue",
          userId,
          limit: 50,
          scope: { deck: queueDeck, p_tag, s_tag, deckLang: queueDeck === "mining" ? lang : undefined },
        };
  const session = useReviewSession(sessionSource, isOpen);

  const isMining = deckType === "mining";
  const cardCount = isMining ? summary?.total ?? null : null;
  const title = tileTitle ?? p_tag;

  // Mining deck with zero cards → dashed CTA to the feeding tool.
  if (!isOpen && isMining && source && summary && summary.total === 0) {
    return <EmptyDeckTile source={source} title={title} />;
  }

  const openModal = () => {
    setIsOpen(true);
  };

  // Ratings moved due counts server-side. A finished session already
  // refreshed the shared due counts (useReviewSession); one closed midway
  // did not, so the tiles' "N due" would stay stale until a reload.
  const closeModal = () => {
    setIsOpen(false);
    setPractice(false);
    const { easy, medium, hard } = session.summary.rated;
    if (practice || easy + medium + hard === 0) return;
    if (!session.sessionDone) refreshSrsDue();
    props.onSessionClosed?.();
  };

  // Anki export of this tile's own cards (mined: by source + language;
  // static: the level/part), offered once the deck holds cards.
  const exportCount = isMining ? summary?.total ?? 0 : props.cardCount ?? 0;
  const miningLang = (lang ?? props.exportLang) as AnkiExportSpec["lang"];
  const ankiSpec: AnkiExportSpec | null =
    !userId || exportCount === 0 || (isMining && !miningLang)
      ? null
      : isMining
        ? { collection: "vocabulary", lang: miningLang, s_tag, deck: modalTitle ?? title }
        : {
            collection: collectionName as AnkiExportSpec["collection"],
            p_tag,
            s_tag,
            deck: modalTitle ?? title,
          };

  const countLabel =
    cardCount !== null ? `${cardCount} card${cardCount !== 1 ? "s" : ""}` : undefined;

  return (
    <>
      <ClosedFlashcard
        p_tag={title}
        s_tag={tileSubtitle ?? countLabel ?? ""}
        description={description ?? DEFAULT_DESCRIPTIONS[deckType]}
        openModal={openModal}
        iconNode={iconNode}
        dueCount={isMining ? summary?.due : dueCount}
        newCount={isMining ? summary?.new : newCount}
        thumbs={isMining ? summary?.thumbs : undefined}
        recentWords={isMining ? summary?.recentWords : undefined}
        wordsLang={htmlLang(parseStudyLang(lang) ?? "ja")}
        watermark={watermark}
        mediaHeader={isMining}
        fallbackTint={source?.fallbackTint}
        accessory={ankiSpec ? <AnkiExportButton spec={ankiSpec} /> : undefined}
      />
      <FlashcardReviewModal
        isOpen={isOpen}
        onClose={closeModal}
        session={session}
        title={practice ? `${modalTitle ?? title} · Practice` : modalTitle ?? title}
        emptyState={
          !practice && queueDeck ? (
            <CaughtUp title={title} onPractice={() => setPractice(true)} />
          ) : isMining ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gray-100 text-gray-400 dark:bg-[#434c5e] dark:text-[#81a1c1]">
                {iconNode ?? <span className="text-2xl">📖</span>}
              </div>
              <h3 className="mb-1 text-base font-semibold text-gray-900 dark:text-[#eceff4]">
                No {title} flashcards yet
              </h3>
              <p className="max-w-xs text-sm text-gray-500 dark:text-[#81a1c1]">
                Mine sentences from {title} to build your personal deck - click any word
                while watching or reading to save it here.
              </p>
            </div>
          ) : undefined
        }
      />
    </>
  );
};

export default FlashcardDeck;
