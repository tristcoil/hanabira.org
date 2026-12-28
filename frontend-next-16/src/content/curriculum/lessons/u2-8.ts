import type { LessonUnitContent } from "./types";

/** Unit 2.8 - Already & not yet: もう, まだ, もうすぐ, すぐに, さっき. */
export const UNIT_2_8: LessonUnitContent = {
  id: "2.8",
  title: "Already & not yet - もう & まだ",
  canDo: "Say what's already done, not yet done, and happening soon.",
  image: {
    src: "/img/learn/unit-2-8-notyet.jpg",
    alt: "Cherry buds not yet open on a branch",
    credit: "Photo by TOMOKO UJI on Unsplash",
    creditUrl: "https://unsplash.com/photos/eriuKJwcdjI",
  },
  grammar: [
    "もう～ (mou～)",
    "まだ〜 (mada〜)",
    "まだ〜ないです (mada 〜 nai desu)",
    "まだ～ません (mada ~masen)",
    "もうすぐ〜 (mou sugu~)",
    "すぐに～ (sugu ni～)",
    "さっき～ (sakki～)",
  ],
  vocab: [
    { word: "始まる", kana: "はじまる", meaning: "to begin", sTag: "500" },
    { word: "出る", kana: "でる", meaning: "to leave, to come out", sTag: "500" },
    { word: "入る", kana: "はいる", meaning: "to enter", sTag: "500" },
    { word: "出かける", kana: "でかける", meaning: "to go out", sTag: "400" },
    { word: "開く", kana: "あく", meaning: "to open (by itself)", sTag: "100" },
    { word: "閉まる", kana: "しまる", meaning: "to close (by itself)", sTag: "300" },
    { word: "今", kana: "いま", meaning: "now", sTag: "100" },
    { word: "先", kana: "さき", meaning: "ahead, earlier", sTag: "300" },
    { word: "後", kana: "あと", meaning: "afterwards", sTag: "100" },
    { word: "次", kana: "つぎ", meaning: "next", sTag: "400" },
  ],
  cloze: [
    {
      sentence: "＿＿＿昼ご飯を食べましたか。",
      answer: "もう",
      distractors: ["まだ", "ぜんぜん", "あまり"],
      en: "Have you already eaten lunch?",
      why:
        "もう + past = “already?”. まだ with a past positive verb doesn't work - it means “still/not yet”.",
    },
    {
      sentence: "バスは＿＿＿来ません。もうすぐ来ます。",
      answer: "まだ",
      distractors: ["もう", "さっき", "いくら"],
      en: "The bus hasn't come yet. It will come soon.",
      why:
        "まだ + negative = not yet: まだ来ません. もう + negative means “not any more”, which the second sentence rules out.",
    },
    {
      sentence: "＿＿＿家を出ます。",
      answer: "すぐに",
      distractors: ["まだ", "さっき", "ぜんぜん"],
      en: "I'll leave the house right away.",
      why:
        "すぐに = right away, about to happen. さっき points backwards - “a moment ago”.",
    },
  ],
  scramble: [
    { pieces: ["さっき、", "家を", "出ました"], en: "I left the house a moment ago." },
    { pieces: ["次の", "バスに", "乗ります"], en: "I'll take the next bus." },
  ],
};
