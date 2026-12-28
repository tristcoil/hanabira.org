import assert from "node:assert/strict";
import { test } from "node:test";
import type { VocabLookupResult } from "@/features/parser/vocabLookup";
import {
  MEDIA_WORDS_DECK,
  addMediaWordsToReviews,
  describeAddResult,
  joinWords,
  type CardWriterDeps,
} from "./cardWriters";

interface Posted {
  url: string;
  body: Record<string, unknown>;
}

const found = (data: unknown): VocabLookupResult => ({ ok: true, status: 200, data, notFound: false, failed: false });
const missing: VocabLookupResult = { ok: false, status: 404, data: null, notFound: true, failed: false };
const broken: VocabLookupResult = { ok: false, status: 503, data: null, notFound: false, failed: true };

function deps(overrides: Partial<CardWriterDeps> = {}): { deps: CardWriterDeps; posted: Posted[] } {
  const posted: Posted[] = [];
  return {
    posted,
    deps: {
      post: async (url, body) => {
        posted.push({ url, body });
        return { id: `id-${posted.length}` };
      },
      lookupJapanese: async () => missing,
      ...overrides,
    },
  };
}

test("Japanese: a JMdict entry becomes a media-words card keyed by the word the learner met", async () => {
  const lookups: Record<string, VocabLookupResult> = {
    やっぱり: found({ original: "矢っ張り", hiragana: "やっぱり", englishTranslations: ["as expected", "also", "after all"] }),
    結局: found([{ original: "結局", hiragana: "けっきょく", englishTranslations: ["after all", "eventually"] }]),
  };
  const { deps: d, posted } = deps({ lookupJapanese: async (word) => lookups[word] ?? missing });
  const result = await addMediaWordsToReviews(
    "ja",
    [
      { word: "結局", encounters: 23 },
      { word: "やっぱり", encounters: 19 },
    ],
    d,
  );
  assert.deepEqual(result, { added: ["結局", "やっぱり"], noEntry: [], failed: [] });
  assert.equal(posted.length, 2);
  const kekkyoku = posted.find((p) => p.body.vocabulary_original === "結局")!;
  assert.equal(kekkyoku.url, "/f-api/v1/text-parser-words");
  assert.equal(kekkyoku.body.collectionName, "vocabulary");
  assert.equal(kekkyoku.body.p_tag, "sentence_mining");
  assert.equal(kekkyoku.body.s_tag, MEDIA_WORDS_DECK);
  assert.equal(kekkyoku.body.lang, "jp");
  assert.equal(kekkyoku.body.vocabulary_simplified, "けっきょく");
  assert.equal(kekkyoku.body.vocabulary_english, "after all; eventually");
  assert.equal(kekkyoku.body.notes, "Came up 23 times in what you watch and read");
  // never the dictionary spelling: the media-words list must stop offering the word it showed
  const yappari = posted.find((p) => p.body.vocabulary_simplified === "")!;
  assert.equal(yappari.body.vocabulary_original, "やっぱり");
});

test("Japanese: no entry, an empty entry and a failed lookup are told apart; one failed write fails only its word", async () => {
  const lookups: Record<string, VocabLookupResult> = {
    雰囲気: found({ original: "雰囲気", hiragana: "ふんいき", englishTranslations: ["atmosphere", "mood"] }),
    名前だけ: found({ original: "名前だけ", englishTranslations: [] }),
    遅い: broken,
    書く: found({ original: "書く", hiragana: "かく", englishTranslations: ["to write"] }),
  };
  const { deps: d, posted } = deps({
    lookupJapanese: async (word) => lookups[word] ?? missing,
    post: async (url, body) => {
      if (body.vocabulary_original === "書く") throw new Error("Request failed with status 500");
      posted.push({ url, body });
      return { id: "x" };
    },
  });
  const words = ["雰囲気", "ゆっくりさん", "名前だけ", "遅い", "書く"].map((word) => ({ word, encounters: 3 }));
  const result = await addMediaWordsToReviews("ja", words, d);
  assert.deepEqual(result, { added: ["雰囲気"], noEntry: ["ゆっくりさん", "名前だけ"], failed: ["遅い", "書く"] });
  assert.equal(posted.length, 1);
});

test("the toast names every outcome", () => {
  assert.equal(joinWords(["結局"]), "結局");
  assert.equal(joinWords(["結局", "やっぱり"]), "結局 and やっぱり");
  assert.equal(joinWords(["結局", "やっぱり", "雰囲気"]), "結局, やっぱり and 雰囲気");

  assert.deepEqual(describeAddResult({ added: ["a", "b", "c", "d", "e"], noEntry: [], failed: [] }), {
    type: "success",
    message: "Added 5 words to your reviews",
    description: "They join your next review session as new cards.",
  });
  assert.deepEqual(describeAddResult({ added: ["a", "b", "c"], noEntry: ["結局"], failed: ["雰囲気"] }), {
    type: "info",
    message: "Added 3 of 5 words to your reviews",
    description: "No dictionary entry for 結局, so it won't be suggested again. 雰囲気 couldn't be saved - please try again.",
  });
  assert.deepEqual(describeAddResult({ added: [], noEntry: ["x", "y"], failed: [] }), {
    type: "info",
    message: "No cards added",
    description: "No dictionary entry for x and y, so they won't be suggested again.",
  });
  assert.equal(describeAddResult({ added: [], noEntry: [], failed: ["x"] }).type, "error");
  for (const result of [
    { added: ["a"], noEntry: [], failed: [] },
    { added: [], noEntry: ["x"], failed: ["y", "z"] },
  ]) {
    const { message, description } = describeAddResult(result);
    assert.ok(!/\u2014/.test(message + description), "no em dashes in UI copy");
  }
});
