// npx tsx --test src/features/today/orderToday.test.ts (also in test:dashboard)
//
// The Today loop's order: the resume row says how much of the video the
// learner understands, the reviews row carries the leeches (Japanese only),
// and the payoff row ("You can watch <title>") stays off while
// TODAY_PAYOFF_ENABLED is false - and when on, is one row, never above the
// reviews.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { RecentItem } from "@/features/coverage/itemCoverage";
import {
  LEECHES_HREF,
  TODAY_PAYOFF_ENABLED,
  orderToday,
  parsePayoff,
  parseRecentItems,
  payoffRow,
  resumeCoverage,
  type PayoffPlan,
  type ReviewCounts,
  type TodayFacts,
} from "./orderToday";

const reviews = (over: Partial<ReviewCounts> = {}): ReviewCounts => ({
  due: 12,
  total: 300,
  newCards: 0,
  next24h: 0,
  byDeck: { words: 12 },
  ...over,
});

const facts = (over: Partial<TodayFacts> = {}): TodayFacts => ({
  reviews: reviews(),
  reviewsError: false,
  path: null,
  resume: null,
  reviewHref: "/japanese/flashcards",
  ...over,
});

const URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

const item = (over: Partial<RecentItem>): RecentItem => ({
  contentType: "video",
  contentId: "yt:dQw4w9WgXcQ",
  label: "A video",
  pct: 90.6,
  seenPct: null,
  prevPct: null,
  at: "2026-12-08T10:00:00Z",
  ...over,
});

const PLAN: PayoffPlan = {
  contentType: "video",
  contentId: "yt:abcdefghijk",
  label: "となりのトトロ 予告",
  lang: "ja",
  fromPct: 62.2,
  toPct: 91.4,
};

describe("resume row: how much of the video you understand", () => {
  test("matches the resume video by its YouTube id, newest row first", () => {
    const items = [
      item({ contentId: "yt:other123456", pct: 40 }),
      item({ pct: 90.6, prevPct: 86.2 }),
      item({ pct: 70, prevPct: 60 }), // an older measurement of the same video
    ];
    assert.deepEqual(resumeCoverage(items, URL), { knownPct: 91, knownDelta: 4.4 });
    // a bare id (rows from before the yt: prefix) matches too
    assert.deepEqual(resumeCoverage([item({ contentId: "dQw4w9WgXcQ", pct: 88 })], `https://youtu.be/dQw4w9WgXcQ`), {
      knownPct: 88,
      knownDelta: null,
    });
  });

  test("never measured, other content types, or nothing to resume: no number", () => {
    assert.equal(resumeCoverage([item({ contentId: "yt:other123456" })], URL), null);
    assert.equal(resumeCoverage([item({ contentType: "book", contentId: "book:dQw4w9WgXcQ" })], URL), null);
    assert.equal(resumeCoverage(null, URL), null);
    assert.equal(resumeCoverage([item({})], null), null);
  });

  test("a drop is not shown as a delta (declaring a word unknown is never punished)", () => {
    assert.deepEqual(resumeCoverage([item({ pct: 80, prevPct: 85 })], URL), { knownPct: 80, knownDelta: null });
  });

  test("the subtitle appends the % known and a muted gain", () => {
    const resume = { title: "A video", href: "/text-parser", pct: 42, knownPct: 91, knownDelta: 4 };
    const row = orderToday(facts({ resume })).find((i) => i.kind === "resume");
    assert.equal(row?.subtitle, "42% watched · 91% of words known (+4)");
    const fromHistory = orderToday(facts({ resume: { ...resume, pct: null, knownDelta: null } })).find((i) => i.kind === "resume");
    assert.equal(fromHistory?.subtitle, "91% of words known");
    const unmeasured = orderToday(facts({ resume: { title: "A video", href: "/text-parser", pct: 42 } })).find((i) => i.kind === "resume");
    assert.equal(unmeasured?.subtitle, "42% watched");
  });

  test("parseRecentItems keeps rows with a pct and a content id", () => {
    assert.equal(parseRecentItems({}), null);
    const rows = parseRecentItems({ items: [item({}), { contentId: "x" }, null, { pct: 3 }] });
    assert.equal(rows?.length, 1);
  });
});

