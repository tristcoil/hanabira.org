// Pure logic of the manga reader. Run: npm run test:manga
//
// The sample manga (public/manga-sample) is the fixture wherever it can be:
// its bubbles are hand-authored in reading order and its lines are the Kyoto
// speech the dialect hints exist for.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { readingOrder } from "./readingOrder";
import { conjugationStem, findBlockForWord } from "./wordMatch";
import { detectDialect, grammarTitleMatches, selectGrammarHints, titleAnchors } from "./grammarHints";
import { buildMokuroExport, buildMokuroImports, parseMokuroResult, fileStem } from "./mokuro";
import { knownAtLevel, statesFromLevels, jlptNumber } from "./levelKnowledge";
import { charsPerHour } from "./readingStats";
import { countVocabRows } from "./vocabTokenize";
import { mergePageWords, type RawVocabEntry } from "./volumeVocab";
import { speakableText } from "./speech";
import { isChipWorthy, parseIchiranResponse } from "./segmentation";

const SAMPLE = JSON.parse(
  readFileSync(join(process.cwd(), "public/manga-sample/hanabira-dev-diary.mokuro"), "utf8")
) as { pages: { img_path: string; img_width: number; img_height: number; blocks: { box: number[]; lines: string[]; vertical: boolean }[] }[] };

const samplePage = (i: number) =>
  parseMokuroResult(SAMPLE.pages[i], SAMPLE.pages[i].img_width, SAMPLE.pages[i].img_height);

// ── reading order ───────────────────────────────────────────────────────────

test("reading order matches the hand-authored order on every sample page", () => {
  SAMPLE.pages.forEach((_, i) => {
    const blocks = samplePage(i);
    const order = readingOrder(blocks, true).map((k) => blocks[k].text);
    assert.deepEqual(order, blocks.map((b) => b.text), `page ${i + 1}`);
  });
});

test("left-to-right books read each row left first", () => {
  const box = (x0: number, y0: number) => ({ bbox: { x0, y0, x1: x0 + 50, y1: y0 + 100 } });
  const blocks = [box(0, 0), box(300, 10), box(150, 400)];
  assert.deepEqual(readingOrder(blocks, false), [0, 1, 2]);
  assert.deepEqual(readingOrder(blocks, true), [1, 0, 2]);
});

// ── mining finds the bubble a word came from ────────────────────────────────

test("a conjugated verb finds its bubble, never the page's first bubble", () => {
  const page1 = samplePage(0);
  assert.equal(findBlockForWord(page1, "守る")?.text, "おばあちゃんの家…うちが守らなあかん。");
  assert.equal(findBlockForWord(page1, "増える")?.text, "雨漏り、また増えてる…");
  assert.equal(findBlockForWord(page1, "稼ぐ")?.text, "よし！うち、ウェブ開発で稼ぐえ！");
  assert.equal(findBlockForWord(page1, "修理代")?.text, "修理代…どうしよう…");
  assert.equal(findBlockForWord(page1, "食べる"), null);
});

test("recorded surfaces win, and a stem must be followed by okurigana", () => {
  const blocks = [{ text: "守備を固める" }, { text: "約束を守った" }];
  assert.equal(findBlockForWord(blocks, "守る")?.text, "約束を守った");
  assert.equal(findBlockForWord([{ text: "守備" }], "守る"), null);
  assert.equal(findBlockForWord([{ text: "a" }, { text: "それを見せて" }], "見せる", ["見せ"])?.text, "それを見せて");
});

test("conjugation stems", () => {
  assert.equal(conjugationStem("守る"), "守");
  assert.equal(conjugationStem("増える"), "増");
  assert.equal(conjugationStem("美しい"), "美");
  assert.equal(conjugationStem("勉強する"), "勉強");
  assert.equal(conjugationStem("修理代"), "");
  assert.equal(conjugationStem("くたくた"), "");
});

// ── grammar chips ───────────────────────────────────────────────────────────

test("grammar titles are matched on every literal part", () => {
  assert.deepEqual(titleAnchors("～なければ ならない (〜nakereba naranai)"), [["なければ", "ならない"]]);
  assert.ok(grammarTitleMatches("～なければ ならない (〜nakereba naranai)", "宿題をしなければならない。"));
  // the detector matched this on a bare らない
  assert.ok(!grammarTitleMatches("必ずしも～とは限らない (kanarazushimo ～ towa kagiranai)", "しなければならない"));
  assert.ok(!grammarTitleMatches("～とは限らない (〜to wa kagiranai)", "しなければならない"));
  // alternatives, and optional bracketed parts
  assert.ok(grammarTitleMatches("Noun ごとき / Noun ごとく (〜gotoki/〜gotoku)", "風のごとく走る"));
  assert.ok(grammarTitleMatches("Verbる / Noun(である) + 限り(は) (kagiri (wa))", "生きている限り"));
  // too short to mean anything on its own
  assert.deepEqual(titleAnchors("～が (〜ga)"), []);
  assert.ok(!grammarTitleMatches("～が (〜ga)", "雨が降る"));
});

