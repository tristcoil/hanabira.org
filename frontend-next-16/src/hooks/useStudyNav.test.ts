// Run with: tools/tsxtest.sh src/hooks/useStudyNav.test.ts  (node:test via tsx)
// The bottom nav: Japanese learners keep exactly the bar MobileBottomNav had
// before W1-01.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { AcademicCapIcon, BoltIcon, HomeIcon, PlayCircleIcon } from "@heroicons/react/24/outline";
import {
  AcademicCapIcon as AcademicSolid,
  BoltIcon as BoltSolid,
  HomeIcon as HomeSolid,
  PlayCircleIcon as PlaySolid,
} from "@heroicons/react/24/solid";
import { DEFAULT_ITEMS, studyNavFor } from "./useStudyNav";

/** MobileBottomNav.tsx's ITEMS constant before W1-01, copied verbatim. */
const TODAYS_ITEMS = [
  { href: "/user-dashboard", label: "Today", Icon: HomeIcon, ActiveIcon: HomeSolid, match: ["/user-dashboard"] },
  { href: "/learn", label: "Learn", Icon: AcademicCapIcon, ActiveIcon: AcademicSolid, match: ["/learn"] },
  {
    href: "/japanese/flashcards",
    label: "Review",
    Icon: BoltIcon,
    ActiveIcon: BoltSolid,
    match: ["/japanese/flashcards", "/japanese/grammar-srs"],
  },
  {
    href: "/comprehensible",
    label: "Immerse",
    Icon: PlayCircleIcon,
    ActiveIcon: PlaySolid,
    match: ["/comprehensible", "/content", "/podcasts", "/my-podcasts", "/text-parser", "/manga-reader", "/epub-reader"],
  },
];

/** The Review tab always opens the flashcards; its badge is the cards due. */
function todaysReview(cardsDue: number) {
  return { reviewHref: "/japanese/flashcards", badge: cardsDue };
}

const DUES = [{ cardsDue: 0 }, { cardsDue: 12 }, { cardsDue: 3 }, { cardsDue: 150 }];

test("Japanese learners (and the unknown first render) get exactly today's bar", () => {
  assert.deepEqual(DEFAULT_ITEMS, TODAYS_ITEMS);
  for (const lang of ["ja", null] as const) {
    for (const due of DUES) {
      const nav = studyNavFor(lang, due);
      assert.deepEqual(nav, { items: TODAYS_ITEMS, ...todaysReview(due.cardsDue) }, `${lang} ${JSON.stringify(due)}`);
      assert.equal(nav.items, DEFAULT_ITEMS, "the same constant, no per-render copies");
    }
  }
});

test("MobileBottomNav renders the hook's items, Review target and badge", () => {
  const nav = fs.readFileSync(path.join(process.cwd(), "src/components/MobileBottomNav.tsx"), "utf8");
  assert.ok(nav.includes("useStudyNav()"), "the bar asks the hook");
  assert.ok(nav.includes("items.map("), "and maps its items");
  assert.ok(!/const ITEMS\b/.test(nav), "no second copy of the tabs");
});
