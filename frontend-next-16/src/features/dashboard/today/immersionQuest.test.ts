import assert from "node:assert/strict";
import { test } from "node:test";
import { immersionNote } from "./TodayChecklist";
import { IMMERSION_WORDS_TARGET, immersionDone, parseEncountersToday } from "@/features/quest/useDailyQuest";

const items = [{ id: "immersion" as const, done: false, label: "Immersion", href: "/epub-reader" }];

test("parseEncountersToday reads the distinct-word count", () => {
  assert.equal(parseEncountersToday({ words: ["結局", "場合"], count: 140, sources: {} }), 140);
  assert.equal(parseEncountersToday({ words: ["結局", "場合"] }), 2);
  assert.equal(parseEncountersToday({ count: -3 }), 0);
  assert.equal(parseEncountersToday(null), null);
  assert.equal(parseEncountersToday({ error: "nope" }), null);
});

test("immersion is done by the device signal or 50 words met on any device", () => {
  assert.equal(immersionDone(true, null), true);
  assert.equal(immersionDone(false, null), false);
  assert.equal(immersionDone(false, IMMERSION_WORDS_TARGET - 1), false);
  assert.equal(immersionDone(false, IMMERSION_WORDS_TARGET), true);
});

test("the checklist note says how many words were met today", () => {
  assert.equal(immersionNote({ items, immersionWords: 140 }), "Met 140 words today");
  assert.equal(immersionNote({ items, immersionWords: 1 }), "Met 1 word today");
  assert.equal(immersionNote({ items, immersionWords: 0 }), null);
  assert.equal(immersionNote({ items, immersionWords: null }), "Immersion is counted on this device.");
  assert.equal(immersionNote({ items: [], immersionWords: 140 }), null);
});
