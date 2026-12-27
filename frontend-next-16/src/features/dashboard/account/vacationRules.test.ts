import assert from "node:assert/strict";
import { test } from "node:test";
import {
  actionOn,
  addDays,
  creditedDays,
  daysInclusive,
  earliestStart,
  formatRange,
  localDayKey,
  normalizeDay,
  parseVacations,
  planProblem,
  statusOn,
  utcDayKey,
} from "./vacationRules";

const TODAY = "2026-10-23";

test("day keys are zero-padded and validated", () => {
  assert.equal(normalizeDay("2026-9-5"), "2026-09-05");
  assert.equal(normalizeDay(" 2026-10-23 "), "2026-10-23");
  assert.equal(normalizeDay("2026-02-30"), null);
  assert.equal(normalizeDay("23/10/2026"), null);
  assert.equal(normalizeDay(20261023), null);
});

test("day arithmetic crosses months and years", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(daysInclusive("2026-12-28", "2027-01-04"), 8);
  assert.equal(daysInclusive("2026-10-23", "2026-10-23"), 1);
  assert.equal(daysInclusive("2026-10-24", "2026-10-23"), 0);
});

test("the server's UTC day decides status and action, not the learner's clock", () => {
  // New York, 21:00 on the 22nd local = 01:00 UTC on the 23rd
  const ny = new Date("2026-10-23T01:00:00Z");
  assert.equal(utcDayKey(ny), "2026-10-23");
  // the earliest start is never a day the server refuses (its today) nor one already over locally
  assert.equal(earliestStart(ny) >= utcDayKey(ny), true);
  assert.equal(earliestStart(ny) >= localDayKey(ny), true);
});

test("status and action follow BE1: running -> end early, starting today -> cancel, over -> none", () => {
  assert.equal(statusOn("2026-10-20", "2026-10-27", TODAY), "active");
  assert.equal(actionOn("2026-10-20", "2026-10-27", TODAY), "end_early");
  // a vacation that starts today is "active" yet removed outright
  assert.equal(statusOn(TODAY, "2026-10-30", TODAY), "active");
  assert.equal(actionOn(TODAY, "2026-10-30", TODAY), "cancel");
  assert.equal(statusOn("2026-12-28", "2027-01-04", TODAY), "upcoming");
  assert.equal(actionOn("2026-12-28", "2027-01-04", TODAY), "cancel");
  assert.equal(statusOn("2026-08-11", "2026-08-17", TODAY), "past");
  assert.equal(actionOn("2026-08-11", "2026-08-17", TODAY), null);
  // the last day itself is still running
  assert.equal(actionOn("2026-10-16", TODAY, TODAY), "end_early");
});

test("the old bare-array shape parses, with status and action derived", () => {
  const list = parseVacations(
    [
      { _id: "b", startDate: "2026-12-28", endDate: "2027-01-04" },
      { _id: "a", startDate: "2026-8-11", endDate: "2026-8-17" },
    ],
    TODAY,
  );
  assert.ok(list);
  assert.equal(list.allowance, null);
  assert.deepEqual(
    list.periods.map((p) => [p.id, p.startDate, p.status, p.action]),
    [
      ["a", "2026-08-11", "past", null],
      ["b", "2026-12-28", "upcoming", "cancel"],
    ],
  );
});

test("the server's own action wins over the derived one, and null means over", () => {
  const list = parseVacations(
    {
      periods: [
        { _id: "x", startDate: TODAY, endDate: "2026-10-30", status: "active", action: "cancel", createdAt: "2026-10-01T08:00:00" },
        { _id: "y", startDate: "2026-10-01", endDate: "2026-10-05", status: "past", action: null },
        { _id: "z", startDate: "2026-11-01", endDate: "2026-11-02", status: "upcoming", action: "something-new" },
      ],
      allowance: { maxDaysPerPeriod: 30, maxDaysPerYear: 60, windowDays: 365, daysUsedLastYear: 12, daysPlanned: 8 },
    },
    TODAY,
  );
  assert.ok(list);
  assert.deepEqual(list.allowance, { maxDaysPerPeriod: 30, maxDaysPerYear: 60, windowDays: 365, daysUsedLastYear: 12, daysPlanned: 8 });
  const byId = Object.fromEntries(list.periods.map((p) => [p.id, p]));
  assert.equal(byId.x.action, "cancel");
  assert.equal(byId.x.createdDay, "2026-10-01");
  assert.equal(byId.y.action, null);
  // an unknown action falls back to the rule rather than offering nothing
  assert.equal(byId.z.action, "cancel");
});

test("malformed bodies and periods never reach the screen", () => {
  assert.equal(parseVacations(null, TODAY), null);
  assert.equal(parseVacations({ error: "Failed" }, TODAY), null);
  const list = parseVacations([{ _id: "ok", startDate: "2026-11-01", endDate: "2026-11-02" }, { startDate: "x" }, 3, null], TODAY);
  assert.deepEqual(list?.periods.map((p) => p.id), ["ok"]);
  // a partial allowance is not shown as if it were complete
  assert.equal(parseVacations({ periods: [], allowance: { maxDaysPerPeriod: 30 } }, TODAY)?.allowance, null);
});

test("a vacation credits only days that have arrived and were planned ahead", () => {
  assert.deepEqual(creditedDays({ startDate: "2026-10-20", endDate: "2026-10-27", createdDay: "2026-10-10" }, TODAY), [
    "2026-10-20",
    "2026-10-21",
    "2026-10-22",
    "2026-10-23",
  ]);
  // backdated: days before it was planned never count
  assert.deepEqual(creditedDays({ startDate: "2026-10-18", endDate: "2026-10-21", createdDay: "2026-10-20" }, TODAY), [
    "2026-10-20",
    "2026-10-21",
  ]);
  assert.deepEqual(creditedDays({ startDate: "2026-12-28", endDate: "2027-01-04", createdDay: null }, TODAY), []);
});

test("the form refuses what the server would", () => {
  assert.equal(planProblem("", "", TODAY), "missing");
  assert.equal(planProblem("2026-10-22", "2026-10-25", TODAY), "too-early");
  assert.equal(planProblem("2026-10-25", "2026-10-24", TODAY), "order");
  assert.equal(planProblem("2026-11-01", "2026-11-30", TODAY), null);
  assert.equal(planProblem("2026-11-01", "2026-12-01", TODAY), "too-long");
  assert.equal(planProblem(TODAY, TODAY, TODAY), null);
});

test("ranges read as calendar dates, with the year only when it differs", () => {
  const now = new Date(2026, 9, 23, 12);
  assert.equal(formatRange("2026-12-28", "2027-01-04", now, "en-GB"), "28 Dec - 4 Jan 2027");
  assert.equal(formatRange("2026-10-23", "2026-10-23", now, "en-GB"), "23 Oct");
});
