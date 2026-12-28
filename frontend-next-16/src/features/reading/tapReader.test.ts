/**
 * Tap-reader kit keys (P3). Run: npx tsx --test src/features/reading/tapReader.test.ts
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { countWords, tapWordKey } from "./useTapReader";

test("words are keyed by dictionary form", () => {
  assert.equal(tapWordKey({ text: "食べた", dict: "食べる", kana: "たべた" }, "ja"), "食べる");
  assert.equal(tapWordKey({ text: "猫" }, "ja"), "猫");
});

test("countWords aggregates occurrences and skips blanks", () => {
  assert.deepEqual(countWords(["猫", "犬", "猫", ""]), [["猫", 2], ["犬", 1]]);
});
