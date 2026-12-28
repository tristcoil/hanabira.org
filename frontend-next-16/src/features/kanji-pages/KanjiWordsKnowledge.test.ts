// Run with: npx tsx --test src/features/kanji-pages/KanjiWordsKnowledge.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { allKanjiKnown, knownCount, wordCountText } from "@/features/kanji-pages/KanjiWordsKnowledge";

test("a ruby run hides its reading only when every kanji is known", () => {
  const known = new Set(["日", "本"]);
  assert.equal(allKanjiKnown("日本", known), true);
  assert.equal(allKanjiKnown("日本語", known), false);
  assert.equal(allKanjiKnown("々", known), false);
});

test("counts", () => {
  assert.equal(knownCount(["日", "本", "日", "語"], new Set(["日", "語"])), 2);
  assert.equal(wordCountText(1), "1 word");
  assert.equal(wordCountText(12), "12 words");
});
