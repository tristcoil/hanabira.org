// Run: npx tsx --test src/app/japanese/conjugation-practice/conjugation.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { ADJECTIVES, conjugateAdj } from "./adjectives";
import { diagnose } from "./diagnose";
import {
  ADJ_WORDS,
  VERB_WORDS,
  Word,
  breakdown,
  collidingForms,
  accepted,
  conjugateWord,
  formGlossWord,
  formationMistakes,
  formsOf,
  ruleHintWord,
} from "./drill";
import { DEFAULT_SETTINGS, Settings, avoidSet, buildQuestion, comboKey, migrateSettings } from "./question";

const word = (kanji: string): Word => {
  const w = [...VERB_WORDS, ...ADJ_WORDS].find((x) => x.kanji === kanji);
  if (!w) throw new Error(`no word ${kanji}`);
  return w;
};

const kind = (w: string, form: Parameters<typeof diagnose>[1], input: string) =>
  diagnose(word(w), form, input)?.kind ?? null;

test("diagnosis: wrong verb class", () => {
  assert.equal(kind("帰る", "masu", "かえます"), "wrong_class");
  assert.match(diagnose(word("帰る"), "masu", "かえます")!.message, /godan/);
  assert.equal(kind("食べる", "masu", "たべります"), "wrong_class");
  assert.equal(kind("入る", "te", "はいて"), "wrong_class");
  // Romaji input is converted before matching.
  assert.equal(kind("帰る", "masu", "kaemasu"), "wrong_class");
});

test("diagnosis: another form of the same verb", () => {
  const d = diagnose(word("書く"), "te", "かいた");
  assert.equal(d?.kind, "other_form");
  assert.match(d!.message, /past \(〜た\), not the te-form/);
  assert.equal(kind("帰る", "nai", "かえりません"), "other_form");
  // Ichidan potential = passive: both are named.
  assert.match(diagnose(word("食べる"), "causative", "たべられる")!.message, /potential \/ passive/);
});

test("diagnosis: regularised exceptions", () => {
  assert.equal(kind("行く", "te", "いいて"), "exception");
  assert.equal(kind("行く", "ta", "行いた"), "exception");
  assert.equal(kind("ある", "nai", "あらない"), "exception");
  assert.match(diagnose(word("くださる"), "masu", "くださります")!.message, /Honorific/);
  assert.match(diagnose(word("来る"), "nai", "きない")!.message, /read こ/);
  assert.match(diagnose(word("勉強する"), "potential", "べんきょうされる")!.message, /できる/);
});

test("diagnosis: kana slips", () => {
  assert.match(diagnose(word("読む"), "te", "よんて")!.message, /dakuten/);
  // まて would be 待つ's imperative - named as that form, not as a slip.
  assert.equal(kind("待つ", "te", "まて"), "other_form");
  assert.match(diagnose(word("買う"), "te", "かて")!.message, /small っ is missing/);
  assert.match(diagnose(word("待つ"), "te", "まつて")!.message, /full-size つ/);
  assert.match(diagnose(word("書く"), "volitional", "かこ")!.message, /long vowel/);
});

test("diagnosis: adjectives", () => {
  assert.match(diagnose(word("高い"), "adj_deshita", "たかいでした")!.message, /never/);
  assert.match(diagnose(word("高い"), "adj_deshita", "たかかったでした")!.message, /Double past/);
  assert.match(diagnose(word("きれい"), "adj_nai", "きれくない")!.message, /な-adjective/);
  assert.match(diagnose(word("いい"), "adj_nai", "いくない")!.message, /よい/);
  assert.equal(kind("静か", "adj_nai", "しずかだった"), "other_form");
});

test("diagnosis: correct answers, alternatives and unknown input", () => {
  assert.equal(diagnose(word("書く"), "te", "かいて"), null);
  assert.equal(diagnose(word("書く"), "te", "書いて"), null);
  assert.equal(diagnose(word("書く"), "causative_passive", "かかされる"), null);
  assert.equal(diagnose(word("静か"), "adj_masen", "しずかじゃないです"), null);
  assert.equal(diagnose(word("書く"), "masu", "ぜんぜんちがう"), null);
  assert.equal(diagnose(word("書く"), "masu", ""), null);
});

