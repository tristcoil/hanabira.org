import { test } from "node:test";
import assert from "node:assert/strict";
import { miningContext, type MiningLineInfo } from "./miningContext";

const story = {
  source: "text", deck: "stories", keepWholeLine: true,
  text: "こんにちは！アンナです。", en: "Hello! I'm Anna.",
  audioUrl: "/audio/story-line.mp3", sourceUrl: "/stories/new-friend#line-1", sourceTitle: "A new friend",
} satisfies MiningLineInfo & { text: string };

test("a word from one sentence retains the complete story line matching its English and audio", () => {
  const result = miningContext("アンナです。", story);
  assert.equal(result.cardSentence, story.text);
  assert.equal(result.line.en, story.en);
  assert.equal(result.line.audioUrl, story.audioUrl);
  assert.equal(result.line.sourceUrl, story.sourceUrl);
  assert.equal(result.line.deck, "stories");
});

test("stale or empty selections cannot inherit another line's source or deck", () => {
  for (const sentence of ["大学は大きい。", "", "！？"]) {
    assert.deepEqual(miningContext(sentence, story), { line: null, cardSentence: sentence });
  }
});

test("ordinary text keeps the selected sentence; timed video keeps its cue", () => {
  const text = { source: "text" as const, text: "First sentence. Second sentence." };
  assert.equal(miningContext("Second sentence.", text).cardSentence, "Second sentence.");
  const video = { ...text, source: "video" as const, offset: 5, duration: 2, en: "A cue" };
  const result = miningContext("Second sentence.", video);
  assert.equal(result.cardSentence, text.text);
  assert.equal(result.line.offset, 5);
  assert.equal(result.line.duration, 2);
});

// Real lines from a cached video where the engine's sentence differs from the
// cue: ichiran rewrites 「」 as " and 。 as ".", the AI segmentation drops
// quotes and the reading in brackets. Text matching rejected both, so the
// card lost its video context and saved to a deck the flashcards page hid.
const cue = (text: string) => ({ source: "video" as const, text, offset: 12, duration: 3, en: "An English cue" });

test("a word tapped in a video line keeps that line even when the engine rewrote the sentence", () => {
  const cases: [string, string][] = [
    ["今日のトピックは「私のこれまでの人生」についてです。", '今日のトピックは "私のこれまでの人生" についてです. '],
    ["で、私が言ってるのは、『京都府』なんですよ！！", "で, 私が言ってるのは,  «京都府» なんですよ! ! "],
    ["友達からは、いつも「天然(てんねん)」って言われてたんですね。", "友達からはいつも「天然」って言われてたんですね"],
    ["なんか、「私は誰々が好き」とかね😅", "なんか私は誰々が好きとかね"],
  ];
  for (const [line, engineSentence] of cases) {
    const result = miningContext(engineSentence, cue(line), true);
    assert.equal(result.line?.source, "video", line);
    assert.equal(result.cardSentence, line);
    assert.equal(result.line?.offset, 12);
    // The same selection without the tap binding is still treated as stale.
    assert.equal(miningContext(engineSentence, cue(line)).line, null, line);
  }
});
