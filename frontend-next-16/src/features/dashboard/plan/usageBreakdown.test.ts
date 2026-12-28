import assert from "node:assert/strict";
import { test } from "node:test";
import { dailyUses, featureName, parseBreakdown, parseHistory, summarizeBreakdown } from "./usageBreakdown";

test("history: one point per UTC day up to today, missing days are 0, the cached series is gone", () => {
  const raw = {
    dailyData: [
      { date: "2026-10-21", total: 7, standard: 4, heavy: 1, cached: 2 },
      { date: "2026-10-23", total: 3, standard: 3, heavy: 0, cached: 0 },
      { date: "nonsense", total: 9 },
      { date: "2026-10-22", total: "4" },
    ],
  };
  const byDay = parseHistory(raw)!;
  const series = dailyUses(byDay, 4, Date.parse("2026-10-23T22:30:00Z"));
  assert.deepEqual(series, [
    { date: "2026-10-20", uses: 0 },
    { date: "2026-10-21", uses: 7 },
    { date: "2026-10-22", uses: 0 },
    { date: "2026-10-23", uses: 3 },
  ]);
  assert.equal(parseHistory({}), null);
  assert.equal(parseHistory({ dailyData: "x" }), null);
});

test("endpoint paths become feature names; unknown ones are 'Other AI tools'", () => {
  assert.equal(featureName("/v1/translate"), "Translations");
  assert.equal(featureName("/v1/translate-side-by-side"), "Translations");
  assert.equal(featureName("/v1/flashcard-synonyms"), "Synonyms");
  assert.equal(featureName("/subtitle/segment"), "Smart subtitle splitting");
  assert.equal(featureName("/v1/manga-ocr-gate"), "Manga page text recognition");
  assert.equal(featureName("/v1/something-new"), "Other AI tools");
});

test("shares are over the period's own total, not the all-time counter", () => {
  // the server would say 1% each here: it divides by 5,000 lifetime calls
  const raw = {
    endpoints: [
      { endpoint: "translate", fullPath: "/v1/translate", count: 30, percentage: 1 },
      { endpoint: "grammar", fullPath: "/v1/grammar", count: 10, percentage: 0 },
    ],
  };
  const { rows, total } = summarizeBreakdown(parseBreakdown(raw)!);
  assert.equal(total, 40);
  assert.deepEqual(rows.map((r) => [r.label, r.count, r.percent]), [["Translations", 30, 75], ["Grammar explanations", 10, 25]]);
});

test("endpoints of one feature are added up, the tail is folded into 'Other AI tools', the total counts everything", () => {
  const endpoints = [
    { path: "/v1/translate", count: 5 },
    { path: "/v1/translate-to-english", count: 5 },
    { path: "/v1/grammar", count: 4 },
    { path: "/v1/synonyms", count: 3 },
    { path: "/v1/idioms", count: 2 },
    { path: "/v1/unknown-thing", count: 1 },
  ];
  const { rows, total } = summarizeBreakdown(endpoints, 2);
  assert.equal(total, 20);
  assert.deepEqual(rows.map((r) => [r.label, r.count]), [["Translations", 10], ["Grammar explanations", 4], ["Other AI tools", 6]]);
  assert.equal(rows.reduce((sum, r) => sum + r.count, 0), total);
});

test("a bad payload is rejected; bad rows are skipped", () => {
  assert.equal(parseBreakdown({}), null);
  assert.equal(parseBreakdown(null), null);
  assert.deepEqual(parseBreakdown({ endpoints: [{ fullPath: "/v1/grammar", count: "3" }, { count: 2 }, { fullPath: "/v1/grammar", count: 2 }] }), [
    { path: "/v1/grammar", count: 2 },
  ]);
  assert.deepEqual(summarizeBreakdown([]), { rows: [], total: 0 });
});
