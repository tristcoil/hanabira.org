import type { LessonUnitContent } from "./types";

/** Unit 1.10 - The て-form: chaining actions and asking politely with てください. */
export const UNIT_1_10: LessonUnitContent = {
  id: "1.10",
  title: "Connect it - the て-form",
  canDo: "Chain actions together and ask politely.",
  image: {
    src: "/img/learn/unit-1-10-teform.jpg",
    alt: "Morning coffee by a window",
    credit: "Photo by Darien Attridge on Unsplash",
    creditUrl: "https://unsplash.com/photos/RUpzD039cfk",
  },
  grammar: ["Verb て～ (Verb + te～)", "Verb て ください (Verb-te kudasai)"],
  vocab: [
    { word: "起きる", kana: "おきる", meaning: "to get up", sTag: "200" },
    { word: "寝る", kana: "ねる", meaning: "to sleep, to go to bed", sTag: "500", emoji: "😴" },
    { word: "書く", kana: "かく", meaning: "to write", sTag: "200", emoji: "✍️" },
    { word: "読む", kana: "よむ", meaning: "to read", sTag: "700", emoji: "📖" },
    { word: "話す", kana: "はなす", meaning: "to speak", sTag: "500", emoji: "🗣️" },
    { word: "待つ", kana: "まつ", meaning: "to wait", sTag: "600" },
    { word: "座る", kana: "すわる", meaning: "to sit", sTag: "400", emoji: "🪑" },
    { word: "立つ", kana: "たつ", meaning: "to stand", sTag: "400" },
    { word: "開ける", kana: "あける", meaning: "to open", sTag: "100" },
  ],
  cloze: [
    {
      sentence: "ここに名前を＿＿＿ください。",
      answer: "書いて",
      distractors: ["書きて", "書って", "書いた"],
      en: "Please write your name here.",
      why:
        "く becomes いて: 書く → 書いて. (Only 行く is irregular: 行って.) Then てください = please do it.",
    },
    {
      sentence: "ちょっと＿＿＿ください。",
      answer: "待って",
      distractors: ["待て", "待ちて", "待った"],
      en: "Please wait a moment.",
      why:
        "待つ is a つ-verb, and つ becomes って: 待つ → 待って.",
    },
    {
      sentence: "朝＿＿＿、新聞を読みます。",
      answer: "起きて",
      distractors: ["起きるて", "起きって", "起きた"],
      en: "In the morning I get up and read the newspaper.",
      why:
        "起きる is a る-verb: drop る, add て. The て-form also chains actions - get up, then read.",
    },
  ],
  scramble: [
    { pieces: ["かばんを", "開けて", "ください"], en: "Please open your bag." },
    { pieces: ["朝起きて", "ご飯を", "食べます"], en: "In the morning I get up and eat." },
  ],
};
