import { test } from "node:test";
import assert from "node:assert/strict";
import { GENERATED, MIXUP_GROUPS, MIXUP_LEVELS, groupsAtLevel, imageOf, isToldApart, levelOf, wordFacts } from "./data";
import { buildRound, makeQuestion, type MixupQuestionType, type StrokeMap } from "./questions";
import strokesJson from "@/data/mixups/strokes.json";

const STROKES = strokesJson as StrokeMap;

// Deterministic PRNG so failures reproduce.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

test("every group yields a valid question of every type it supports", () => {
  for (const g of MIXUP_GROUPS) {
    for (const m of g.members) {
      for (const type of ["which", "blank", "meaning", "context", "reading", "hear", "listen", "particle"] as MixupQuestionType[]) {
        const q = makeQuestion(g, m, type, rng(1));
        if (!q) continue;
        const labels = q.choices.map((c) => c.label);
        assert.equal(new Set(labels).size, labels.length, `${g.slug} ${type}: duplicate choices`);
        assert.ok(q.choices.some((c) => c.id === q.correctId), `${g.slug} ${type}: correct id missing`);
        assert.equal(q.choices.length, g.members.length, `${g.slug} ${type}: choices must be the members`);
        if (type === "blank") {
          assert.ok(q.prompt.main.includes("□") && !q.prompt.main.includes(m.text), `${g.slug}: blank leaks the answer`);
        }
      }
    }
    // 自: the verb slot is blanked, never shown as kana (あく/あける would give it away).
    if (g.family === "tadoushi") {
      for (const m of g.members) {
        const q = makeQuestion(g, m, "particle", rng(8));
        assert.ok(q, `${g.slug}: no particle question for ${m.text}`);
        assert.ok(q!.prompt.main.includes("＿＿"), `${g.slug}: verb not blanked`);
        assert.ok(!q!.prompt.main.includes(m.text) && !q!.prompt.main.includes(m.reading!), `${g.slug}: particle prompt shows the verb`);
        // The nearest は/が/を before the slot must be が or を - a は topic leaves both verbs defensible.
        const before = q!.prompt.main.slice(0, q!.prompt.main.indexOf("＿＿"));
        const nearest = [...before].reverse().find((ch) => "はがを".includes(ch));
        assert.ok(nearest === "が" || nearest === "を", `${g.slug}: no が/を cue before the verb slot: ${q!.prompt.main}`);
      }
    }
    // 耳: every member has a clip, and the prompt is audio only.
    if (g.family === "minimal") {
      for (const m of g.members) {
        const q = makeQuestion(g, m, "listen", rng(9));
        assert.ok(q?.prompt.audioSrc, `${g.slug}: no listening clip for ${m.reading}`);
        assert.ok(!q!.prompt.main.includes(m.reading!), `${g.slug}: listening prompt shows the answer`);
      }
    }
    // Sentence questions never show the answer: 音/訓 hide the spelling, 読 hides the reading.
    if (g.family === "homophone" || g.family === "dojikun" || g.family === "dokei") {
      for (const m of g.members) {
        const type = g.family === "dokei" ? "reading" : "context";
        const q = makeQuestion(g, m, type, rng(7));
        assert.ok(q, `${g.slug}: no ${type} question for ${m.text}${m.reading}`);
        const answer = g.family === "dokei" ? m.reading! : m.text;
        assert.ok(!q!.prompt.main.includes(answer) || g.family === "dokei", `${g.slug}: context prompt shows ${answer}`);
        if (g.family === "dokei") {
          assert.ok(!q!.prompt.ruby!.includes(`[${m.reading}]`), `${g.slug}: reading prompt annotates the answer`);
          assert.equal(q!.prompt.playable, undefined, `${g.slug}: reading question must not play the answer`);
        }
        assert.ok(q!.prompt.main.includes("「"), `${g.slug}: target is not bracketed`);
      }
    }
    // Every member can be asked at least one way.
    for (const m of g.members) {
      assert.ok(makeQuestion(g, m, "which", rng(2)), `${g.slug}: no question for ${m.text}`);
    }
  }
});

test("pitch listening only uses clips that passed the F0 gate", () => {
  let asked = 0;
  for (const g of MIXUP_GROUPS) {
    for (const m of g.members) {
      const q = makeQuestion(g, m, "hear", rng(10));
      if (!q) continue;
      asked++;
      assert.equal(g.family, "homophone");
      assert.equal(q.prompt.audioSrc, GENERATED.pitchAudio[`${m.text}|${m.reading}`]);
    }
  }
  assert.ok(asked > 0, "some pitch clips should have passed");
});

