import { test } from "node:test";
import assert from "node:assert/strict";
import { cardFieldsFrom, grammarPatternLabel, practiceGrammarList } from "./ConstrainedChatClient";
import type { GrammarPointStatus, GrammarStatus } from "@/features/knowledge/grammarStatus";

const point = (p: Partial<GrammarPointStatus>): GrammarPointStatus => ({ s: 3, due: false, leech: false, p_tag: "JLPT_N4", ...p });
const status = (points: Record<string, GrammarPointStatus>): GrammarStatus => ({
  points,
  counts: { known: 0, learning: 0, byLevel: {} },
  generatedAt: "",
});

test("practiceGrammarList: Japanese due points first, then learning; known, practiced and Korean points left out", () => {
  const s = status({
    "～うちに (〜uchi ni)": point({ s: 3 }),
    "Verb てしまう (〜te shimau)": point({ s: 4, due: true }),
    "～わけだ (〜wake da)": point({ s: 4 }),
    "～ようにする (〜you ni suru)": point({ s: 2 }),
    "-아/어 보다": point({ s: 3, due: true, p_tag: "KOREAN_1" }),
    "～最中に (～saichuu ni)": point({ s: 3, due: true, p_tag: "JLPT_N3" }),
  });
  assert.deepEqual(practiceGrammarList(s), [
    "Verb てしまう (〜te shimau)",
    "～最中に (～saichuu ni)",
    "～うちに (〜uchi ni)",
  ]);
  assert.deepEqual(practiceGrammarList(null), []);
  assert.deepEqual(practiceGrammarList(status({ "～わけだ (〜wake da)": point({ s: 5 }) })), []);
});

test("practiceGrammarList: ?grammar= goes first without repeating", () => {
  const s = status({ "～うちに (〜uchi ni)": point({ s: 3 }), "～際に (〜sai ni)": point({ s: 3 }) });
  assert.deepEqual(practiceGrammarList(s, "～際に (〜sai ni)"), ["～際に (〜sai ni)", "～うちに (〜uchi ni)"]);
  assert.deepEqual(practiceGrammarList(null, " ～とすると (〜to suru to) "), ["～とすると (〜to suru to)"]);
  assert.deepEqual(practiceGrammarList(s, "  "), ["～うちに (〜uchi ni)", "～際に (〜sai ni)"]);
});

test("grammarPatternLabel: the pattern without romaji or a part-of-speech lead", () => {
  assert.equal(grammarPatternLabel("Verb てしまう (〜te shimau)"), "～てしまう");
  assert.equal(grammarPatternLabel("～際に (〜sai ni)"), "～際に");
  assert.equal(grammarPatternLabel("Noun の 至り (~no itari)"), "～の 至り");
  assert.equal(grammarPatternLabel("Verb つ Verb つ (Verb tsu Verb tsu)"), "Verb つ Verb つ");
  assert.equal(grammarPatternLabel("A。そういえば B。(~souieba)"), "A。そういえば B。");
  assert.equal(grammarPatternLabel("～わけだ"), "～わけだ");
});

test("cardFieldsFrom: reading and meaning from the line's dictionary-form token", () => {
  const seg = [
    { text: "食べた", kana: "たべた", dict: "食べる", conjText: "Past of 食べる 【たべる】", gloss: [{ pos: "[v1]", gloss: "to eat" }] },
    { text: "は" },
    { text: "駅", kana: "えき", gloss: [{ pos: "[n]", gloss: "station" }, { pos: "[n]", gloss: "depot" }] },
  ];
  assert.deepEqual(cardFieldsFrom("食べる", seg), { reading: "たべる", meaning: "to eat" });
  assert.deepEqual(cardFieldsFrom("駅", seg), { reading: "えき", meaning: "station; depot" });
  assert.deepEqual(cardFieldsFrom("電車", seg), { reading: "", meaning: "" });
  assert.deepEqual(cardFieldsFrom("駅", undefined), { reading: "", meaning: "" });
});
