import type { LessonUnitContent } from "./types";

/** Unit 2.20 - When & this-and-that: とき, たり…たり, ています, ないでください. */
export const UNIT_2_20: LessonUnitContent = {
  id: "2.20",
  title: "When & this-and-that",
  canDo: "Say when things happen, list activities, and describe what's happening right now.",
  image: {
    src: "/img/learn/unit-2-20-toki.jpg",
    alt: "Petals drifting past a wooden window",
    credit: "Photo by Buddy AN on Unsplash",
    creditUrl: "https://unsplash.com/photos/Zz4GlBSskFQ",
  },
  grammar: [
    "～とき (〜toki)",
    "～たり、～たり します (〜tari, 〜tari shimasu)",
    "～て います (～te imasu)",
    "Verb ないで ください (〜naide kudasai)",
  ],
  beginnerExamples: {
    "～たり、～たり します (〜tari, 〜tari shimasu)": [
      { text: "食べたり、飲んだりします。", en: "I eat and drink, among other things." },
      { text: "本を読んだり、音楽を聞いたりします。", en: "I read books, listen to music, and so on." },
    ],
  },
  vocab: [
    { word: "暇", kana: "ひま", meaning: "free time; free", sTag: "600" },
    { word: "忙しい", kana: "いそがしい", meaning: "busy", sTag: "100" },
    { word: "散歩", kana: "さんぽ", meaning: "to take a walk (〜する)", sTag: "300", emoji: "🚶" },
    { word: "買い物", kana: "かいもの", meaning: "shopping", sTag: "200", emoji: "🛍️" },
    { word: "楽しい", kana: "たのしい", meaning: "fun, enjoyable", sTag: "400", emoji: "😊" },
    { word: "パーティー", kana: "パーティー", meaning: "party", sTag: "500", emoji: "🎉" },
    { word: "疲れる", kana: "つかれる", meaning: "to get tired", sTag: "400", emoji: "😪" },
    { word: "ニュース", kana: "ニュース", meaning: "news", sTag: "500", emoji: "📰" },
    { word: "ラジオ", kana: "ラジオ", meaning: "radio", sTag: "700", emoji: "📻" },
  ],
  cloze: [
    {
      sentence: "暇なとき、買い物をしたり、散歩を＿＿＿します。",
      answer: "したり",
      distractors: ["して", "する", "したら"],
      en: "When I'm free, I do things like shopping and taking walks.",
      why:
        "たり、たりします lists sample activities; every verb in the list takes たり - したり.",
    },
    {
      sentence: "父は今、ニュースを＿＿＿います。",
      answer: "見て",
      distractors: ["見る", "見", "見た"],
      en: "My father is watching the news right now.",
      why:
        "ています = an action in progress: 今、見ています. The dictionary form 見る cannot stand before います.",
    },
    {
      sentence: "ここで走ら＿＿＿ください。",
      answer: "ないで",
      distractors: ["なくて", "ません", "ました"],
      en: "Please don't run here.",
      why:
        "ないでください = please don't: 走らないでください. なくて connects clauses; it can't make a request.",
    },
  ],
  scramble: [
    { pieces: ["暇なとき", "公園を", "散歩します"], en: "When I'm free, I take a walk in the park." },
    { pieces: ["母は今", "買い物を", "しています"], en: "My mother is shopping right now." },
  ],
};
