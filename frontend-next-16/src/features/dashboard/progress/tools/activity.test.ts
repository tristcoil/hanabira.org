import assert from "node:assert/strict";
import { test } from "node:test";
import {
  activityTitle,
  activityWhen,
  formatMinutes,
  kindTotals,
  learningActivities,
  parseActivities,
  parseBreakdown,
  type Activity,
} from "./activity";

const row = (type: string, timestamp: string, title = "x"): Activity => ({ type, icon: "", title, description: "", timestamp });

// 15:00 in Prague on Oct 23 2026 (13:00 UTC)
const now = new Date("2026-10-23T13:00:00Z");

test("day rows say the day, never hours since UTC midnight", () => {
  assert.equal(activityWhen(row("card_flip", "2026-10-23T00:00:00+00:00"), now), "Today");
  assert.equal(activityWhen(row("vocab_known", "2026-10-22T00:00:00+00:00"), now), "Yesterday");
  assert.equal(activityWhen(row("card_flip", "2026-10-13"), now), "Oct 13");
});

test("timed rows are relative, and naive server times are UTC", () => {
  assert.equal(activityWhen(row("mined_word", "2026-10-23T12:55:00+00:00"), now), "5 min ago");
  // a naive datetime from flask is UTC, so 10:00 is 3 h before 13:00Z, wherever the viewer is
  assert.equal(activityWhen(row("subtitle_download", "2026-10-23T10:00:00"), now), "3 h ago");
  assert.equal(activityWhen(row("subtitle_download", "2026-10-23T13:30:00Z"), now), "just now");
  assert.equal(activityWhen(row("mined_word", "2026-10-22T08:00:00Z"), now), "Yesterday");
  assert.equal(activityWhen(row("mined_word", ""), now), "");
});

test("the timeline leaves out page-load login rows and names flips as flips", () => {
  const list = [row("login", "2026-10-23"), row("card_flip", "2026-10-23", "Reviewed 40 cards"), row("mined_word", "2026-10-23")];
  assert.deepEqual(
    learningActivities(list).map((a) => a.type),
    ["card_flip", "mined_word"],
  );
  assert.equal(activityTitle(list[1]), "40 cards flipped");
  assert.equal(activityTitle(row("card_flip", "", "Reviewed 1 cards")), "1 card flipped");
  assert.equal(activityTitle(row("mined_word", "", "Marked '猫' as known")), "Marked '猫' as known");
});

test("activities shape guard", () => {
  assert.equal(parseActivities({ activities: [], error: "down" })?.length, 0);
  assert.equal(parseActivities({ error: "down" }), null);
  assert.equal(parseActivities({ activities: [{ title: "" }, null, { title: "ok", type: 3 }] })?.[0].type, "");
});

test("time by kind keeps each kind's unit and skips empty kinds", () => {
  const breakdown = parseBreakdown({
    breakdown: {
      vocabulary: { count: 1240, duration: 0 },
      grammar: { count: 0, duration: 0 },
      listening: { count: 6, duration: 130 },
      reading: { count: 2, duration: 0 },
      srs: { count: 1, duration: 0 },
    },
  });
  assert.ok(breakdown);
  assert.deepEqual(
    kindTotals(breakdown).map((k) => `${k.label} ${k.value}`),
    ["Listening 2 h 10 min", "Reading 2 days", "Vocabulary 1,240 items", "Kanji SRS 1 item"],
  );
  assert.equal(parseBreakdown({ error: "x" }), null);
  // a missing kind reads as zero
  assert.deepEqual(parseBreakdown({ breakdown: {} })?.srs, { count: 0, duration: 0 });
});

test("minutes", () => {
  assert.equal(formatMinutes(45), "45 min");
  assert.equal(formatMinutes(120), "2 h");
  assert.equal(formatMinutes(250), "4 h 10 min");
});
