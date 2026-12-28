// Run: node --test server_modules/pitch.test.js  (from backend/dictionary)
const test = require("node:test");
const assert = require("node:assert");
const pitch = require("./pitch");

pitch.load();

test("morae: small kana join, っ ん ー count", () => {
  assert.deepStrictEqual(pitch.splitMorae("きょう"), ["きょ", "う"]);
  assert.deepStrictEqual(pitch.splitMorae("がっこう"), ["が", "っ", "こ", "う"]);
  assert.deepStrictEqual(pitch.splitMorae("コーヒー"), ["コ", "ー", "ヒ", "ー"]);
  assert.deepStrictEqual(pitch.splitMorae("しんぶん"), ["し", "ん", "ぶ", "ん"]);
});

test("accent strings, including per-part-of-speech ones", () => {
  assert.deepStrictEqual(pitch.parseAccents("0,2"), [{ drop: 0 }, { drop: 2 }]);
  assert.deepStrictEqual(pitch.parseAccents("(副)1,(形動)0"), [
    { drop: 1, pos: "副" },
    { drop: 0, pos: "形動" },
  ]);
  assert.deepStrictEqual(pitch.parseAccents("(名)2,(代)2,0"), [
    { drop: 2, pos: "名" },
    { drop: 2, pos: "代" },
    { drop: 0, pos: "代" },
  ]);
  assert.strictEqual(pitch.parseAccents("?"), null);
});

test("pattern names", () => {
  assert.strictEqual(pitch.patternName(0, 4), "heiban");
  assert.strictEqual(pitch.patternName(1, 2), "atamadaka");
  assert.strictEqual(pitch.patternName(2, 3), "nakadaka");
  assert.strictEqual(pitch.patternName(2, 2), "odaka");
});

test("the classic はし trio is told apart by spelling", () => {
  assert.strictEqual(pitch.lookup("箸", "はし").accents[0].drop, 1);
  assert.strictEqual(pitch.lookup("橋", "はし").accents[0].drop, 2);
  assert.strictEqual(pitch.lookup("橋", "はし").accents[0].pattern, "odaka");
  assert.strictEqual(pitch.lookup("端", "はし").accents[0].drop, 0);
});

test("a spelling with several readings needs the reading", () => {
  assert.strictEqual(pitch.lookup("日本"), null);
  assert.strictEqual(pitch.lookup("日本", "にほん").accents[0].drop, 2);
  assert.strictEqual(pitch.lookup("日本", "ニホン").accents[0].drop, 2);
  assert.strictEqual(pitch.lookupAll("日本").length, 2);
});

test("a reading that does not match gives nothing rather than a guess", () => {
  assert.strictEqual(pitch.lookup("橋", "きょう_typo"), null);
  assert.strictEqual(pitch.lookup("存在しない語", "そんざい"), null);
});

test("kana-only words use the expression as their reading", () => {
  const coffee = pitch.lookup("コーヒー");
  assert.strictEqual(coffee.reading, "コーヒー");
  assert.strictEqual(coffee.morae.length, 4);
  assert.strictEqual(coffee.accents[0].drop, 3);
  assert.strictEqual(pitch.lookup("コーヒー", "コーヒー").accents[0].drop, 3);
});

test("学校 is heiban with four morae", () => {
  const w = pitch.lookup("学校", "がっこう");
  assert.deepStrictEqual(w.morae, ["が", "っ", "こ", "う"]);
  assert.strictEqual(w.accents[0].pattern, "heiban");
});