test("breakdown: dictionary form -> stem change -> ending", () => {
  const b = breakdown(word("帰る"), "masu");
  assert.deepEqual([b.stem.kanji, b.ending, b.change], ["帰り", "ます", "る → り"]);
  const t = breakdown(word("書く"), "te");
  assert.deepEqual([t.stem.kanji, t.ending, t.change], ["書い", "て", "く → い"]);
  const n = breakdown(word("食べる"), "masu_nai");
  assert.deepEqual([n.stem.kanji, n.ending, n.change], ["食べ", "ません", "drop る"]);
  const s = breakdown(word("する"), "masu");
  assert.deepEqual([s.stem.kanji, s.ending, s.change], ["し", "ます", "する → し"]);
  const a = breakdown(word("高い"), "adj_nai");
  assert.deepEqual([a.stem.kanji, a.ending, a.change], ["高", "くない", "drop い"]);
  assert.equal(breakdown(word("ある"), "nai").irregular, true);
  assert.equal(breakdown(word("行く"), "te").irregular, true);
  assert.deepEqual(
    [breakdown(word("高い"), "adj_desu").stem.kanji, breakdown(word("高い"), "adj_desu").ending],
    ["高い", "です"]
  );
});

test("breakdown reassembles every drillable answer", () => {
  for (const w of [...VERB_WORDS, ...ADJ_WORDS]) {
    for (const f of formsOf(w)) {
      const b = breakdown(w, f.id);
      const answer = conjugateWord(w, f.id);
      assert.equal(b.stem.kana + b.ending, answer.kana, `${w.kanji} ${f.id}`);
      assert.equal(b.stem.kanji + b.ending, answer.kanji, `${w.kanji} ${f.id}`);
    }
  }
});

test("adjective data is well-formed", () => {
  const seen = new Set<string>();
  for (const a of ADJECTIVES) {
    assert.ok(!seen.has(a.kanji), `duplicate ${a.kanji}`);
    seen.add(a.kanji);
    assert.ok(/^[぀-ゟ]+$/.test(a.kana), `kana-only reading: ${a.kanji}`);
    if (a.type === "i") {
      assert.ok(a.kanji.endsWith("い") && a.kana.endsWith("い"), `${a.kanji} is an i-adjective`);
    }
  }
  for (const na of ["きれい", "嫌い"]) assert.equal(ADJECTIVES.find((a) => a.kanji === na)?.type, "na");
  const ii = ADJECTIVES.find((a) => a.kanji === "いい")!;
  assert.equal(conjugateAdj(ii, "adj_nai").kana, "よくない");
  assert.equal(conjugateAdj(ii, "adj_desu").kana, "いいです");
  assert.equal(conjugateAdj(ADJECTIVES.find((a) => a.kanji === "かっこいい")!, "adj_ta").kana, "かっこよかった");
});

test("identify questions are never ambiguous", () => {
  assert.ok(collidingForms(word("食べる"), "potential").some((f) => f.id === "passive"));
  const s: Settings = {
    ...DEFAULT_SETTINGS,
    mode: "identify",
    levels: ["N5", "N4", "N3"],
    wordType: "both",
    forms: ["potential", "passive", "causative", "ta", "te", "nai", "ba", "tara"],
  };
  for (let i = 0; i < 400; i++) {
    const q = buildQuestion(s);
    const surface = q.answer.kana;
    assert.equal(q.formChoices.length, 4);
    const hits = q.formChoices.filter((f) =>
      [conjugateWord(q.word, f.id), ...(conjugateWord(q.word, f.id).alt ?? [])].some((c) => c.kana === surface)
    );
    assert.equal(hits.length, 1, `${q.word.kanji} ${q.form.id}`);
  }
});

test("tap options never contain a second correct answer", () => {
  const s: Settings = { ...DEFAULT_SETTINGS, levels: ["N5", "N4", "N3"], wordType: "both" };
  for (let i = 0; i < 400; i++) {
    const q = buildQuestion(s);
    const ok = new Set([q.answer, ...(q.answer.alt ?? [])].map((c) => c.kana));
    assert.equal(q.options.filter((o) => ok.has(o.kana)).length, 1);
  }
});

test("stored settings migrate instead of wiping", () => {
  const old = { mode: "type", levels: ["N4"], forms: ["te", "bogus"], verbGroups: ["godan"], romajiConvert: false, furigana: false };
  const s = migrateSettings(old);
  assert.equal(s.mode, "type");
  assert.deepEqual(s.levels, ["N4"]);
  assert.deepEqual(s.forms, ["te"]);
  assert.equal(s.wordType, "verbs");
  assert.equal(s.endless, false);
  assert.equal(s.furigana, false);
  assert.deepEqual(migrateSettings(null), DEFAULT_SETTINGS);
});

