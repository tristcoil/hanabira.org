import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ALL_COUNTERS, AUDIO_DIR, COUNTERS, classify, clipId, dayClip, dayKana, getCounter, numKana, numKanji } from "./counters";

const cell = (id: string, n: number) => getCounter(id)!.cells.find((c) => c.n === n)!;

test("plain numbers in front of counters", () => {
  assert.equal(numKana(4), "よん");
  assert.equal(numKana(7), "なな");
  assert.equal(numKana(14), "じゅうよん");
  assert.equal(numKana(24), "にじゅうよん");
  assert.equal(numKanji(24), "二十四");
  assert.equal(numKanji(10), "十");
});

test("classify reads the change off the reading", () => {
  assert.equal(classify("いち", "ほん", "いっぽん"), "p");
  assert.equal(classify("いち", "こ", "いっこ"), "sokuon");
  assert.equal(classify("さん", "ほん", "さんぼん"), "voiced");
  assert.equal(classify("さん", "ふん", "さんぷん"), "p");
  assert.equal(classify("じゅう", "さつ", "じゅっさつ"), "sokuon");
  assert.equal(classify("じゅう", "さつ", "じっさつ"), "sokuon");
  assert.equal(classify("よん", "じ", "よじ"), "special");
  assert.equal(classify("に", "まい", "にまい"), "plain");
  assert.equal(classify("なん", "ほん", "なんぼん"), "voiced");
});

test("the same positions light up across counters", () => {
  for (const id of ["hon", "hiki", "hai"]) {
    for (const n of [1, 6, 8, 10]) assert.equal(cell(id, n).change, "p", `${id} ${n}`);
    assert.equal(cell(id, 3).change, "voiced", `${id} 3`);
  }
  assert.equal(cell("fun", 3).change, "p");
  assert.equal(cell("fun", 4).change, "p");
  assert.equal(cell("kai", 3).change, "plain");
  assert.equal(cell("kai-floors", 3).change, "voiced");
  assert.ok(getCounter("mai")!.cells.every((c) => c.change === "plain"));
});

test("special readings are special and explained", () => {
  for (const [id, n] of [["ji", 4], ["ji", 7], ["ji", 9], ["gatsu", 4], ["gatsu", 7], ["gatsu", 9], ["en", 4], ["nen", 4], ["nin", 1], ["nin", 2], ["nin", 4], ["nichi", 20]] as const) {
    const c = cell(id, n);
    assert.equal(c.change, "special", `${id} ${n}`);
    assert.ok(c.why, `${id} ${n} needs a why`);
  }
});

test("dates 1-31", () => {
  assert.equal(dayKana(1), "ついたち");
  assert.equal(dayKana(14), "じゅうよっか");
  assert.equal(dayKana(17), "じゅうしちにち");
  assert.equal(dayKana(19), "じゅうくにち");
  assert.equal(dayKana(20), "はつか");
  assert.equal(dayKana(26), "にじゅうろくにち");
  assert.equal(dayKana(29), "にじゅうくにち");
  assert.equal(dayKana(31), "さんじゅういちにち");
});

test("readings are hiragana and ids unique", () => {
  const ids = new Set<string>();
  for (const c of ALL_COUNTERS) {
    assert.ok(!ids.has(c.id), c.id);
    ids.add(c.id);
    for (const x of [...c.cells.map((x) => x.kana), c.question.kana, ...c.cells.flatMap((x) => x.alt ?? [])]) {
      assert.match(x, /^[ぁ-ゖー]+$/, `${c.id}: ${x}`);
    }
  }
  assert.equal(COUNTERS.length + 1, ALL_COUNTERS.length);
});

const dir = path.join(process.cwd(), "public", AUDIO_DIR);
test("every clip exists once audio is generated", { skip: !fs.existsSync(dir) }, () => {
  const want = [
    ...ALL_COUNTERS.flatMap((c) => [...c.cells.map((x) => clipId(c.id, x.n)), clipId(c.id, "q")]),
    ...Array.from({ length: 31 }, (_, i) => dayClip(i + 1)),
  ];
  const missing = want.filter((id) => !fs.existsSync(path.join(dir, `${id}.mp3`)));
  assert.deepEqual(missing, []);
});

