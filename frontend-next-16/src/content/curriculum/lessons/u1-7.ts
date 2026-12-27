import type { LessonUnitContent } from "./types";

/** Unit 1.7 - Describing things: adjectives, negative forms, and AはBが. */
export const UNIT_1_7: LessonUnitContent = {
  id: "1.7",
  title: "Describing things - adjectives",
  canDo: "Describe things, and say what's NOT so.",
  image: {
    src: "/img/learn/unit-1-7-adjectives.jpg",
    alt: "Mount Fuji rising over a still landscape",
    credit: "Photo by CHEN HENG on Unsplash",
    creditUrl: "https://unsplash.com/photos/A7nzdUmxF-g",
  },
  grammar: [
    "い-Adjective: Negative Polite Form",
    "な-Adjective で～ (na-Adjective de~)",
    "A は B が〜 (A wa B ga〜)",
  ],
  vocab: [
    { word: "大きい", kana: "おおきい", meaning: "big", sTag: "100" },
    { word: "小さい", kana: "ちいさい", meaning: "small", sTag: "400" },
    { word: "高い", kana: "たかい", meaning: "expensive; tall", sTag: "400" },
    { word: "安い", kana: "やすい", meaning: "cheap", sTag: "700" },
    { word: "新しい", kana: "あたらしい", meaning: "new", sTag: "100" },
    { word: "古い", kana: "ふるい", meaning: "old (things)", sTag: "600" },
    { word: "おもしろい", kana: "おもしろい", meaning: "interesting", sTag: "200" },
    { word: "きれい", kana: "きれい", meaning: "pretty, clean", sTag: "200", emoji: "✨" },
    { word: "静か", kana: "しずか", meaning: "quiet", sTag: "300", emoji: "🤫" },
    { word: "元気", kana: "げんき", meaning: "healthy, energetic", sTag: "300", emoji: "💪" },
  ],
  cloze: [
    {
      sentence: "この本は＿＿＿です。",
      answer: "おもしろくない",
      distractors: ["おもしろいくない", "おもしろじゃない", "おもしろいない"],
      en: "This book is not interesting.",
      why:
        "い-adjectives change their own ending: drop い, add くない - おもしろい → おもしろくない. Never じゃない.",
    },
    {
      sentence: "この店は静か＿＿＿、きれいです。",
      answer: "で",
      distractors: ["と", "を", "に"],
      en: "This shop is quiet and clean.",
      why:
        "To join two descriptions, な-adjectives use で: 静かで、きれい = quiet and clean.",
    },
    {
      sentence: "あの店は魚＿＿＿安いです。",
      answer: "が",
      distractors: ["を", "に", "と"],
      en: "Fish is cheap at that shop.",
      why:
        "In the A は B が pattern, は sets the big topic (the shop) and が points to the part being described (the fish).",
    },
  ],
  scramble: [
    { pieces: ["この", "かばんは", "新しい", "です"], en: "This bag is new." },
    { pieces: ["富士山は", "きれいで", "高いです"], en: "Mt. Fuji is beautiful and tall." },
  ],
};
