/**
 * Everything on the dashboard that differs by study language, as
 * Record<StudyLang, ...> tables: a third language is a compile error here,
 * never a silent fall-through to Japanese (npm run audit:zh-fallthrough).
 * Routes are the pages' own ?lang= conventions (the flashcards page and
 * /learn take ko|zh, /comprehensible the API's kr).
 */

import type { ComponentType, SVGProps } from "react";
import {
  BookOpenIcon,
  BookmarkIcon,
  ClipboardDocumentListIcon,
  LanguageIcon,
  PencilSquareIcon,
  PlayCircleIcon,
} from "@heroicons/react/24/outline";
import type { StudyLang } from "@/lib/studyLang";

export interface LangLink {
  label: string;
  href: string;
}

export interface JumpLink extends LangLink {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
}

/** Progress > Understanding: what the card can measure in each language, and its doors. */
export interface UnderstandingSpec {
  /**
   * "coverage": share of our (Japanese) video corpus in known words, with the chart;
   * "snapshots": known-word count from /f-api/v1/knowledge-snapshots?lang=<API_LANG>.
   */
  source: "coverage" | "snapshots";
  /** The first door is the knowledge home for the language; the rest are quieter. */
  doors: LangLink[];
}

/** Today > This week: where the weekly known-word delta comes from (null = the line is hidden). */
export type WeekGlanceSource = "level" | "snapshots" | null;

/** The Words tab's own filters, the ones a count on the mirror opens. */
export type WordsStatus = "known" | "learning" | "seen";

/**
 * Every count on the mirror is a door to the words behind it: the Words tab
 * filtered to them (`/user-dashboard?tab=words&status=known`, `&source=mined`).
 * The tab reads both params on open (WordsTab).
 */
export function wordsHref(filter: { status?: WordsStatus; source?: "mined" } = {}): string {
  const params = new URLSearchParams({ tab: "words" });
  if (filter.status) params.set("status", filter.status);
  if (filter.source) params.set("source", filter.source);
  return `/user-dashboard?${params.toString()}`;
}

/** A count that is a door: the number keeps its colour, an underline shows on hover only. */
export const countLink =
  "rounded underline-offset-2 decoration-gray-300 hover:underline dark:decoration-[#4c566a] focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0]";

/** The JLPT word list a learner studies one level of (quick_vocab reads ?level=N5). */
export const jlptListHref = (level: string): string => `/japanese/quick_vocab?level=${encodeURIComponent(level)}`;

export interface LangTables {
  reviewHref: Record<StudyLang, string>;
  pathStart: Record<StudyLang, string>;
  pathHome: Record<StudyLang, string>;
  sentence: Record<StudyLang, boolean>;
  didYouKnow: Record<StudyLang, boolean>;
  understanding: Record<StudyLang, UnderstandingSpec>;
  weekGlance: Record<StudyLang, WeekGlanceSource>;
  level: Record<StudyLang, boolean>;
  wordMapHref: Record<StudyLang, string | null>;
  comprehensibleHref: Record<StudyLang, string>;
  grammar: Record<StudyLang, { quizId: string; quizHref: string; mapHref: string }>;
  welcome: Record<StudyLang, { corpusLine: boolean; headStartHref: string | null; starterDeckHref: string | null }>;
  jumpLinks: Record<StudyLang, JumpLink[]>;
}

export const langTables: LangTables = {
  /** The Review button. The flashcards page opens the ?lang= tab. */
  reviewHref: { ja: "/japanese/flashcards", },

  /** Start the guided path (welcome lead). */
  pathStart: { ja: "/start", },

  /** Continue the guided path when no unit link is known. */
  pathHome: { ja: "/learn?lang=ja", },

  /** Today's sentence is built from the Japanese corpus only. */
  sentence: { ja: true, },

  /** Discover > Did you know? (the facts are about Japanese). */
  didYouKnow: { ja: true, },

  understanding: {
    ja: {
      source: "coverage",
      doors: [
        { label: "Your words", href: "/user-dashboard?tab=words" },
        { label: "Word map", href: "/knowledge-map" },
      ],
    },
  },

  /** What This week reads: the level's coverage snapshot. */
  weekGlance: { ja: "level", },

  /** The Level (and its share card) measures the Japanese video corpus: Japanese learners only. */
  level: { ja: true, },

  /** Detailed stats > Word map. */
  wordMapHref: { ja: "/knowledge-map", },

  /** Ranked "what can I follow" door (done state, Understanding). */
  comprehensibleHref: { ja: "/comprehensible", },

  /** Progress > By tool > Grammar: the quiz-progress blob, the quiz and the map. */
  grammar: {
    ja: { quizId: "grammar-quiz-jp", quizHref: "/japanese/grammar-quiz", mapHref: "/grammar-map" },
  },

  /** Welcome rows that exist only where the content does (Japanese placement, starter decks, corpus line). */
  welcome: {
    ja: { corpusLine: true, headStartHref: "/user-dashboard?tab=words#head-start", starterDeckHref: "/japanese/flashcards" },
  },

  /** Discover > Jump to. */
  jumpLinks: {
    ja: [
      { label: "Flashcards", href: "/japanese/flashcards", icon: BookOpenIcon },
      { label: "Grammar quiz", href: "/japanese/grammar-quiz", icon: ClipboardDocumentListIcon },
      { label: "Flip cards", href: "/japanese/quick_vocab", icon: LanguageIcon },
      { label: "Kanji", href: "/japanese/quick_kanji", icon: PencilSquareIcon },
      { label: "Saved words", href: "/my-vocabulary", icon: BookmarkIcon },
      { label: "Videos", href: "/my-podcasts", icon: PlayCircleIcon },
    ],
  },
};
