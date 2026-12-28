import { test } from "node:test";
import assert from "node:assert/strict";
import { BATCH_CHUNK, cardPayload, planBatches } from "./mineWords";

const opts = { lang: "ja" as const, sTag: "conversation", idToken: "t" };

test("cardPayload keeps the old shape when no extras are given", () => {
  const p = cardPayload({ word: "勉強", reading: "べんきょう", sentence: "勉強する。" }, opts);
  assert.equal(p.vocabulary_original, "勉強");
  assert.equal(p.card_kind, "word");
  assert.equal(p.sentences[0].sentence_romaji, "");
  assert.equal(p.sentences[0].sentence_audio, "");
  assert.ok(!("vocabulary_audio" in p));
});

test("cardPayload passes optional fields through", () => {
  const p = cardPayload(
    {
      word: "勉強",
      reading: "べんきょう",
      sentence: "勉強する。",
      sentenceRomaji: "benkyou suru",
      sentenceAudio: "/a.mp3",
      vocabularyAudio: "/w.mp3",
    },
    opts
  ) as Record<string, unknown> & { sentences: { sentence_romaji: string; sentence_audio: string }[] };
  assert.equal(p.sentences[0].sentence_romaji, "benkyou suru");
  assert.equal(p.sentences[0].sentence_audio, "/a.mp3");
  assert.equal(p.vocabulary_audio, "/w.mp3");
});

test("a whole-line card carries card_kind sentence", () => {
  const p = cardPayload({ word: "猫が好き。", sentence: "猫が好き。", cardKind: "sentence" }, { ...opts, lang: "ja", sTag: "manga" });
  assert.equal(p.card_kind, "sentence");
  assert.equal(p.p_tag, "sentence_mining");
  assert.equal(p.lang, "jp");
  assert.equal(p.s_tag, "manga");
});

test("planBatches: plain words sharing a note go in chunks under the server cap", () => {
  const words = Array.from({ length: BATCH_CHUNK + 10 }, (_, i) => ({ word: `w${i}`, notes: "Shared note" }));
  const plan = planBatches(words, "ja");
  assert.ok(plan);
  assert.equal(plan.notes, "Shared note");
  assert.deepEqual(plan.chunks.map((c) => c.length), [BATCH_CHUNK, 10]);
});

test("planBatches: mixed notes, sentences, extras or a single word take the per-card path", () => {
  assert.equal(planBatches([{ word: "a", notes: "x" }, { word: "b", notes: "y" }], "ja"), null);
  assert.equal(planBatches([{ word: "a" }, { word: "b", sentence: "b." }], "ja"), null);
  assert.equal(planBatches([{ word: "a" }, { word: "b", vocabularyAudio: "/b.mp3" }], "ja"), null);
  assert.equal(planBatches([{ word: "a" }], "ja"), null);
  assert.equal(planBatches([{ word: "a" }, { word: "b" }], "ja")?.notes, "");
});
