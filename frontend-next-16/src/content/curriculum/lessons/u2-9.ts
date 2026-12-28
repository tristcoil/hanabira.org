import type { LessonUnitContent } from "./types";

/** Unit 2.9 - Rough amounts & degrees: だいたい, ほとんど, まあまあ, もっと, くらい/ぐらい. */
export const UNIT_2_9: LessonUnitContent = {
  id: "2.9",
  title: "Roughly & degrees - くらい & もっと",
  canDo: "Give rough amounts and compare degrees - about, almost, more.",
  image: {
    src: "/img/learn/unit-2-9-degrees.jpg",
    alt: "Bamboo grove fading into depth",
    credit: "Photo by Willian Justen de Vasconcellos on Unsplash",
    creditUrl: "https://unsplash.com/photos/VlUhDNwLuis",
  },
  grammar: [
    "だいたい〜 (daitai〜)",
    "ほとんど〜 (hotondo〜)",
    "まあまあ～ (maa maa～)",
    "もっと〜 (motto〜)",
    "Noun くらい～ (Noun kurai～)",
    "Noun ぐらい～ (Noun gurai～)",
  ],
  vocab: [
    { word: "暑い", kana: "あつい", meaning: "hot (weather)", sTag: "100" },
    { word: "寒い", kana: "さむい", meaning: "cold (weather)", sTag: "300", emoji: "❄️" },
    { word: "涼しい", kana: "すずしい", meaning: "cool, refreshing", sTag: "400" },
    { word: "暖かい", kana: "あたたかい", meaning: "warm", sTag: "100" },
    { word: "低い", kana: "ひくい", meaning: "low, short", sTag: "600" },
    { word: "強い", kana: "つよい", meaning: "strong", sTag: "400" },
    { word: "弱い", kana: "よわい", meaning: "weak", sTag: "700" },
    { word: "速い", kana: "はやい", meaning: "fast, quick", sTag: "500" },
    { word: "遅い", kana: "おそい", meaning: "late, slow", sTag: "200" },
  ],
  cloze: [
    {
      sentence: "駅まで十分＿＿＿かかります。",
      answer: "くらい",
      distractors: ["まで", "もっと", "ぜんぜん"],
      en: "It takes about ten minutes to the station.",
      why:
        "くらい after an amount = “about”: 十分くらい. まで already appeared - it marks the endpoint, not the estimate.",
    },
    {
      sentence: "お金が＿＿＿ありません。",
      answer: "ほとんど",
      distractors: ["もっと", "まあまあ", "だいたい"],
      en: "I have almost no money.",
      why:
        "ほとんど + negative = almost none. もっと means “more” and would contradict ありません.",
    },
    {
      sentence: "＿＿＿安いかばんはありますか。",
      answer: "もっと",
      distractors: ["ぜんぜん", "あまり", "さっき"],
      en: "Is there a cheaper bag?",
      why:
        "もっと + adjective = “more …”: もっと安い = cheaper. あまり needs a negative sentence.",
    },
  ],
  scramble: [
    { pieces: ["今日の", "天気は", "まあまあです"], en: "Today's weather is so-so." },
    { pieces: ["駅まで", "三十分ぐらい", "かかります"], en: "It takes about thirty minutes to the station." },
  ],
};
