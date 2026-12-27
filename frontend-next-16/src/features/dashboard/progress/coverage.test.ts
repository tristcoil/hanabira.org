import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCoverageHistory, parseKnownSnapshots, weeklyChange } from "./coverage";

test("coverage history: a well-formed body, sorted, with unreadable rows dropped", () => {
  const parsed = parseCoverageHistory({
    snapshots: [
      { date: "2026-10-22", pct: 72.4, knownWords: 1250 },
      { date: "2026-10-15", pct: 71.7, knownWords: 1201 },
      { date: "bad", pct: 1 },
      { date: "2026-10-16", pct: "71" },
    ],
    latest: 72.4,
    delta7d: 0.7,
    level: 12,
    peakLevel: 12,
    knownWords: 1250,
    provenWords: 900,
    toNextLevel: 660,
  });
  assert.ok(parsed);
  assert.deepEqual(
    parsed.snapshots.map((s) => s.date),
    ["2026-10-15", "2026-10-22"],
  );
  assert.equal(parsed.latest, 72.4);
  assert.equal(parsed.toNextLevel, 660);
});

test("coverage history: zero is a number, not a missing value", () => {
  const parsed = parseCoverageHistory({ snapshots: [{ date: "2026-10-23", pct: 0, knownWords: 0 }], latest: 0, delta7d: null });
  assert.ok(parsed);
  assert.equal(parsed.latest, 0);
  assert.equal(parsed.snapshots[0].pct, 0);
  assert.equal(parsed.level, null);
});

test("coverage history: an error body is rejected", () => {
  assert.equal(parseCoverageHistory({ error: "Failed" }), null);
  assert.equal(parseCoverageHistory(null), null);
  assert.equal(parseCoverageHistory("oops"), null);
});

test("weekly change uses the newest value on or before a week ago", () => {
  const rows = [
    { date: "2026-10-14", value: 1180 },
    { date: "2026-10-16", value: 1201 },
    { date: "2026-10-20", value: 1230 },
    { date: "2026-10-23", value: 1250 },
  ];
  // a week before Oct 23 is Oct 16
  assert.equal(weeklyChange(rows, "2026-10-23"), 49);
  // nothing that old yet
  assert.equal(weeklyChange(rows.slice(2), "2026-10-23"), null);
  assert.equal(weeklyChange([], "2026-10-23"), null);
  // fractional values keep one decimal
  assert.equal(weeklyChange([{ date: "2026-10-01", value: 71.7 }, { date: "2026-10-23", value: 72.4 }], "2026-10-23"), 0.7);
  // rows without a value are skipped
  assert.equal(weeklyChange([{ date: "2026-10-01", value: null }, { date: "2026-10-23", value: 5 }], "2026-10-23"), null);
});

test("knowledge snapshots", () => {
  assert.deepEqual(parseKnownSnapshots({ snapshots: [{ date: "2026-10-23", known: 4120, learning: 3 }, { date: "x", known: 1 }] }), [
    { date: "2026-10-23", known: 4120 },
  ]);
  assert.equal(parseKnownSnapshots({ error: "nope" }), null);
});
