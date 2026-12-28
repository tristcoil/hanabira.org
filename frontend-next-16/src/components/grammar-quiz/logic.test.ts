// Unit tests for the grammar quiz's pure logic.
// Run with: npm run test:grammar-quiz  (node:test via tsx)

import { test } from "node:test";
import assert from "node:assert/strict";
import type { GrammarPointPayload, SentenceExercise } from "@/data/grammar-quiz";
import {
  migrateQuizId,
  normalizeAnswer,
  mergeCompleted,
  mergeAccuracy,
  srsDifficulty,
  aggregateGpResult,
  gpAccuracyPercent,
  selectWeakExercises,
  buildArrangeSegments,
  isArrangementCorrect,
} from "./logic";

const exercise = (id: string, over: Partial<SentenceExercise> = {}): SentenceExercise => ({
  id,
  hints: { english: "", romaji: "", full: "" },
  sentence: [],
  wordBank: [],
  audioSrc: "",
  ...over,
});

const gp = (id: string, exerciseIds: string[]): GrammarPointPayload => ({
  id,
  grammarPointJP: id,
  grammarPointEn: "",
  exercises: exerciseIds.map((exId) => exercise(exId)),
});

test("migrateQuizId namespaces legacy ids under N3 and keeps namespaced ids", () => {
  assert.equal(migrateQuizId("gp3"), "N3-gp3");
  assert.equal(migrateQuizId("ex5a"), "N3-ex5a");
  assert.equal(migrateQuizId("N3-gp3"), "N3-gp3");
  assert.equal(migrateQuizId("N4-ex1a"), "N4-ex1a");
});

test("normalizeAnswer applies NFKC and strips whitespace", () => {
  assert.equal(normalizeAnswer(" 遅れない ように "), "遅れないように");
  assert.equal(normalizeAnswer("ＡＢＣ１２３"), "ABC123"); // full-width -> ASCII
  assert.equal(normalizeAnswer(""), "");
});

test("mergeCompleted unions exercise lists per grammar point", () => {
  const merged = mergeCompleted(
    { "N3-gp1": ["N3-ex1"], "N3-gp2": ["N3-ex3"] },
    { "N3-gp1": ["N3-ex1", "N3-ex2"], "N3-gp9": ["N3-ex9"] }
  );
  assert.deepEqual(merged["N3-gp1"].sort(), ["N3-ex1", "N3-ex2"]);
  assert.deepEqual(merged["N3-gp2"], ["N3-ex3"]);
  assert.deepEqual(merged["N3-gp9"], ["N3-ex9"]);
});

test("mergeAccuracy keeps the better first-try result", () => {
  const merged = mergeAccuracy(
    { a: { firstTry: 1, blanks: 2 }, b: { firstTry: 2, blanks: 2 } },
    { a: { firstTry: 2, blanks: 2 }, b: { firstTry: 0, blanks: 2 }, c: { firstTry: 1, blanks: 1 } }
  );
  assert.deepEqual(merged.a, { firstTry: 2, blanks: 2 }); // remote better
  assert.deepEqual(merged.b, { firstTry: 2, blanks: 2 }); // local better
  assert.deepEqual(merged.c, { firstTry: 1, blanks: 1 }); // remote only
});

test("srsDifficulty maps first-try accuracy to ratings", () => {
  assert.equal(srsDifficulty({ firstTry: 2, blanks: 2 }), "easy");
  assert.equal(srsDifficulty({ firstTry: 1, blanks: 2 }), "medium");
  assert.equal(srsDifficulty({ firstTry: 2, blanks: 3 }), "medium");
  assert.equal(srsDifficulty({ firstTry: 0, blanks: 2 }), "hard");
  assert.equal(srsDifficulty({ firstTry: 1, blanks: 3 }), "hard");
});

test("aggregateGpResult sums attempted exercises only", () => {
  const point = gp("N3-gp1", ["e1", "e2", "e3"]);
  const accuracy = {
    e1: { firstTry: 2, blanks: 2 },
    e2: { firstTry: 0, blanks: 2 },
  };
  assert.deepEqual(aggregateGpResult(point, accuracy), { firstTry: 2, blanks: 4 });
  assert.equal(gpAccuracyPercent(point, accuracy), 50);
  assert.equal(aggregateGpResult(point, {}), null);
  assert.equal(gpAccuracyPercent(point, {}), null);
});

test("selectWeakExercises returns attempted-but-missed exercises, weakest first", () => {
  const data = {
    N3: [gp("N3-gp1", ["e1", "e2"]), gp("N3-gp2", ["e3", "e4"])],
  };
  const accuracy = {
    e1: { firstTry: 2, blanks: 2 }, // perfect - excluded
    e2: { firstTry: 1, blanks: 2 }, // 50%
    e3: { firstTry: 0, blanks: 2 }, // 0% - weakest
    // e4 unattempted - excluded
  };
  const weak = selectWeakExercises(data, accuracy);
  assert.deepEqual(weak.map((w) => w.exercise.id), ["e3", "e2"]);
  assert.deepEqual(selectWeakExercises(data, accuracy, 1).map((w) => w.exercise.id), ["e3"]);
});

test("buildArrangeSegments keeps order and merges punctuation into the previous chip", () => {
  const ex = exercise("e1", {
    sentence: [
      { id: "w1", type: "text", content: "明日は" },
      { id: "b1", type: "blank", content: null, correctWordId: "bank1", isCorrect: false },
      { id: "w2", type: "text", content: "、" },
      { id: "b2", type: "blank", content: null, correctWordId: "bank2", isCorrect: false },
      { id: "w3", type: "text", content: "。" },
    ],
    wordBank: [
      { id: "bank1", content: "早く起きて" },
      { id: "bank2", content: "学校に行く" },
      { id: "bankX", content: "distractor" },
    ],
  });
  const segments = buildArrangeSegments(ex);
  assert.deepEqual(
    segments.map((s) => s.text),
    ["明日は", "早く起きて、", "学校に行く。"]
  );
});

test("isArrangementCorrect compares by text so identical chips are interchangeable", () => {
  const segments = [
    { id: "a", text: "に" },
    { id: "b", text: "行く" },
    { id: "c", text: "に" },
  ];
  assert.equal(isArrangementCorrect(segments, ["a", "b", "c"]), true);
  // the two identical に chips swapped - still a correct sentence
  assert.equal(isArrangementCorrect(segments, ["c", "b", "a"]), true);
  assert.equal(isArrangementCorrect(segments, ["b", "a", "c"]), false);
  assert.equal(isArrangementCorrect(segments, ["a", "b"]), false);
});
