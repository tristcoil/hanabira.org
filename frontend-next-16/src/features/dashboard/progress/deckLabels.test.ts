import assert from "node:assert/strict";
import { test } from "node:test";
import { deckLabel, deckRows, deckSplit, type DeckTag } from "./deckLabels";

const tag = (collection: string, p_tag: string, s_tag: string, extra: Partial<DeckTag> = {}): DeckTag => ({
  collection,
  p_tag,
  s_tag,
  total: 10,
  due: 0,
  new: 0,
  unknown: 0,
  hard: 0,
  medium: 0,
  easy: 0,
  ...extra,
});

const sources: Record<string, string> = { youtube: "YouTube", manga: "Manga" };
const miningLabel = (s: string) => sources[s];

test("decks read as names, never raw tags", () => {
  assert.equal(deckLabel(tag("kanji", "JLPT_N3", "part_1")), "N3 kanji · set 1");
  assert.equal(deckLabel(tag("words", "JLPT_N3", "verbs-2")), "N3 words · verbs 2");
  assert.equal(deckLabel(tag("words", "JLPT_N3", "na-adjective")), "N3 words · な-adjectives");
  assert.equal(deckLabel(tag("words", "essential_600_verbs", "verbs-3")), "Essential verbs · set 3");
  assert.equal(deckLabel(tag("words", "suru_essential_600_verbs", "verbs-1")), "する verbs · set 1");
  assert.equal(deckLabel(tag("grammars", "JLPT_N5", "50")), "N5 grammar · points 26-50");
  assert.equal(deckLabel(tag("grammars", "JLPT_N4", "all")), "N4 grammar");
  assert.equal(deckLabel(tag("grammars", "JLPT_N2", "25")), "N2 grammar · points 1-25");
});

test("saved words name their source; the text parser's buckets are one deck", () => {
  assert.equal(deckLabel(tag("mining", "sentence_mining", "youtube"), miningLabel), "Saved words · YouTube");
  assert.equal(deckLabel(tag("mining", "sentence_mining", "japanese-vocab-2"), miningLabel), "Saved words · Text parser");
  assert.equal(deckLabel(tag("mining", "sentence_mining", "verbs-1"), miningLabel), "Saved words");
  assert.equal(deckLabel(tag("mining", "sentence_mining", "something-new"), miningLabel), "Saved words");
  assert.equal(deckLabel(tag("mining", "sentence_mining", "youtube")), "Saved words");
});

test("the split always adds up to the deck", () => {
  assert.deepEqual(deckSplit({ total: 20, new: 5, unknown: 7, hard: 3, medium: 4, easy: 6 }), {
    known: 6,
    learning: 6, // medium 4 + 2 scheduled cards without a rating
    struggling: 3,
    notStarted: 5,
  });
  // an older server without `new`: unrated cards count as not started
  assert.deepEqual(deckSplit({ total: 4, unknown: 4, hard: 0, medium: 0, easy: 0 }), {
    known: 0,
    learning: 0,
    struggling: 0,
    notStarted: 4,
  });
});

test("rows merge decks with one name and put the busiest first", () => {
  const rows = deckRows(
    [
      tag("kanji", "JLPT_N5", "part_1", { total: 79, due: 2, easy: 70, new: 9, unknown: 9 }),
      tag("mining", "sentence_mining", "japanese-vocab-1", { total: 5, due: 1, medium: 5 }),
      tag("mining", "sentence_mining", "japanese-verbs", { total: 3, due: 4, hard: 3 }),
      tag("words", "JLPT_N5", "part_1", { total: 0 }),
    ],
    miningLabel,
  );
  assert.deepEqual(
    rows.map((r) => [r.label, r.total, r.due]),
    [
      ["Saved words · Text parser", 8, 5],
      ["N5 kanji · set 1", 79, 2],
    ],
  );
  assert.equal(rows[0].struggling, 3);
  assert.equal(rows[0].learning, 5);
});
