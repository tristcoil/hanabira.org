import type { LessonUnitContent } from "./types";

/** Unit 1.12 - Stage checkpoint: になります plus a review of the whole stage. */
export const UNIT_1_12: LessonUnitContent = {
  id: "1.12",
  title: "Stage review - becoming",
  canDo: "Review the whole stage - and say what you're becoming.",
  image: {
    src: "/img/learn/unit-1-12-review.jpg",
    alt: "Torii gates ascending a hillside path",
    credit: "Photo by PJH on Unsplash",
    creditUrl: "https://unsplash.com/photos/8ji4VL7Iu1E",
  },
  grammar: ["Noun に なります (Noun ni narimasu)"],
  story: {
    title: "My day",
    lines: [
      { text: "朝、パンを食べます。", en: "In the morning, I eat bread." },
      { text: "公園で友達と遊びます。", en: "I play with my friends in the park." },
      { text: "家で本を読みます。", en: "I read a book at home." },
      { text: "私は日本語が好きです。", en: "I like Japanese." },
    ],
  },
  vocab: [
    { word: "好き", kana: "すき", meaning: "liked; favorite", sTag: "400" },
    { word: "嫌い", kana: "きらい", meaning: "disliked", sTag: "200" },
    { word: "上手", kana: "じょうず", meaning: "good at", sTag: "300" },
    { word: "下手", kana: "へた", meaning: "bad at", sTag: "600" },
    { word: "天気", kana: "てんき", meaning: "weather", sTag: "500", emoji: "🌤️" },
    { word: "春", kana: "はる", meaning: "spring", sTag: "600", emoji: "🌸" },
    { word: "夏", kana: "なつ", meaning: "summer", sTag: "500", emoji: "☀️" },
    { word: "冬", kana: "ふゆ", meaning: "winter", sTag: "600", emoji: "⛄" },
  ],
  cloze: [
    {
      sentence: "もうすぐ春＿＿＿なります。",
      answer: "に",
      distractors: ["を", "が", "で"],
      en: "It will be spring soon.",
      why:
        "なります (become) marks the result with に: 春になります = it becomes spring.",
    },
    {
      sentence: "弟は公園＿＿＿遊んでいます。",
      answer: "で",
      distractors: ["を", "から", "まで"],
      en: "My little brother is playing in the park.",
      why:
        "で marks where an action happens - the playing happens in the park.",
    },
    {
      sentence: "夏に海で＿＿＿たいです。",
      answer: "泳ぎ",
      distractors: ["泳ぐ", "泳が", "泳いだ"],
      en: "In summer I want to swim in the sea.",
      why:
        "たい attaches to the ます-stem: 泳ぎます → 泳ぎ + たい.",
    },
    {
      sentence: "駅＿＿＿家まで走ります。",
      answer: "から",
      distractors: ["を", "に", "で"],
      en: "I run from the station to my house.",
      why:
        "から = from, まで = to. Xから Yまで marks the whole span.",
    },
  ],
  scramble: [
    { pieces: ["私は", "冬が", "好きです"], en: "I like winter." },
    { pieces: ["兄は", "料理が", "上手です"], en: "My older brother is good at cooking." },
  ],
  review: true,
};