test("a blank never has two right answers", () => {
  for (const g of MIXUP_GROUPS) {
    for (const m of g.members) {
      const q = makeQuestion(g, m, "blank", rng(3));
      if (!q) continue;
      const kana = q.prompt.sub!.split(" · ")[0];
      for (const o of g.members) {
        if (o === m) continue;
        const alt = q.prompt.main.replace("□", o.text);
        assert.notEqual(wordFacts(alt)?.kana, kana, `${g.slug}: ${alt} also reads ${kana}`);
      }
    }
  }
});

test("rounds interleave groups and respect the size", () => {
  for (const level of MIXUP_LEVELS) {
    const groups = groupsAtLevel(level);
    if (groups.length < 2) continue;
    const round = buildRound(groups, 12, {}, rng(4));
    assert.ok(round.length > 0 && round.length <= 12, `${level}: round size ${round.length}`);
    for (let i = 1; i < round.length; i++) {
      assert.notEqual(round[i].itemKey, round[i - 1].itemKey, `${level}: same group back to back at ${i}`);
    }
    assert.equal(new Set(round.map((q) => q.id)).size, round.length, `${level}: duplicate question ids`);
  }
});

test("weak groups are drilled first", () => {
  const groups = groupsAtLevel("N5");
  const mastery = Object.fromEntries(groups.slice(1).map((g) => [`mixup:${g.slug}`, { correct: 5, attempts: 5 }]));
  const round = buildRound(groups, 6, mastery, rng(5));
  assert.ok(round.some((q) => q.itemKey === `mixup:${groups[0].slug}`), "the only unmastered group must be in the round");
});

test("single-group drill (group page) stays on that group", () => {
  const g = MIXUP_GROUPS[0];
  const round = buildRound([g], 5, {}, rng(6));
  assert.equal(round.length, 5);
  assert.ok(round.every((q) => q.itemKey === `mixup:${g.slug}`));
});

test("every group has a level", () => {
  for (const g of MIXUP_GROUPS) assert.ok(MIXUP_LEVELS.includes(levelOf(g)), g.slug);
});

// ---- Personal mix-ups + quiz hooks ----------------------------------------

import { confusedKanji, confusedWithFor, findMixupPair, withMixupLinks } from "./pairs";
import { mergeConfusions, summarizeMine } from "./mine";
import type { QuizQuestion } from "@/components/quiz/types";

test("pair lookup works for kanji and for words that differ in one kanji", () => {
  assert.equal(findMixupPair("未", "末")?.slug, "mi-matsu");
  assert.equal(findMixupPair("末", "未")?.slug, "mi-matsu");
  assert.equal(findMixupPair("末っ子", "未っ子")?.slug, "mi-matsu");
  assert.equal(findMixupPair("時間", "持間")?.slug, "matsu-motsu-toku-toki");
  assert.equal(findMixupPair("未", "犬"), undefined);
  assert.deepEqual(confusedKanji("以外", "意外"), ["以", "意"]);
  assert.equal(confusedKanji("学生", "先週"), null, "two differing kanji is not one mix-up");
  assert.equal(confusedKanji("学生", "大学生"), null, "different lengths");
  assert.equal(confusedKanji("たべる", "のべる"), null, "kana differences are not kanji mix-ups");
});

const q = (itemKey: string, labels: string[], correct: number): QuizQuestion => ({
  id: "t",
  itemKey,
  modeLabel: "m",
  prompt: { main: "x", mainLang: "en" },
  choices: labels.map((label, i) => ({ id: `c${i}`, label, lang: "ja" as const })),
  correctId: `c${correct}`,
  feedback: { title: "x" },
});

test("quiz questions get a mix-up link only on look-alike distractors", () => {
  const linked = withMixupLinks(q("kanji:未", ["未", "末", "犬", "木"], 0));
  assert.deepEqual(Object.keys(linked.feedback.mixups ?? {}), ["c1"]);
  assert.equal(linked.feedback.mixups!.c1.href, "/japanese/mix-ups/mi-matsu");
  const plain = q("kanji:犬", ["犬", "猫"], 0);
  assert.equal(withMixupLinks(plain), plain, "no mix-up → same object");
});

