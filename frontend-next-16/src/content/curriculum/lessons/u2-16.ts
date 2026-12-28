import type { LessonUnitContent } from "./types";

/** Unit 2.16 - Comparing: AはBより, のほうが, どちら/どっち, いちばん. */
export const UNIT_2_16: LessonUnitContent = {
  id: "2.16",
  title: "Comparing - より & いちばん",
  canDo: "Compare two things and say which one is best.",
  image: {
    src: "/img/learn/unit-2-16-compare.jpg",
    alt: "Large and small stone lanterns side by side",
    credit: "Photo by Fancy Crave on Unsplash",
    creditUrl: "https://unsplash.com/photos/rru97vw7x7I",
  },
  grammar: [
    "A は B より～ (A wa B yori～)",
    "A より B のほうが～ (A yori B no hou ga ～)",
    "Aと Bと どちら～ (A to B to dochira~)",
    "AとBと どっち〜 (A to B to docchi〜)",
    "A が いちばん～ (A ga ichiban～)",
  ],
  vocab: [
    { word: "色", kana: "いろ", meaning: "color", sTag: "100", emoji: "🎨" },
    { word: "赤い", kana: "あかい", meaning: "red", sTag: "100", emoji: "🔴" },
    { word: "青い", kana: "あおい", meaning: "blue", sTag: "100", emoji: "🔵" },
    { word: "白い", kana: "しろい", meaning: "white", sTag: "300", emoji: "⚪" },
    { word: "黒い", kana: "くろい", meaning: "black", sTag: "300", emoji: "⚫" },
    { word: "黄色い", kana: "きいろい", meaning: "yellow", sTag: "200", emoji: "🟡" },
    { word: "茶色", kana: "ちゃいろ", meaning: "brown", sTag: "400", emoji: "🟤" },
    { word: "緑", kana: "みどり", meaning: "green", sTag: "600", emoji: "🟢" },
  ],
  cloze: [
    {
      sentence: "この川は海＿＿＿きれいです。",
      answer: "より",
      distractors: ["を", "ごろ", "や"],
      en: "This river is more beautiful than the sea.",
      why:
        "より attaches to the loser of the comparison: 海より = more than the sea.",
    },
    {
      sentence: "この花＿＿＿いちばんきれいです。",
      answer: "が",
      distractors: ["を", "に", "や"],
      en: "This flower is the most beautiful.",
      why:
        "The superlative takes が: この花がいちばん〜 - the flower is singled out as “the one”.",
    },
    {
      sentence: "白い靴と黒い靴と、＿＿＿が安いですか。",
      answer: "どちら",
      distractors: ["だれ", "いつ", "どこ"],
      en: "White shoes or black shoes - which are cheaper?",
      why:
        "Choosing between exactly two things uses どちら. だれ asks about people.",
    },
  ],
  scramble: [
    { pieces: ["この色が", "いちばん", "きれいです"], en: "This color is the most beautiful." },
    { pieces: ["電車は", "バスより", "速いです"], en: "Trains are faster than buses." },
  ],
};
