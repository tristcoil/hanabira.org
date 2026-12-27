"use client";

import { useParams } from "next/navigation";
import useSWR from "swr";
import Link from "next/link";
import Image from "next/image";
import ReadingComponent, { type NextStoryInfo } from "@/components/ReadingComponent";
import ReadingSignals from "./ReadingSignals";
import { getStoryImage } from "@/utils/readingStoryImages";
import { jlptBadgeSolidClass, jlptLevelLabel } from "@/utils/jlptLevelStyles";
import type { SegToken } from "@/utils/readingSegmentation";
import {
  ArrowLeftIcon,
  BookOpenIcon,
  ExclamationTriangleIcon,
  AcademicCapIcon,
} from "@heroicons/react/24/outline";

interface SentenceData {
  japanese: string;
  romanization: string;
  translation: string;
  audioPath: string;
  audioPathEn: string;
}

export interface ReadingData {
  key: string;
  title: string;
  titleRomaji: string;
  titleJp: string;
  p_tag: string;
  s_tag: string;
  textAudio: string;
  textAudio_1: string;
  textAudioEn: string;
  textAudioEn_1: string;
  japaneseText: string[];
  romanizedText: string[];
  englishTranslation: string[];
  readingVocabulary: string[];
  readingVocabularyEn: string[];
  readingGrammar: string[];
  readingGrammarEn: string[];
  sentencePayload: SentenceData[];
}

const fetcher = (url: string) =>
  fetch(url).then((res) => {
    if (!res.ok) throw new Error("Failed to fetch");
    return res.json();
  });

interface JapaneseStoryClientProps {
  // Story data fetched server-side. Null when the backend was unreachable at
  // render time, in which case the client fetches it as a fallback.
  initialData?: ReadingData | null;
  // Furigana ruby HTML keyed by paragraph index, precomputed server-side.
  precomputedFurigana?: Record<number, string>;
  // Slimmed ichiran word segmentation keyed by paragraph index; powers
  // tap-to-lookup. Paragraphs may be missing when ichiran was unreachable.
  precomputedSegmentation?: Record<number, SegToken[]>;
  // Internal grammar-point links aligned with readingGrammar entries.
  grammarLinks?: (string | null)[];
  // The grammar-point titles those links resolve to (Grammar tab status).
  grammarTitles?: (string | null)[];
  // The recommended story to read after this one.
  nextStory?: NextStoryInfo | null;
}

