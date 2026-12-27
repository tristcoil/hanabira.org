// Run with: npx tsx --test src/app/word-relations/wordWebKnowledge.test.ts
//
// Word Web encounters (T-WORDREL bug): a conjugation map logs nothing, the
// layered view drops its conjugation layer, label nodes are not words.

import { test } from "node:test";
import assert from "node:assert/strict";
import { annotateRelType, type VocabNode } from "@/utils/wordRelations";
import { DEFAULT_MAP_JP } from "@/data/wordRelationsDefaults";
import { CONJUGATION_TYPE, encounterWords, isLexemeNode } from "./wordWebKnowledge";

const node = (word: string, children: VocabNode[] = []): VocabNode => ({ word, readings: [], children });

test("a conjugation map is never logged as encounters", () => {
  assert.deepEqual(encounterWords(DEFAULT_MAP_JP, CONJUGATION_TYPE, "ja"), []);
});

test("a synonym map logs its study-worthy words, label nodes left out", () => {
  const tree = node("食べる", [node("食う"), node("Polite Form", [node("召し上がる")])]);
  assert.deepEqual(encounterWords(tree, "synonyms", "ja"), ["食べる", "食う", "召し上がる"]);
});

test("the layered view drops the conjugation layer", () => {
  const tree = node("食べる", [
    annotateRelType(node("食べます", [node("食べました")]), CONJUGATION_TYPE),
    annotateRelType(node("食う"), "synonyms"),
    annotateRelType(node("飲む"), "antonyms"),
  ]);
  assert.deepEqual(encounterWords(tree, "all", "ja"), ["食べる", "食う", "飲む"]);
});

test("a node has a state when it is a word of its own", () => {
  const conj = annotateRelType(node("食べました"), CONJUGATION_TYPE);
  assert.equal(isLexemeNode(node("食べる"), "食べる", CONJUGATION_TYPE, "ja"), true, "the lemma at the root");
  assert.equal(isLexemeNode(node("食べました"), "食べる", CONJUGATION_TYPE, "ja"), false);
  assert.equal(isLexemeNode(conj, "食べる", "all", "ja"), false);
  assert.equal(isLexemeNode(annotateRelType(node("食う"), "synonyms"), "食べる", "all", "ja"), true);
  assert.equal(isLexemeNode(node("Polite Form"), "食べる", "synonyms", "ja"), false);
});
