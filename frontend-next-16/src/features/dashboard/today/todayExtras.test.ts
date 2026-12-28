import assert from "node:assert/strict";
import { test } from "node:test";
import { parseLevelResponse, utcDay, weeklyDelta } from "@/hooks/useLevel";
import { japaneseGlance } from "./WeekGlance";
import { bestOf, learningWords, localDay } from "@/components/TodaysSentence";
import { debtEndpoint, parseDebt } from "@/components/ComprehensionDebtCard";

const NOW = new Date("2026-10-23T09:00:00Z");

test("useLevel: the old fields are unchanged and the week comes from the same response", () => {
  const raw = {
    snapshots: [
      { date: "2026-10-14", pct: 70.9, knownWords: 1150, level: 12 },
      { date: "2026-10-15", pct: 71.7, knownWords: 1201, level: 12 },
      { date: "2026-10-16", pct: 71.8, knownWords: 1210, level: 12 },
      { date: "2026-10-22", pct: 72.4, knownWords: 1250, level: 12 },
    ],
    latest: 72.4,
    delta7d: 0.7000000001,
    total: 4,
    level: 12,
    peakLevel: 12,
    knownWords: 1250,
    provenWords: 1180,
    toNextLevel: 660,
  };
  assert.deepEqual(parseLevelResponse(raw, NOW), {
    level: 12,
    peakLevel: 12,
    provenWords: 1180,
    knownWords: 1250,
    toNextLevel: 660,
    coveragePct: 72.4,
    coverageDelta7d: 0.7,
    // the snapshot 7 days back (Oct 16), not the older one in a wider window
    knownDelta7d: 40,
  });
  // before the first snapshot there is no level at all
  assert.equal(parseLevelResponse({ snapshots: [], latest: null, delta7d: null, level: null }, NOW), null);
  assert.equal(parseLevelResponse({ error: "Failed" }, NOW), null);
  // an older server without the window fields still parses (fields may be missing)
  const old = parseLevelResponse({ level: 3, peakLevel: 4 }, NOW)!;
  assert.equal(old.peakLevel, 4);
  assert.equal(old.knownWords, null);
  assert.equal(old.coveragePct, null);
  assert.equal(old.knownDelta7d, null);
});

test("weeklyDelta: one rule for every weekly number, whatever window was fetched", () => {
  assert.equal(utcDay(NOW, -7), "2026-10-16");
  assert.equal(utcDay(NOW, -8), "2026-10-15");
  const rows = [
    { date: "2026-09-01", known: 10 },
    { date: "2026-10-15", known: 30 },
    { date: "2026-10-16", known: 35 },
    { date: "2026-10-23", known: 66 },
  ];
  assert.equal(weeklyDelta(rows, "known", 66, NOW), 31);
  // only the 8-day-old snapshot: still a week back
  assert.equal(weeklyDelta(rows.filter((r) => r.date !== "2026-10-16"), "known", 66, NOW), 36);
  // nothing 7 or 8 days back: no weekly number (a 180-day window must not pick Sept 1)
  assert.equal(weeklyDelta([rows[0], rows[3]], "known", 66, NOW), null);
  assert.equal(weeklyDelta("nope", "known", 66, NOW), null);
  assert.equal(weeklyDelta(rows, "known", null, NOW), null);
});

test("WeekGlance (ja): honest wording, the gain highlighted, nothing before a known word", () => {
  const base = { level: 12, peakLevel: 12, provenWords: 1180, knownWords: 1250, toNextLevel: 660 };
  assert.deepEqual(japaneseGlance({ ...base, coveragePct: 72.4, coverageDelta7d: 0.7, knownDelta7d: 49 }), {
    label: "This week",
    value: "+49 words known",
    growing: true,
    detail: "72.4% of what's said in our Japanese videos is in words you know (+0.7)",
  });
  assert.deepEqual(japaneseGlance({ ...base, coveragePct: 72.4, coverageDelta7d: -0.3, knownDelta7d: 0 }), {
    label: "This week",
    value: "no new words known yet",
    growing: false,
    detail: "72.4% of what's said in our Japanese videos is in words you know (-0.3)",
  });
  // under a week of history: the total, no weekly claim
  assert.deepEqual(japaneseGlance({ ...base, coveragePct: 12, coverageDelta7d: null, knownDelta7d: null }), {
    label: "So far",
    value: "1,250 words known",
    growing: false,
    detail: "12.0% of what's said in our Japanese videos is in words you know",
  });
  assert.equal(japaneseGlance({ ...base, knownWords: 0, coveragePct: 0 }), null);
  assert.equal(japaneseGlance({ ...base, coveragePct: null }), null);
  assert.equal(japaneseGlance(null), null);
});

test("Today's sentence: only reviewed cards count as words you're learning", () => {
  const queue = {
    due: 4,
    cards: [
      { collection: "words", card: { vocabulary_original: "約束", srs_stage: 3, next_review_at: "2026-10-22T00:00:00" } },
      { collection: "words", card: { vocabulary_original: "危ない", difficulty: "hard" } },
      // the new-card top-up: never studied
      { collection: "words", card: { vocabulary_original: "猫", difficulty: "unknown" } },
      { collection: "words", card: { vocabulary_original: "約束", srs_stage: 3 } },
    ],
  };
  assert.deepEqual(learningWords(queue), ["約束", "危ない"]);
  assert.throws(() => learningWords({ error: "Failed to build review queue" }));
});

test("Today's sentence: the most comprehensible i+1 sentence, never more than one other unknown", () => {
  const s = (original: string, unknownCount: number) => ({ original, english: null, audio: null, unknownCount });
  assert.equal(bestOf([s("a", 3), s("b", 2)]), null);
  assert.equal(bestOf([s("a", 1), s("b", 0), s("c", 1)])?.original, "b");
  const tie = bestOf([s("a", 1), s("b", 1), s("c", 2)]);
  assert.ok(tie && ["a", "b"].includes(tie.original));
  assert.equal(localDay(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
});

test("Media words: the study language goes to the API, malformed rows are dropped", () => {
  assert.equal(debtEndpoint("ja"), "/f-api/v1/comprehension-debt?lang=jp&limit=20");
  assert.deepEqual(
    parseDebt({
      words: [
        { word: "結局", encounters: 23, sources: 4, topSource: "video" },
        { word: "", encounters: 3 },
        { word: "やっぱり", encounters: "many" },
        { word: "雰囲気", encounters: 12.4 },
      ],
      generatedAt: "x",
    }),
    [
      { word: "結局", encounters: 23, sources: 4, topSource: "video" },
      { word: "雰囲気", encounters: 12, sources: 1, topSource: "" },
    ],
  );
  assert.equal(parseDebt({ error: "boom" }), null);
});
