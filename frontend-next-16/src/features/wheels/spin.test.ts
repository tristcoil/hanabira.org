import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { conjugate, VERBS } from "@/app/japanese/conjugation-practice/conjugation";
import { ALL_COUNTERS } from "@/features/counters/counters";
import { teFamilyForm } from "@/features/verb-wheel/wheel";
import { spinPools } from "./pools";
import { countQuestion, grammarQuestion, mixupQuestion, nextWheel, seeded, soundQuestion, verbQuestion, type SpinQuestion } from "./spin";

const pools = spinPools();
const RUNS = 400;
/** CLAUDE.md: no em dashes in anything a learner reads. */
const EM_DASH = String.fromCharCode(0x2014);

function wellFormed(q: SpinQuestion) {
  assert.ok(q.choices.length >= 2, `${q.key}: at least two choices`);
  assert.equal(new Set(q.choices).size, q.choices.length, `${q.key}: choices repeat: ${q.choices.join(" ")}`);
  assert.ok(q.answer >= 0 && q.answer < q.choices.length, `${q.key}: answer index in range`);
  const text = [q.prompt.text, q.note, q.ask, q.hint, q.explain, q.example, ...q.choices].filter(Boolean).join(" ");
  assert.ok(!text.includes(EM_DASH), `${q.key}: no em dash in "${text}"`);
  if (q.audio) assert.ok(q.audio.startsWith("/"), `${q.key}: audio is a site path`);
  assert.ok(q.href.startsWith("/"), `${q.key}: link is a site path`);
}

/** A static clip must exist on disk; d-api clips are served by the dictionary. */
function clipExists(src: string) {
  if (src.startsWith("/d-api/")) return;
  assert.ok(fs.existsSync(path.join(process.cwd(), "public", decodeURIComponent(src))), `missing clip ${src}`);
}

test("pools are filled from the registries", () => {
  assert.ok(pools.sounds.length > 200, `sound pool: ${pools.sounds.length}`);
  assert.ok(pools.mixups.length > 250, `mix-up pool: ${pools.mixups.length}`);
  assert.equal(pools.grammar.length, 28);
});

test("verb spins: the answer is what conjugate() makes", () => {
  for (let s = 1; s <= RUNS; s++) {
    const q = verbQuestion(seeded(s));
    wellFormed(q);
    const verb = VERBS.find((v) => v.kanji === q.prompt.text)!;
    assert.ok(verb && verb.type === "godan" && !verb.except, `${q.prompt.text} is a regular godan verb`);
    const family = q.key.split(":")[1] as "te" | "ta";
    assert.equal(q.choices[q.answer], teFamilyForm(verb, family).kanji);
    if (family === "te") assert.equal(q.choices[q.answer], conjugate(verb, "te").kanji);
    if (q.audio) clipExists(q.audio);
  }
});

test("counter spins: the answer is the hand-checked reading, never an accepted alternative as a wrong choice", () => {
  for (let s = 1; s <= RUNS; s++) {
    const q = countQuestion(seeded(s));
    wellFormed(q);
    const [, id, n] = q.key.split(":");
    const cell = ALL_COUNTERS.find((c) => c.id === id)!.cells.find((x) => x.n === Number(n))!;
    assert.equal(q.choices[q.answer], cell.kana);
    for (const alt of cell.alt ?? []) assert.ok(!q.choices.includes(alt), `${q.key}: ${alt} is also right`);
    clipExists(q.audio!);
  }
});

test("sound spins: the answer is the member's main on'yomi and no other true reading is offered as wrong", () => {
  for (let s = 1; s <= RUNS; s++) {
    const q = soundQuestion(pools.sounds, seeded(s));
    wellFormed(q);
    const m = pools.sounds.find((x) => `sound:${x.id}:${x.k}` === q.key)!;
    assert.equal(q.choices[q.answer], m.on[0]);
    q.choices.forEach((c, i) => i !== q.answer && assert.ok(!m.on.includes(c), `${q.key}: ${c} is also a reading of ${m.k}`));
    if (q.audio) clipExists(q.audio);
  }
});

test("mix-up spins: one right member, at the learner's level", () => {
  for (const level of ["N5", "N3", "N1"] as const) {
    for (let s = 1; s <= RUNS; s++) {
      const q = mixupQuestion({ ...pools, grammar: [] }, level, seeded(s));
      wellFormed(q);
      const g = pools.mixups.find((x) => `mixup:${x.slug}` === q.key)!;
      assert.equal(g.level, level);
      const right = q.choices[q.answer];
      const member = g.family === "dokei" ? g.members.find((m) => m.reading === right) : g.members.find((m) => m.text === right);
      assert.ok(member, `${q.key}: ${right} is a member`);
      if (g.family !== "dokei") assert.equal(member!.meaning, q.prompt.text);
      if (q.audio) clipExists(q.audio);
    }
  }
});

test("grammar spins: the sentence belongs to the right pattern", () => {
  for (let s = 1; s <= RUNS; s++) {
    const q = grammarQuestion(pools.grammar, seeded(s));
    wellFormed(q);
    const g = pools.grammar.find((x) => q.key === `grammar:${x.slug}`)!;
    const right = q.choices[q.answer];
    assert.equal(right === g.a ? g.exampleA.en : g.exampleB.en, q.prompt.text);
  }
});

test("consecutive spins land on different wheels", () => {
  const r = seeded(7);
  let last = nextWheel(r, null);
  for (let i = 0; i < 200; i++) {
    const w = nextWheel(r, last);
    assert.notEqual(w, last);
    last = w;
  }
});
