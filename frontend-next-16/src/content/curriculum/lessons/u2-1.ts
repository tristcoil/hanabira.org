import type { LessonUnitContent } from "./types";

/** Unit 2.1 - Pointing politely: こちら/そちら/どちら, どなた, and どの. */
export const UNIT_2_1: LessonUnitContent = {
  id: "2.1",
  title: "Pointing politely - こちら & どちら",
  canDo: "Point people and places out politely, and ask which one.",
  image: {
    src: "/img/learn/unit-2-1-pointing.jpg",
    alt: "Stone path forking beneath torii gates",
    credit: "Photo by Marek Piwnicki on Unsplash",
    creditUrl: "https://unsplash.com/photos/xBY7eHYuMTA",
  },
  grammar: [
    "こちら～ (kochira～)",
    "そちら～ (sochira～)",
    "どちら～ (dochira～)",
    "どなた～ (donata～)",
    "どの Noun (dono Noun)",
  ],
  vocab: [
    { word: "上", kana: "うえ", meaning: "top; above", sTag: "100", emoji: "⬆️" },
    { word: "下", kana: "した", meaning: "under; below", sTag: "300", emoji: "⬇️" },
    { word: "中", kana: "なか", meaning: "inside; middle", sTag: "500" },
    { word: "外", kana: "そと", meaning: "outside", sTag: "400" },
    { word: "前", kana: "まえ", meaning: "front; before", sTag: "600" },
    { word: "後ろ", kana: "うしろ", meaning: "behind", sTag: "100" },
    { word: "隣", kana: "となり", meaning: "next to; next door", sTag: "500" },
    { word: "横", kana: "よこ", meaning: "beside; side", sTag: "700" },
    { word: "近く", kana: "ちかく", meaning: "nearby", sTag: "400" },
    { word: "そば", kana: "そば", meaning: "near, beside", sTag: "400" },
  ],
  cloze: [
    {
      sentence: "＿＿＿は田中さんです。",
      answer: "こちら",
      distractors: ["どちら", "どなた", "どの"],
      en: "This (person here) is Mr. Tanaka.",
      why:
        "こちら politely points at the person beside you - “this person here”. どちら asks a question; it can't introduce anyone.",
    },
    {
      sentence: "銀行は＿＿＿ですか。",
      answer: "どちら",
      distractors: ["どの", "どなた", "なんで"],
      en: "Where is the bank? (polite)",
      why:
        "どちら is the polite “where/which way”. どの can't stand alone - it always needs a noun right after it.",
    },
    {
      sentence: "＿＿＿かばんが山田さんのですか。",
      answer: "どの",
      distractors: ["どちら", "どなた", "どこ"],
      en: "Which bag is Ms. Yamada's?",
      why:
        "どの = “which …” and must sit directly before its noun: どのかばん. どちら stands alone instead.",
    },
  ],
  scramble: [
    {
      pieces: ["そちらは", "田中さんの", "お母さんですか"],
      en: "Is that (person) Mr. Tanaka's mother?",
    },
    { pieces: ["学校は", "駅の", "近くです"], en: "The school is near the station." },
  ],
};
