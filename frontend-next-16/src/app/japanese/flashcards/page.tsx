"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import CloneButton from "@/components/CloneButton";
import FlashcardDeck from "@/components/flashcards/FlashcardDeck";
import DueReviewHero from "@/components/flashcards/DueReviewHero";
import HarvestPromptCard from "@/components/flashcards/HarvestPromptCard";
import AlmostReadableCard from "@/components/AlmostReadableCard";
import { useMiningSummary } from "@/components/flashcards/useMiningSummary";
import MiningDeckGrid, { MINING_DECKS_BY_LANG } from "@/components/flashcards/MiningDeckGrid";
import { useUser } from "@/lib/localUser";
import { useSrsDue, refreshSrsDue, SrsTagStat } from "@/hooks/useSrsDue";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";
import { useToast } from "@/components/ui/ToastProvider";
import { LANG_NAME, type StudyLang } from "@/lib/studyLang";
import { COURSE_CATALOG, type Series } from "@/data/courseCatalog";
import { useSeriesKnowledge } from "@/features/knowledge/useSeriesKnowledge";
import { hasKnowledge, knownFraction, tagKnowledge } from "@/features/knowledge/seriesCoverage";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";
import { invalidateGrammarStatus } from "@/features/knowledge/grammarStatus";
import { invalidateKnownKanji } from "@/features/coverage/knownKanji";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  BookOpenIcon,
  MagnifyingGlassIcon,
} from "@heroicons/react/24/solid";

/** Aggregated per-section (or per-tile) SRS stats from srs-due-cards tags. */
interface SectionStats {
  total: number;
  due: number;
  /** Never-studied cards - to learn, not review debt. */
  new: number;
  unknown: number;
  hard: number;
  medium: number;
  easy: number;
}

/** p_tag may end in "*" to match a prefix ("JLPT_*"): the
 *  grammars deck holds both languages, and each section counts its own. */
function sumTagStats(
  tags: SrsTagStat[] | undefined,
  collection: string,
  p_tag?: string,
  s_tag?: string
): SectionStats | null {
  if (!tags) return null;
  const pMatch = (t: string) => p_tag === undefined ? true : p_tag.endsWith("*") ? t.startsWith(p_tag.slice(0, -1)) : t === p_tag;
  const rows = tags.filter(
    (t) =>
      t.collection === collection &&
      pMatch(t.p_tag) &&
      (s_tag === undefined || t.s_tag === s_tag)
  );
  if (rows.length === 0) return null;
  return rows.reduce(
    (acc, r) => ({
      total: acc.total + r.total,
      due: acc.due + r.due,
      new: acc.new + (r.new ?? 0),
      unknown: acc.unknown + r.unknown,
      hard: acc.hard + r.hard,
      medium: acc.medium + r.medium,
      easy: acc.easy + r.easy,
    }),
    { total: 0, due: 0, new: 0, unknown: 0, hard: 0, medium: 0, easy: 0 }
  );
}

/** Stacked progress bar: easy/medium/hard share of a section (rest = unlearned). */
function ProgressBar({ stats }: { stats: SectionStats }) {
  if (stats.total === 0) return null;
  const pct = (n: number) => `${(n / stats.total) * 100}%`;
  return (
    <div
      className="mt-3 flex h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-[#2e3440]"
      role="img"
      aria-label={`${stats.easy} easy, ${stats.medium} medium, ${stats.hard} hard, ${stats.unknown} unlearned of ${stats.total} cards`}
    >
      <div className="bg-green-400 dark:bg-[#a3be8c]" style={{ width: pct(stats.easy) }} />
      <div className="bg-yellow-300 dark:bg-[#ebcb8b]" style={{ width: pct(stats.medium) }} />
      <div className="bg-red-400 dark:bg-[#bf616a]" style={{ width: pct(stats.hard) }} />
    </div>
  );
}

