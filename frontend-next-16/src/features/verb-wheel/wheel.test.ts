import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { conjugate } from "@/app/japanese/conjugation-practice/conjugation";
import { AUDIO_DIR, IKU, OFF_WHEEL, ROW_FORMS, TE_ENDINGS, TE_GROUPS, VOWELS, VOWEL_VERBS, examplesFor, formOf, rowKana, rowVariants } from "./wheel";

test("every ending's examples really end in its group's sound", () => {
  assert.equal(TE_ENDINGS.length, 9);
  for (const { ending, group } of TE_ENDINGS) {
    const ex = examplesFor(ending);
    assert.ok(ex.length >= 1, ending);
    for (const v of ex) {
      assert.ok(conjugate(v, "te").kana.endsWith(TE_GROUPS[group].te), `${v.kanji} te`);
      assert.ok(conjugate(v, "ta").kana.endsWith(TE_GROUPS[group].ta), `${v.kanji} ta`);
    }
  }
  assert.equal(conjugate(IKU, "te").kana, "いって");
});

test("the vowel wheel walks the kana row", () => {
  const kaku = VOWEL_VERBS.find((v) => v.kanji === "書く")!;
  assert.deepEqual(VOWELS.map(({ v }) => rowKana(kaku, v)), ["か", "き", "く", "け", "こ"]);
  assert.deepEqual(VOWELS.map(({ v }) => formOf(kaku, ROW_FORMS[v][0].form).kana), ["かかない", "かきます", "かく", "かけば", "かこう"]);
  const kau = VOWEL_VERBS.find((v) => v.kanji === "買う")!;
  assert.equal(rowKana(kau, "a"), "わ");
  const taberu = VOWEL_VERBS.find((v) => v.kanji === "食べる")!;
  assert.deepEqual(VOWELS.map(({ v }) => rowKana(taberu, v)), ["べ", "べ", "べ", "べ", "べ"]);
});

test("test choices contain the answer once and the あ trap for う-verbs", () => {
  for (const v of VOWEL_VERBS.filter((x) => x.type === "godan")) {
    for (const { v: vw } of VOWELS) {
      const c = rowVariants(v, vw);
      assert.equal(c.filter((x) => x.right).length, 1, `${v.kanji} ${vw}`);
      assert.equal(new Set(c.map((x) => x.kana)).size, 5, `${v.kanji} ${vw}`);
    }
  }
  const kau = VOWEL_VERBS.find((v) => v.kanji === "買う")!;
  assert.ok(rowVariants(kau, "a").some((x) => x.kana === "かあない"));
  assert.ok(OFF_WHEEL.every((x) => x.verb));
});

const dir = path.join(process.cwd(), "public", AUDIO_DIR);
test("every spoken form has a clip once audio is generated", { skip: !fs.existsSync(dir) }, async () => {
  const { clipTexts } = await import("./clips");
  const missing = clipTexts().filter((t) => !fs.existsSync(path.join(dir, `${t}.mp3`)));
  assert.deepEqual(missing, []);
});

test("looked-up verbs conjugate by their JMdict class", async () => {
  const { rowToVerb, searchVerbs, ruTrapPool } = await import("./lookup");
  const rows = JSON.parse(fs.readFileSync(path.join(process.cwd(), "public/data/verbs/verb-index.json"), "utf8"));
  const get = (w: string, k?: string) => rowToVerb(rows.find((r: string[]) => r[0] === w && (!k || r[1] === k)));
  assert.equal(conjugate(get("行く", "いく"), "te").kanji, "行って");
  assert.equal(conjugate(get("問う"), "te").kanji, "問うて");
  assert.equal(conjugate(get("有る"), "nai").kanji, "ない");
  assert.equal(conjugate(get("いらっしゃる"), "masu").kanji, "いらっしゃいます");
  assert.equal(conjugate(get("切る"), "nai").kanji, "切らない");
  assert.equal(conjugate(get("着る"), "nai").kanji, "着ない");
  assert.equal(conjugate(get("来る", "くる"), "nai").kana, "こない");
  assert.equal(searchVerbs(rows, "nomu")[0][0], "飲む");
  assert.equal(searchVerbs(rows, "drink")[0][0], "飲む");
  const pool = ruTrapPool(rows);
  assert.ok(["帰る", "入る", "知る", "切る"].every((w) => pool.some((r) => r[0] === w && r[2] === "v5r")));
  assert.ok(pool.some((r) => r[0] === "食べる" && r[2] === "v1"));
});

test("the te family rides one wheel", async () => {
  const { teFamilyForm, teUse, groupSound } = await import("./wheel");
  const nomu = examplesFor("む")[0];
  assert.equal(teFamilyForm(nomu, "tari").kana.slice(-3), "んだり");
  assert.equal(teFamilyForm(nomu, "tara").kana.slice(-3), "んだら");
  assert.equal(groupSound(TE_GROUPS[0], "tara"), "ったら");
  const u = teUse(nomu, 3);
  assert.ok(u.kanji.endsWith("ではいけません") && u.speak.endsWith("でわいけません"));
  assert.equal(teFamilyForm(IKU, "tari").kanji, "行ったり");
});
