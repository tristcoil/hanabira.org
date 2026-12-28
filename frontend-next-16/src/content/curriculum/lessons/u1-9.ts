import type { LessonUnitContent } from "./types";

/** Unit 1.9 - Inviting and suggesting: ましょう, ませんか, ましょうか. */
export const UNIT_1_9: LessonUnitContent = {
  id: "1.9",
  title: "Let's! - inviting",
  canDo: "Invite someone out and make plans.",
  image: {
    src: "/img/learn/unit-1-9-invitations.jpg",
    alt: "Cherry blossoms over a park path",
    credit: "Photo by Tsuyoshi Kozu on Unsplash",
    creditUrl: "https://unsplash.com/photos/e83LLtsQ--Q",
  },
  grammar: [
    "Verb ましょう (mashou)",
    "Verb ませんか。 (Verb-masenka)",
    "Verb ましょうか。 (〜mashou ka.)",
  ],
  vocab: [
    { word: "行く", kana: "いく", meaning: "to go", sTag: "100" },
    { word: "映画", kana: "えいが", meaning: "movie", sTag: "100", emoji: "🎬" },
    { word: "音楽", kana: "おんがく", meaning: "music", sTag: "200", emoji: "🎵" },
    { word: "公園", kana: "こうえん", meaning: "park", sTag: "300", emoji: "🌳" },
    { word: "海", kana: "うみ", meaning: "sea", sTag: "100", emoji: "🌊" },
    { word: "山", kana: "やま", meaning: "mountain", sTag: "700", emoji: "⛰️" },
    { word: "泳ぐ", kana: "およぐ", meaning: "to swim", sTag: "200", emoji: "🏊" },
    { word: "遊ぶ", kana: "あそぶ", meaning: "to play, to hang out", sTag: "100" },
  ],
  cloze: [
    {
      sentence: "海に＿＿＿ませんか。",
      answer: "行き",
      distractors: ["行く", "行か", "行った"],
      en: "Would you like to go to the sea (with me)?",
      why:
        "ませんか attaches to the ます-stem - 行きます → 行き - and softly invites: won’t you…?",
    },
    {
      sentence: "公園で＿＿＿ましょう。",
      answer: "遊び",
      distractors: ["遊ぶ", "遊ば", "遊んだ"],
      en: "Let's play in the park.",
      why:
        "ましょう (let’s) uses the ます-stem too: 遊びます → 遊び + ましょう.",
    },
    {
      sentence: "海で＿＿＿ましょうか。",
      answer: "泳ぎ",
      distractors: ["泳ぐ", "泳が", "泳いだ"],
      en: "Shall we swim in the sea?",
      why:
        "ましょうか = shall we? Same ます-stem: 泳ぎます → 泳ぎ.",
    },
  ],
  scramble: [
    { pieces: ["海で", "泳ぎ", "ましょう"], en: "Let's swim in the sea." },
    { pieces: ["山に", "行き", "ませんか"], en: "Would you like to go to the mountains (with me)?" },
  ],
};
