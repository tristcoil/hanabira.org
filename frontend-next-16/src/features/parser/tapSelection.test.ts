import { test } from "node:test";
import assert from "node:assert/strict";
import { useParserStore } from "./store";

const line = { source: "video" as const, text: "今日は「京都」です。", wordIndex: 2, offset: 4, duration: 2 };
const word = { original: "京都", dictionary: "京都", furigana: "きょうと", status: "" } as any;
const store = () => useParserStore.getState();

test("a word selected by the line tap is bound to that line", () => {
  store().setClickedLine(line);
  store().selectWord(word, [] as any);
  assert.equal(store().selectionFromTap, true);
  assert.equal(store().clickedLine, line);
});

test("a later selection with no tap (Recent list, EPUB) is not bound to the old line", () => {
  store().setClickedLine(line);
  store().selectWord(word, [] as any);
  store().selectWord({ ...word, original: "今日" }, [] as any);
  assert.equal(store().selectionFromTap, false);
});


test("a tap that selected nothing is disarmed before the next selection", async () => {
  store().setClickedLine(line);
  await Promise.resolve();
  store().selectWord(word, [] as any);
  assert.equal(store().selectionFromTap, false);
});
