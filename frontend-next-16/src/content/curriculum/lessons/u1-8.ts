import type { LessonUnitContent } from "./types";

/** Unit 1.8 - Wanting things and wanting to do: がほしい and たい. */
export const UNIT_1_8: LessonUnitContent = {
  id: "1.8",
  title: "Wanting - ほしい & たい",
  canDo: "Say what you want and what you want to do.",
  image: {
    src: "/img/learn/unit-1-8-shopping.jpg",
    alt: "Lanterns along a Japanese shopping arcade",
    credit: "Photo by Seyed Arshia Nezamodiny on Unsplash",
    creditUrl: "https://unsplash.com/photos/UUsntUOFL6w",
  },
  grammar: ["Noun がほしいです (〜ga hoshii desu)", "Verb たいです (taidesu)"],
  vocab: [
    { word: "買う", kana: "かう", meaning: "to buy", sTag: "200", emoji: "🛍️" },
    { word: "デパート", kana: "デパート", meaning: "department store", sTag: "500", emoji: "🏬" },
    { word: "お金", kana: "おかね", meaning: "money", sTag: "100", emoji: "💰" },
    { word: "服", kana: "ふく", meaning: "clothes", sTag: "600", emoji: "👕" },
    { word: "靴", kana: "くつ", meaning: "shoes", sTag: "300", emoji: "👟" },
    { word: "帽子", kana: "ぼうし", meaning: "hat", sTag: "600", emoji: "🧢" },
    { word: "切符", kana: "きっぷ", meaning: "ticket", sTag: "200", emoji: "🎫" },
    { word: "自転車", kana: "じてんしゃ", meaning: "bicycle", sTag: "300", emoji: "🚲" },
  ],
  cloze: [
    {
      sentence: "私は新しい靴＿＿＿ほしいです。",
      answer: "が",
      distractors: ["を", "に", "と"],
      en: "I want new shoes.",
      why:
        "ほしい takes が, not を - the wanted thing is the subject of “is wanted”.",
    },
    {
      sentence: "デパートで帽子を＿＿＿です。",
      answer: "買いたい",
      distractors: ["買うたい", "買たい", "買って"],
      en: "I want to buy a hat at the department store.",
      why:
        "たい attaches to the ます-stem: 買います → 買い + たい = 買いたい.",
    },
    {
      sentence: "私はお茶が＿＿＿です。",
      answer: "飲みたい",
      distractors: ["飲むたい", "飲んで", "飲みたく"],
      en: "I want to drink tea.",
      why:
        "飲みます → 飲み + たい. With たい the object often takes が instead of を.",
    },
  ],
  scramble: [
    { pieces: ["私は", "帽子を", "買いたい", "です"], en: "I want to buy a hat." },
    { pieces: ["新しい", "服が", "ほしいです"], en: "I want new clothes." },
  ],
};
