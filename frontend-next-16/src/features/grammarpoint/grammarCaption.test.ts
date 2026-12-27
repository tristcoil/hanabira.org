// Run with: npx tsx --test src/features/grammarpoint/grammarCaption.test.ts
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  grammarChipTone,
  grammarDeckLine,
  learningFirst,
  deckCaptionText,
  deckCountsOf,
  isCarded,
  jlptTabFromParam,
} from "@/features/grammarpoint/grammarCaption";
import type { GrammarPointStatus } from "@/features/knowledge/grammarStatus";

const pt = (s: number, due = false): GrammarPointStatus => ({ s, due, leech: false, p_tag: "JLPT_N5" });

describe("grammar deck captions", () => {
  test("practice-only points (s=2) are not carded", () => {
    assert.equal(isCarded(pt(2)), false);
    assert.equal(isCarded(pt(3)), true);
    assert.equal(isCarded(undefined), false);
  });

  test("counts cards, known and due over unique titles", () => {
    const points: Record<string, GrammarPointStatus> = { a: pt(3, true), b: pt(4), c: pt(2), d: pt(5, true) };
    const c = deckCountsOf(["a", "b", "c", "d", "e", "a"], (t) => points[t]);
    assert.deepEqual(c, { cards: 3, known: 2, due: 2 });
    assert.equal(deckCaptionText(c), "3 in review · 2 known · 2 due");
    assert.equal(deckCaptionText(c, 14), "3 of 14 in your reviews · 2 known · 2 due");
  });

  test("nothing carded renders nothing; zero parts are dropped", () => {
    assert.equal(deckCaptionText({ cards: 0, known: 0, due: 0 }), null);
    assert.equal(deckCaptionText({ cards: 4, known: 0, due: 0 }), "4 in review");
  });

  test("level params", () => {
    assert.equal(jlptTabFromParam("N3"), "JLPT_N3");
    assert.equal(jlptTabFromParam("n1"), "JLPT_N1");
    assert.equal(jlptTabFromParam("JLPT_N5"), "JLPT_N5");
    assert.equal(jlptTabFromParam("N6"), null);
    assert.equal(jlptTabFromParam(undefined), null);
  });
});


describe("grammar chips", () => {
  test("deck line", () => {
    assert.equal(grammarDeckLine(undefined), "Not in your deck yet");
    assert.equal(grammarDeckLine(pt(2)), "Not in your deck yet");
    assert.equal(grammarDeckLine({ ...pt(3, true), stage: 2 }), "In your reviews · stage 2 · due today");
    assert.equal(grammarDeckLine({ ...pt(4), stage: null }), "In your reviews");
  });

  test("tones: a due known point keeps the accent (its ring must show)", () => {
    assert.equal(grammarChipTone(undefined), "plain");
    assert.equal(grammarChipTone(pt(3)), "learning");
    assert.equal(grammarChipTone(pt(4)), "known");
    assert.equal(grammarChipTone(pt(4, true)), "learning");
    assert.equal(grammarChipTone(pt(1)), "plain");
  });

  test("learning first, stable", () => {
    const tones: Record<string, ReturnType<typeof grammarChipTone>> = { a: "plain", b: "learning", c: "known", d: "learning" };
    assert.deepEqual(learningFirst(["a", "b", "c", "d"], (x) => tones[x]), ["b", "d", "a", "c"]);
  });
});
