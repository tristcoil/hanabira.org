// weakSeededOrder: the 表記 round seeds at most 30% from the learner's weak words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { WEAK_SEED_FRACTION, weakSeededOrder } from "./hyokiGen";
import type { WordInfo } from "../kanji-quiz/kanjiData";

const word = (w: string) => ({ word: w, kana: w, english: w }) as unknown as WordInfo;
const pool = ["意外", "以外", "会う", "合う", "暑い", "熱い", "厚い", "早い", "速い", "帰る"].map(word);

test("without weak words the order is the whole pool", () => {
  const out = weakSeededOrder(pool, 10);
  assert.equal(out.length, pool.length);
  assert.deepEqual(new Set(out), new Set(pool));
});

test("weak words in the pool come first, capped at the seed fraction", () => {
  const out = weakSeededOrder(pool, 10, ["熱い", "未知", "速い", "以外", "帰る", "会う"]);
  const cap = Math.ceil(10 * WEAK_SEED_FRACTION);
  assert.equal(cap, 3);
  assert.deepEqual(out.slice(0, 3).map((w) => w.word), ["熱い", "速い", "以外"]);
  assert.equal(out.length, pool.length);
  assert.equal(new Set(out.map((w) => w.word)).size, pool.length);
});

test("weak words outside the pool are ignored", () => {
  const out = weakSeededOrder(pool, 5, ["未知", "存在しない"]);
  assert.equal(out.length, pool.length);
});
