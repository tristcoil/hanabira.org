import type { LessonUnitContent } from "./types";

/** Unit 1.6 - Checkpoint: numbers, counting, and particle review. */
export const UNIT_1_6: LessonUnitContent = {
  id: "1.6",
  title: "Checkpoint - numbers & counting",
  canDo: "Count, ask how much, and review everything so far.",
  image: {
    src: "/img/learn/unit-1-6-numbers.jpg",
    alt: "Japanese market stall shelves",
    credit: "Photo by Syadza Salsabyla on Unsplash",
    creditUrl: "https://unsplash.com/photos/4Rx8Dowsmj0",
  },
  inlineGrammar: [
    {
      title: "何時ですか - telling the time",
      meaning: "Hours take 時, minutes take 分, and 何時 asks what time it is.",
      formation:
        "number + 時 (o'clock) + number + 分 (minutes) - watch the irregulars: 四時 よじ, 七時 しちじ, 九時 くじ, and 分 becomes ぷん after 1/3/4/6/8/10 (三十分 さんじゅっぷん)",
      examples: [
        { text: "今、何時ですか。", en: "What time is it now?" },
        { text: "七時に起きます。", en: "I get up at seven." },
        { text: "九時十五分です。", en: "It's 9:15." },
      ],
      practice: { href: "/japanese/counters/ji", label: "Clock wheel" },
    },
  ],
  grammar: [],
  review: true,
  story: {
    title: "My family",
    lines: [
      { text: "私は学生です。", en: "I am a student." },
      { text: "父は医者です。", en: "My father is a doctor." },
      { text: "母はお茶を飲みます。", en: "My mother drinks tea." },
    ],
  },
  vocab: [
    { word: "一つ", kana: "ひとつ", meaning: "one (thing)", sTag: "600", emoji: "1️⃣" },
    { word: "二つ", kana: "ふたつ", meaning: "two (things)", sTag: "600", emoji: "2️⃣" },
    { word: "三つ", kana: "みっつ", meaning: "three (things)", sTag: "600", emoji: "3️⃣" },
    { word: "百", kana: "ひゃく", meaning: "hundred", sTag: "600", emoji: "💯" },
    { word: "千", kana: "せん", meaning: "thousand", sTag: "400" },
    { word: "万", kana: "まん", meaning: "ten thousand", sTag: "600" },
    { word: "時間", kana: "じかん", meaning: "time, hour", sTag: "300", emoji: "⏰" },
    { word: "半分", kana: "はんぶん", meaning: "half", sTag: "600" },
    { word: "いくら", kana: "いくら", meaning: "how much?", sTag: "100", emoji: "💴" },
  ],
  cloze: [
    {
      sentence: "この時計＿＿＿いくらですか。",
      answer: "は",
      distractors: ["を", "に", "と"],
      en: "How much is this watch?",
      why:
        "は sets up the topic, then いくらですか asks its price: as for this watch - how much?",
    },
    {
      sentence: "店でパン＿＿＿二つ食べます。",
      answer: "を",
      distractors: ["の", "に", "へ"],
      en: "I eat two rolls at the shop.",
      why:
        "を marks what is eaten. The counter 二つ follows without a particle of its own.",
    },
    {
      sentence: "兄は会社にいます。姉＿＿＿会社にいます。",
      answer: "も",
      distractors: ["を", "に", "から"],
      en: "My older brother is at the office. My older sister is also at the office.",
      why:
        "も = also, replacing は when you add someone to what you just said.",
    },
    {
      sentence: "水＿＿＿お茶を飲みますか。",
      answer: "か",
      distractors: ["を", "で", "に"],
      en: "Would you like some water or tea?",
      why:
        "か between nouns = or. The を then marks the whole choice.",
    },
  ],
  scramble: [
    { pieces: ["この本は", "いくら", "ですか"], en: "How much is this book?" },
    { pieces: ["私は", "パンを三つ", "食べます"], en: "I eat three rolls." },
  ],
};
