import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeResponse, queueCardLang } from "./useReviewSession";

test("queueCardLang keeps Japanese cards and marks Korean / Chinese ones foreign", () => {
  assert.equal(queueCardLang("words", { p_tag: "JLPT_N5", vocabulary_original: "学生" }), "ja");
  assert.equal(queueCardLang("kanji", { p_tag: "HSK_1" }), "ja");
  // An HSK deck card is Chinese even without a lang tag (学生 is a word in both).
  assert.equal(queueCardLang("words", { p_tag: "HSK_1", vocabulary_original: "学生" }), null);
  assert.equal(queueCardLang("words", { p_tag: "KOREAN_1", vocabulary_original: "학생" }), null);
  assert.equal(queueCardLang("vocabulary", { p_tag: "sentence_mining", lang: "kr" }), null);
  assert.equal(queueCardLang("vocabulary", { p_tag: "sentence_mining", lang: "zh" }), null);
  assert.equal(queueCardLang("vocabulary", { p_tag: "sentence_mining", vocabulary_original: "먹다" }), null);
});

test("a review queue leaves out foreign cards from a server-build database", () => {
  const cards = normalizeResponse({ kind: "queue" } as Parameters<typeof normalizeResponse>[0], {
    cards: [
      { collection: "words", card: { p_tag: "JLPT_N5", vocabulary_original: "猫" } },
      { collection: "words", card: { p_tag: "HSK_1", vocabulary_original: "学生" } },
      { collection: "vocabulary", card: { p_tag: "sentence_mining", vocabulary_original: "먹다" } },
    ],
  });
  assert.deepEqual(cards.map((c) => (c.data as { vocabulary_original?: string }).vocabulary_original), ["猫"]);
});