/** Collapsible section header (design-system recipe) with SRS progress. */
function SectionHeader({
  icon,
  title,
  subtitle,
  countLabel,
  stats,
  knownCaption,
  expanded,
  onToggle,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  countLabel: string;
  stats?: SectionStats | null;
  /** An uncloned deck: what the learner already knows of it ("18/400 known"). */
  knownCaption?: string | null;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      onClick={onToggle}
      className="w-full rounded-lg bg-gray-100 p-4 transition-all hover:bg-gray-200 dark:border dark:border-[#4c566a] dark:bg-[#3b4252] dark:hover:bg-[#434c5e]"
      aria-expanded={expanded}
    >
      <div className="flex w-full items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-white text-xl dark:bg-[#2e3440] dark:text-[#eceff4]">
            {icon}
          </div>
          <div className="text-left">
            <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] sm:text-xl">
              {title}
            </h2>
            <p className="text-xs text-gray-600 dark:text-[#d8dee9] sm:text-sm">
              {subtitle}
              {!stats && knownCaption && (
                <span className="text-gray-500 dark:text-[#81a1c1]"> · {knownCaption}</span>
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          {stats && stats.due > 0 && (
            <span className="inline-flex items-center rounded-md bg-yellow-50 px-2 py-0.5 text-xs font-medium text-yellow-700 dark:bg-[#ebcb8b]/30 dark:text-[#ebcb8b]">
              {stats.due} due
            </span>
          )}
          <span className="hidden text-xs font-medium text-gray-500 dark:text-[#81a1c1] sm:inline">
            {stats ? `${stats.total.toLocaleString()} ${stats.total === 1 ? "card" : "cards"}` : countLabel}
          </span>
          <ChevronDownIcon
            className={`h-5 w-5 transform text-gray-500 transition-transform dark:text-[#81a1c1] ${
              expanded ? "rotate-180" : ""
            }`}
          />
        </div>
      </div>
      {stats && <ProgressBar stats={stats} />}
    </button>
  );
}

// Bump when prod/backend/express/kanji/*.json gains entries, so accounts that
// cloned earlier top up once (POST /f-api/v1/kanji-deck-sync).
const KANJI_DECK_VERSION = "2";

// The Japanese word decks with a "k/n known" caption before they are cloned.
const VERB_SERIES = COURSE_CATALOG.filter((s) => s.id === "essential-verbs");
const NO_SERIES: Series[] = [];

export default function Home() {
  const { user } = useUser();
  const userId = user?.sub || "";
  const [tokens, setTokens] = useState({ idToken: "", accessToken: "" });
  const [isCloning, setIsCloning] = useState(false);
  const [isCloneSectionExpanded, setIsCloneSectionExpanded] = useState(false);

  // Collapsible deck sections - everything starts collapsed (mobile-first)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const toggle = (key: string) => setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));

  const selectedLanguage: StudyLang = 'ja';
  const [, setOpenStories] = useState(false);

  // Deep links from the grammar quizzes: &open=grammar expands the grammar
  // decks. The first-visit auto-clone adds the Japanese starter decks.
  const autoCloneAllowed = useRef(true);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const grammarKey = "grammar";
    if (q.get("open") === "grammar") setExpanded((prev) => ({ ...prev, [grammarKey]: true }));
  }, []);

  const { showToast } = useToast();
  const { data: srsDue } = useSrsDue();
  const tags = srsDue?.tags;

  // One request per language for all mining tiles: counts, due, thumbnails,
  // recent words - replaces the previous count-fetch-per-tile pattern.
  const jaMining = useMiningSummary("jp", selectedLanguage === "ja" && Boolean(tokens.idToken));

  // What the learner already knows of a Japanese deck they have not cloned.
  const seriesKnowledge = useSeriesKnowledge(selectedLanguage === "ja" ? VERB_SERIES : NO_SERIES);
  const deckKnownCaption = (pTag: string): string | null => {
    const series = VERB_SERIES[0];
    const k = series ? tagKnowledge(series, seriesKnowledge?.[series.id] ?? null, pTag) : null;
    return hasKnowledge(k) ? knownFraction(k) : null;
  };

  // Dark mode is controlled globally via Sidebar and localStorage. Avoid page-level toggles here to prevent conflicts.

  useEffect(() => {
    if (userId) {
      getTokens(setTokens);
    }
  }, [userId]);

  // Stable clone-all handler.
  // Resolves to `true` only when every clone operation succeeded, so callers
  // (e.g. the first-visit auto-clone) can avoid persisting success for a clone
  // that actually failed or timed out.
  const handleCloneAll = useCallback(async (): Promise<boolean> => {
    setIsCloning(true);

    // Ensure we have a valid token
    if (!tokens.idToken) {
      setIsCloning(false);
      throw new Error("No valid token available for cloning operations.");
    }

    const cloneOperations: Promise<unknown>[] = [];

    // --- Kanji cloning with parts ---
    const kanjiLevels = ["JLPT_N5", "JLPT_N4", "JLPT_N3"] as const;
    const kanjiPartsMapping: Record<string, string[]> = {
      JLPT_N3: ["part_1", "part_2", "part_3", "part_4", "part_5", "part_6"],
      JLPT_N4: ["part_1", "part_2", "part_3"],
      JLPT_N5: ["part_1"],
    };

    kanjiLevels.forEach((level) => {
      if (kanjiPartsMapping[level]?.length > 0) {
        kanjiPartsMapping[level].forEach((part) => {
          const url = `/f-api/v1/clone-static-collection-kanji`;
          const data = { userId, collection: "kanji", p_tag: level, s_tag: part };
          cloneOperations.push(
            makeAuthenticatedRequest("POST", url, tokens.idToken, data)
          );
        });
      } else {
        const url = `/f-api/v1/clone-static-collection-kanji`;
        const data = { userId, collection: "kanji", p_tag: level };
        cloneOperations.push(
          makeAuthenticatedRequest("POST", url, tokens.idToken, data)
        );
      }
    });

    // --- Vocabulary cloning (words) ---
    ["essential_600_verbs", "suru_essential_600_verbs"].forEach((level) => {
      const url = `/f-api/v1/clone-static-collection-words`;
      const data = { userId, collection: "words", p_tag: level };
      cloneOperations.push(
        makeAuthenticatedRequest("POST", url, tokens.idToken, data)
      );
    });

    // --- Grammar cloning ---
    ["JLPT_N5", "JLPT_N4", "JLPT_N3", "JLPT_N2", "JLPT_N1"].forEach((level) => {
      const url = `/f-api/v1/clone-static-collection-grammars`;
      const data = { userId, collection: "grammars", p_tag: level };
      cloneOperations.push(
        makeAuthenticatedRequest("POST", url, tokens.idToken, data)
      );
    });

    try {
      // Add a timeout wrapper for all operations (2 minutes total).
      // Use allSettled so a single failed clone doesn't short-circuit the rest,
      // and so we can report partial failures accurately.
      const clonePromise = Promise.allSettled(cloneOperations);
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Cloning timeout')), 120000)
      );

      const results = await Promise.race([clonePromise, timeoutPromise]);
      const failures = results.filter((r) => r.status === "rejected");
      if (failures.length < results.length) {
        // New cards in the words, kanji and grammar decks: every knowledge cache re-reads.
        notifyWordStatusWritten();
        invalidateKnownKanji();
        invalidateGrammarStatus();
      }

      if (failures.length > 0) {
        console.error(`${failures.length} clone operation(s) failed:`, failures);
        showToast({
          type: 'error',
          message: 'Cloning Failed',
          description: 'Some collections could not be cloned. Please try again.',
          duration: 10000,
        });
        return false;
      }

      showToast({
        type: 'success',
        message: 'Flashcards Ready!',
        description: 'All collections have been cloned successfully.',
        duration: 7000,
      });
      // The due counts are cached for minutes - without this the new decks
      // showed no counts, no review hero and no "Learn new" until a reload.
      refreshSrsDue();
      return true;
    } catch (error) {
      console.error("Clone operation error:", error);

      // Check if it's a timeout error
      if (error instanceof Error && error.message === 'Cloning timeout') {
        showToast({
          type: 'info',
          message: 'Cloning in Progress',
          description: 'This is taking longer than expected. Your flashcards will be ready shortly.',
          duration: 10000,
        });
      } else {
        showToast({
          type: 'error',
          message: 'Cloning Failed',
          description: 'Some collections could not be cloned. Please try again.',
          duration: 10000,
        });
      }
      return false;
    } finally {
      setIsCloning(false);
    }
  }, [tokens.idToken, userId, showToast]);

  // AUTOMATIC CLONING ON FIRST VISIT
  useEffect(() => {
    if (!userId || !tokens.idToken || !autoCloneAllowed.current) return;
    if (document.cookie.indexOf("collectionsCloned=true") === -1) {
      handleCloneAll()
        .then((succeeded) => {
          // Only persist the "already cloned" flag when every collection cloned
          // successfully. Otherwise a failed/timed-out first visit would set the
          // cookie and permanently skip auto-clone, leaving the user with empty
          // flashcards.
          if (!succeeded) return;
          const date = new Date();
          date.setTime(date.getTime() + 10 * 365 * 24 * 60 * 60 * 1000);
          const expires = "expires=" + date.toUTCString();
          document.cookie = "collectionsCloned=true; " + expires + "; path=/";
        })
        .catch((error) => {
          console.error("Error cloning collections on first visit:", error);
        });
    }
  }, [userId, tokens.idToken, handleCloneAll]);

  // The kanji decks grew from 334 entries to all 672 N5-N3 kanji (the full
  // curriculum). Accounts that cloned earlier own only the old rows: top up
  // the parts they own, once per account per deck version.
  useEffect(() => {
    if (!userId || !tokens.idToken) return;
    if (document.cookie.indexOf("collectionsCloned=true") === -1) return; // first visit clones the full decks
    const key = `hanabira.flashcards.kanjiDecks:${userId}`;
    try {
      if (localStorage.getItem(key) === KANJI_DECK_VERSION) return;
    } catch {
      return;
    }
    makeAuthenticatedRequest("POST", "/f-api/v1/kanji-deck-sync", tokens.idToken)
      .then((res: { added?: number } | null) => {
        try {
          localStorage.setItem(key, KANJI_DECK_VERSION);
        } catch {
          /* retried next visit - the sync is idempotent */
        }
        if ((res?.added ?? 0) > 0) {
          refreshSrsDue();
          invalidateKnownKanji();
          notifyWordStatusWritten();
        }
      })
      .catch(() => {
        /* f-api or e-api down: try again next visit */
      });
  }, [userId, tokens.idToken]);



  // WITH SPINNER
  if (isCloning) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-500 bg-opacity-75 backdrop-blur-sm dark:bg-black dark:bg-opacity-80">
        <div className="max-w-md rounded-lg border border-gray-200 bg-white p-8 text-center shadow-2xl dark:border-[#4c566a] dark:bg-[#3b4252]">
          <div className="mb-4 flex justify-center">
            <svg
              className="h-12 w-12 animate-spin text-indigo-600 dark:text-[#88c0d0]"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
              />
            </svg>
          </div>
          <h3 className="mb-2 text-lg font-medium text-gray-900 dark:text-[#eceff4]">
            Setting Up Your Flashcards
          </h3>
          <p className="mb-1 text-gray-600 dark:text-[#d8dee9]">
            Cloning all flashcard collections to your decks...
          </p>
          <p className="mb-3 text-sm text-gray-500 dark:text-[#81a1c1]">
            This usually takes about 1 minute.
          </p>
          <div className="rounded-md bg-blue-50 p-3 dark:bg-[#5e81ac]/30">
            <p className="text-xs text-gray-700 dark:text-[#d8dee9]">
              💡 Your flashcards are being prepared in the background.
              If this takes longer than expected, you can refresh the page later -
              your cards will be ready!
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      {/* Header Section */}
      <div className="sticky top-[var(--mobile-topbar-height,5rem)] z-10 bg-white shadow-sm dark:bg-[#3b4252] dark:shadow-lg lg:top-0">
        <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-xl font-bold text-gray-900 dark:text-[#eceff4] sm:text-2xl">
                <span className="hidden sm:inline">{LANG_NAME[selectedLanguage]} </span>Flashcards
              </h1>
              <p className="mt-1 hidden text-sm text-gray-600 dark:text-[#d8dee9] sm:block">
                Master {LANG_NAME[selectedLanguage]} with spaced repetition
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
        {/* JAPANESE CONTENT */}
        {selectedLanguage === 'ja' && (
          <>
        {/* Due cards + streak + forecast + relief valves, one hero. Mounted
            from the first paint (it shows its skeleton, then this account's
            stored counts) - waiting for the page's token made it pop in and
            push everything below it down. */}
        <DueReviewHero userId={userId} idToken={tokens.idToken} onSessionClosed={jaMining.refresh} />

        {/* Featured: Sentence Mining Section */}
        <section className="rounded-lg border border-gray-200 bg-white shadow dark:border-[#4c566a] dark:bg-[#3b4252] dark:shadow-lg">
          <div className="border-b border-gray-200 px-4 py-5 dark:border-[#4c566a] sm:px-6">
            <h2 className="flex items-center text-lg font-medium text-gray-900 dark:text-[#eceff4]">
              <MagnifyingGlassIcon className="mr-2 h-5 w-5 text-indigo-600 dark:text-[#88c0d0]" />
              My Sentence Mining
              <span className="ml-2 inline-flex items-center rounded-md bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-[#5e81ac]/30 dark:text-[#88c0d0]">
                Featured
              </span>
            </h2>
            <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">
              Your most valuable cards - created from real Japanese content you&apos;ve encountered
            </p>
          </div>

          <MiningDeckGrid
            decks={MINING_DECKS_BY_LANG.jp}
            lang="jp"
            summary={jaMining}
            userId={userId}
            describe={(key, source) =>
              key === "subtitles"
                ? "Words from shows you checked"
                : `Sentences you mined ${key === "manga" ? "in the Manga reader" : `on ${source.label}`}`
            }
          />
        </section>

        {/* Suggestions sit below the decks: each appears only once its own
            fetch lands, and above the decks every arrival pushed them down.
            Side by side on desktop rather than stacked; one alone takes the
            full row, and with neither the wrapper is empty and hidden. */}
        <div className="grid grid-cols-1 gap-4 empty:hidden md:grid-cols-2 md:[&>*:only-child]:col-span-2">
          {/* Familiar-word harvesting: high-exposure words with no card yet (P3.4) */}
          {tokens.idToken && <HarvestPromptCard userId={userId} />}

          {/* Almost readable: every kanji already known - cheapest new words (§3a) */}
          {tokens.idToken && <AlmostReadableCard variant="hub" userId={userId} />}
        </div>

        {/* Grammar JLPT Section - Collapsible */}
        <section>
          <SectionHeader
            icon={<BookOpenIcon className="h-5 w-5 text-purple-600 dark:text-[#b48ead]" />}
            title="Grammar Patterns"
            subtitle="Essential grammar structures by JLPT level"
            countLabel="5 levels"
            stats={sumTagStats(tags, "grammars", "JLPT_*")}
            expanded={Boolean(expanded.grammar)}
            onToggle={() => toggle('grammar')}
          />
          {expanded.grammar && (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
              {["JLPT_N5", "JLPT_N4", "JLPT_N3", "JLPT_N2", "JLPT_N1"].map((level) => {
                const levelStats = sumTagStats(tags, "grammars", level);
                const pretty = level.replace('_', ' ');
                return (
                  <FlashcardDeck
                    key={level}
                    deckType="grammar"
                    userId={userId}
                    collectionName="grammars"
                    p_tag={level}
                    s_tag="all"
                    tileTitle={pretty}
                    tileSubtitle={levelStats ? `${levelStats.total} ${levelStats.total === 1 ? "pattern" : "patterns"}` : ""}
                    cardCount={levelStats?.total}

                    dueCount={levelStats?.due}
                    newCount={levelStats?.new}
                    watermark="文"
                    modalTitle={`Grammar · ${pretty}`}
                  />
                );
              })}
            </div>
          )}
        </section>

        {/* Kanji JLPT sections - Collapsible, beginner levels first */}
        {(
          [
            { key: 'kanjiN5', level: 'JLPT_N5', subtitle: 'Beginner kanji with mnemonics', parts: ["part_1"] },
            { key: 'kanjiN4', level: 'JLPT_N4', subtitle: 'Elementary kanji with mnemonics', parts: ["part_1", "part_2", "part_3"] },
            { key: 'kanjiN3', level: 'JLPT_N3', subtitle: 'Intermediate kanji with mnemonics', parts: ["part_1", "part_2", "part_3", "part_4", "part_5", "part_6"] },
          ] as const
        ).map(({ key, level, subtitle, parts }) => {
          const pretty = level.replace('_', ' ');
          return (
            <section key={key}>
              <SectionHeader
                icon={<span className="font-jp">漢</span>}
                title={`Kanji ${pretty}`}
                subtitle={subtitle}
                countLabel={`${parts.length} part${parts.length > 1 ? 's' : ''}`}
                stats={sumTagStats(tags, "kanji", level)}
                expanded={Boolean(expanded[key])}
                onToggle={() => toggle(key)}
              />
              {expanded[key] && (
                <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
                  {parts.map((part, i) => {
                    const partStats = sumTagStats(tags, "kanji", level, part);
                    return (
                      <FlashcardDeck
                        key={part}
                        deckType="kanji"
                        userId={userId}
                        collectionName="kanji"
                        p_tag={level}
                        s_tag={part}
                        tileTitle={parts.length > 1 ? `Part ${i + 1} of ${parts.length}` : pretty}
                        tileSubtitle={partStats ? `${partStats.total} kanji` : ""}
                        cardCount={partStats?.total}

                        dueCount={partStats?.due}
                        newCount={partStats?.new}
                        watermark="漢"
                        modalTitle={`Kanji ${pretty}${parts.length > 1 ? ` · Part ${i + 1}` : ""}`}
                      />
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}

        {/* Essential Verbs sections - Collapsible */}
        {(
          [
            { key: 'verbs', p_tag: 'essential_600_verbs', title: 'Essential Verbs', subtitle: '600 must-know Japanese verbs', icon: '動', parts: ["verbs-1", "verbs-2", "verbs-3", "verbs-4", "verbs-5", "verbs-6", "verbs-7", "verbs-8"] },
            { key: 'suruVerbs', p_tag: 'suru_essential_600_verbs', title: 'Suru Verbs', subtitle: 'Compound verbs with する', icon: 'する', parts: ["verbs-1", "verbs-2", "verbs-3", "verbs-4", "verbs-5", "verbs-6"] },
          ] as const
        ).map(({ key, p_tag, title, subtitle, icon, parts }) => (
          <section key={key}>
            <SectionHeader
              icon={<span className="font-jp text-base">{icon}</span>}
              title={title}
              subtitle={subtitle}
              countLabel={`${parts.length} parts`}
              stats={sumTagStats(tags, "words", p_tag)}
              knownCaption={deckKnownCaption(p_tag)}
              expanded={Boolean(expanded[key])}
              onToggle={() => toggle(key)}
            />
            {expanded[key] && (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
                {parts.map((part, i) => {
                  const partStats = sumTagStats(tags, "words", p_tag, part);
                  return (
                    <FlashcardDeck
                      key={part}
                      deckType="vocab"
                      userId={userId}
                      collectionName="words"
                      p_tag={p_tag}
                      s_tag={part}
                      tileTitle={`Part ${i + 1} of ${parts.length}`}
                      tileSubtitle={partStats ? `${partStats.total} verbs` : ""}
                      cardCount={partStats?.total}

                      dueCount={partStats?.due}
                      newCount={partStats?.new}
                      watermark={key === 'suruVerbs' ? 'す' : '動'}
                      modalTitle={`${title} · Part ${i + 1}`}
                    />
                  );
                })}
              </div>
            )}
          </section>
        ))}

        {/* Clone Collections Section - Hidden by default */}
        <section className="border-t border-gray-200 pt-8 dark:border-[#4c566a]">
          <button
            onClick={() => setIsCloneSectionExpanded(!isCloneSectionExpanded)}
            className="mb-4 flex items-center gap-2 text-gray-600 transition-colors hover:text-gray-900 dark:text-[#81a1c1] dark:hover:text-[#88c0d0]"
          >
            {isCloneSectionExpanded ? (
              <ChevronUpIcon className="h-5 w-5" />
            ) : (
              <ChevronDownIcon className="h-5 w-5" />
            )}
            <span className="text-sm font-medium">Advanced: Manage Collections</span>
          </button>

          {isCloneSectionExpanded && (
            <div className="space-y-6 rounded-lg border border-gray-200 bg-white p-6 shadow dark:border-[#4c566a] dark:bg-[#3b4252]">
              <div>
                <h2 className="mb-2 text-lg font-medium text-gray-900 dark:text-[#eceff4]">
                  Clone JLPT Collections
                </h2>
                <p className="mb-4 text-sm text-gray-600 dark:text-[#d8dee9]">
                  Cloning assigns knowledge tracking tags for each item in your curriculum.
                </p>
              </div>

              {/* Clone All Button */}
              <div>
                <h3 className="mb-3 text-base font-semibold text-gray-900 dark:text-[#eceff4]">
                  Clone Everything
                </h3>
                <button
                  onClick={handleCloneAll}
                  disabled={isCloning}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-6 py-3 font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#5e81ac] dark:hover:bg-[#81a1c1]"
                >
                  <span>📚</span>
                  Clone All Collections
                </button>
              </div>

              {/* Individual Clone Sections */}
              <div className="space-y-4">
                <div>
                  <h4 className="mb-2 text-sm font-medium text-gray-700 dark:text-[#d8dee9]">Clone Kanji</h4>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
                    {["JLPT_N5", "JLPT_N4", "JLPT_N3", "JLPT_N2", "JLPT_N1"].map(
                      (level) => (
                        <CloneButton
                          key={level}
                          collection="kanji"
                          level={level}
                          userId={userId}
                          onDone={refreshSrsDue}
                        />
                      )
                    )}
                  </div>
                </div>

                <div>
                  <h4 className="mb-2 text-sm font-medium text-gray-700 dark:text-[#d8dee9]">Clone Vocabulary</h4>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {["essential_600_verbs", "suru_essential_600_verbs"].map((level) => (
                      <CloneButton
                        key={level}
                        collection="words"
                        level={level}
                        userId={userId}
                        onDone={refreshSrsDue}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <h4 className="mb-2 text-sm font-medium text-gray-700 dark:text-[#d8dee9]">Clone Grammar</h4>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
                    {["JLPT_N5", "JLPT_N4", "JLPT_N3", "JLPT_N2", "JLPT_N1"].map(
                      (level) => (
                        <CloneButton
                          key={level}
                          collection="grammars"
                          level={level}
                          userId={userId}
                          onDone={refreshSrsDue}
                        />
                      )
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
          </>
        )}

        

        
      </div>
    </div>
  );
}