export default function JapaneseStoryClient({
  initialData = null,
  precomputedFurigana,
  precomputedSegmentation,
  grammarLinks,
  grammarTitles,
  nextStory = null,
}: JapaneseStoryClientProps) {
  const params = useParams();
  const slug = params?.slug as string;

  // Only fetch on the client when the server did not already supply the story.
  const { data: fetchedData, error, isLoading: swrLoading } = useSWR<ReadingData>(
    !initialData && slug ? `/e-api/v1/reading?key=${slug}` : null,
    fetcher,
    { revalidateOnFocus: false }
  );

  const data = initialData ?? fetchedData;
  const isLoading = !initialData && swrLoading;

  // Loading State
  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
        {/* Header Skeleton */}
        <div className="bg-white dark:bg-[#3b4252] border-b border-gray-200 dark:border-[#4c566a]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <div className="h-6 w-32 bg-gray-200 dark:bg-[#4c566a] rounded animate-pulse" />
          </div>
        </div>
        
        {/* Content Skeleton */}
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="bg-white dark:bg-[#3b4252] rounded-2xl shadow-sm border border-gray-200 dark:border-[#4c566a] p-6">
            <div className="flex items-center justify-center gap-3 py-16">
              <div className="animate-spin">
                <BookOpenIcon className="h-8 w-8 text-[#88c0d0]" />
              </div>
              <span className="text-lg text-gray-600 dark:text-[#d8dee9]">
                Loading story...
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Error State
  if (error || !data) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
        {/* Header */}
        <div className="bg-white dark:bg-[#3b4252] border-b border-gray-200 dark:border-[#4c566a]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <Link
              href="/japanese/reading"
              className="inline-flex items-center gap-2 text-sm font-medium text-gray-600 dark:text-[#d8dee9] hover:text-[#5e81ac] dark:hover:text-[#88c0d0] transition-colors"
            >
              <ArrowLeftIcon className="h-4 w-4" />
              Back to Stories
            </Link>
          </div>
        </div>
        
        {/* Error Content */}
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="bg-white dark:bg-[#3b4252] rounded-2xl shadow-sm border border-gray-200 dark:border-[#4c566a] p-8 text-center">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-[#bf616a]/10 rounded-full mb-4">
              <ExclamationTriangleIcon className="h-8 w-8 text-[#bf616a]" />
            </div>
            <h1 className="text-xl font-bold text-gray-900 dark:text-[#eceff4] mb-2">
              Story Not Found
            </h1>
            <p className="text-gray-600 dark:text-[#d8dee9] mb-6">
              We couldn&apos;t find the story you&apos;re looking for. It may have been removed or the URL is incorrect.
            </p>
            <Link
              href="/japanese/reading"
              className="inline-flex items-center gap-2 px-6 py-3 bg-[#5e81ac] hover:bg-[#81a1c1] text-white font-medium rounded-lg transition-colors"
            >
              <ArrowLeftIcon className="h-4 w-4" />
              Browse All Stories
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      {/* Hero Header with Image */}
      <div className="relative h-48 md:h-64 overflow-hidden">
        <Image
          src={getStoryImage(slug)}
          alt={data.title}
          fill
          sizes="100vw"
          className="object-cover"
          priority
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-black/20 to-black/70" />
        
        {/* Navigation on Hero */}
        <div className="absolute top-0 left-0 right-0 z-10">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <Link
              href="/japanese/reading"
              className="inline-flex items-center gap-2 px-3 py-1.5 bg-white/20 backdrop-blur-md rounded-full text-sm font-medium text-white hover:bg-white/30 transition-colors"
            >
              <ArrowLeftIcon className="h-4 w-4" />
              <span className="hidden sm:inline">Back to Stories</span>
              <span className="sm:hidden">Back</span>
            </Link>
          </div>
        </div>
        
        {/* Title Overlay */}
        <div className="absolute bottom-0 left-0 right-0 z-10">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-6">
            <div className="flex items-end gap-4">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-2">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-full backdrop-blur-md ${jlptBadgeSolidClass(data.p_tag)}`}
                  >
                    <AcademicCapIcon className="h-3.5 w-3.5" />
                    {jlptLevelLabel(data.p_tag)}
                  </span>
                  {data.s_tag && (
                    <span className="inline-flex px-2.5 py-1 bg-white/20 backdrop-blur-md rounded-full text-xs font-medium text-white capitalize">
                      {data.s_tag.replace(/_/g, " ")}
                    </span>
                  )}
                </div>
                <h1 className="text-2xl md:text-3xl font-bold text-white drop-shadow-lg">
                  {data.title}
                </h1>
                {data.titleJp && (
                  <p className="mt-1 text-lg text-white/90 drop-shadow-md" style={{ fontFamily: "Noto Serif JP, serif" }}>
                    {data.titleJp}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Story Stats Bar */}
      <div className="bg-white dark:bg-[#3b4252] border-b border-gray-200 dark:border-[#4c566a] shadow-sm">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
          <div className="flex flex-wrap items-center justify-between gap-y-2 min-w-0">
            <div className="flex items-center gap-4 text-sm text-gray-600 dark:text-[#d8dee9]">
              <span className="flex items-center gap-1.5">
                <BookOpenIcon className="h-4 w-4 text-[#88c0d0]" />
                {data.sentencePayload?.length || 0} sentences
              </span>
              <span className="hidden sm:flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 bg-gray-300 dark:bg-[#4c566a] rounded-full" />
                {data.readingVocabulary?.length || 0} vocabulary
              </span>
              <span className="hidden md:flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 bg-gray-300 dark:bg-[#4c566a] rounded-full" />
                {data.readingGrammar?.length || 0} grammar points
              </span>
            </div>
            {/* §2.13: coverage / leech / due chips + reading encounter producer */}
            <ReadingSignals
              slug={slug}
              title={data.title}
              japaneseText={data.japaneseText ?? []}
            />
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-8">
        {/* Reading Component */}
        <ReadingComponent
          data={data}
          storyKey={slug}
          precomputedFurigana={precomputedFurigana}
          precomputedSegmentation={precomputedSegmentation}
          grammarLinks={grammarLinks}
          grammarTitles={grammarTitles}
          nextStory={nextStory}
        />
      </div>
    </div>
  );
}
