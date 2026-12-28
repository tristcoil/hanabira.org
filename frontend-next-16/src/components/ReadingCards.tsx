"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { useUser } from "@/lib/localUser";
import { BookOpenIcon, ClockIcon, AcademicCapIcon, MagnifyingGlassIcon, TagIcon, SparklesIcon } from "@heroicons/react/24/outline";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { getStoryImage } from "@/utils/readingStoryImages";
import { jlptBadgeSolidClass, jlptLevelLabel } from "@/utils/jlptLevelStyles";
import { useReadingProgress } from "@/hooks/useReadingProgress";
import { READING_KANJI } from "@/data/readingKanji";
import { useKnownKanji, type KnownKanji } from "@/features/coverage/useKnownKanji";
import { fetchTokensCached, makeAuthenticatedRequest, pickBestToken } from "@/utils/api";
import { subscribeKnowledgeChanged } from "@/features/familiarity/statusWrites";
import { tokenSubject } from "@/features/today/tokenSubject";

/** A graded story's personal fit, from the server's library ranking. */
export interface StoryFit {
  /** Token-weighted percent of the story's words the learner knows. */
  pct: number;
  /** Distinct words in the story the learner does not know yet. */
  newWords: number;
  /** Position in the server's ranking: 0 = closest to the learner's ideal. */
  rank: number;
}

/** comprehensible-content?kinds=reading items -> fit by story key. The server
 *  returns them sorted by distance to the learner's ideal band. */
export function parseStoryFit(res: unknown): Record<string, StoryFit> {
  const items = (res as { items?: unknown })?.items;
  const out: Record<string, StoryFit> = {};
  if (!Array.isArray(items)) return out;
  let rank = 0;
  for (const it of items as { type?: string; id?: unknown; pct?: unknown; newWords?: unknown }[]) {
    if (it?.type !== "reading" || typeof it.id !== "string" || typeof it.pct !== "number") continue;
    out[it.id] = { pct: Math.round(it.pct), newWords: typeof it.newWords === "number" ? it.newWords : 0, rank: rank++ };
  }
  return out;
}

/** The best-fitting story the learner has not finished (excluding `exclude`). */
export function bestFitStory(
  fit: Record<string, StoryFit>,
  progress: Record<string, number>,
  exclude?: string
): string | null {
  let best: string | null = null;
  for (const [key, f] of Object.entries(fit)) {
    if (key === exclude || (progress[key] ?? 0) >= 100) continue;
    if (best === null || f.rank < fit[best].rank) best = key;
  }
  return best;
}

// One ranking per account per session, dropped on any knowledge write.
const fitMemo = new Map<string, Promise<Record<string, StoryFit>>>();
if (typeof window !== "undefined") subscribeKnowledgeChanged(() => fitMemo.clear());

/**
 * Personal fit of every graded story for a signed-in learner: one
 * comprehensible-content?kinds=reading request (shared by every consumer on
 * the page), refetched after a knowledge write here or in another tab.
 * Guests: {} and no request.
 */
export function useStoryFit(): Record<string, StoryFit> {
  useUser();
  const [fit, setFit] = useState<Record<string, StoryFit>>({});
  const [epoch, setEpoch] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let idToken = "";
      try {
        idToken = pickBestToken(await fetchTokensCached());
      } catch {
        /* signed out after all */
      }
      const owner = tokenSubject(idToken);
      if (!idToken || !owner) return;
      let run = fitMemo.get(owner);
      if (!run) {
        run = makeAuthenticatedRequest("GET", "/f-api/v1/comprehensible-content?kinds=reading", idToken)
          .then(parseStoryFit)
          .catch(() => {
            fitMemo.delete(owner);
            return {};
          });
        fitMemo.set(owner, run);
      }
      const got = await run;
      if (!cancelled) setFit(got);
    })();
    return () => {
      cancelled = true;
    };
  }, [epoch]);

  useEffect(() => {
    return subscribeKnowledgeChanged(() => setEpoch((e) => e + 1));
  }, []);

  return fit;
}

