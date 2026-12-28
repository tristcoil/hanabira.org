import type { LessonUnitContent } from "./types";

/** Unit 2.3 - Asking politely: どうですか, いかがですか, and how to say things. */
export const UNIT_2_3: LessonUnitContent = {
  id: "2.3",
  title: "How is it? - asking politely",
  canDo: "Ask how something is, and offer things politely.",
  image: {
    src: "/img/learn/unit-2-3-howisit.jpg",
    alt: "Tea being poured into a small cup",
    credit: "Photo by Perry Merrity II on Unsplash",
    creditUrl: "https://unsplash.com/photos/2T6D_DTitYE",
  },
  grammar: [
    "～どうですか。 (〜dou desu ka.)",
    "～いかがですか。 (〜ikaga desu ka.)",
    "～どう しますか。 (～dou shimasu ka.)",
    "～どう 言いますか。 (〜dou iimasu ka.)",
    "～なんと 言いますか。 (〜nan to iimasu ka.)",
  ],
  vocab: [
    { word: "飲み物", kana: "のみもの", meaning: "drink, beverage", sTag: "500", emoji: "🥤" },
    { word: "食べ物", kana: "たべもの", meaning: "food", sTag: "400", emoji: "🍱" },
    { word: "果物", kana: "くだもの", meaning: "fruit", sTag: "300", emoji: "🍇" },
    { word: "卵", kana: "たまご", meaning: "egg", sTag: "400", emoji: "🥚" },
    { word: "塩", kana: "しお", meaning: "salt", sTag: "300", emoji: "🧂" },
    { word: "砂糖", kana: "さとう", meaning: "sugar", sTag: "300" },
    { word: "コップ", kana: "コップ", meaning: "glass, cup", sTag: "300" },
    { word: "おいしい", kana: "おいしい", meaning: "delicious", sTag: "100", emoji: "😋" },
    { word: "甘い", kana: "あまい", meaning: "sweet", sTag: "100" },
    { word: "まずい", kana: "まずい", meaning: "bad-tasting", sTag: "600" },
  ],
  cloze: [
    {
      sentence: "日本の食べ物は＿＿＿ですか。",
      answer: "どう",
      distractors: ["どの", "どなた", "なんと"],
      en: "How is Japanese food?",
      why:
        "どうですか = “how is it?” - asking for an impression. どの needs a noun and asks “which”.",
    },
    {
      sentence: "お茶は＿＿＿ですか。",
      answer: "いかが",
      distractors: ["どうやって", "どなた", "いくつ"],
      en: "Would you like some tea? (polite)",
      why:
        "いかがですか is the polite offer - “would you like…?”. It is どうですか dressed up for guests.",
    },
    {
      sentence: "これは日本語で＿＿＿言いますか。",
      answer: "なんと",
      distractors: ["だれと", "どちら", "いくつ"],
      en: "What do you call this in Japanese?",
      why:
        "なんと言いますか = “what is it called?”. The と marks the words being quoted - だれと would mean “with whom”.",
    },
  ],
  scramble: [
    { pieces: ["この", "果物は", "甘いです"], en: "This fruit is sweet." },
    { pieces: ["飲み物は", "どう", "しますか"], en: "What would you like to drink?" },
  ],
};