test("numbers read aloud with the 百/千 sound changes", async () => {
  const { numberWord, numberKanji } = await import("./counters");
  const cases: [number, string][] = [
    [300, "さんびゃく"], [600, "ろっぴゃく"], [800, "はっぴゃく"], [1000, "せん"], [3000, "さんぜん"], [8000, "はっせん"],
    [10000, "いちまん"], [2026, "にせんにじゅうろく"], [1_000_000, "ひゃくまん"], [10_000_000, "いっせんまん"], [14, "じゅうよん"],
  ];
  for (const [n, k] of cases) assert.equal(numberWord(n), k, String(n));
  assert.equal(numberKanji(2026), "二千二十六");
  assert.equal(numberKanji(10000), "一万");
  assert.equal(numberKanji(300), "三百");
});

test("any number with any counter", async () => {
  const { readCount, getCounter } = await import("./counters");
  const r = (id: string, n: number) => readCount(getCounter(id)!, n)?.kana;
  const cases: [string, number, string][] = [
    ["hon", 300, "さんびゃっぽん"], ["hon", 600, "ろっぴゃっぽん"], ["hon", 800, "はっぴゃっぽん"], ["hon", 1000, "せんぼん"],
    ["hon", 3000, "さんぜんぼん"], ["hon", 8000, "はっせんぼん"], ["hon", 10000, "いちまんぼん"], ["hon", 21, "にじゅういっぽん"], ["hon", 20, "にじゅっぽん"],
    ["hon", 110, "ひゃくじゅっぽん"], ["hon", 101, "ひゃくいっぽん"], ["nin", 1, "ひとり"], ["nin", 11, "じゅういちにん"], ["nin", 12, "じゅうににん"],
    ["nin", 14, "じゅうよにん"], ["nin", 100, "ひゃくにん"], ["ji", 24, "にじゅうよじ"], ["ji", 17, "じゅうしちじ"], ["ji", 19, "じゅうくじ"],
    ["sai", 21, "にじゅういっさい"], ["sai", 20, "はたち"], ["en", 108, "ひゃくはちえん"], ["en", 104, "ひゃくよえん"], ["en", 4000, "よんせんえん"],
    ["satsu", 11, "じゅういっさつ"], ["satsu", 100, "ひゃくさつ"], ["fun", 30, "さんじゅっぷん"], ["fun", 11, "じゅういっぷん"], ["nen", 2026, "にせんにじゅうろくねん"],
    ["nichi", 13, "じゅうさんにち"], ["nichi", 20, "はつか"], ["kai", 100, "ひゃっかい"], ["kai", 1000, "せんかい"], ["ko", 100, "ひゃっこ"], ["hai", 1000, "せんばい"],
  ];
  for (const [id, n, k] of cases) assert.equal(r(id, n), k, `${n} ${id}`);
  assert.equal(r("tsu", 11), undefined);
  assert.equal(r("gatsu", 13), undefined);
});

test("test distractors never include the answer or an accepted alternative", async () => {
  const { distractors, COUNTERS } = await import("./counters");
  for (const c of COUNTERS) {
    if (c.native) continue;
    for (const x of c.cells) {
      const d = distractors(c, x);
      assert.ok(!d.includes(x.kana) && !d.some((s) => x.alt?.includes(s)), `${c.id} ${x.n}: ${d}`);
      assert.ok(d.every((s) => !/っ[なにぬねのまみむめもやゆよらりるれろわがぎぐげござじずぜぞだぢづでどばびぶべぼえ]/.test(s)), `${c.id} ${x.n}: ${d}`);
      // a changed reading must be testable unless its plain form is also accepted (3階 さんがい / さんかい)
      if (x.change !== "plain" && !x.alt?.includes(numKana(x.n) + c.kana)) assert.ok(d.length >= 1, `${c.id} ${x.n} changes, so it must be testable`);
    }
  }
});
