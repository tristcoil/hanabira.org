/**
 * The video insight panels show the header chip's number (T-INSIGHTS).
 *   npx tsx --test src/components-parser/videoKnowledge.test.ts
 */
import test from "node:test";
import assert from "node:assert/strict";
import { buildVideoKnowledge } from "./VideoComprehensionSummary";
import { blendComprehensibility } from "@/features/knowledge/comprehensibility";
import { summarizeVideoCoverage, type VideoWordFreq } from "@/features/coverage/videoCoverage";
import type { KnownWords } from "@/features/coverage/knownWords";

const kw = (k: string[], l: string[] = [], s: string[] = []): KnownWords => ({
  known: new Set(k),
  learning: new Set(l),
  seen: new Set(s),
  heat: {},
  jlptCoverage: null,
  generatedAt: 0,
});

const freq: VideoWordFreq = {
  words: [
    ["は", 9],
    ["食べる", 6],
    ["です", 5],
    ["映画", 4],
    ["見る", 3],
    ["面白い", 2],
    ["監督", 1],
  ],
  totalTokens: 30,
};
const knowledge = kw(["は", "食べる", "です"], ["映画"], ["見る"]);

test("headline is the header chip's: reported vocab % blended with studied grammar", () => {
  const vk = buildVideoKnowledge("u", freq, knowledge, 71, 2)!;
  assert.equal(vk.vocabPct, 71);
  assert.equal(vk.pct, Math.round(blendComprehensibility(71, 2, "video")));
  assert.equal(vk.newWords, summarizeVideoCoverage(freq, knowledge).newWords);
});

test("without a reported % the panels measure the same way the header does", () => {
  const vk = buildVideoKnowledge("u", freq, knowledge, null, 0)!;
  assert.equal(vk.pct, summarizeVideoCoverage(freq, knowledge).pct);
});

test("rows are content words by state, most frequent first; glue is left out", () => {
  const vk = buildVideoKnowledge("u", freq, knowledge, null, 0)!;
  assert.deepEqual(
    vk.rows.map((r) => [r.word, r.status]),
    [
      ["食べる", "known"],
      ["映画", "learning"],
      ["見る", "seen"],
      ["面白い", "new"],
      ["監督", "new"],
    ]
  );
  assert.deepEqual(vk.counts, { known: 1, learning: 1, seen: 1, new: 2 });
});

test("an empty video gives nothing to show", () => {
  assert.equal(buildVideoKnowledge("u", { words: [], totalTokens: 0 }, knowledge, null, 0), null);
});
