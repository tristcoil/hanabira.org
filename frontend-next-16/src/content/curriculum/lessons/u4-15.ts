import type { LessonUnitContent } from "./types";

/** Unit 4.15 - N4 Stage Exam: no new grammar; drills pull from the whole stage. */
export const UNIT_4_15: LessonUnitContent = {
  id: "4.15",
  title: "N4 Exam",
  canDo: "Prove it - everything from the whole N4 path, in one exam.",
  image: {
    src: "/img/learn/unit-4-15-exam.jpg",
    alt: "Sunrise breaking over a mountain ridge",
    credit: "Photo by Marek Piwnicki on Unsplash",
    creditUrl: "https://unsplash.com/photos/VfEKcu0b0xA",
  },
  grammar: [],
  story: {
    title: "How far you've come",
    lines: [
      { text: "去年、日本語を習い始めました。", en: "Last year, I started learning Japanese." },
      { text: "毎日練習したので、漢字が読めるようになりました。", en: "Because I practiced every day, I became able to read kanji." },
      { text: "今は日本の歌を歌うことができます。", en: "Now I can sing Japanese songs." },
      { text: "来年も練習を続けるつもりです。", en: "I intend to keep practicing next year too." },
      { text: "私の夢は日本へ行くことです。", en: "My dream is to go to Japan." },
    ],
  },
  vocab: [
    { word: "登る", kana: "のぼる", meaning: "to climb", sTag: "500", emoji: "⛰️" },
    { word: "痛い", kana: "いたい", meaning: "painful, sore", sTag: "100" },
    { word: "一度", kana: "いちど", meaning: "once, one time", sTag: "100" },
    { word: "場合", kana: "ばあい", meaning: "case, situation", sTag: "500" },
    { word: "途中", kana: "とちゅう", meaning: "on the way, midway", sTag: "500" },
    { word: "最近", kana: "さいきん", meaning: "recently", sTag: "300" },
    { word: "最初", kana: "さいしょ", meaning: "the first, beginning", sTag: "300" },
    { word: "最後", kana: "さいご", meaning: "the last, end", sTag: "300" },
    { word: "必ず", kana: "かならず", meaning: "surely, without fail", sTag: "200" },
    { word: "例えば", kana: "たとえば", meaning: "for example", sTag: "400" },
    { word: "久しぶり", kana: "ひさしぶり", meaning: "after a long time", sTag: "600" },
  ],
  cloze: [
    {
      sentence: "私は一度も富士山に登っ＿＿＿ことがありません。",
      answer: "た",
      distractors: ["る", "て", "ない"],
      en: "I have never climbed Mt. Fuji.",
      why:
        "一度も + たことがありません = never once: 登ったことがありません - experience denied needs the た-form.",
    },
    {
      sentence: "頭が痛い＿＿＿、今日は早く帰ります。",
      answer: "ので",
      distractors: ["のに", "ても", "でも"],
      en: "Because I have a headache, I'm going home early today.",
      why:
        "ので gives the neutral reason: 痛いので. のに would complain about going home *despite* the pain.",
    },
    {
      sentence: "明日までにレポートを書か＿＿＿なりません。",
      answer: "なければ",
      distractors: ["なくても", "ば", "たら"],
      en: "I must write the report by tomorrow.",
      why:
        "なければなりません = must: 書かなければなりません - both halves negative, that's the pattern.",
    },
    {
      sentence: "毎日練習したので、漢字が読める＿＿＿なりました。",
      answer: "ように",
      distractors: ["そうに", "ことに", "のに"],
      en: "Because I practiced every day, I became able to read kanji.",
      why:
        "Potential + ようになりました = became able through change: 読めるようになりました.",
    },
  ],
  scramble: [
    { pieces: ["日本に", "行ったことが", "あります"], en: "I have been to Japan." },
    { pieces: ["時間がない", "ので", "タクシーで行きます"], en: "There's no time, so I'll go by taxi." },
  ],
  review: true,
  exam: true,
};
