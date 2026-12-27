// A grammar-pair spin names the grammar point it tests, so the home wheel
// can log practice evidence for it (Knowledge Everywhere T-DRILLS).
import { test } from "node:test";
import assert from "node:assert/strict";
import { grammarQuestion, mixupQuestion, seeded, type GrammarSpin, type MixSpin } from "./spin";

const pair: GrammarSpin = {
  slug: "you-ni-naru-vs-you-ni-suru",
  a: "ようになる",
  b: "ようにする",
  aTitle: "Verb ようになる (〜you ni naru)",
  bTitle: "Verb ようにする (Verb ~you ni suru)",
  exampleA: { jp: "漢字が読めるようになった。", en: "I became able to read kanji." },
  exampleB: { jp: "毎日歩くようにしている。", en: "I make a point of walking every day." },
  difference: "なる is a change that happens; する is a deliberate effort.",
};

test("the question's grammarTitle is the title of the right answer", () => {
  for (let seed = 1; seed < 30; seed++) {
    const q = grammarQuestion([pair], seeded(seed));
    const right = q.choices[q.answer];
    assert.equal(q.grammarTitle, right === pair.a ? pair.aTitle : pair.bTitle);
  }
});

test("a pool without titles yields no grammarTitle", () => {
  const q = grammarQuestion([{ ...pair, aTitle: undefined, bTitle: undefined }], seeded(7));
  assert.equal(q.grammarTitle, undefined);
});

// A wrong pick between look-alike kanji is kanji-plane evidence; between words it is not.
const kanjiGroup: MixSpin = {
  slug: "kanji-tsuchi-shi",
  family: "kanji",
  level: "N5",
  tell: "土 has the longer bottom stroke; 士 the longer top.",
  members: [
    { text: "土", meaning: "earth, soil" },
    { text: "士", meaning: "samurai, gentleman" },
  ],
};
const wordGroup: MixSpin = { ...kanjiGroup, slug: "homophone-kikan", family: "homophone", members: [
  { text: "期間", reading: "きかん", meaning: "period, term" },
  { text: "機関", reading: "きかん", meaning: "engine, institution" },
] };

test("a kanji look-alike question targets the kanji plane, a word group does not", () => {
  const pools = { sounds: [], grammar: [] };
  for (let seed = 1; seed < 10; seed++) {
    const k = mixupQuestion({ ...pools, mixups: [kanjiGroup] }, "N5", seeded(seed));
    assert.equal(k.targetSubject, "kanji");
    assert.ok(k.target && ["土", "士"].includes(k.target));
    const w = mixupQuestion({ ...pools, mixups: [wordGroup] }, "N5", seeded(seed));
    assert.equal(w.targetSubject, undefined);
  }
});
