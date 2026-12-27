"use client";

/**
 * The phone bottom nav's four tabs. MobileBottomNav renders whatever this
 * returns: Review opens the flashcards, and the badge is the cards due.
 */

import { useUser } from "@/lib/localUser";
import { AcademicCapIcon, BoltIcon, HomeIcon, PlayCircleIcon } from "@heroicons/react/24/outline";
import {
  AcademicCapIcon as AcademicSolid,
  BoltIcon as BoltSolid,
  HomeIcon as HomeSolid,
  PlayCircleIcon as PlaySolid,
} from "@heroicons/react/24/solid";
import { REVIEW_HREF, useSrsDue } from "@/hooks/useSrsDue";
import type { StudyLang } from "@/lib/studyLang";
import { useStudyLang } from "@/lib/studyLangPref";

export interface StudyNavItem {
  href: string;
  label: string;
  Icon: typeof HomeIcon;
  ActiveIcon: typeof HomeIcon;
  /** Route prefixes that light this tab up. */
  match: string[];
}

export interface StudyNav {
  items: StudyNavItem[];
  /** Where the Review tab goes (it overrides the Review item's href). */
  reviewHref: string;
  /** The Review tab's number; 0 shows none. */
  badge: number;
}

export interface DueCounts {
  /** Flashcards due (0 when logged out). */
  cardsDue: number;
}

/** The bar's four tabs. */
export const DEFAULT_ITEMS: StudyNavItem[] = [
  {
    href: "/user-dashboard",
    label: "Today",
    Icon: HomeIcon,
    ActiveIcon: HomeSolid,
    match: ["/user-dashboard"],
  },
  {
    href: "/learn",
    label: "Learn",
    Icon: AcademicCapIcon,
    ActiveIcon: AcademicSolid,
    match: ["/learn"],
  },
  {
    href: "/japanese/flashcards",
    label: "Review",
    Icon: BoltIcon,
    ActiveIcon: BoltSolid,
    match: ["/japanese/flashcards", "/japanese/grammar-srs"],
  },
  {
    // "Ready for you" over the raw library: the ranked answer to "what now?"
    // beats a wall of thumbnails on a phone.
    href: "/comprehensible",
    label: "Immerse",
    Icon: PlayCircleIcon,
    ActiveIcon: PlaySolid,
    match: ["/comprehensible", "/content", "/podcasts", "/my-podcasts", "/text-parser", "/manga-reader", "/epub-reader"],
  },
];

function todaysBar(due: DueCounts): StudyNav {
  return {
    items: DEFAULT_ITEMS,
    reviewHref: REVIEW_HREF,
    badge: due.cardsDue, // = reviewDebt(data).total, the top-bar badge
  };
}

const NAV_FOR: Record<StudyLang, (due: DueCounts) => StudyNav> = {
  ja: todaysBar,
};

/** The bar for a study language; null (not known yet: server HTML, hydration) gets today's bar. Pure. */
export function studyNavFor(lang: StudyLang | null, due: DueCounts): StudyNav {
  return NAV_FOR[lang ?? "ja"](due);
}

/** MobileBottomNav: tabs, the Review target and its badge for the learner's study language. */
export function useStudyNav(): StudyNav {
  useUser();
  const { data } = useSrsDue();
  const lang = useStudyLang();
  return studyNavFor(lang, {
    cardsDue: data?.due ?? 0,
  });
}
