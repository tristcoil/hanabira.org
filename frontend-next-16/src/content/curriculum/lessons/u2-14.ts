import type { LessonUnitContent } from "./types";

/** Unit 2.14 - Contrast: ～が/けど mid-sentence, でも/しかし sentence-initial. */
export const UNIT_2_14: LessonUnitContent = {
  id: "2.14",
  title: "But - contrast",
  canDo: "Say \"but\" - contrast two ideas, mid-sentence or as a fresh start.",
  image: {
    src: "/img/learn/unit-2-14-but.jpg",
    alt: "Torii gate standing in snow",
    credit: "Photo by Samuel Berner on Unsplash",
    creditUrl: "https://unsplash.com/photos/IdW3BkyMCbU",
  },
  grammar: [
    "～が、～ (〜ga, 〜)",
    "～けど、～ (〜kedo、～)",
    "～けれど、～ (〜keredo、～)",
    "A。でも、～B。(A. Demo, ~B)",
    "A。しかし、～B。 (A. Shikashi, ~B.)",
    "A。けれども、～B。(A. Keredomo,~ B.)",
  ],
  beginnerExamples: {
    "A。でも、～B。(A. Demo, ~B)": [
      { text: "高いです。でも、買います。", en: "It's expensive. But I'll buy it." },
      { text: "寒いです。でも、行きます。", en: "It's cold. But I'm going." },
    ],
    "A。しかし、～B。 (A. Shikashi, ~B.)": [
      { text: "雨です。しかし、行きます。", en: "It's raining. However, I'm going." },
      { text: "安いです。しかし、いいです。", en: "It's cheap. However, it's good." },
    ],
    "A。けれども、～B。(A. Keredomo,~ B.)": [
      { text: "寒いです。けれども、行きます。", en: "It's cold. Even so, I'm going." },
      { text: "高いです。けれども、買います。", en: "It's expensive. Even so, I'll buy it." },
    ],
  },
  vocab: [
    { word: "難しい", kana: "むずかしい", meaning: "difficult", sTag: "700" },
    { word: "易しい", kana: "やさしい", meaning: "easy, simple", sTag: "700" },
    { word: "とても", kana: "とても", meaning: "very", sTag: "500" },
    { word: "少し", kana: "すこし", meaning: "a little", sTag: "400" },
    { word: "ちょっと", kana: "ちょっと", meaning: "a bit, a little", sTag: "400" },
    { word: "問題", kana: "もんだい", meaning: "problem", sTag: "700" },
    { word: "大丈夫", kana: "だいじょうぶ", meaning: "all right, OK", sTag: "400", emoji: "👌" },
    { word: "たくさん", kana: "たくさん", meaning: "a lot, many", sTag: "400" },
  ],
  cloze: [
    {
      sentence: "この問題は難しいです。＿＿＿、大丈夫です。",
      answer: "でも",
      distractors: ["だから", "それから", "まだ"],
      en: "This problem is difficult. But it's all right.",
      why:
        "でも opens a contrasting sentence: difficult, but all right. だから would make “all right” the result of the difficulty.",
    },
    {
      sentence: "この店は小さいです＿＿＿、おいしいです。",
      answer: "が",
      distractors: ["から", "そして", "や"],
      en: "This shop is small, but the food is delicious.",
      why:
        "が joins two clauses with a soft “but” inside one sentence: 小さいですが、おいしいです.",
    },
    {
      sentence: "この本は＿＿＿難しいです。でも、おもしろいです。",
      answer: "少し",
      distractors: ["たくさん", "ぜんぜん", "なにも"],
      en: "This book is a little difficult. But it's interesting.",
      why:
        "少し = a little; it softens the adjective. たくさん counts amounts of things, and ぜんぜん / なにも need a negative.",
    },
  ],
  scramble: [
    { pieces: ["外は", "寒いですが、", "出かけます"], en: "It's cold outside, but I'm going out." },
    {
      pieces: ["この靴は", "ちょっと", "高いですけど、", "買います"],
      en: "These shoes are a bit expensive, but I'll buy them.",
    },
  ],
};