test("confusedWith resolves to the picked kanji for kanji items", () => {
  assert.equal(confusedWithFor(q("kanji:未", ["未", "末"], 0), "c1"), "末");
  assert.equal(confusedWithFor(q("kanji:末", ["末っ子", "未っ子"], 0), "c1"), "未");
  assert.equal(confusedWithFor(q("word:意外", ["意外", "以外"], 0), "c1"), "以外");
  assert.equal(confusedWithFor(q("kanji:未", ["未", "末"], 0), "c0"), undefined, "correct pick");
});

test("local and server confusions merge by max, not sum", () => {
  const merged = mergeConfusions({ "未→末": 2, "待→持": 1 }, [
    { word: "未", picked: "末", count: 3 },
    { word: "以外", picked: "意外", count: 2 },
  ]);
  const byKey = Object.fromEntries(merged.map((c) => [`${c.word}→${c.picked}`, c.count]));
  assert.deepEqual(byKey, { "未→末": 3, "待→持": 1, "以外→意外": 2 });
});

test("summary: curated groups count every direction, unknown pairs need a repeat", () => {
  const mine = summarizeMine([
    { word: "未", picked: "末", count: 2 },
    { word: "末", picked: "未", count: 1 },
    { word: "待", picked: "持", count: 1 },
    { word: "以外", picked: "意外", count: 2 },
    { word: "学生", picked: "先生", count: 2 },
    { word: "猫", picked: "犬", count: 1 },
  ]);
  assert.deepEqual(mine.groups.map((g) => [g.slug, g.count]), [
    ["mi-matsu", 3],
    ["igai-except-unexpected", 2],
    ["matsu-motsu-toku-toki", 1],
  ]);
  assert.deepEqual(mine.others.map((o) => o.word), ["学生"]);
});

// ---- /learn watch-outs ----------------------------------------------------

import { allUnitsFor } from "@/content/curriculum/registry";
import { taughtBy, watchOutsFor } from "./learn";
import pairsJson from "@/data/mixups/pairs.json";

test("a unit's watch-out is a pair whose second side that unit teaches", () => {
  const pairs = pairsJson as Record<string, { slug: string }>;
  const known = new Set<string>();
  const seenSlugs = new Set<string>();
  let flagged = 0;
  for (const unit of allUnitsFor("ja")) {
    const now = taughtBy(unit.id);
    for (const ref of watchOutsFor(unit.id)) {
      flagged++;
      assert.ok(!seenSlugs.has(ref.slug), `${ref.slug} flagged twice`);
      seenSlugs.add(ref.slug);
      const opens = Object.entries(pairs).some(([key, r]) => {
        if (r.slug !== ref.slug) return false;
        const [a, b] = key.split("|");
        const all = new Set([...known, ...now]);
        return all.has(a) && all.has(b) && (now.has(a) || now.has(b));
      });
      assert.ok(opens, `${unit.id}: ${ref.title} is flagged but no pair of it opens here`);
    }
    for (const x of now) known.add(x);
  }
  assert.ok(flagged > 10, "the path should open a good number of mix-ups");
  assert.ok(watchOutsFor("1.6").some((r) => r.slug === "tou-ma-kiku"), "問/間/聞 opens in unit 1.6");
});

// ---- Cross-device sync ----------------------------------------------------

import { mergeQuizSlice } from "@/components/quiz/useQuizStore";

test("syncing takes the max per key, never a sum", () => {
  const local = {
    totalXP: 0, bestStreak: 0, dailyStreak: 0, lastPlayedDay: "",
    mastery: { "mixup:mi-matsu": { correct: 2, attempts: 5 }, "kanji:未": { correct: 1, attempts: 1 } },
    confusions: { "未→末": 3 },
  };
  const merged = mergeQuizSlice(local, {
    mastery: { "mixup:mi-matsu": { correct: 1, attempts: 7 }, "mixup:tou-ma-kiku": { correct: 3, attempts: 3 } },
    confusions: { "未→末": 2, "問→間": 1 },
  });
  assert.deepEqual(merged.mastery["mixup:mi-matsu"], { correct: 2, attempts: 7 });
  assert.deepEqual(merged.mastery["mixup:tou-ma-kiku"], { correct: 3, attempts: 3 });
  assert.deepEqual(merged.mastery["kanji:未"], { correct: 1, attempts: 1 }, "other quizzes untouched");
  assert.deepEqual(merged.confusions, { "未→末": 3, "問→間": 1 });
  // Idempotent: merging the same copy twice changes nothing.
  assert.deepEqual(mergeQuizSlice(merged, { mastery: { "mixup:mi-matsu": { correct: 1, attempts: 7 } } }), merged);
});

