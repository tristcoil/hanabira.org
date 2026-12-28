"use client";

import {
  BookOpenIcon,
  BriefcaseIcon,
  FilmIcon,
  LanguageIcon,
  NewspaperIcon,
  PencilSquareIcon,
  PlayCircleIcon,
  ScissorsIcon,
  SparklesIcon,
} from "@heroicons/react/24/solid";

export interface MiningSource {
  iconNode: React.ReactNode;
  label: string;
  /** Where the user creates cards for this deck (empty-state deep link). */
  emptyHref: string;
  emptyCta: string;
  /** Gradient tile backdrop when the deck has no thumbnails yet. */
  fallbackTint: string;
  /** Tile description, when "Sentences you mined on <label>" doesn't fit. */
  description?: string;
}

/**
 * The four text-parser destination buckets, presented as ONE "Text Parser"
 * deck on the flashcards page - the bucket split (vocab-1/vocab-2/verbs/
 * grammar) is a save-time organizational detail users never chose
 * deliberately, so it only confuses as separate decks.
 *
 * "verbs-1" is where a Japanese word card saves when no deck applies (the
 * text parser, Manga OCR, a word opened from the Recent list - see
 * useMineCard); without it here those cards existed but showed in no deck.
 */
export const TEXT_PARSER_S_TAGS = [
  "japanese-vocab-1",
  "japanese-vocab-2",
  "japanese-verbs",
  "japanese-grammar",
  "verbs-1",
];


/** Human-friendly labels/icons for sentence-mining source tags. */
export const MINING_SOURCES: Record<string, MiningSource> = {
  "learn-path": {
    iconNode: <BookOpenIcon className="h-4 w-4" />,
    label: "Guided Lessons",
    emptyHref: "/learn",
    emptyCta: "Complete a lesson",
    description: "Words from the lessons you completed",
    fallbackTint:
      "from-indigo-50 to-emerald-50 dark:from-[#5e81ac]/30 dark:to-[#a3be8c]/30",
  },
  youtube: {
    iconNode: <PlayCircleIcon className="h-4 w-4" />,
    label: "YouTube",
    emptyHref: "/text-parser?type=youtube",
    emptyCta: "Mine your first video",
    fallbackTint:
      "from-red-50 to-orange-50 dark:from-[#bf616a]/30 dark:to-[#d08770]/30",
  },
  netflix: {
    iconNode: <FilmIcon className="h-4 w-4" />,
    label: "Netflix",
    emptyHref: "/extension",
    emptyCta: "Get the browser extension",
    fallbackTint:
      "from-gray-100 to-red-50 dark:from-[#2e3440] dark:to-[#bf616a]/30",
  },
  disney: {
    iconNode: <SparklesIcon className="h-4 w-4" />,
    label: "Disney+",
    emptyHref: "/extension",
    emptyCta: "Get the browser extension",
    fallbackTint:
      "from-blue-50 to-indigo-50 dark:from-[#5e81ac]/30 dark:to-[#81a1c1]/30",
  },
  manga: {
    iconNode: <BookOpenIcon className="h-4 w-4" />,
    label: "Manga",
    emptyHref: "/manga-reader",
    emptyCta: "Read manga & mine words",
    fallbackTint:
      "from-orange-50 to-yellow-50 dark:from-[#d08770]/30 dark:to-[#ebcb8b]/30",
  },
  // Words added from /season-check (s_tag "subtitles"), every language.
  subtitles: {
    iconNode: <FilmIcon className="h-4 w-4" />,
    label: "Subtitle files",
    emptyHref: "/season-check",
    emptyCta: "Check a show's subtitles",
    fallbackTint:
      "from-purple-50 to-blue-50 dark:from-[#b48ead]/30 dark:to-[#5e81ac]/30",
  },
  "text-parser": {
    iconNode: <LanguageIcon className="h-4 w-4" />,
    label: "Text Parser",
    emptyHref: "/text-parser",
    emptyCta: "Parse a text & save words",
    fallbackTint:
      "from-indigo-50 to-purple-50 dark:from-[#5e81ac]/30 dark:to-[#b48ead]/30",
  },
  // Interview Dojo is not in this edition; its saved decks stay readable.
  interview: {
    iconNode: <BriefcaseIcon className="h-4 w-4" />,
    label: "Interview Dojo",
    emptyHref: "/text-parser",
    emptyCta: "Mine your first sentence",
    description: "Words you saved while preparing for interviews",
    fallbackTint:
      "from-blue-50 to-green-50 dark:from-[#5e81ac]/30 dark:to-[#a3be8c]/30",
  },
  // Japanese decks by source (s_tag reading / news, lang "jp"): the graded
  // stories, and words saved from the news reader of older versions.
  reading: {
    iconNode: <BookOpenIcon className="h-4 w-4" />,
    label: "Reading",
    emptyHref: "/reading",
    emptyCta: "Read a story & save its words",
    fallbackTint:
      "from-blue-50 to-green-50 dark:from-[#5e81ac]/30 dark:to-[#a3be8c]/30",
    description: "Words you saved while reading stories",
  },
  news: {
    iconNode: <NewspaperIcon className="h-4 w-4" />,
    label: "News",
    emptyHref: "/comprehensible",
    emptyCta: "Find something to read & save its words",
    fallbackTint:
      "from-gray-100 to-blue-50 dark:from-[#2e3440] dark:to-[#5e81ac]/30",
    description: "Words you saved from the news",
  },
  // Japanese poems (s_tag "poetry", lang "jp"): words saved by older versions,
  // which had a poetry section. Kept so existing decks still show.
  poetry: {
    iconNode: <BookOpenIcon className="h-4 w-4" />,
    label: "Poetry",
    emptyHref: "/comprehensible",
    emptyCta: "Find something to read & save its words",
    description: "Words you saved from Japanese poems",
    fallbackTint:
      "from-purple-50 to-blue-50 dark:from-[#b48ead]/30 dark:to-[#5e81ac]/30",
  },
  kirie: {
    iconNode: <ScissorsIcon className="h-4 w-4" />,
    label: "Kirie",
    emptyHref: "/kirie",
    emptyCta: "Open the paper-cut diorama & save words",
    description: "Words you saved from the paper-cut diorama",
    fallbackTint:
      "from-orange-50 to-purple-50 dark:from-[#d08770]/30 dark:to-[#b48ead]/30",
  },
};

/** "word-list_2" -> "Word list 2": a readable label for a tag no source knows. */
function humanizeTag(tag: string): string {
  const words = tag.replace(/[-_]+/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : "Other";
}

export function getMiningSource(s_tag: string): MiningSource {
  return (
    MINING_SOURCES[s_tag] ?? {
      iconNode: <PencilSquareIcon className="h-4 w-4" />,
      label: humanizeTag(s_tag),
      emptyHref: "/text-parser",
      emptyCta: "Mine your first sentence",
      fallbackTint:
        "from-indigo-50 to-purple-50 dark:from-[#5e81ac]/30 dark:to-[#b48ead]/30",
    }
  );
}

/** The MINING_SOURCES key for a deck's s_tag (the bare tag). */
export function miningSourceKey(sTag: string, _lang: "jp"): string {
  return sTag;
}
