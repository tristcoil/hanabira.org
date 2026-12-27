import type { LessonUnitContent } from "./types";

/** Unit 4.10 - Becoming able: potential られる, ようになる, ようにする with skills & study. */
export const UNIT_4_10: LessonUnitContent = {
  id: "4.10",
  title: "Becoming able - potential",
  canDo: "Say what you can do now - and what you make an effort to do.",
  image: {
    src: "/img/learn/unit-4-10-potential.jpg",
    alt: "Calligraphy sheets showing improving strokes",
    credit: "Photo by Earl Wilcox on Unsplash",
    creditUrl: "https://unsplash.com/photos/iUbsw_VOkbM",
  },
  grammar: [
    "Verb られる (〜rareru)",
    "Verb ようになる (〜you ni naru)",
    "Verb ようにする (Verb ~you ni suru)",
  ],
  vocab: [
    { word: "慣れる", kana: "なれる", meaning: "to get used to", sTag: "500" },
    { word: "発音", kana: "はつおん", meaning: "pronunciation", sTag: "500", emoji: "🗣️" },
    { word: "復習", kana: "ふくしゅう", meaning: "review, revision", sTag: "600", emoji: "📖" },
    { word: "予習", kana: "よしゅう", meaning: "preparation for a lesson", sTag: "700" },
    { word: "進む", kana: "すすむ", meaning: "to advance, to make progress", sTag: "400" },
    { word: "思い出す", kana: "おもいだす", meaning: "to recall, to remember", sTag: "100", emoji: "💭" },
    { word: "調べる", kana: "しらべる", meaning: "to look up, to investigate", sTag: "400", emoji: "🔍" },
    { word: "失敗", kana: "しっぱい", meaning: "failure, mistake", sTag: "300" },
    { word: "間違える", kana: "まちがえる", meaning: "to make a mistake", sTag: "600" },
  ],
  cloze: [
    {
      sentence: "毎日練習して、日本語が話せる＿＿＿。",
      answer: "ようになりました",
      distractors: ["そうになりました", "ことにしました", "のになりました"],
      en: "I practiced every day and became able to speak Japanese.",
      why:
        "Potential + ようになりました = reached the point of being able: 話せるようになりました - a change over time.",
    },
    {
      sentence: "昔は泳げませんでしたが、今は＿＿＿。",
      answer: "泳げます",
      distractors: ["泳げません", "泳ぎません", "泳ぎたいです"],
      en: "I couldn't swim before, but now I can swim.",
      why:
        "The potential form itself: 泳げます = can swim. 泳ぎます would just state the activity, not the ability.",
    },
    {
      sentence: "毎日漢字を復習する＿＿＿しています。",
      answer: "ように",
      distractors: ["そうに", "ことを", "のに"],
      en: "I make it a habit to review kanji every day.",
      why:
        "ようにしています = make a point of doing: 復習するようにしています - an effort kept up, not yet automatic.",
    },
  ],
  scramble: [
    { pieces: ["ピアノが", "弾ける", "ようになりました"], en: "I became able to play the piano." },
    { pieces: ["間違えても", "練習を", "続けます"], en: "Even if I make mistakes, I'll keep practicing." },
  ],
};
