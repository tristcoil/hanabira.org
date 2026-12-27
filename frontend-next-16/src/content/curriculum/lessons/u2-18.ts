import type { LessonUnitContent } from "./types";

/** Unit 2.18 - Checkpoint: な-Adjective に なります + review of 2.13–2.17. */
export const UNIT_2_18: LessonUnitContent = {
  id: "2.18",
  title: "Checkpoint - becoming",
  canDo: "Say how things become - and review everything since the last checkpoint.",
  image: {
    src: "/img/learn/unit-2-18-becoming.jpg",
    alt: "Plum blossom opening on a bare branch",
    credit: "Photo by Se. Tsuchiya on Unsplash",
    creditUrl: "https://unsplash.com/photos/4DSIiHk6zSU",
  },
  grammar: ["な-Adjective に なります (na-Adjective ni narimasu)"],
  review: true,
  story: {
    title: "Autumn is here",
    lines: [
      { text: "もう秋です。", en: "It's already autumn." },
      { text: "空はきれいで、風は涼しいです。", en: "The sky is beautiful and the wind is cool." },
      { text: "夜、町は静かになります。", en: "At night, the town becomes quiet." },
      { text: "私は秋がいちばん好きです。", en: "I like autumn the best." },
    ],
  },
  vocab: [
    { word: "秋", kana: "あき", meaning: "autumn", sTag: "100", emoji: "🍂" },
    { word: "今年", kana: "ことし", meaning: "this year", sTag: "300" },
    { word: "来年", kana: "らいねん", meaning: "next year", sTag: "700" },
    { word: "去年", kana: "きょねん", meaning: "last year", sTag: "200" },
    { word: "今月", kana: "こんげつ", meaning: "this month", sTag: "300" },
    { word: "来月", kana: "らいげつ", meaning: "next month", sTag: "700" },
    { word: "先月", kana: "せんげつ", meaning: "last month", sTag: "400" },
    { word: "今週", kana: "こんしゅう", meaning: "this week", sTag: "300" },
    { word: "来週", kana: "らいしゅう", meaning: "next week", sTag: "700" },
    { word: "先週", kana: "せんしゅう", meaning: "last week", sTag: "400" },
  ],
  cloze: [
    {
      sentence: "夜、この町は＿＿＿なります。",
      answer: "静かに",
      distractors: ["静かく", "静かで", "静かの"],
      en: "At night, this town becomes quiet.",
      why:
        "な-adjective + になります = becomes: 静かになります. 静かく borrows the wrong (い-adjective) pattern.",
    },
    {
      sentence: "来週は休みです。＿＿＿、旅行に行きます。",
      answer: "だから",
      distractors: ["でも", "しかし", "けれども"],
      en: "Next week is a holiday. So, I'm going on a trip.",
      why:
        "だから draws the consequence: holiday - so, a trip. でも would contradict it.",
    },
    {
      sentence: "今週は休みです。＿＿＿、会社に行きます。",
      answer: "でも",
      distractors: ["だから", "それから", "じゃ"],
      en: "I'm off this week. But I'm going to the office.",
      why:
        "でも opens a contrast: off work, *but* going in anyway. だから would make going to the office the result of the holiday.",
    },
    {
      sentence: "一年の中で秋が＿＿＿好きです。",
      answer: "いちばん",
      distractors: ["とても", "少し", "たくさん"],
      en: "Of the whole year, I like autumn the best.",
      why:
        "いちばん = the most: 秋がいちばん好き. とても is just “very” - no comparison in it.",
    },
  ],
  scramble: [
    { pieces: ["秋です。", "空が", "きれいに", "なります"], en: "It's autumn. The sky becomes beautiful." },
    {
      pieces: ["もう十二時です。", "じゃ、", "昼ご飯にします"],
      en: "It's already noon. Well then, I'll have lunch.",
    },
  ],
};
