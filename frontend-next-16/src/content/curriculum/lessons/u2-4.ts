import type { LessonUnitContent } from "./types";

/** Unit 2.4 - Existence with あります, and lists with や/など, だけ, ごろ. */
export const UNIT_2_4: LessonUnitContent = {
  id: "2.4",
  title: "There is… - existence & lists",
  canDo: "Say what is where, list examples with や…など, and say “only” (だけ) and “around” (ごろ).",
  image: {
    src: "/img/learn/unit-2-4-existence.jpg",
    alt: "Raked gravel and stones in a zen garden",
    credit: "Photo by PJH on Unsplash",
    creditUrl: "https://unsplash.com/photos/6cYpAMu20Zk",
  },
  grammar: [
    "～あります (〜arimasu)",
    "～（場所）に～があります (〜basho ni 〜 ga arimasu)",
    "Noun や Noun など～ (Noun ya Noun nado)",
    "Noun だけ〜 (〜dake)",
    "Noun ごろ～ (Noun + goro～)",
  ],
  vocab: [
    { word: "部屋", kana: "へや", meaning: "room", sTag: "600", emoji: "🛋️" },
    { word: "庭", kana: "にわ", meaning: "garden", sTag: "500" },
    { word: "窓", kana: "まど", meaning: "window", sTag: "600", emoji: "🪟" },
    { word: "戸", kana: "と", meaning: "door (Japanese-style)", sTag: "500", emoji: "🚪" },
    { word: "箱", kana: "はこ", meaning: "box", sTag: "500", emoji: "📦" },
    { word: "花", kana: "はな", meaning: "flower", sTag: "500", emoji: "🌸" },
    { word: "木", kana: "き", meaning: "tree", sTag: "200", emoji: "🌳" },
    { word: "池", kana: "いけ", meaning: "pond", sTag: "100" },
  ],
  cloze: [
    {
      sentence: "庭＿＿＿池があります。",
      answer: "に",
      distractors: ["を", "が", "へ"],
      en: "There is a pond in the garden.",
      why:
        "The place where something exists takes に with あります: 庭に池があります. を would make the garden an object.",
    },
    {
      sentence: "部屋に机＿＿＿本などがあります。",
      answer: "や",
      distractors: ["を", "へ", "で"],
      en: "In the room there are things like a desk and books.",
      why:
        "や lists examples without being complete - “things like A and B”. It pairs with など at the end of the list.",
    },
    {
      sentence: "箱の中に卵が一つ＿＿＿あります。",
      answer: "だけ",
      distractors: ["など", "ごろ", "や"],
      en: "There is only one egg in the box.",
      why:
        "だけ = only, and it comes right after the amount: 一つだけ. ごろ is for approximate times, not amounts.",
    },
  ],
  scramble: [
    { pieces: ["庭には", "花が", "あります"], en: "There are flowers in the garden." },
    {
      pieces: ["部屋には", "窓が二つ", "あります"],
      en: "There are two windows in the room.",
    },
  ],
};