test("the 済 seal needs a clean record, not three lucky guesses", () => {
  const at = (correct: number, attempts: number) => isToldApart({ "mixup:mi-matsu": { correct, attempts } }, "mi-matsu");
  assert.equal(at(5, 5), true, "a perfect round");
  assert.equal(at(4, 6), true, "4 of 5 (the miss costs two attempts)");
  assert.equal(at(3, 7), false, "3 of 5 is not yet telling them apart");
  assert.equal(at(3, 11), false, "a guesser's record");
  assert.equal(at(2, 2), false, "too little evidence");
  assert.equal(at(8, 12), true, "a shaky start, then a perfect round");
  assert.equal(isToldApart({}, "mi-matsu"), false, "never drilled");
});

test("tap-the-stroke: the answer strokes exist and the prompt names only what they rule out", () => {
  let count = 0;
  for (const g of MIXUP_GROUPS.filter((x) => x.family === "kanji")) {
    for (const m of g.members) {
      const q = makeQuestion(g, m, "stroke", rng(3), STROKES);
      if (!q) continue;
      count++;
      const pick = q.strokePick!;
      assert.equal(q.choices.length, 0, `${g.slug} ${m.text}: stroke questions have no choices`);
      assert.ok(pick.correct.length > 0 && pick.correct.every((i) => i >= 0 && i < pick.paths.length), `${g.slug} ${m.text}: stroke index out of range`);
      assert.ok(pick.correct.length * 2 <= pick.paths.length, `${g.slug} ${m.text}: a random tap would be a fair bet`);
      const vs = GENERATED.strokeVs[g.slug][m.text];
      for (const o of g.members.filter((x) => x !== m)) {
        const named = q.prompt.sub!.includes(`“${o.meaning.split(/[,;]/)[0].trim()}”`);
        assert.equal(named, vs.includes(o.text), `${g.slug} ${m.text}: prompt ${named ? "names" : "omits"} ${o.text}`);
      }
    }
  }
  assert.ok(count > 200, `only ${count} stroke questions`);
});

test("tap-the-stroke: the cases a human review corrected stay corrected", () => {
  const q = (slug: string, text: string) => {
    const g = MIXUP_GROUPS.find((x) => x.slug === slug)!;
    return makeQuestion(g, g.members.find((m) => m.text === text)!, "stroke", rng(5), STROKES);
  };
  assert.match(q("hi-me-shiro-ji", "白")!.prompt.sub!, /not “sun”\.$/, "白's tick rules out 日 only - 自 has one too");
  assert.equal(q("hi-me-shiro-ji", "日"), null, "日 lacks a bar - nothing to tap");
  assert.deepEqual(q("ya-ushinau", "失")!.strokePick!.correct, [3], "失: the stroke that pokes through");
  assert.deepEqual(q("wakai-nigai", "若")!.strokePick!.correct, [3], "若: the slanting ノ, not the shared bar");
  assert.equal(q("hirou-suteru", "拾"), null, "拾 only lacks 捨's cross");
  assert.deepEqual(q("ase-kitanai", "汚")!.strokePick!.correct, [5], "汚: the hooked stroke, not the shared bars");
  assert.equal(q("sui-ai-chuu", "哀"), null, "哀's 口 is inside 衷's 中 too");
  assert.match(q("midori-roku-en", "緑")!.prompt.sub!, /not “record”\.$/, "緑's 糸 does not tell it from 縁");
});

test("picture questions: every photo is askable, and never for a member without one", () => {
  let asked = 0;
  for (const g of MIXUP_GROUPS) {
    for (const m of g.members) {
      const q = makeQuestion(g, m, "picture", rng(7));
      const photo = imageOf(g, m);
      if (!photo) {
        assert.equal(q, null, `${g.slug} ${m.text}: picture question without a photo`);
        continue;
      }
      assert.ok(q, `${g.slug} ${m.text}: has a photo but no picture question`);
      asked++;
      assert.equal(q!.prompt.image?.src, photo.src);
      assert.equal(q!.choices.length, g.members.length);
      // The photo is the prompt: the English gloss must not also appear.
      assert.ok(!q!.prompt.main.includes(m.meaning) && !(q!.prompt.sub ?? "").includes(m.meaning), `${g.slug} ${m.text}: gloss leaks`);
    }
  }
  assert.equal(asked, 34);
});
