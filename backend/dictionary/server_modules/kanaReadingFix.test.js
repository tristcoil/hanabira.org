// Run: node --test server_modules/kanaReadingFix.test.js  (from backend/dictionary)
const test = require("node:test");
const assert = require("node:assert");
const Kuroshiro = require("kuroshiro");
const KuromojiAnalyzer = require("kuroshiro-analyzer-kuromoji");
const { withKanaReadingFix, fixToken } = require("./kanaReadingFix");

// Both texts used to crash the dictionary service.
const CRASHED = [
  "もう「レ・ミゼラブル」の音楽、全部大好きになって、 英語の歌詞を全部覚えて、",
  "英紙フィナンシャル・タイムズ（FT）は14日、日英伊3カ国の次期戦闘機開発計画「グローバル戦闘航空プログラム（GCAP）」を巡り、イタリアがドイツの計画への参加について強く反対していると報じた。",
];

test("token fix: kana word with a shorter reading reads as itself; kanji words untouched", () => {
  assert.deepStrictEqual(
    fixToken({ surface_form: "レ・ミゼ", reading: "レミゼ", pronunciation: "レミゼ" }),
    { surface_form: "レ・ミゼ", reading: "レ・ミゼ", pronunciation: "レミゼ" },
  );
  const kanji = { surface_form: "音楽", reading: "オンガク", pronunciation: "オンガク" };
  assert.strictEqual(fixToken(kanji), kanji);
  const kana = { surface_form: "もう", reading: "モウ", pronunciation: "モー" };
  assert.strictEqual(fixToken(kana), kana);
  assert.strictEqual(fixToken({ surface_form: "ゴミ", reading: undefined }).reading, "ゴミ");
});

test("the texts that used to crash the service now convert in every mode", async () => {
  const broken = new Kuroshiro();
  await broken.init(new KuromojiAnalyzer());
  await assert.rejects(broken.convert(CRASHED[0], { to: "hiragana", mode: "furigana" }), "reproduces without the fix");

  const k = new Kuroshiro();
  await k.init(withKanaReadingFix(new KuromojiAnalyzer()));
  for (const text of CRASHED) {
    const furigana = await k.convert(text, { to: "hiragana", mode: "furigana" });
    assert.match(furigana, /<ruby>(音楽|英紙)<rp>\(<\/rp><rt>(おんがく|えいし)<\/rt>/);
    assert.ok(furigana.includes("・"), "the middle dot survives");
    await k.convert(text, { to: "hiragana", mode: "okurigana" });
    await k.convert(text, { to: "romaji", romajiSystem: "hepburn" });
  }
  // romaji keeps reading the name without the dot, as before the fix
  assert.strictEqual(await k.convert("レ・ミゼラブル", { to: "romaji", romajiSystem: "hepburn" }), "remizeraburu");
  // kanji furigana is unchanged by the fix
  assert.strictEqual(
    await k.convert("感じ取れたら手を繋ごう", { to: "hiragana", mode: "furigana" }),
    await broken.convert("感じ取れたら手を繋ごう", { to: "hiragana", mode: "furigana" }),
  );
});
