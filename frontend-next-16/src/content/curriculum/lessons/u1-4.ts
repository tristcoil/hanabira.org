import type { LessonUnitContent } from "./types";

/** Unit 1.4 - Where & when: existence に and action-place で. */
export const UNIT_1_4: LessonUnitContent = {
  id: "1.4",
  title: "Where & when - に & で",
  canDo: "Say where people and things are, and where things happen.",
  image: {
    src: "/img/learn/unit-1-4-places.jpg",
    alt: "Quiet Japanese train platform",
    credit: "Photo by Se. Tsuchiya on Unsplash",
    creditUrl: "https://unsplash.com/photos/XP77927UGxE",
  },
  grammar: ["Noun に～ (Noun ni～)", "Nounで～ (Noun de ~)"],
  vocab: [
    { word: "駅", kana: "えき", meaning: "station", sTag: "100", emoji: "🚉" },
    { word: "学校", kana: "がっこう", meaning: "school", sTag: "200", emoji: "🏫" },
    { word: "店", kana: "みせ", meaning: "shop", sTag: "600", emoji: "🏪" },
    { word: "家", kana: "いえ", meaning: "house, home", sTag: "100", emoji: "🏠" },
    { word: "会社", kana: "かいしゃ", meaning: "company, office", sTag: "200", emoji: "🏢" },
    { word: "図書館", kana: "としょかん", meaning: "library", sTag: "500" },
    { word: "銀行", kana: "ぎんこう", meaning: "bank", sTag: "200", emoji: "🏦" },
    { word: "朝", kana: "あさ", meaning: "morning", sTag: "100", emoji: "🌅" },
    { word: "今日", kana: "きょう", meaning: "today", sTag: "200" },
    { word: "明日", kana: "あした", meaning: "tomorrow", sTag: "100" },
  ],
  cloze: [
    {
      sentence: "田中さんは家＿＿＿います。",
      answer: "に",
      distractors: ["で", "を", "の"],
      en: "Mr. Tanaka is at home.",
      why:
        "With います / あります (exist), the place takes に. で is for a place where an action happens.",
    },
    {
      sentence: "学校＿＿＿パンを食べます。",
      answer: "で",
      distractors: ["に", "を", "へ"],
      en: "I eat bread at school.",
      why:
        "で marks where an action happens. Eating is an action, so 学校で = at school.",
    },
    {
      sentence: "私のかばんは家＿＿＿あります。",
      answer: "に",
      distractors: ["で", "を", "へ"],
      en: "My bag is at home.",
      why:
        "あります = something exists somewhere, so its place also takes に - same rule as います.",
    },
  ],
  scramble: [
    { pieces: ["田中さんは", "会社に", "います"], en: "Mr. Tanaka is at the office." },
    { pieces: ["私は", "家で", "食べます"], en: "I eat at home." },
  ],
};
