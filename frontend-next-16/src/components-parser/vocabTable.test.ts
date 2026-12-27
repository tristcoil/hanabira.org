import { test } from "node:test";
import assert from "node:assert/strict";

import { vocabCellWord, vocabTableWords } from "./vocabTable";

test("the first column of each body row, header and separator skipped", () => {
  const md = [
    "| Word | Reading | Meaning |",
    "|------|---------|---------|",
    "| 結局 | けっきょく | after all |",
    "| **食べる** | たべる | to eat |",
    "| 飲む | のむ | to drink |",
  ].join("\n");
  assert.deepEqual(vocabTableWords(md), ["結局", "食べる", "飲む"]);
});

test("a reading in brackets and code marks are not part of the word", () => {
  assert.equal(vocabCellWord(" `食べる（たべる）` "), "食べる");
  assert.equal(vocabCellWord("学校 (gakkou)"), "学校");
  assert.equal(vocabCellWord("  "), "");
});

test("text around the table and a second table", () => {
  const md = [
    "Here is the list:",
    "| Word | Meaning |",
    "| :--- | ---: |",
    "| 場合 | case |",
    "",
    "| Word | Meaning |",
    "|---|---|",
    "| 勉強 | study |",
  ].join("\n");
  assert.deepEqual(vocabTableWords(md), ["場合", "勉強"]);
});

test("no table, no words", () => {
  assert.deepEqual(vocabTableWords("I could not find vocabulary."), []);
});
