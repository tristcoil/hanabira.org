import assert from "node:assert/strict";
import { test } from "node:test";
import { encounterSummaryLine, parseEncounterSummary } from "./YourData";

test("parseEncounterSummary accepts only the summary shape", () => {
  assert.deepEqual(parseEncounterSummary({ words: 12431, contents: 84, generatedAt: "x" }), { words: 12431, contents: 84 });
  assert.equal(parseEncounterSummary({ words: "12" , contents: 1 }), null);
  assert.equal(parseEncounterSummary(null), null);
});

test("the reading history line", () => {
  assert.equal(
    encounterSummaryLine({ words: 12431, contents: 84 }),
    `Hanabira has met ${(12431).toLocaleString()} words with you across 84 videos and books`
  );
  assert.equal(encounterSummaryLine({ words: 1, contents: 0 }), "Hanabira has met 1 word with you");
  assert.equal(encounterSummaryLine({ words: 0, contents: 0 }), "No reading history yet");
});
