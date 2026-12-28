// Romaji typing: what the field shows mid-word, and what Enter settles on.
// Run with: npm run test:kana  (node:test via tsx)
//
// Every case here was reachable by a learner at a keyboard, and the na/no row
// is the regression this file exists for: converting the whole field on every
// keystroke turned a lone "n" into ん, so な/に/ぬ/ね/の could never be typed.

import { test } from "node:test";
import assert from "node:assert/strict";
import { toKana, commitKana } from "./kanaInput";

/** Type `romaji` one key at a time into the controlled field. */
const type = (romaji: string, mode: "hiragana" | "katakana" = "hiragana") =>
  [...romaji].reduce((v, c) => toKana(v + c, mode), "");

// romaji typed -> kana the answer is judged as
const settles: Record<string, string> = {
  // The reported bug: the n-row must be typeable at all.
  na: "な", ni: "に", nu: "ぬ", ne: "ね", no: "の",
  nihon: "にほん", tanoshii: "たのしい", tabemono: "たべもの", onegai: "おねがい",
  nanimo: "なにも", nyuugaku: "にゅうがく",

  // A trailing "n" is pending while typing and resolves when the answer is sent.
  hon: "ほん", shinbun: "しんぶん", shinkansen: "しんかんせん",

  // "nn" is the IME escape for ん - and must not double it.
  n: "ん", nn: "ん", nnn: "んん", honn: "ほん", shinbunn: "しんぶん",

  // ...while a doubled n before a vowel still starts the next syllable.
  onna: "おんな", minna: "みんな", sannin: "さんにん", onnanoko: "おんなのこ",
  konnichiwa: "こんにちわ", konnichiha: "こんにちは", konnyaku: "こんにゃく",
  nannimo: "なんにも",

  // Apostrophe: ん before a vowel or y, otherwise these words are untypeable.
  "kin'youbi": "きんようび", "zen'in": "ぜんいん", "shin'you": "しんよう",
  "tan'i": "たんい", "ren'ai": "れんあい", "hon'ya": "ほんや", "kin'en": "きんえん",

  // Unrelated syllables that must not regress.
  kanji: "かんじ", ganbaru: "がんばる", sensei: "せんせい", denwa: "でんわ",
  chotto: "ちょっと", gakkou: "がっこう", tanjoubi: "たんじょうび",
  annai: "あんない", benkyou: "べんきょう", katakana: "かたかな",
  // Genuinely ambiguous romaji: these letters really are き・にょ・う・び.
  kinyoubi: "きにょうび",
};

test("romaji settles on the right kana when the answer is submitted", () => {
  for (const [romaji, kana] of Object.entries(settles)) {
    assert.equal(commitKana(type(romaji), "hiragana"), kana, `typed "${romaji}"`);
  }
});

test("an ambiguous tail stays latin until the next key decides it", () => {
  assert.equal(type("n"), "n");
  assert.equal(type("hon"), "ほn");
  assert.equal(type("ky"), "ky");
  // ...and never blocks the syllable it could have become.
  assert.equal(type("na"), "な");
  assert.equal(type("kyu"), "きゅ");
});

test("kana passes through untouched, so conversion is idempotent", () => {
  for (const kana of ["かんじ", "ほん", "こんにちは", "ニュース"]) {
    assert.equal(toKana(kana, "hiragana"), kana);
    assert.equal(commitKana(kana, "hiragana"), kana);
  }
});

test("katakana mode mirrors hiragana", () => {
  assert.equal(commitKana(type("natsu", "katakana"), "katakana"), "ナツ");
  assert.equal(commitKana(type("honn", "katakana"), "katakana"), "ホン");
});
