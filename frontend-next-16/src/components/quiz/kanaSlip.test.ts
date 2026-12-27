import { test } from "node:test";
import assert from "node:assert/strict";
import { kanaSlip } from "./kanaSlip";
import { parseTanosReading } from "../../lib/tanosReading";

test("names the four kana slips", () => {
  assert.equal(kanaSlip("きて", "きって"), "small_tsu");
  assert.equal(kanaSlip("がっこ", "がっこう"), "long_vowel");
  assert.equal(kanaSlip("とけい", "とけ"), "long_vowel");
  assert.equal(kanaSlip("おかさん", "おかあさん"), "long_vowel");
  assert.equal(kanaSlip("かくせい", "がくせい"), "dakuten");
  assert.equal(kanaSlip("きようと", "きょうと"), "small_kana");
  assert.equal(kanaSlip("ガッコウ", "がっこう"), null); // katakana = same answer
});

test("never guesses on a different word", () => {
  assert.equal(kanaSlip("じかん", "じっぷん"), null);
  assert.equal(kanaSlip("ねこ", "いぬ"), null);
  assert.equal(kanaSlip("", "いぬ"), null);
  // Two slips at once is not "one slip away".
  assert.equal(kanaSlip("かこう", "がっこう"), null);
});

test("parses Tanos reading markup", () => {
  assert.deepEqual(parseTanosReading("九", "きゅう / く"), ["きゅう", "く"]);
  assert.deepEqual(parseTanosReading("十", "じゅう とお"), ["じゅう", "とお"]);
  assert.deepEqual(parseTanosReading("毎年", "まいねん/まいとし"), ["まいねん", "まいとし"]);
  assert.deepEqual(parseTanosReading("案内", "あんない・する"), ["あんない"]);
  assert.deepEqual(parseTanosReading("暖かい", "あたたか(い)"), ["あたたかい"]);
  assert.deepEqual(parseTanosReading("時間", "じかん"), ["じかん"]);
  assert.equal(parseTanosReading("賛成", "Uӣ[い"), null);
  assert.equal(parseTanosReading("お・金持ち", "かねもち/おかねもち"), null);
});
