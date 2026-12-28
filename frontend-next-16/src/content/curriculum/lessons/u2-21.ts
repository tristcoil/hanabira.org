import type { LessonUnitContent } from "./types";

/** Unit 2.21 - Doing as a thing: こと & の nominalizers, ことができます. */
export const UNIT_2_21: LessonUnitContent = {
  id: "2.21",
  title: "Doing as a thing - こと & の",
  canDo: "Turn verbs into things - say what you can do and what you love doing.",
  image: {
    src: "/img/learn/unit-2-21-koto.jpg",
    alt: "Calligraphy brush resting on paper",
    credit: "Photo by Niketh Vellanki on Unsplash",
    creditUrl: "https://unsplash.com/photos/vJqSAasmCEY",
  },
  grammar: [
    "Verb ること～ (〜ru koto)",
    "Verb る こと が できます (ru koto ga dekimasu)",
    "Verb る こと ができる (ru koto ga dekiru)",
    "Verb る の～ (Verb + ru + no~)",
  ],
  vocab: [
    { word: "歌", kana: "うた", meaning: "song", sTag: "100", emoji: "🎵" },
    { word: "絵", kana: "え", meaning: "picture, painting", sTag: "100", emoji: "🎨" },
    { word: "ギター", kana: "ギター", meaning: "guitar", sTag: "200", emoji: "🎸" },
    { word: "弾く", kana: "ひく", meaning: "to play (a string instrument, piano)", sTag: "600" },
    { word: "スポーツ", kana: "スポーツ", meaning: "sport", sTag: "400", emoji: "⚽" },
    { word: "習う", kana: "ならう", meaning: "to learn (from someone)", sTag: "500" },
    { word: "練習", kana: "れんしゅう", meaning: "to practice (〜する)", sTag: "700" },
    { word: "できる", kana: "できる", meaning: "to be able to", sTag: "400" },
    { word: "大好き", kana: "だいすき", meaning: "loved, really liked", sTag: "400", emoji: "💕" },
  ],
  cloze: [
    {
      sentence: "私はギターを弾くこと＿＿＿できます。",
      answer: "が",
      distractors: ["を", "に", "で"],
      en: "I can play the guitar.",
      why:
        "ことができます takes が: 弾くことができます. を belongs on the guitar, not on こと.",
    },
    {
      sentence: "私は泳ぐ＿＿＿が好きです。",
      answer: "の",
      distractors: ["を", "に", "は"],
      en: "I like swimming.",
      why:
        "の turns the verb into a noun you can like: 泳ぐのが好き. A verb cannot take が or は directly.",
    },
    {
      sentence: "私は漢字を＿＿＿ことができます。",
      answer: "読む",
      distractors: ["読み", "読んで", "読んだ"],
      en: "I can read kanji.",
      why:
        "こと follows the dictionary form: 読むことができます. The stem 読み can't hold こと.",
    },
  ],
  scramble: [
    { pieces: ["私は", "日本語を", "話すことができます"], en: "I can speak Japanese." },
    { pieces: ["絵を", "かくのが", "大好きです"], en: "I love drawing pictures." },
  ],
};
