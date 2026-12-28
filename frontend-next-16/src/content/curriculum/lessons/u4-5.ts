import type { LessonUnitContent } from "./types";

/** Unit 4.5 - ので (because), のに (although), んです (explanation) with reasons & situations. */
export const UNIT_4_5: LessonUnitContent = {
  id: "4.5",
  title: "Because & although - ので & のに",
  canDo: "Give reasons with ので, contrast with のに, and explain with んです.",
  image: {
    src: "/img/learn/unit-4-5-because.jpg",
    alt: "Rain-soaked platform as a train departs",
    credit: "Photo by Red Shuheart on Unsplash",
    creditUrl: "https://unsplash.com/photos/hQOct36DUSY",
  },
  grammar: [
    "～ので (〜node)",
    "～のに (〜no ni)",
    "～んです (〜n desu)",
  ],
  vocab: [
    { word: "理由", kana: "りゆう", meaning: "reason", sTag: "700" },
    { word: "原因", kana: "げんいん", meaning: "cause", sTag: "200" },
    { word: "遅れる", kana: "おくれる", meaning: "to be late", sTag: "100" },
    { word: "間に合う", kana: "まにあう", meaning: "to be in time", sTag: "600", emoji: "⏰" },
    { word: "急ぐ", kana: "いそぐ", meaning: "to hurry", sTag: "100", emoji: "🏃" },
    { word: "事故", kana: "じこ", meaning: "accident", sTag: "300", emoji: "🚨" },
    { word: "故障", kana: "こしょう", meaning: "to break down (〜する)", sTag: "300" },
    { word: "込む", kana: "こむ", meaning: "to be crowded", sTag: "300" },
    { word: "都合", kana: "つごう", meaning: "convenience, circumstances", sTag: "500" },
  ],
  cloze: [
    {
      sentence: "事故があった＿＿＿、電車が遅れています。",
      answer: "ので",
      distractors: ["のに", "だので", "ながら"],
      en: "Because there was an accident, the trains are delayed.",
      why:
        "ので gives a reason, neutrally: あったので = because there was. のに would express frustration that something happened *despite* it.",
    },
    {
      sentence: "急いだ＿＿＿、間に合いませんでした。",
      answer: "のに",
      distractors: ["ので", "なのに", "ても"],
      en: "Even though I hurried, I wasn't in time.",
      why:
        "のに = even though - expected one result, got the opposite: 急いだのに. ので would make being late a logical outcome of hurrying.",
    },
    {
      sentence: "「どうして遅れたんですか。」「バスが来なかった＿＿＿。」",
      answer: "んです",
      distractors: ["なんです", "のんです", "んですか"],
      en: "\"Why were you late?\" \"It's because the bus didn't come.\"",
      why:
        "んです explains - it answers the “why” with background: 来なかったんです.",
    },
  ],
  scramble: [
    {
      pieces: ["道が込んでいたので、", "学校に", "遅れました"],
      en: "Because the roads were crowded, I was late for school.",
    },
    {
      pieces: ["時間がないのに、", "バスが", "来ません"],
      en: "Even though there's no time, the bus doesn't come.",
    },
  ],
};
