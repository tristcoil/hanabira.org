import type { LessonUnitContent } from "./types";

/** Unit 4.3 - Intentions: つもり, volitional + と思う, plain + と思う with future & dreams vocabulary. */
export const UNIT_4_3: LessonUnitContent = {
  id: "4.3",
  title: "Plans & intentions",
  canDo: "Talk about plans, intentions, and opinions - つもり and と思う.",
  image: {
    src: "/img/learn/unit-4-3-plans.jpg",
    alt: "Ema wish plaques at a shrine",
    credit: "Photo by Tsuyoshi Kozu on Unsplash",
    creditUrl: "https://unsplash.com/photos/nnNEoU0aD5g",
  },
  grammar: [
    "Verb つもり (〜tsumori)",
    "Verb ようと思う (Verb-you to omou)",
    "～と思う (〜to omou)",
  ],
  vocab: [
    { word: "将来", kana: "しょうらい", meaning: "future", sTag: "300" },
    { word: "夢", kana: "ゆめ", meaning: "dream", sTag: "700", emoji: "🌠" },
    { word: "予定", kana: "よてい", meaning: "plan, schedule", sTag: "700" },
    { word: "決める", kana: "きめる", meaning: "to decide", sTag: "200" },
    { word: "計画", kana: "けいかく", meaning: "to plan (〜する)", sTag: "200", emoji: "📝" },
    { word: "卒業", kana: "そつぎょう", meaning: "graduation", sTag: "400", emoji: "🎓" },
    { word: "入学", kana: "にゅうがく", meaning: "to enter school (〜する)", sTag: "500" },
    { word: "始める", kana: "はじめる", meaning: "to begin (something)", sTag: "500" },
    { word: "続ける", kana: "つづける", meaning: "to continue (something)", sTag: "500" },
  ],
  cloze: [
    {
      sentence: "来年、日本で働く＿＿＿です。",
      answer: "つもり",
      distractors: ["たい", "ほしい", "と思う"],
      en: "I intend to work in Japan next year.",
      why:
        "Dictionary form + つもりです = intend to: 働くつもりです. たい says want, not plan.",
    },
    {
      sentence: "夏休みに国へ帰ろう＿＿＿います。",
      answer: "と思って",
      distractors: ["を思って", "と思うて", "とつもって"],
      en: "I'm thinking of going back to my country for summer vacation.",
      why:
        "Volitional + と思っています = “thinking of doing”: 帰ろうと思っています. The と quotes your own intention.",
    },
    {
      sentence: "この映画はおもしろいと＿＿＿。",
      answer: "思います",
      distractors: ["思うます", "思いって", "思ります"],
      en: "I think this movie is interesting.",
      why:
        "と思います = I think (that)…: おもしろいと思います. The と marks the thought being quoted.",
    },
  ],
  scramble: [
    {
      pieces: ["日本の料理を", "習おうと", "思っています"],
      en: "I'm thinking of learning Japanese cooking.",
    },
    {
      pieces: ["将来、", "日本の会社で", "働くつもりです"],
      en: "In the future, I intend to work at a Japanese company.",
    },
  ],
};
