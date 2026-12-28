// npx tsx --test src/lib/readingPref.test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { kanaFromRuby, kanaToRomaji } from "./readingPref";

const cases: [string, string][] = [
  ["がくせい", "gakusei"],
  ["しゃしん", "shashin"],
  ["おちゃ", "ocha"],
  ["がっこう", "gakkou"],
  ["きっぷ", "kippu"],
  ["まっちゃ", "matcha"],
  ["こんにちは", "konnichiha"],
  ["ほんや", "hon'ya"],
  ["きんえん", "kin'en"],
  ["コーヒー", "kōhī"],
  ["ファイル", "fairu"],
  ["ティー", "tī"],
  ["じゅう", "juu"],
  ["きょう", "kyou"],
  ["ひゃく", "hyaku"],
  ["を", "o"],
];
for (const [kana, romaji] of cases) test(`${kana} -> ${romaji}`, () => assert.equal(kanaToRomaji(kana), romaji));

test("は is wa after a kanji or a word ending, ha inside a word", () => {
  assert.equal(kanaToRomaji(kanaFromRuby("私[わたし]は学生[がくせい]です。")), "watashi wa gakusei desu.".replace(/ /g, ""));
  assert.equal(kanaToRomaji("たなかさんは"), "tanakasanwa");
  assert.equal(kanaToRomaji("これは"), "korewa");
  assert.equal(kanaToRomaji("おはよう"), "ohayou");
  assert.equal(kanaToRomaji("はな"), "hana");
});

test("kanaFromRuby keeps okurigana and drops brackets", () => {
  assert.equal(kanaFromRuby("食[た]べます").replace(/\u200b/g, ""), "たべます");
});
