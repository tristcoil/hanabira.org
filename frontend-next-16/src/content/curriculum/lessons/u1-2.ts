import type { LessonUnitContent } from "./types";

/** Unit 1.2 - This & whose: possessive の and どんな. */
export const UNIT_1_2: LessonUnitContent = {
  id: "1.2",
  title: "This & whose - の & どんな",
  canDo: "Say whose things are whose and ask what kind.",
  image: {
    src: "/img/learn/unit-1-2-objects.jpg",
    alt: "Neatly arranged objects in a minimal Japanese room",
    credit: "Photo by Yosuke Ota on Unsplash",
    creditUrl: "https://unsplash.com/photos/TeNtfZuCWe8",
  },
  grammar: ["～の (〜no)", "どんな Noun (donna)"],
  vocab: [
    { word: "本", kana: "ほん", meaning: "book", sTag: "600", emoji: "📚" },
    { word: "傘", kana: "かさ", meaning: "umbrella", sTag: "200", emoji: "☂️" },
    { word: "かばん", kana: "かばん", meaning: "bag", sTag: "200", emoji: "👜" },
    { word: "時計", kana: "とけい", meaning: "watch, clock", sTag: "500", emoji: "⌚" },
    { word: "辞書", kana: "じしょ", meaning: "dictionary", sTag: "300", emoji: "📖" },
    { word: "新聞", kana: "しんぶん", meaning: "newspaper", sTag: "300", emoji: "📰" },
    { word: "写真", kana: "しゃしん", meaning: "photograph", sTag: "300", emoji: "📷" },
    { word: "机", kana: "つくえ", meaning: "desk", sTag: "400" },
    { word: "テレビ", kana: "テレビ", meaning: "television", sTag: "500", emoji: "📺" },
    { word: "かぎ", kana: "かぎ", meaning: "key", sTag: "200", emoji: "🔑" },
  ],
  cloze: [
    {
      sentence: "これは私＿＿＿かばんです。",
      answer: "の",
      distractors: ["を", "に", "で"],
      en: "This is my bag.",
      why:
        "の joins two nouns with the owner first - 私の = my. Think of it as apostrophe-s.",
    },
    {
      sentence: "それは誰＿＿＿傘ですか。",
      answer: "の",
      distractors: ["を", "に", "で"],
      en: "Whose umbrella is that?",
      why:
        "誰の = whose. Same の, just with 誰 (who) as the owner.",
    },
    {
      sentence: "田中さんは＿＿＿人ですか。",
      answer: "どんな",
      distractors: ["どこ", "誰", "の"],
      en: "What kind of person is Mr. Tanaka?",
      why:
        "どんな asks “what kind of” and always sits directly in front of its noun: どんな人.",
    },
  ],
  scramble: [
    { pieces: ["これは", "私の", "本", "です"], en: "This is my book." },
    { pieces: ["どんな", "テレビ", "ですか"], en: "What kind of television is it?" },
  ],
};
