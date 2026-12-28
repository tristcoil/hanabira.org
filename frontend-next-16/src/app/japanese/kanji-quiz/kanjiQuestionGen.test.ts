import { test } from "node:test";
import assert from "node:assert/strict";
import type { QuizQuestion } from "@/components/quiz/types";
import { MODE_LABELS, testedWordOf } from "./kanjiQuestionGen";

const q = (modeLabel: string, itemKey: string, title: string): QuizQuestion => ({
  id: "q0",
  itemKey,
  modeLabel,
  prompt: { main: title, mainLang: "ja" },
  choices: [{ id: "c0", label: title, lang: "ja" }],
  correctId: "c0",
  feedback: { title },
});

test("word modes name the word the question showed", () => {
  assert.equal(testedWordOf(q(MODE_LABELS.reading, "kanji:政", "政治")), "政治");
  assert.equal(testedWordOf(q(MODE_LABELS.typed, "kanji:政", "政治")), "政治");
  assert.equal(testedWordOf(q(MODE_LABELS.orthography, "kanji:政", "政治")), "政治");
  assert.equal(testedWordOf(q("組合せ", "kanji:政", "政治")), "政治");
});

test("kanji-only modes and the bare character are kanji evidence only", () => {
  assert.equal(testedWordOf(q(MODE_LABELS.meaning, "kanji:政", "政")), null);
  assert.equal(testedWordOf(q(MODE_LABELS.glyph, "kanji:政", "政")), null);
  assert.equal(testedWordOf(q(MODE_LABELS.reading, "kanji:木", "木")), null);
  assert.equal(testedWordOf(q(MODE_LABELS.reading, "word:政治", "政治")), null);
});
