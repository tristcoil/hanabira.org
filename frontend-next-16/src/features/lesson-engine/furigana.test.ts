import { test } from "node:test";
import assert from "node:assert/strict";
import { rubyText, wordRuby, rememberRuby } from "./furigana";
import { htmlToBracketRuby } from "./liveFurigana";
import { JA_LESSONS } from "@/content/curriculum/lessons";

test("wordRuby leaves okurigana bare", () => {
  assert.equal(wordRuby("食べる", "たべる"), "食[た]べる");
  assert.equal(wordRuby("見に行く", "みにいく"), "見[み]に行[い]く");
  assert.equal(wordRuby("お茶", "おちゃ"), "お茶[ちゃ]");
  assert.equal(wordRuby("御飯", "ごはん"), "御飯[ごはん]");
});

test("wordRuby has nothing to add to kana-only words", () => {
  assert.equal(wordRuby("パン", "パン"), undefined);
  assert.equal(wordRuby("コーヒー", "こーひー"), undefined);
});

test("every Japanese lesson word with kanji gets a ruby that strips back to the word", () => {
  for (const u of JA_LESSONS) {
    for (const v of u.vocab) {
      if (!/[一-龯々]/.test(v.word)) continue;
      const ruby = wordRuby(v.word, v.kana);
      assert.ok(ruby, `${u.id} ${v.word}/${v.kana} has no ruby`);
      assert.equal(ruby.replace(/\[[^\]]*\]/g, ""), v.word);
      // Every bracket must sit right after a kanji run, or <Furi> prints it literally.
      assert.ok(!/[^一-龯々\]]\[/.test(ruby), `${v.word} -> ${ruby}`);
    }
  }
});

test("d-api ruby HTML becomes bracket ruby, with 日本 read にほん", () => {
  const html =
    "<ruby>私<rp>(</rp><rt>わたし</rt><rp>)</rp></ruby>は<ruby>日本<rp>(</rp><rt>にっぽん</rt><rp>)</rp></ruby>の<ruby>料理<rp>(</rp><rt>りょうり</rt><rp>)</rp></ruby>が<ruby>好<rp>(</rp><rt>す</rt><rp>)</rp></ruby>きです。";
  assert.equal(htmlToBracketRuby(html), "私[わたし]は日本[にほん]の料理[りょうり]が好[す]きです。");
});

test("a fetched reading is used only where the authored map has none", () => {
  rememberRuby("私は猫が好きです。", "私[わたし]は猫[ねこ]が好[す]きです。");
  assert.equal(rubyText("私は猫が好きです。"), "私[わたし]は猫[ねこ]が好[す]きです。");
  assert.ok(rubyText("、お風呂に入ります。")?.includes("入[はい]ります"));
});
