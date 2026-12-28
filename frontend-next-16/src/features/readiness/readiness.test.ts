/**
 * Season check pure logic (docs/WATCH_READINESS.md).
 * Run: npm run test:readiness
 *
 * Fixtures are original dialogue written for these tests - never real
 * subtitle files.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  cleanCueText,
  decodeSubtitleBytes,
  episodeLabel,
  isSubtitleFile,
  parseAss,
  parseSrtOrVtt,
  sortEpisodes,
} from "./subtitleFiles";
import {
  buildSeason,
  detectLang,
  findExample,
  planSeason,
  SEASON_PLAN_MAX,
  showNameFrom,
  type MeasuredEpisode,
} from "./season";
import type { KnownWords } from "@/features/coverage/knownWords";

const kwOf = (known: string[] = [], learning: string[] = []): KnownWords => ({
  known: new Set(known),
  learning: new Set(learning),
  seen: new Set(),
  heat: {},
  jlptCoverage: null,
  generatedAt: 0,
});

const ep = (label: string, words: [string, number][]): MeasuredEpisode => ({
  name: `${label}.srt`,
  label,
  episode: null,
  words,
  totalTokens: words.reduce((n, [, c]) => n + c, 0),
});

// ── parsing ────────────────────────────────────────────────────────────────

test("SRT: cue numbers and timecodes go, dialogue stays", () => {
  const srt = "1\n00:00:01,000 --> 00:00:02,500\n今日は雨だね。\n\n2\n00:00:03,000 --> 00:00:04,000\n<i>傘、持ってる？</i>\n";
  assert.deepEqual(parseSrtOrVtt(srt), ["今日は雨だね。", "傘、持ってる？"]);
});

test("WebVTT: header, NOTE and STYLE blocks are skipped", () => {
  const vtt = [
    "WEBVTT",
    "",
    "NOTE written for this test",
    "",
    "STYLE",
    "::cue { color: white }",
    "",
    "cue-1",
    "00:01.000 --> 00:02.000 line:90%",
    "<c.ja>駅まで歩こう。</c>",
  ].join("\n");
  assert.deepEqual(parseSrtOrVtt(vtt), ["駅まで歩こう。"]);
});

test("ASS: the Text field survives commas; drawings and overrides go", () => {
  const ass = [
    "[Script Info]",
    "Title: test",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    "Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,{\\an8}待って、まだ行かないで\\Nお願い",
    "Dialogue: 0,0:00:03.00,0:00:04.00,Sign,,0,0,0,,{\\p1}m 0 0 l 100 0 100 100",
    "Comment: 0,0:00:05.00,0:00:06.00,Default,,0,0,0,,これは数えない",
  ].join("\n");
  assert.deepEqual(parseAss(ass), ["待って、まだ行かないで お願い"]);
});

test("ruby readings and caption annotations are not counted as words", () => {
  assert.equal(cleanCueText("<ruby>漢字<rt>かんじ</rt></ruby>を書く"), "漢字を書く");
  assert.equal(cleanCueText("紫陽花（あじさい）が咲いた"), "紫陽花が咲いた");
  assert.equal(cleanCueText("（ドアの開く音）ただいま"), "ただいま");
  assert.equal(cleanCueText("[音楽] こんにちは"), "こんにちは");
  assert.equal(cleanCueText("♪ 歌ってる ♪"), "歌ってる");
});

test("only subtitle files are picked out of a folder or zip", () => {
  assert.ok(isSubtitleFile("Show/S01/ep1.ja.srt"));
  assert.ok(isSubtitleFile("ep2.ASS"));
  assert.ok(!isSubtitleFile("__MACOSX/._ep1.srt"));
  assert.ok(!isSubtitleFile(".DS_Store"));
  assert.ok(!isSubtitleFile("cover.jpg"));
});

// ── names ──────────────────────────────────────────────────────────────────

test("episode labels from release-style names", () => {
  assert.deepEqual(episodeLabel("Show.Name.S02E03.ja.srt"), { label: "S2 E3", episode: 2003 });
  assert.deepEqual(episodeLabel("[Group] Show Name - 07 [1080p].ass"), { label: "E7", episode: 7 });
  assert.deepEqual(episodeLabel("ドラマ 第3話.srt"), { label: "E3", episode: 3 });
  assert.deepEqual(episodeLabel("ドラマ 第12回.srt"), { label: "E12", episode: 12 });
  assert.equal(episodeLabel("Movie.1080p.srt").episode, null);
});

test("episodes sort by number when every file has one, by name otherwise", () => {
  const eps = [
    { name: "E10.srt", episode: 10 },
    { name: "E2.srt", episode: 2 },
    { name: "E1.srt", episode: 1 },
  ];
  assert.deepEqual(sortEpisodes(eps).map((e) => e.episode), [1, 2, 10]);
  const mixed = [
    { name: "part 10.srt", episode: null },
    { name: "part 2.srt", episode: 2 },
  ];
  assert.deepEqual(sortEpisodes(mixed).map((e) => e.name), ["part 2.srt", "part 10.srt"]);
});

test("show names drop groups, episode markers and language tags", () => {
  assert.equal(showNameFrom("[Group] Quiet Harbour - 01 [1080p].ass"), "Quiet Harbour");
  assert.equal(showNameFrom("Quiet.Harbour.S01E02.ja.srt"), "Quiet Harbour");
  assert.equal(showNameFrom("港の灯 第1話.srt"), "港の灯");
  assert.equal(showNameFrom("[Group].srt"), "Untitled show");
});

// ── encodings ──────────────────────────────────────────────────────────────

test("legacy encodings are decoded by script, not guessed blindly", () => {
  // "今日はいい天気ですね" in Shift-JIS
  const sjis = new Uint8Array([
    0x8d, 0xa1, 0x93, 0xfa, 0x82, 0xcd, 0x82, 0xa2, 0x82, 0xa2, 0x93, 0x56, 0x8b, 0x43,
    0x82, 0xc5, 0x82, 0xb7, 0x82, 0xcb,
  ]);
  assert.equal(decodeSubtitleBytes(sjis, null), "今日はいい天気ですね");
  assert.equal(decodeSubtitleBytes(new TextEncoder().encode("こんにちは"), null), "こんにちは");
});

test("language is detected from the script", () => {
  assert.equal(detectLang("今日はいい天気ですね。散歩に行きませんか。駅の近くに新しい店ができた。"), "ja");
  assert.equal(detectLang("오늘 날씨가 정말 좋네요. 산책하러 갈까요? 역 근처에 새 가게가 생겼어요."), null);
  assert.equal(detectLang("今天天气真好。我们去散步吧。车站附近开了一家新店。你想去看看吗？"), null);
  assert.equal(detectLang("hello"), null);
});

// ── the season plan ────────────────────────────────────────────────────────

test("a season sums counts and counts the episodes a word is in", () => {
  const season = buildSeason([ep("E1", [["港", 3], ["船", 1]]), ep("E2", [["港", 2]])]);
  assert.equal(season.totalTokens, 6);
  const harbour = season.words.find((w) => w.word === "港");
  assert.deepEqual(harbour, { word: "港", count: 5, episodes: 2 });
});

test("a word that recurs across episodes outranks one episode's repetition", () => {
  // 港 appears twice in each of 4 episodes (8); ラーメン 9 times in one.
  const episodes = [
    ep("E1", [["港", 2], ["ラーメン", 9], ["は", 40]]),
    ep("E2", [["港", 2], ["は", 40]]),
    ep("E3", [["港", 2], ["は", 40]]),
    ep("E4", [["港", 2], ["は", 40]]),
  ];
  const plan = planSeason(buildSeason(episodes), kwOf(["は"]), "ja", 99);
  assert.ok(plan);
  assert.deepEqual(plan.words.map((w) => w.word), ["港", "ラーメン"]);
});

test("grammar words are never proposed as cards, known and learning words neither", () => {
  const season = buildSeason([ep("E1", [["です", 30], ["灯台", 5], ["岬", 4], ["波", 3]])]);
  const plan = planSeason(season, kwOf(["波"], ["岬"]), "ja", 99);
  assert.deepEqual(plan?.words.map((w) => w.word), ["灯台"]);
});

test("hiragana subsidiary verbs are grammar, their kanji forms are words", () => {
  const season = buildSeason([ep("E1", [["みる", 9], ["しまう", 7], ["見る", 3]])]);
  assert.deepEqual(planSeason(season, kwOf(), "ja", 99)?.words.map((w) => w.word), ["見る"]);
});

test("cumulative coverage is honest and finds the word that reaches the target", () => {
  const season = buildSeason([ep("E1", [["は", 80], ["灯台", 10], ["岬", 6], ["波", 4]])]);
  const plan = planSeason(season, kwOf(["は"]), "ja", 95);
  assert.ok(plan);
  assert.equal(plan.currentPct, 80);
  assert.deepEqual(plan.words.map((w) => Math.round(w.cumulativePct)), [90, 96, 100]);
  assert.equal(plan.wordsToTarget, 2);
});

test("already past the target means zero words to learn", () => {
  const season = buildSeason([ep("E1", [["は", 98], ["灯台", 2]])]);
  assert.equal(planSeason(season, kwOf(["は"]), "ja", 95)?.wordsToTarget, 0);
});

test("the plan is capped", () => {
  const words: [string, number][] = Array.from({ length: 300 }, (_, i) => [`語${String.fromCharCode(0x4e00 + i)}`, 1]);
  const plan = planSeason(buildSeason([ep("E1", words)]), kwOf(), "ja", 99);
  assert.equal(plan?.words.length, SEASON_PLAN_MAX);
});

test("examples come from the show's own lines, conjugated forms included", () => {
  const lines = [["雨が降ってきた", "もう食べた？"], ["港まで走ろう"]];
  assert.equal(findExample("食べる", lines, "ja"), "もう食べた？");
  assert.equal(findExample("港", lines, "ja"), "港まで走ろう");
  assert.equal(findExample("灯台", lines, "ja"), undefined);
});
