import type { LessonUnitContent } from "./types";

/** Unit 4.8 - Obligation & permission: なければならない, てもいい, てはいけない with rules & work. */
export const UNIT_4_8: LessonUnitContent = {
  id: "4.8",
  title: "Must & may - obligation",
  canDo: "State the rules - what you must do, may do, and must not do.",
  image: {
    src: "/img/learn/unit-4-8-must.jpg",
    alt: "Torii gate with shimenawa rope",
    credit: "Photo by Yosuke Ota on Unsplash",
    creditUrl: "https://unsplash.com/photos/d-3fXYJqYMM",
  },
  grammar: [
    "～なければ ならない (〜nakereba naranai)",
    "～てもいい (〜temo ii)",
    "～てはいけない (〜te wa ikenai)",
  ],
  vocab: [
    { word: "規則", kana: "きそく", meaning: "rules, regulations", sTag: "200", emoji: "📋" },
    { word: "約束", kana: "やくそく", meaning: "promise", sTag: "600", emoji: "🤝" },
    { word: "会議", kana: "かいぎ", meaning: "meeting", sTag: "200" },
    { word: "会議室", kana: "かいぎしつ", meaning: "meeting room", sTag: "200" },
    { word: "出席", kana: "しゅっせき", meaning: "to attend (〜する)", sTag: "300" },
    { word: "社長", kana: "しゃちょう", meaning: "company president", sTag: "300" },
    { word: "部長", kana: "ぶちょう", meaning: "department head", sTag: "600" },
    { word: "受付", kana: "うけつけ", meaning: "reception (desk)", sTag: "100", emoji: "🛎️" },
    { word: "アルバイト", kana: "アルバイト", meaning: "part-time job", sTag: "100" },
  ],
  cloze: [
    {
      sentence: "明日、会議に出席し＿＿＿。",
      answer: "なければなりません",
      distractors: ["なければなります", "なくてなりません", "るばなりません"],
      en: "I must attend the meeting tomorrow.",
      why:
        "Obligation = なければなりません: 出席しなければなりません. The ends must both be negative - なければ + なりません.",
    },
    {
      sentence: "すみません、ここで写真を撮っ＿＿＿ですか。",
      answer: "てもいい",
      distractors: ["たもいい", "てはいい", "るもいい"],
      en: "Excuse me, may I take a photo here?",
      why:
        "Permission = てもいいですか: 撮ってもいいですか, “may I…?” built on the て-form.",
    },
    {
      sentence: "会議室で食べ物を食べ＿＿＿。",
      answer: "てはいけません",
      distractors: ["ではいけません", "たはいけません", "るはいけません"],
      en: "You must not eat food in the meeting room.",
      why:
        "Prohibition = てはいけません: 食べてはいけません. The て-form plus は marks what is forbidden.",
    },
  ],
  scramble: [
    {
      pieces: ["明日は", "早く", "起きなければ", "なりません"],
      en: "I have to get up early tomorrow.",
    },
    {
      pieces: ["この部屋に", "入っては", "いけません"],
      en: "You must not enter this room.",
    },
  ],
};
