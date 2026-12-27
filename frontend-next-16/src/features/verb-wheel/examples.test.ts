import { test } from "node:test";
import assert from "node:assert/strict";
import { examplesFor } from "./wheel";

test("the learner's verbs lead the examples, the rest keep their order", () => {
  const plain = examplesFor("む", 99);
  assert.ok(plain.length >= 3);
  const mine = plain[plain.length - 1];
  const ranked = examplesFor("む", 99, (v) => v.kanji === mine.kanji);
  assert.equal(ranked[0].kanji, mine.kanji);
  assert.deepEqual(
    ranked.slice(1).map((v) => v.kanji),
    plain.filter((v) => v.kanji !== mine.kanji).map((v) => v.kanji)
  );
  assert.deepEqual(examplesFor("む", 3, () => false), plain.slice(0, 3));
});
