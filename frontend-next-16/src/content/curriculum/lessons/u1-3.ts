import type { LessonUnitContent } from "./types";

/** Unit 1.3 - Eat & drink: object を and choice か. */
export const UNIT_1_3: LessonUnitContent = {
  id: "1.3",
  title: "Eat, drink, choose - を & か",
  canDo: "Say what you eat and drink, and say “A or B”.",
  image: {
    src: "/img/learn/unit-1-3-food.jpg",
    alt: "Japanese tea and sweets on a calm table",
    credit: "Photo by PJH on Unsplash",
    creditUrl: "https://unsplash.com/photos/SLgkv8j16Gk",
  },
  grammar: ["Noun を〜 (Noun wo〜)", "Noun か Noun か～ (Noun ka Noun ka～)"],
  inlineGrammar: [
    {
      title: "食べる → 食べます",
      meaning:
        "Your vocabulary cards show the dictionary form. In polite speech you swap its ending for ます - the form you will hear and use all through this course.",
      formation:
        "る-verbs: drop る, add ます (食べる → 食べます) · う-verbs: change the final -u sound to -i, then add ます (飲む → 飲みます) · the two irregulars: する → します, 来る → 来ます",
      examples: [
        { text: "魚を食べます。", en: "I eat fish." },
        { text: "お茶を飲みます。", en: "I drink tea." },
        { text: "何をしますか。", en: "What will you do?" },
      ],
    },
  ],
  beginnerExamples: {
    "Noun か Noun か～ (Noun ka Noun ka～)": [
      { text: "お茶かコーヒーを飲みます。", en: "I drink tea or coffee." },
      { text: "肉か魚を食べます。", en: "I eat meat or fish." },
    ],
  },
  vocab: [
    { word: "食べる", kana: "たべる", meaning: "to eat", sTag: "400", emoji: "🍽️" },
    { word: "飲む", kana: "のむ", meaning: "to drink", sTag: "500", emoji: "🥤" },
    { word: "御飯", kana: "ごはん", meaning: "cooked rice, meal", sTag: "300", emoji: "🍚" },
    { word: "水", kana: "みず", meaning: "water", sTag: "600", emoji: "💧" },
    { word: "お茶", kana: "おちゃ", meaning: "tea (green tea)", sTag: "200", emoji: "🍵" },
    { word: "コーヒー", kana: "コーヒー", meaning: "coffee", sTag: "300", emoji: "☕" },
    { word: "パン", kana: "パン", meaning: "bread", sTag: "600", emoji: "🍞" },
    { word: "肉", kana: "にく", meaning: "meat", sTag: "500", emoji: "🍖" },
    { word: "魚", kana: "さかな", meaning: "fish", sTag: "300", emoji: "🐟" },
    { word: "野菜", kana: "やさい", meaning: "vegetable", sTag: "700", emoji: "🥦" },
  ],
  cloze: [
    {
      sentence: "何＿＿＿飲みますか。",
      answer: "を",
      distractors: ["は", "の", "へ"],
      en: "What will you drink?",
      why:
        "を marks the object - the thing the verb acts on. What gets drunk? 何.",
    },
    {
      sentence: "お茶＿＿＿コーヒーを飲みます。",
      answer: "か",
      distractors: ["を", "で", "に"],
      en: "I drink tea or coffee.",
      why:
        "か between two nouns means “or”. The を after them marks the whole choice as the object.",
    },
    {
      sentence: "私は魚＿＿＿食べます。",
      answer: "を",
      distractors: ["の", "に", "へ"],
      en: "I eat fish.",
      why:
        "は marks the topic (私), を marks what is eaten (魚). One sentence, two different jobs.",
    },
  ],
  scramble: [
    { pieces: ["私は", "パンを", "食べます"], en: "I eat bread." },
    { pieces: ["水か", "お茶を", "飲みます"], en: "I drink water or tea." },
  ],
};