// One muted fit line per card: "92% known · 3 new kanji". The kanji part
// counts story kanji outside the user's known AND learning sets (a kanji
// you're already studying isn't news). Nothing for anonymous visitors; the
// line's height is reserved for signed-in learners so nothing shifts when
// the numbers land.
function StoryFitLine({
  storyKey,
  kk,
  fit,
  reserve,
}: {
  storyKey: string;
  kk: KnownKanji | null;
  fit: StoryFit | undefined;
  reserve: boolean;
}) {
  const chars = READING_KANJI[storyKey?.toLowerCase() ?? ""] ?? "";
  const parts: string[] = [];
  const titles: string[] = [];
  if (fit) {
    parts.push(`${fit.pct}% known`);
    titles.push(`${fit.pct}% of this story's words you already know · ${fit.newWords} new word${fit.newWords !== 1 ? "s" : ""}`);
  }
  if (kk && chars) {
    let fresh = 0;
    let known = 0;
    let learning = 0;
    for (const ch of chars) {
      if (kk.known.has(ch)) known += 1;
      else if (kk.learning.has(ch)) learning += 1;
      else fresh += 1;
    }
    parts.push(fresh > 0 ? `${fresh} new kanji` : "all kanji known");
    titles.push(`${fresh} of ${chars.length} kanji new to you · ${known} known · ${learning} learning`);
  }
  if (parts.length === 0) {
    return reserve ? <p className="mt-2 h-4" aria-hidden="true" /> : null;
  }
  return (
    <p className="mt-2 h-4 text-xs leading-4 text-gray-500 dark:text-[#81a1c1] tabular-nums truncate" title={titles.join("\n")}>
      {parts.join(" · ")}
    </p>
  );
}

// Define the type for reading card data
export interface ReadingCardData {
  key: string;
  title: string;
  titleRomaji: string;
  titleJp: string;
  p_tag: string;
  s_tag: string;
  shortDescription: string;
  estimatedMinutes?: number;
}

// Rough reading-time estimate (minutes) by JLPT level, used only for the
// client-fetch fallback path (the server passes real estimates via
// initialCards, derived from sentence counts).
const estimatedMinutesForLevel = (pTag: string): number => {
  const level = pTag?.toLowerCase() || "";
  if (level.includes("n5")) return 4;
  if (level.includes("n4")) return 6;
  if (level.includes("n3")) return 8;
  if (level.includes("n2")) return 11;
  if (level.includes("n1")) return 14;
  return 8;
};

const formatTopic = (sTag: string) =>
  sTag?.replace(/_/g, " ").replace(/-/g, " ") || "";

interface ReadingCardsProps {
  // Story list fetched server-side (SEO: links must be in the initial HTML).
  // When absent the component falls back to fetching client-side.
  initialCards?: ReadingCardData[] | null;
}

