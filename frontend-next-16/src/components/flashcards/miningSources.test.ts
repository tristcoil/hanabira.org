import { test } from "node:test";
import assert from "node:assert/strict";
import { getMiningSource, miningSourceKey } from "./miningSources";

// Decks saved by features that are not in this edition (games, Paper Theater,
// ukiyo-e prints) still exist in learners' data: they must stay visible with a
// readable name and must never link to a page that is gone.
test("decks from removed features fall back to a readable name and the parser", () => {
  for (const tag of ["kotodama", "satoyama", "hakoniwa", "kikko", "ukiyoe", "theater_kaguya_hime", "monogatari_sharaku"]) {
    const source = getMiningSource(tag);
    assert.equal(source.emptyHref, "/text-parser", tag);
    assert.ok(source.label.length > 0, tag);
  }
  assert.equal(getMiningSource("theater_great_wave").label, "Theater great wave");
  assert.equal(getMiningSource("interview").emptyHref, "/text-parser");
});

test("poem decks link back to where their words were saved", () => {
  assert.equal(getMiningSource(miningSourceKey("poetry", "jp")).emptyHref, "/comprehensible");
});

test("unknown tags still humanize", () => {
  assert.equal(getMiningSource("word-list_2").label, "Word list 2");
});
