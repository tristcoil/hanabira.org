import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addDays,
  buildMarks,
  dayKeyOf,
  dayState,
  daysBetween,
  formatDay,
  isoWeekday,
  parseDayKey,
  parseServerTime,
  recentWeeks,
  todayKey,
  weekDays,
  weekStart,
  weekTally,
  weeksBetween,
} from "./localDate";

test("day keys are the server's UTC day, wherever the viewer is", () => {
  // 20:00 in Tokyo on Oct 22 is 11:00 UTC on Oct 22; 07:00 in Tokyo on Oct 23 is still Oct 22 in UTC
  assert.equal(dayKeyOf(new Date("2026-10-22T20:00:00+09:00")), "2026-10-22");
  assert.equal(dayKeyOf(new Date("2026-10-23T07:00:00+09:00")), "2026-10-22");
  // 21:00 in New York on Oct 22 is already Oct 23 in UTC, as the server stores it
  assert.equal(dayKeyOf(new Date("2026-10-22T21:00:00-04:00")), "2026-10-23");
  assert.equal(todayKey(new Date("2026-01-01T00:00:00Z")), "2026-01-01");
});

test("date-only strings are parsed as calendar days, padded, and validated", () => {
  assert.equal(parseDayKey("2026-10-23"), "2026-10-23");
  assert.equal(parseDayKey("2026-9-5"), "2026-09-05");
  assert.equal(parseDayKey(" 2026-10-03 "), "2026-10-03");
  assert.equal(parseDayKey("2026-02-30"), null);
  assert.equal(parseDayKey("2026-13-01"), null);
  assert.equal(parseDayKey("2026-10-23T10:00:00"), null);
  assert.equal(parseDayKey(20261023), null);
  assert.equal(parseDayKey(null), null);
});

test("day arithmetic crosses months, years and DST changes without drifting", () => {
  assert.equal(addDays("2026-10-31", 1), "2026-11-01");
  assert.equal(addDays("2026-01-01", -1), "2025-12-31");
  // Europe's clocks change on Oct 25 2026; UTC keys must not lose or repeat a day
  assert.deepEqual(
    Array.from({ length: 4 }, (_, i) => addDays("2026-10-24", i)),
    ["2026-10-24", "2026-10-25", "2026-10-26", "2026-10-27"],
  );
  assert.equal(daysBetween("2026-10-01", "2026-10-23"), 22);
  assert.equal(daysBetween("2026-10-23", "2026-10-01"), -22);
});

test("weeks are ISO weeks, Monday first, like the server's weekly streak", () => {
  assert.equal(isoWeekday("2026-10-19"), 0); // Monday
  assert.equal(isoWeekday("2026-10-25"), 6); // Sunday
  assert.equal(weekStart("2026-10-25"), "2026-10-19");
  assert.equal(weekStart("2026-10-19"), "2026-10-19");
  assert.deepEqual(weekDays("2026-10-23"), [
    "2026-10-19",
    "2026-10-20",
    "2026-10-21",
    "2026-10-22",
    "2026-10-23",
    "2026-10-24",
    "2026-10-25",
  ]);
});

test("recent weeks end with the current week, oldest first", () => {
  const weeks = recentWeeks("2026-10-23", 3);
  assert.deepEqual(weeks, ["2026-10-05", "2026-10-12", "2026-10-19"]);
  assert.deepEqual(weeksBetween("2026-01-01", "2026-01-12"), ["2025-12-29", "2026-01-05", "2026-01-12"]);
});

test("formatting uses fixed English names and never shifts the day", () => {
  assert.equal(formatDay("2026-10-22"), "Thu 22 Oct");
  assert.equal(formatDay("2026-10-13", "short"), "Oct 13");
  assert.equal(formatDay("2026-10-13", "long"), "13 Oct 2026");
  assert.equal(formatDay("2024-05-02", "month"), "May 2024");
});

