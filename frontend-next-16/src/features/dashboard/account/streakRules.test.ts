import assert from "node:assert/strict";
import { test } from "node:test";
import {
  creditedDaySet,
  daysToNextFreeze,
  groupGapRuns,
  parseEligibility,
  parseRepairResult,
  parseUserData,
  reconnectedRun,
  refusalKind,
} from "./streakRules";
import { addDays } from "./vacationRules";

const TODAY = "2026-10-23";
const ago = (n: number) => addDays(TODAY, -n);

test("user-data: streakFreezes is the number used, and BE1's countdown is kept", () => {
  const allowance = parseUserData({
    streakFreezes: 1,
    maxFreezes: 3,
    remainingFreezes: 2,
    longestStreak: 41,
    currentStreak: 23,
    nextMilestone: 60,
    daysToNextMilestone: 37,
  });
  assert.deepEqual(allowance, { used: 1, max: 3, remaining: 2, currentStreak: 23, nextMilestone: 60, daysToNextMilestone: 37 });
  assert.equal(daysToNextFreeze(allowance!, 23), 37);
});

test("an older server counted the freeze countdown from the best streak: recount from the current one", () => {
  // best 25, current 2: the old server said 5 days to go; 28 consecutive days are needed
  const allowance = parseUserData({ streakFreezes: 0, maxFreezes: 3, nextMilestone: 30, daysToNextMilestone: 5 });
  assert.equal(allowance?.currentStreak, null);
  assert.equal(allowance?.remaining, 3);
  assert.equal(daysToNextFreeze(allowance!, 2), 28);
});

test("user-data without an allowance is rejected", () => {
  assert.equal(parseUserData({ error: "Failed to fetch user data" }), null);
  assert.equal(parseUserData(null), null);
});

test("eligibility keeps only well-formed days", () => {
  assert.deepEqual(
    parseEligibility({ eligible: true, repairableDates: [{ date: ago(1), daysAgo: 1 }, { date: "nope", daysAgo: 2 }, null] }),
    [{ date: ago(1), daysAgo: 1 }],
  );
  assert.deepEqual(parseEligibility({ eligible: false, repairableDates: [] }), []);
  assert.equal(parseEligibility({ repairableDates: [] }), null);
});

test("missed days group into runs, newest first", () => {
  const runs = groupGapRuns([
    { date: ago(1), daysAgo: 1 },
    { date: ago(2), daysAgo: 2 },
    { date: ago(5), daysAgo: 5 },
  ]);
  assert.deepEqual(
    runs.map((r) => r.dates),
    [[ago(2), ago(1)], [ago(5)]],
  );
});

test("repairing a fresh gap reconnects the run before it into the current streak", () => {
  // studied today, missed yesterday and the day before, then 20 days in a row before that
  const credited = new Set<string>([TODAY]);
  for (let n = 3; n <= 22; n += 1) credited.add(ago(n));
  const [run] = groupGapRuns([
    { date: ago(1), daysAgo: 1 },
    { date: ago(2), daysAgo: 2 },
  ]);
  assert.deepEqual(reconnectedRun(run, credited, TODAY), { length: 23, current: true });
});

test("today not studied yet still leaves a repaired run current (the server's grace)", () => {
  const credited = new Set<string>([ago(2), ago(3)]);
  const [run] = groupGapRuns([{ date: ago(1), daysAgo: 1 }]);
  assert.deepEqual(reconnectedRun(run, credited, TODAY), { length: 3, current: true });
});

test("an older gap behind a newer one joins two runs that are not the current streak", () => {
  const credited = new Set<string>([TODAY, ago(3), ago(4), ago(6)]);
  const runs = groupGapRuns([
    { date: ago(1), daysAgo: 1 },
    { date: ago(2), daysAgo: 2 },
    { date: ago(5), daysAgo: 5 },
  ]);
  assert.deepEqual(reconnectedRun(runs[1], credited, TODAY), { length: 4, current: false });
});

test("credited days include repairs, freezes and only the vacation days that count", () => {
  const set = creditedDaySet(
    { logins: [{ date: ago(4) }], repairedDates: [ago(3)], freezeDates: ["2026-10-2"] },
    [{ id: "v", startDate: ago(2), endDate: addDays(TODAY, 5), createdDay: ago(10), status: "active", action: "end_early" }],
    TODAY,
  );
  assert.deepEqual([...set].sort(), ["2026-10-02", ago(4), ago(3), ago(2), ago(1), TODAY].sort());
});

test("a repair answer is read from a 200 and from the 400 that repaired nothing", () => {
  assert.deepEqual(parseRepairResult({ repairedDates: [ago(1)], errors: [{ date: ago(8), error: "Can only repair streaks from 1-7 days ago" }] }), {
    repaired: [ago(1)],
    refused: [{ date: ago(8), reason: "Can only repair streaks from 1-7 days ago" }],
  });
  assert.deepEqual(parseRepairResult({ error: "No dates could be repaired", details: [{ date: ago(2), error: "Already repaired" }] }), {
    repaired: [],
    refused: [{ date: ago(2), reason: "Already repaired" }],
  });
  assert.equal(parseRepairResult({ message: "ok" }), null);
});

test("only a refusal a freeze can fix offers a freeze", () => {
  assert.equal(refusalKind("Can only repair streaks from 1-7 days ago"), "freezable");
  assert.equal(refusalKind("Already has login activity"), "covered");
  assert.equal(refusalKind("Covered by vacation"), "covered");
  assert.equal(refusalKind("Before your first login"), "never");
});