describe("reviews row: the leeches", () => {
  test("Japanese: a muted '· 4 tricky' tail that opens the leech clusters", () => {
    const row = orderToday(facts({ lang: "ja", reviews: reviews({ leeches: 4 }) }))[0];
    assert.equal(row.kind, "reviews");
    assert.equal(row.subtitle, "Vocabulary 12 · 4 tricky");
    assert.deepEqual(row.subtitleLink, { text: "4 tricky", href: LEECHES_HREF });
  });

  test("no language or no leeches: no tail", () => {
    for (const lang of [undefined] as const) {
      const row = orderToday(facts({ lang, reviews: reviews({ leeches: 4 }) }))[0];
      assert.equal(row.subtitle, "Vocabulary 12");
      assert.equal(row.subtitleLink, undefined);
    }
    assert.equal(orderToday(facts({ lang: "ja", reviews: reviews({ leeches: 0 }) }))[0].subtitleLink, undefined);
  });
});

describe("payoff row (owner decision 2)", () => {
  test("ships switched off", () => {
    assert.equal(TODAY_PAYOFF_ENABLED, false);
  });

  test("never renders while the flag is false, whatever the facts", () => {
    for (const r of [reviews(), reviews({ due: 0 }), null]) {
      const kinds = orderToday(facts({ reviews: r, payoff: PLAN })).map((i) => i.kind);
      assert.ok(!kinds.includes("payoff"), `payoff rendered with ${JSON.stringify(r)}`);
    }
  });

  test("when on: one row right after the reviews, never above them", () => {
    const items = orderToday(
      facts({
        reviews: reviews(),
        payoff: PLAN,
        path: { unitId: "u1", title: "Greetings", minutes: 5, href: "/learn/u1" },
      }),
      { payoffEnabled: true },
    );
    const kinds = items.map((i) => i.kind);
    assert.deepEqual(kinds, ["reviews", "payoff", "path"]);
    assert.equal(kinds.filter((k) => k === "payoff").length, 1);
  });

  test("when on with nothing due: below the caught-up status row", () => {
    const kinds = orderToday(facts({ reviews: reviews({ due: 0, byDeck: {} }), payoff: PLAN }), { payoffEnabled: true }).map((i) => i.kind);
    assert.deepEqual(kinds, ["caughtUp", "payoff"]);
  });

  test("says what you can now follow, from where to where, through contentHref", () => {
    const row = payoffRow(PLAN);
    assert.equal(row.title, "You can watch");
    assert.deepEqual(row.name, { text: "となりのトトロ 予告", lang: "ja" });
    assert.equal(row.subtitle, "62% → 91% known");
    assert.equal(row.action, "Watch");
    assert.match(row.href, /^\/text-parser\?type=youtube&url=https:\/\/www\.youtube\.com\/watch\?v=abcdefghijk&lang=ja$/);

    const book = payoffRow({ ...PLAN, contentType: "reading", contentId: "reading:momotaro", label: null, fromPct: null });
    assert.equal(book.title, "You can read this now");
    assert.equal(book.name, undefined);
    assert.equal(book.subtitle, "91% known");
    assert.equal(book.action, "Read");
    assert.equal(book.href, "/japanese/reading/momotaro");
  });

  test("parsePayoff: one completed plan, or none", () => {
    assert.equal(parsePayoff({}), null);
    assert.deepEqual(parsePayoff({ plans: [] }), { plan: null });
    assert.deepEqual(
      parsePayoff({
        plans: [
          {
            contentType: "video",
            contentId: "yt:abcdefghijk",
            label: " Title ",
            // a server-build Korean plan falls back to Japanese
            lang: "ko",
            pctAtPlan: 62,
            projectedPct: 90,
            pctAtCompletion: null,
          },
        ],
      }),
      { plan: { contentType: "video", contentId: "yt:abcdefghijk", label: "Title", lang: "ja", fromPct: 62, toPct: 90 } },
    );
  });
});