test("grammar chips keep only real matches, most specific first, capped", () => {
  const patterns = [
    { title: "～までに (〜made ni)", short_explanation: "by", jlpt_level: "JLPT_N4" },
    { title: "必ずしも～とは限らない (kanarazushimo)", short_explanation: "not necessarily", jlpt_level: "JLPT_N3" },
    { title: "～なければ ならない (〜nakereba naranai)", short_explanation: "must", jlpt_level: "JLPT_N4" },
    { title: "だから、～ (dakara、～)", short_explanation: "so", jlpt_level: "JLPT_N5" },
    { title: "～そうだ (〜sou da)", short_explanation: "looks like", jlpt_level: "JLPT_N4" },
  ];
  const hints = selectGrammarHints(patterns, "明日までに宿題をしなければならない。雨が降りそうだから。");
  // Equal specificity falls back to the harder level: そうだ (N4) before だから (N5).
  assert.deepEqual(hints.map((h) => h.label), ["～なければ ならない", "～までに", "～そうだ"]);
  assert.equal(hints[0].href, "/japanese/grammarpoint/" + encodeURIComponent("～なければ ならない (〜nakereba naranai)"));
});

// ── Kansai and Kyoto speech ─────────────────────────────────────────────────

const dialectKeys = (text: string) => detectDialect(text).map((h) => h.key.replace("dialect:", ""));

test("the sample's Kyoto speech is explained", () => {
  assert.deepEqual(dialectKeys("おばあちゃんの家…うちが守らなあかん。"), ["uchi", "nakan"]);
  assert.deepEqual(dialectKeys("よし！うち、ウェブ開発で稼ぐえ！"), ["uchi", "kyoto-e"]);
  assert.deepEqual(dialectKeys("おおきに、どうぞごゆっくり。"), ["okini"]);
  assert.deepEqual(dialectKeys("今日も、くたくたどす…"), ["dosu"]);
  assert.deepEqual(dialectKeys("ＨＴＭＬって、呪文みたいやなぁ…"), ["ya"]);
  assert.deepEqual(dialectKeys("『おおきに』は『ありがとう』のことどすえ。"), ["okini", "dosu"]);
  assert.deepEqual(dialectKeys("そうや……うちが教えたらええんや！"), ["ya", "uchi", "ee"]);
  assert.deepEqual(dialectKeys("舞妓が教える日本語ポータル……絶対おもしろいえ！"), ["kyoto-e"]);
  assert.deepEqual(dialectKeys("あんたはええなぁ…悩みがなくて…"), ["ee"]);
  assert.deepEqual(dialectKeys("でも……あきらめへん！"), ["hen"]);
  assert.deepEqual(dialectKeys("見て！もう三人も登録してくれはった！"), ["haru"]);
  assert.deepEqual(dialectKeys("おばあちゃん——うち、がんばるえ。"), ["uchi", "kyoto-e"]);
});

test("standard Japanese is left alone", () => {
  for (const line of [
    "雨漏り、また増えてる…",
    "修理代…どうしよう…",
    "日本語学習ポータルを作るのって、大変すぎる…",
    "えっ、またエラー！？",
    "いいえ、ちがいます。",
    "ええ、そうです。",
    "たいへんだ！",
    "どすんと落ちた。",
    "春が来た。",
  ]) {
    assert.deepEqual(dialectKeys(line), [], line);
  }
});

test("あかん alone is 'no good', inside なあかん it is 'must'", () => {
  assert.deepEqual(dialectKeys("そんなんあかん！"), ["akan"]);
  const [must] = detectDialect("行かなあかん");
  assert.equal(must.gloss, "must, have to");
  assert.ok(must.covers?.includes("あかん"));
});

// ── mokuro in and out ───────────────────────────────────────────────────────

test("mokuro boxes are scaled back to the image as loaded", () => {
  const [block] = parseMokuroResult(
    { img_width: 900, img_height: 1300, blocks: [{ box: [90, 130, 180, 390], lines: ["よし", "！"], font_size: 20 }] },
    1800,
    2600
  );
  assert.deepEqual(block.bbox, { x0: 180, y0: 260, x1: 360, y1: 780 });
  assert.equal(block.text, "よし！");
  assert.equal(block.vertical, true);
  assert.equal(block.fontSize, 40);
});