test("server times: naive datetimes are UTC, offsets are honoured, dates are UTC midnight", () => {
  assert.equal(parseServerTime("2026-10-22T09:30:00")?.toISOString(), "2026-10-22T09:30:00.000Z");
  assert.equal(parseServerTime("2026-10-22T09:30:00.123456")?.toISOString(), "2026-10-22T09:30:00.123Z");
  assert.equal(parseServerTime("2026-10-22T09:30:00+00:00")?.toISOString(), "2026-10-22T09:30:00.000Z");
  assert.equal(parseServerTime("2026-10-22T18:30:00+09:00")?.toISOString(), "2026-10-22T09:30:00.000Z");
  assert.equal(parseServerTime("2026-10-22")?.toISOString(), "2026-10-22T00:00:00.000Z");
  assert.equal(parseServerTime(""), null);
  assert.equal(parseServerTime("yesterday"), null);
  assert.equal(parseServerTime(undefined), null);
});

const today = "2026-10-23"; // a Friday

test("day states: activity first, then repair, freeze and vacation; missed only after the first day", () => {
  const marks = buildMarks(
    {
      logins: [
        { date: "2026-10-10", count: 2 },
        { date: "2026-10-20", count: 1 },
        { date: "2026-10-21", count: 3 },
      ],
      repairedDates: ["2026-10-19"],
      freezeDates: ["2026-10-22", "2026-10-21"],
      vacations: [],
    },
    today,
  );
  assert.equal(marks.first, "2026-10-10");
  assert.equal(dayState("2026-10-21", marks, today), "active"); // active beats the freeze on the same day
  assert.equal(dayState("2026-10-19", marks, today), "repaired");
  assert.equal(dayState("2026-10-22", marks, today), "frozen");
  assert.equal(dayState("2026-10-15", marks, today), "missed");
  assert.equal(dayState("2026-10-01", marks, today), "before");
  assert.equal(dayState(today, marks, today), "pending");
  assert.equal(dayState("2026-10-24", marks, today), "future");
});

test("vacation days follow the server: from the day it was planned, credited only once arrived", () => {
  const marks = buildMarks(
    {
      logins: [{ date: "2026-10-01", count: 1 }],
      repairedDates: [],
      freezeDates: [],
      vacations: [
        // planned on Oct 18 for Oct 15-20: Oct 15-17 were never covered
        { start: "2026-10-15", end: "2026-10-20", created: "2026-10-18" },
        // running through next week
        { start: "2026-10-22", end: "2026-10-26", created: "2026-10-01" },
      ],
    },
    today,
  );
  assert.equal(dayState("2026-10-16", marks, today), "missed");
  assert.equal(dayState("2026-10-18", marks, today), "vacation");
  assert.equal(dayState("2026-10-20", marks, today), "vacation");
  assert.equal(dayState(today, marks, today), "vacation");
  assert.equal(dayState("2026-10-25", marks, today), "planned");
  assert.equal(dayState("2026-10-27", marks, today), "future");
  assert.equal(marks.vacation.has("2026-10-25"), false);
});

test("a corrupt vacation cannot run away", () => {
  const marks = buildMarks(
    { logins: [], repairedDates: [], freezeDates: [], vacations: [{ start: "2000-01-01", end: "2026-10-23", created: null }] },
    today,
  );
  assert.ok(marks.vacation.size <= 400);
});

test("unreadable dates from the server are ignored", () => {
  const marks = buildMarks(
    { logins: [{ date: "nope", count: 1 }, { date: "2026-10-2", count: 1 }], repairedDates: ["2026-02-30"], freezeDates: [] },
    today,
  );
  assert.deepEqual([...marks.active], ["2026-10-02"]);
  assert.equal(marks.repaired.size, 0);
});

test("a week's tally counts active and protected days up to today only", () => {
  const marks = buildMarks(
    {
      logins: [
        { date: "2026-10-19", count: 1 },
        { date: "2026-10-20", count: 1 },
        { date: "2026-10-23", count: 1 },
      ],
      repairedDates: [],
      freezeDates: ["2026-10-21"],
      vacations: [{ start: "2026-10-24", end: "2026-10-25", created: "2026-10-20" }],
    },
    today,
  );
  assert.deepEqual(weekTally("2026-10-19", marks, today), { monday: "2026-10-19", active: 3, protectedDays: 1, elapsed: 5 });
});