test("formation mistakes: the slips learners make, never a right answer", () => {
  const kanji = (w: string, f: Parameters<typeof formationMistakes>[1]) => formationMistakes(word(w), f).map((m) => m.c.kanji);
  assert.ok(kanji("書く", "te").includes("書って"));
  assert.ok(kanji("書く", "te").includes("書きて"));
  assert.ok(kanji("泳ぐ", "ta").includes("泳いた"));
  assert.ok(kanji("買う", "nai").includes("買あない"));
  assert.ok(kanji("行く", "te").includes("行いて"));
  assert.ok(kanji("書く", "masu").includes("書くます"));
  for (const w of [...VERB_WORDS, ...ADJ_WORDS]) {
    for (const f of formsOf(w)) {
      const right = new Set(accepted(conjugateWord(w, f.id)).flatMap((c) => [c.kana, c.kanji]));
      for (const m of formationMistakes(w, f.id)) {
        assert.ok(!right.has(m.c.kana) && !right.has(m.c.kanji), `${w.kanji} ${f.id}: ${m.c.kanji} is actually right`);
      }
    }
  }
});

test("tap options: unique by kana and by kanji, exactly one right", () => {
  const all: Settings = { ...DEFAULT_SETTINGS, levels: ["N5", "N4", "N3"], wordType: "both" };
  for (let i = 0; i < 400; i++) {
    const q = buildQuestion(all);
    const kanji = q.options.map((o) => o.kanji);
    assert.equal(new Set(kanji).size, kanji.length, `duplicate option kanji: ${kanji.join(" ")}`);
    const right = accepted(q.answer).map((c) => c.kana);
    assert.equal(q.options.filter((o) => right.includes(o.kana)).length, 1);
  }
});

test("diagnosis: formation and usage mistakes", () => {
  assert.equal(kind("書く", "te", "かって"), "formation");
  assert.equal(kind("泳ぐ", "te", "およいて"), "formation");
  assert.equal(kind("買う", "nai", "かあない"), "formation");
  assert.equal(kind("書く", "nai", "かきない"), "formation");
  assert.equal(kind("食べる", "potential", "たべれる"), "usage");
  assert.equal(kind("来る", "potential", "これる"), "usage");
  assert.equal(kind("行く", "te_nai", "いかないで"), "usage");
});

test("glosses: honorifics, existence and non-volitional verbs", () => {
  const g = (w: string, f: Parameters<typeof formGlossWord>[1]) => formGlossWord(word(w), f);
  assert.ok(!g("くださる", "masu").includes("(to me"));
  assert.ok(g("くださる", "masu").startsWith('"(Your teacher)'));
  assert.ok(g("ある", "masu").startsWith('"There is'));
  assert.ok(g("知る", "masu").includes("find out"));
  assert.ok(g("食べる", "passive").includes("is eaten"));
  assert.ok(g("書く", "causative_passive").includes("am made to"));
  // Irregular hints describe the change; they never print the finished form.
  assert.ok(!ruleHintWord(word("する"), "masu").includes("します"));
  assert.ok(!ruleHintWord(word("来る"), "nai").includes("こない"));
});

test("drill skips: no ×咲こう, ×決まりたい, ×分かろう", () => {
  const ids = (w: string) => formsOf(word(w)).map((f) => f.id);
  assert.ok(!ids("咲く").includes("volitional"));
  assert.ok(ids("咲く").includes("causative"));
  assert.ok(!ids("決まる").includes("tai"));
  assert.ok(!ids("分かる").includes("volitional"));
  assert.ok(ids("限る").includes("passive"));
});

test("rounds: a combo twice, or just missed, is avoided", () => {
  const w = word("書く");
  const ma = { id: "masu" as const };
  const te = { id: "te" as const };
  const avoid = avoidSet([
    { word: w, form: ma, correct: true },
    { word: w, form: ma, correct: true },
    { word: w, form: te, correct: false },
  ]);
  assert.ok(avoid.has(comboKey(w, "masu")));
  assert.ok(avoid.has(comboKey(w, "te")));
  const s: Settings = { ...DEFAULT_SETTINGS, levels: ["N5"], forms: ["masu", "te"] };
  for (let i = 0; i < 100; i++) {
    const q = buildQuestion(s, { avoid });
    assert.ok(!avoid.has(comboKey(q.word, q.form.id)) || q.word.kanji !== "書く");
  }
});