test("an exported volume imports back to the same text and boxes", () => {
  const pages = SAMPLE.pages.map((p) => ({ name: p.img_path, naturalWidth: p.img_width, naturalHeight: p.img_height }));
  const ocr = Object.fromEntries(SAMPLE.pages.map((_, i) => [i, samplePage(i)]));
  const doc = buildMokuroExport("sample", pages, ocr);
  const back = buildMokuroImports([{ raw: doc, nameStem: "sample" }], pages);
  for (let i = 0; i < pages.length; i++) {
    assert.deepEqual(back[i].map((b) => b.text), ocr[i].map((b) => b.text));
    assert.deepEqual(back[i].map((b) => b.bbox), ocr[i].map((b) => b.bbox));
  }
  assert.equal(fileStem("vol1/p_003.jpg"), "p_003");
});

// ── knowledge without an account ────────────────────────────────────────────

test("a declared level knows its own list and the easier ones", () => {
  assert.equal(jlptNumber("JLPT_N4"), 4);
  assert.ok(knownAtLevel("JLPT_N5", 4));
  assert.ok(knownAtLevel("JLPT_N4", 4));
  assert.ok(!knownAtLevel("JLPT_N3", 4));
  assert.ok(!knownAtLevel(null, 1), "a word on no list is new to everyone");
  assert.ok(!knownAtLevel("JLPT_N5", 0), "no level, no knowledge");
  assert.deepEqual(statesFromLevels({ 家: "JLPT_N5", 守る: "JLPT_N3", 雨漏り: null }, 4), { 家: 4, 守る: 0, 雨漏り: 0 });
});

// ── reading speed ───────────────────────────────────────────────────────────

test("reading speed needs enough reading to mean anything", () => {
  assert.equal(charsPerHour(3000, 30 * 60_000), 6000);
  assert.equal(charsPerHour(3000, 60_000), null);
  assert.equal(charsPerHour(20, 10 * 60_000), null);
});

// ── the word list remembers how words were written ─────────────────────────

test("kana the dictionary dressed in kanji is not vocabulary", () => {
  const words = countVocabRows([
    ["え", "名詞", "普通名詞", "*", "*", "え", "え", "代表表記:柄/え カテゴリ:人工物-その他"],
    ["うち", "名詞", "普通名詞", "*", "*", "うち", "うち", "代表表記:内/うち カテゴリ:場所-機能"],
    ["守ら", "動詞", "*", "子音動詞ラ行", "未然形", "守る", "まもら", "代表表記:守る/まもる"],
  ]);
  assert.deepEqual(words.map((w) => w.base), ["守る"]);
});

test("surfaces are recorded per word and merged across pages", () => {
  const rows = [
    ["うち", "名詞", "普通名詞", "*", "*", "うち", "うち", "代表表記:内/うち"],
    ["守ら", "動詞", "*", "子音動詞ラ行", "未然形", "守る", "まもら", "代表表記:守る/まもる 反義:動詞:攻める/せめる"],
    ["守っ", "動詞", "*", "子音動詞ラ行", "タ系連用テ形", "守る", "まもっ", "代表表記:守る/まもる"],
  ];
  const words = countVocabRows(rows);
  const mamoru = words.find((w) => w.base === "守る");
  assert.deepEqual(mamoru?.surfaces, ["守ら", "守っ"]);
  const map = new Map<string, RawVocabEntry>();
  mergePageWords(map, words, 0);
  mergePageWords(map, [{ base: "守る", count: 1, surfaces: ["守れ"] }], 3);
  assert.deepEqual(map.get("守る")?.sf, ["守ら", "守っ", "守れ"]);
  assert.deepEqual(map.get("守る")?.p, [0, 3]);
});

// ── speech and chips ────────────────────────────────────────────────────────

test("lines are tidied for a voice", () => {
  assert.equal(speakableText("修理代…どうしよう…"), "修理代、どうしよう");
  assert.equal(speakableText("じょうずどすえ〜"), "じょうずどすえー");
  assert.equal(speakableText("『おおきに』は『ありがとう』のこと"), "おおきにはありがとうのこと");
});

test("ichiran tokens: dictionary form from conjugation, particles are not chips", () => {
  const tokens = parseIchiranResponse([
    [[[
      ["mamora", { text: "守ら", kana: "まもら", conj: [{ reading: "守る 【まもる】", gloss: [{ gloss: "to protect", pos: "[v5r]" }] }] }, []],
      ["ga", { text: "が", kana: "が", gloss: [{ gloss: "subject marker", pos: "[prt]" }] }, []],
    ], 100]],
    "。",
  ]);
  assert.equal(tokens[0].dictionary, "守る");
  assert.equal(tokens[0].dictionaryReading, "まもる");
  assert.equal(tokens[1].dictionaryReading, "が");
  assert.deepEqual(tokens[0].meanings, ["to protect"]);
  assert.ok(isChipWorthy(tokens[0]));
  assert.ok(!isChipWorthy(tokens[1]));
});
