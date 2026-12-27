// Run with: npx tsx --test src/components/grammar-quiz/explain.test.ts
//
// Explain-on-miss (W2-06): which wrong answer the card is showing, per input
// mode, and that the shared config leaves the flag off.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { SentenceItem } from "@/data/grammar-quiz";
import { currentMiss } from "./explain";
import { JA_QUIZ_LANG } from "./langContext";

const sentence = (content: string | null, isCorrect: boolean): SentenceItem[] => [
  { id: "w1", type: "text", content: "猫" },
  { id: "b1", type: "blank", content: content ? { id: "x", content } : null, correctWordId: "bank1", isCorrect },
  { id: "w2", type: "text", content: "かわいい。" },
];

test("word bank: a misplaced word is the miss; an empty or correct blank is not", () => {
  assert.deepEqual(currentMiss(sentence("を", false), "bank", {}, {}), { blankId: "b1", chosen: "を" });
  assert.equal(currentMiss(sentence(null, false), "bank", {}, {}), null);
  assert.equal(currentMiss(sentence("が", true), "bank", {}, {}), null);
});

test("typing: only a checked, non-empty wrong answer is a miss", () => {
  const s = sentence(null, false);
  assert.deepEqual(currentMiss(s, "typing", { b1: true }, { b1: " を " }), { blankId: "b1", chosen: "を" });
  assert.equal(currentMiss(s, "typing", { b1: true }, { b1: "  " }), null);
  assert.equal(currentMiss(s, "typing", {}, { b1: "を" }), null);
});

test("arrange mode gives its own feedback", () => {
  assert.equal(currentMiss(sentence("を", false), "arrange", {}, {}), null);
});

test("the shared language config leaves explain-on-miss off", () => {
  assert.equal(JA_QUIZ_LANG.explainOnMiss, undefined);
});
