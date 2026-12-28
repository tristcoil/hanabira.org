import test from "node:test";
import assert from "node:assert/strict";
import { rubyHtmlToBrackets, splitAnnotated } from "./helpers";

test("d-api ruby HTML converts to bracket annotation", () => {
  const html =
    "<ruby>本日<rp>(</rp><rt>ほんじつ</rt><rp>)</rp></ruby>の<ruby>説明<rp>(</rp><rt>せつめい</rt><rp>)</rp></ruby>は<ruby>以上<rp>(</rp><rt>いじょう</rt><rp>)</rp></ruby>です。";
  assert.equal(
    rubyHtmlToBrackets(html),
    "本日[ほんじつ]の説明[せつめい]は以上[いじょう]です。"
  );
});

test("stray markup never reaches the DOM", () => {
  assert.equal(rubyHtmlToBrackets("<b>あ</b>い"), "あい");
});

test("plain (non-Japanese) text passes through unchanged", () => {
  assert.equal(rubyHtmlToBrackets("hello world"), "hello world");
});

test("highlights the studied word while keeping its reading", () => {
  const parts = splitAnnotated("本日[ほんじつ]の説明[せつめい]は以上[いじょう]です。", "以上");
  assert.deepEqual(parts, [
    { text: "本日[ほんじつ]の説明[せつめい]は", match: false },
    { text: "以上[いじょう]", match: true },
    { text: "です。", match: false },
  ]);
});

test("a kana word is highlighted too", () => {
  const parts = splitAnnotated("これはペンです", "ペン");
  assert.deepEqual(parts.filter((p) => p.match), [{ text: "ペン", match: true }]);
});

test("a word spanning several units is highlighted as one run", () => {
  const parts = splitAnnotated("家[いえ]で復習[ふくしゅう]して", "復習して");
  assert.deepEqual(parts, [
    { text: "家[いえ]で", match: false },
    { text: "復習[ふくしゅう]して", match: true },
  ]);
});

test("a word inside a ruby unit does not split it (reading survives)", () => {
  const parts = splitAnnotated("は以上[いじょう]です", "上");
  assert.deepEqual(parts, [{ text: "は以上[いじょう]です", match: false }]);
  assert.ok(parts.every((p) => !p.match), "no bogus highlight");
});

test("every occurrence is highlighted and nothing is lost", () => {
  const src = "水[みず]と水[みず]";
  const parts = splitAnnotated(src, "水");
  assert.equal(parts.filter((p) => p.match).length, 2);
  assert.equal(parts.map((p) => p.text).join(""), src);
});

test("an absent word leaves the text whole", () => {
  const src = "本日[ほんじつ]は";
  assert.deepEqual(splitAnnotated(src, "猫"), [{ text: src, match: false }]);
});

test("empty word is a no-op", () => {
  assert.deepEqual(splitAnnotated("あい", ""), [{ text: "あい", match: false }]);
});
