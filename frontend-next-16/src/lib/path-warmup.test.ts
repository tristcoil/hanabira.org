import { test } from "node:test";
import assert from "node:assert/strict";
import { pickWarmupWords } from "./path-progress";

const w = (...words: string[]) => words.map((word) => ({ word }));

test("weak path words lead, recent words fill, due words never appear", () => {
  const picked = pickWarmupWords(w("猫", "犬", "水", "本"), w("本", "水", "山", "川", "空"), {
    weak: new Set(["犬", "本", "外"]),
    isDue: (x) => x === "水" || x === "本",
    random: () => 0.5,
  }).map((v) => v.word);
  assert.equal(picked[0], "犬");
  assert.ok(!picked.includes("水") && !picked.includes("本"));
  assert.ok(!picked.includes("外"), "weak words outside the path stay out");
  assert.equal(picked.length, 4);
});

test("no weak words: a random fill from the recent unit, capped at five", () => {
  assert.equal(pickWarmupWords([], w("a", "b", "c", "d", "e", "f")).length, 5);
});

test("fewer than two words is no round", () => {
  assert.deepEqual(pickWarmupWords([], w("a", "b"), { isDue: (x) => x === "a" }), []);
});