const ReadingCards: React.FC<ReadingCardsProps> = ({ initialCards = null }) => {
  // Portal-wide kanji knowledge - powers the per-story "N new kanji" badges.
  const knownKanji = useKnownKanji();
  // Personal fit of every story (signed in only) + the quiet "For me" order.
  useUser();
  const storyFit = useStoryFit();
  const hasFit = Object.keys(storyFit).length > 0;
  const [forMe, setForMe] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedLevel, setSelectedLevel] = useState<string | null>(null);
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [readingCardsData, setReadingCardsData] = useState<ReadingCardData[]>(
    initialCards ?? []
  );
  const [isLoading, setIsLoading] = useState(!initialCards);
  const [error, setError] = useState<string | null>(null);

  // Progress synced with localStorage and (when logged in) the account.
  const { progress: readProgress } = useReadingProgress();

  // Client-side fetch only when the server didn't supply the list.
  useEffect(() => {
    if (initialCards) return;
    const fetchReadings = async () => {
      try {
        const response = await fetch('/e-api/v1/readings');
        if (!response.ok) {
          throw new Error('Failed to fetch readings');
        }
        const data = await response.json();
        const cardsWithTime = data.map((card: ReadingCardData) => ({
          ...card,
          p_tag: card.p_tag?.toLowerCase() || card.p_tag,
          estimatedMinutes: card.estimatedMinutes || estimatedMinutesForLevel(card.p_tag),
        }));
        setReadingCardsData(cardsWithTime);
      } catch (err) {
        console.error('Error fetching readings:', err);
        setError('Failed to load stories. Please try again later.');
      } finally {
        setIsLoading(false);
      }
    };

    fetchReadings();
  }, [initialCards]);

  // Filter cards based on search, level, and topic
  const filteredCards = readingCardsData.filter((card) => {
    const matchesSearch =
      searchTerm === "" ||
      card.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      card.titleJp.includes(searchTerm) ||
      card.titleRomaji.toLowerCase().includes(searchTerm.toLowerCase()) ||
      card.shortDescription.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesLevel = !selectedLevel || card.p_tag === selectedLevel;
    const matchesTopic = !selectedTopic || card.s_tag === selectedTopic;

    return matchesSearch && matchesLevel && matchesTopic;
  });

  // "For me": unfinished stories closest to the learner's ideal band first,
  // then the rest in catalog order.
  const fitOrder = (c: ReadingCardData) => {
    const f = storyFit[c.key];
    return f && (readProgress[c.key] ?? 0) < 100 ? f.rank : Number.MAX_SAFE_INTEGER;
  };
  const shownCards =
    forMe && hasFit ? [...filteredCards].sort((a, b) => fitOrder(a) - fitOrder(b)) : filteredCards;

  // Get unique levels and topics; levels ordered easiest-first (N5 → N1)
  const levels = Array.from(
    new Set(readingCardsData.map((card) => card.p_tag))
  ).sort((a, b) => b.localeCompare(a));
  const topics = Array.from(
    new Set(readingCardsData.map((card) => card.s_tag).filter(Boolean))
  ).sort();

  // Loading State
  if (isLoading) {
    return (
      <div className="p-4 sm:p-6">
        <div className="flex items-center justify-center py-16">
          <div className="animate-spin mr-3">
            <BookOpenIcon className="h-8 w-8 text-[#88c0d0]" />
          </div>
          <span className="text-lg text-gray-600 dark:text-[#d8dee9]">
            Loading stories...
          </span>
        </div>
      </div>
    );
  }

  // Error State
  if (error) {
    return (
      <div className="p-4 sm:p-6">
        <div className="text-center py-12">
          <BookOpenIcon className="h-12 w-12 mx-auto text-[#bf616a] mb-4" />
          <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] mb-2">
            Failed to Load Stories
          </h3>
          <p className="text-gray-500 dark:text-[#81a1c1] mb-4">{error}</p>
          <button
            onClick={() => window.location.reload()}
            className="px-4 py-2 text-sm font-medium text-white bg-[#5e81ac] hover:bg-[#81a1c1] rounded-lg transition-colors"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6">
      {/* Search and Filter Bar */}
      <div className="mb-6 space-y-4">
        {/* Search Input */}
        <div className="relative">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <MagnifyingGlassIcon className="h-5 w-5 text-gray-400 dark:text-[#81a1c1]" />
          </div>
          <input
            type="text"
            className="block w-full pl-10 pr-4 py-2.5 text-sm border border-gray-300 dark:border-[#4c566a] rounded-lg bg-white dark:bg-[#3b4252] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:ring-2 focus:ring-[#88c0d0] focus:border-[#88c0d0] transition-colors"
            placeholder="Search stories by title, Japanese, or description..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm("")}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600 dark:hover:text-[#88c0d0]"
            >
              ×
            </button>
          )}
        </div>

        {/* Level Filter Pills */}
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setSelectedLevel(null)}
            className={`px-3 py-1.5 text-sm font-medium rounded-lg transition-all ${
              selectedLevel === null
                ? "bg-[#5e81ac] text-white shadow-md"
                : "bg-white dark:bg-[#3b4252] text-gray-700 dark:text-[#d8dee9] border border-gray-200 dark:border-[#4c566a] hover:border-[#88c0d0]"
            }`}
          >
            All Levels
          </button>
          {levels.map((level) => (
            <button
              key={level}
              onClick={() => setSelectedLevel(selectedLevel === level ? null : level)}
              className={`px-3 py-1.5 text-sm font-medium rounded-lg transition-all ${
                selectedLevel === level
                  ? "bg-[#5e81ac] text-white shadow-md"
                  : "bg-white dark:bg-[#3b4252] text-gray-700 dark:text-[#d8dee9] border border-gray-200 dark:border-[#4c566a] hover:border-[#88c0d0]"
              }`}
            >
              {jlptLevelLabel(level)}
            </button>
          ))}
          {hasFit && (
            <button
              onClick={() => setForMe(!forMe)}
              aria-pressed={forMe}
              title="Unfinished stories that fit what you know, best first"
              className={`inline-flex items-center gap-1 px-3 py-1.5 text-sm font-medium rounded-lg transition-all ${
                forMe
                  ? "bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-700 dark:text-[#88c0d0] border border-indigo-200 dark:border-[#5e81ac]"
                  : "bg-white dark:bg-[#3b4252] text-gray-500 dark:text-[#81a1c1] border border-gray-200 dark:border-[#4c566a] hover:border-[#88c0d0]"
              }`}
            >
              <SparklesIcon className="h-3.5 w-3.5" />
              For me
            </button>
          )}
        </div>

        {/* Topic Filter Pills */}
        {topics.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <TagIcon className="h-4 w-4 text-gray-400 dark:text-[#81a1c1]" />
            {topics.map((topic) => (
              <button
                key={topic}
                onClick={() => setSelectedTopic(selectedTopic === topic ? null : topic)}
                className={`px-2.5 py-1 text-xs font-medium rounded-full capitalize transition-all ${
                  selectedTopic === topic
                    ? "bg-[#88c0d0] text-white shadow-sm"
                    : "bg-white dark:bg-[#3b4252] text-gray-600 dark:text-[#d8dee9] border border-gray-200 dark:border-[#4c566a] hover:border-[#88c0d0]"
                }`}
              >
                {formatTopic(topic)}
              </button>
            ))}
            {selectedTopic && (
              <button
                onClick={() => setSelectedTopic(null)}
                className="text-xs font-medium text-[#5e81ac] dark:text-[#88c0d0] hover:underline"
              >
                Clear topic
              </button>
            )}
          </div>
        )}

        {/* Results count */}
        <p className="text-sm text-gray-500 dark:text-[#81a1c1]">
          Showing {filteredCards.length} of {readingCardsData.length} stories
        </p>
      </div>

      {/* Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
        {shownCards.map((card) => {
          const progress = readProgress[card.key] || 0;
          const isCompleted = progress >= 100;
          const cardImage = getStoryImage(card.key);

          return (
            <Link key={card.key} href={`/japanese/reading/${card.key}`} passHref>
              <div className="group bg-white dark:bg-[#3b4252] rounded-2xl shadow-md border border-gray-200 dark:border-[#4c566a] overflow-hidden hover:shadow-xl hover:border-[#88c0d0] dark:hover:border-[#88c0d0] transition-all hover:-translate-y-2 cursor-pointer h-full flex flex-col">
                {/* Image Section */}
                <div className="relative h-36 overflow-hidden">
                  <Image
                    src={cardImage}
                    alt={card.title}
                    fill
                    sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, (max-width: 1280px) 33vw, 25vw"
                    className="object-cover group-hover:scale-110 transition-transform duration-500"
                  />
                  {/* Gradient Overlay */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />

                  {/* Completed Badge */}
                  {isCompleted && (
                    <div className="absolute top-3 right-3 bg-white/90 dark:bg-[#2e3440]/90 rounded-full p-1 shadow-lg">
                      <CheckCircleIcon className="h-5 w-5 text-green-500 dark:text-[#a3be8c]" />
                    </div>
                  )}

                  {/* Level Badge on Image */}
                  <div className="absolute bottom-3 left-3">
                    <span
                      className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-semibold backdrop-blur-md shadow-sm ${jlptBadgeSolidClass(card.p_tag)}`}
                    >
                      <AcademicCapIcon className="h-3 w-3 mr-1" />
                      {jlptLevelLabel(card.p_tag)}
                    </span>
                  </div>

                  {/* Reading Time Badge */}
                  {card.estimatedMinutes && (
                    <div className="absolute bottom-3 right-3">
                      <span className="inline-flex items-center gap-1 px-2 py-1 bg-black/50 backdrop-blur-md rounded-full text-xs text-white">
                        <ClockIcon className="h-3 w-3" />
                        {card.estimatedMinutes} min
                      </span>
                    </div>
                  )}
                </div>

                {/* Card Content */}
                <div className="p-4 flex flex-col flex-1">
                  {/* Title */}
                  <h2 className="text-base font-semibold text-gray-900 dark:text-[#eceff4] mb-1 group-hover:text-[#5e81ac] dark:group-hover:text-[#88c0d0] transition-colors line-clamp-2">
                    {card.title}
                  </h2>

                  {/* Japanese Title */}
                  <p
                    className="text-lg font-medium text-[#5e81ac] dark:text-[#88c0d0] mb-0.5"
                    style={{ fontFamily: "Noto Serif JP, serif" }}
                  >
                    {card.titleJp}
                  </p>

                  {/* Romaji */}
                  <p className="text-xs text-gray-500 dark:text-[#81a1c1] italic mb-2">
                    {card.titleRomaji}
                  </p>

                  {/* Description */}
                  <p className="text-xs text-gray-600 dark:text-[#d8dee9] line-clamp-2 flex-1">
                    {card.shortDescription}
                  </p>

                  <StoryFitLine storyKey={card.key} kk={knownKanji} fit={storyFit[card.key]} reserve={true} />

                  {/* Progress Bar */}
                  {progress > 0 && (
                    <div className="mt-3">
                      <div className="flex justify-between text-xs text-gray-500 dark:text-[#81a1c1] mb-1">
                        <span>Progress</span>
                        <span>{progress}%</span>
                      </div>
                      <div className="h-1.5 bg-gray-200 dark:bg-[#4c566a] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#88c0d0] to-[#5e81ac] rounded-full transition-all duration-500"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Read Button */}
                  <div className="mt-3 pt-3 border-t border-gray-100 dark:border-[#4c566a]">
                    <span className="flex items-center justify-center gap-2 w-full py-2 rounded-lg bg-gray-50 dark:bg-[#2e3440] text-sm font-medium text-gray-700 dark:text-[#d8dee9] group-hover:bg-[#5e81ac] group-hover:text-white dark:group-hover:bg-[#5e81ac] transition-colors">
                      <BookOpenIcon className="h-4 w-4" />
                      {isCompleted ? "Read Again" : progress > 0 ? "Continue Reading" : "Start Reading"}
                    </span>
                  </div>
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      {/* Empty State */}
      {filteredCards.length === 0 && (
        <div className="text-center py-12">
          <BookOpenIcon className="h-12 w-12 mx-auto text-gray-400 dark:text-[#81a1c1] mb-4" />
          <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] mb-2">No stories found</h3>
          <p className="text-gray-500 dark:text-[#81a1c1]">
            Try adjusting your search or filter criteria.
          </p>
          <button
            onClick={() => {
              setSearchTerm("");
              setSelectedLevel(null);
              setSelectedTopic(null);
            }}
            className="mt-4 px-4 py-2 text-sm font-medium text-[#5e81ac] dark:text-[#88c0d0] hover:underline"
          >
            Clear all filters
          </button>
        </div>
      )}
    </div>
  );
};

export default ReadingCards;
