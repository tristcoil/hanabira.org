import { test } from "node:test";
import assert from "node:assert/strict";
import { exposurePatch, lessonEvidenceAllowed, EXPOSURE_FLIPS } from "./exposure";

test("a new card gets the flips, the row's level and batch tag", () => {
  const p = exposurePatch(undefined, { sTag: "100" }, "JLPT_N5", 0);
  assert.equal(p.flipCount, EXPOSURE_FLIPS);
  assert.equal(p.jlptLevel, "JLPT_N5");
  assert.equal(p.sTag, "100");
});

test("an existing card keeps its own level and batch tag", () => {
  const p = exposurePatch({ flipCount: 5, jlptLevel: "JLPT_N4", sTag: "300" }, { sTag: "100", level: "JLPT_N5" }, "JLPT_N5", 0);
  assert.equal(p.flipCount, 5 + EXPOSURE_FLIPS);
  assert.equal(p.jlptLevel, "JLPT_N4");
  assert.equal(p.sTag, "300");
});

test("a row's own level beats the unit fallback", () => {
  assert.equal(exposurePatch(undefined, { sTag: "1", level: "JLPT_N4" }, "JLPT_N5", 0).jlptLevel, "JLPT_N4");
});

test("evidence gate: Japanese words and kanji", () => {
  assert.ok(lessonEvidenceAllowed("word:食べる", "ja"));
  assert.ok(lessonEvidenceAllowed("kanji:日", "ja"));
  assert.ok(!lessonEvidenceAllowed("cloze:x", "ja"));
  assert.ok(!lessonEvidenceAllowed("grammar:x", "ja"));
});
