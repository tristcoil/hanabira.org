import { test } from "node:test";
import assert from "node:assert/strict";
import type { KnownWords } from "@/features/coverage/knownWords";
import { myVerbs } from "./weakVerbs";

const kw = (known: string[], learning: string[] = [], seen: string[] = []): KnownWords => ({
  known: new Set(known),
  learning: new Set(learning),
  seen: new Set(seen),
  heat: {},
  jlptCoverage: null,
  generatedAt: 0,
});

test("My verbs: only verbs the learner knows or is learning", () => {
  const mine = myVerbs(kw(["書く", "勉強"], ["下さる"], ["飲む"])).map((v) => v.kanji);
  assert.ok(mine.includes("書く"), "known");
  assert.ok(mine.includes("勉強する"), "the する-compound's corpus stem");
  assert.ok(mine.some((k) => k === "くださる" || k === "下さる"), "dictionary spelling");
  assert.ok(!mine.includes("飲む"), "a seen word is not the learner's yet");
});

test("My verbs: a bare kana reading is not enough, and no knowledge means none", () => {
  assert.deepEqual(myVerbs(kw(["かく", "あう"])).map((v) => v.kanji), []);
  assert.deepEqual(myVerbs(null), []);
});
