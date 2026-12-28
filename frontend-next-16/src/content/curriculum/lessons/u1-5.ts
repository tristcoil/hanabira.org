import type { LessonUnitContent } from "./types";

/** Unit 1.5 - Family: together と and spans から/まで. */
export const UNIT_1_5: LessonUnitContent = {
  id: "1.5",
  title: "Together & from…to - と & から/まで",
  canDo: "Talk about family and spans of time or place.",
  image: {
    src: "/img/learn/unit-1-5-family.jpg",
    alt: "Koinobori carp streamers in the wind",
    credit: "Photo by Kouji Tsuru on Unsplash",
    creditUrl: "https://unsplash.com/photos/UywEPCtElwE",
  },
  grammar: ["Noun と～ (Noun to～)", "Noun から Noun まで (Noun kara Noun made)"],
  inlineGrammar: [
    {
      title: "父 / お父さん",
      meaning:
        "Every family word has two forms: a polite one for other people's families, and a plain one for your own.",
      formation:
        "Talking about someone else's family (or speaking to your own): お父さん・お母さん・お兄さん・お姉さん - talking about your own family to an outsider: 父・母・兄・姉",
      examples: [
        { text: "田中さんのお父さんは先生です。", en: "Mr. Tanaka's father is a teacher." },
        { text: "父は会社にいます。", en: "My father is at the office." },
        { text: "母と妹は家にいます。", en: "My mother and younger sister are at home." },
      ],
    },
  ],
  vocab: [
    { word: "お父さん", kana: "おとうさん", meaning: "father", sTag: "200", emoji: "👨" },
    { word: "お母さん", kana: "おかあさん", meaning: "mother", sTag: "100", emoji: "👩" },
    { word: "兄", kana: "あに", meaning: "(my) older brother", sTag: "100" },
    { word: "姉", kana: "あね", meaning: "(my) older sister", sTag: "100" },
    { word: "弟", kana: "おとうと", meaning: "(my) younger brother", sTag: "200" },
    { word: "妹", kana: "いもうと", meaning: "(my) younger sister", sTag: "100" },
    { word: "家族", kana: "かぞく", meaning: "family", sTag: "200", emoji: "👪" },
    { word: "両親", kana: "りょうしん", meaning: "parents", sTag: "700" },
    { word: "休み", kana: "やすみ", meaning: "rest, day off, holiday", sTag: "700", emoji: "🌴" },
    { word: "子供", kana: "こども", meaning: "child", sTag: "300", emoji: "🧒" },
  ],
  cloze: [
    {
      sentence: "私は弟＿＿＿ご飯を食べます。",
      answer: "と",
      distractors: ["を", "に", "で"],
      en: "I eat a meal with my younger brother.",
      why:
        "と means “with” when it links a person to an action (and “and” when it links two nouns).",
    },
    {
      sentence: "休みは今日＿＿＿明日までです。",
      answer: "から",
      distractors: ["を", "に", "で"],
      en: "The holiday is from today until tomorrow.",
      why:
        "から = from, まで = until. They come as a pair: Xから Yまで.",
    },
    {
      sentence: "私は姉＿＿＿家にいます。",
      answer: "と",
      distractors: ["を", "で", "へ"],
      en: "I am at home with my older sister.",
      why:
        "と marks the person you are with - 姉と = with my older sister.",
    },
  ],
  scramble: [
    { pieces: ["私は", "家族と", "います"], en: "I am with my family." },
    { pieces: ["テストは", "今日から", "明日まで", "です"], en: "The test is from today until tomorrow." },
  ],
};
