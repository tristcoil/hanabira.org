import type { LessonUnitContent } from "./types";

/** Unit 4.4 - やすい/にくい/すぎる with adjectives for describing tasks. */
export const UNIT_4_4: LessonUnitContent = {
  id: "4.4",
  title: "Easy, hard, too much",
  canDo: "Describe things as easy to do, hard to do, or too much - やすい・にくい・すぎる.",
  image: {
    src: "/img/learn/unit-4-4-easyhard.jpg",
    alt: "Steep stone steps up a hillside",
    credit: "Photo by Kouji Tsuru on Unsplash",
    creditUrl: "https://unsplash.com/photos/iEJ19X4TIAE",
  },
  grammar: [
    "Verb やすい (〜yasui)",
    "Verb にくい (〜nikui)",
    "～すぎる (〜sugiru)",
  ],
  vocab: [
    { word: "簡単", kana: "かんたん", meaning: "simple, easy", sTag: "200" },
    { word: "複雑", kana: "ふくざつ", meaning: "complex, complicated", sTag: "600" },
    { word: "不便", kana: "ふべん", meaning: "inconvenient", sTag: "600" },
    { word: "無理", kana: "むり", meaning: "impossible, unreasonable", sTag: "600" },
    { word: "安全", kana: "あんぜん", meaning: "safe, safety", sTag: "100" },
    { word: "危険", kana: "きけん", meaning: "dangerous, danger", sTag: "200", emoji: "⚠️" },
    { word: "固い", kana: "かたい", meaning: "hard, firm", sTag: "200" },
    { word: "柔らかい", kana: "やわらかい", meaning: "soft", sTag: "600" },
    { word: "深い", kana: "ふかい", meaning: "deep", sTag: "600" },
  ],
  cloze: [
    {
      sentence: "このカメラは簡単で、使い＿＿＿です。",
      answer: "やすい",
      distractors: ["にくい", "すぎる", "やすく"],
      en: "This camera is simple and easy to use.",
      why:
        "Stem + やすい = easy to do: 使いやすい. にくい is its opposite and would contradict 簡単.",
    },
    {
      sentence: "この漢字は複雑で、読み＿＿＿です。",
      answer: "にくい",
      distractors: ["やすい", "にくくて", "ましょう"],
      en: "This kanji is complex and hard to read.",
      why:
        "Stem + にくい = hard to do: 読みにくい - matches 複雑 (complex).",
    },
    {
      sentence: "今日は暑＿＿＿ます。",
      answer: "すぎ",
      distractors: ["いすぎ", "さすぎ", "すぎる"],
      en: "It is too hot today.",
      why:
        "すぎる = too much: い-adjectives drop い first - 暑 + すぎます. Keeping the い (暑いすぎ) is the classic slip.",
    },
  ],
  scramble: [
    {
      pieces: ["この魚は", "柔らかくて", "食べやすいです"],
      en: "This fish is soft and easy to eat.",
    },
    {
      pieces: ["このかばんは", "高すぎますから、", "買いません"],
      en: "This bag is too expensive, so I won't buy it.",
    },
  ],
};
