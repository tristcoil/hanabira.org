// Run with: npx tsx --test src/features/grammarpoint/practiceTally.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { newTally, tallyAnswer, tallyRatio } from "@/features/grammarpoint/practiceTally";

test("a section finishes exactly once, on its last first-try answer", () => {
  let t = newTally(3);
  const fired: boolean[] = [];
  for (const correct of [true, false, true, true]) {
    const r = tallyAnswer(t, correct);
    fired.push(r.justFinished);
    t = r.next;
  }
  assert.deepEqual(fired, [false, false, true, false]);
  assert.equal(t.answered, 3);
  assert.equal(t.correct, 2);
  assert.equal(Math.round(tallyRatio(t) * 100), 67);
});

test("an empty section never finishes and rates nothing", () => {
  const t = newTally(0);
  assert.equal(tallyAnswer(t, true).justFinished, false);
  assert.equal(tallyRatio(t), 0);
});
