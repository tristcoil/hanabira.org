import type { LessonUnitContent } from "./types";

/** Unit 2.6 - Checkpoint: body vocabulary plus review of units 2.1–2.5. */
export const UNIT_2_6: LessonUnitContent = {
  id: "2.6",
  title: "Checkpoint - review",
  canDo: "Name parts of the body, and review everything from Stage 2 so far.",
  image: {
    src: "/img/learn/unit-2-6-checkpoint1.jpg",
    alt: "Stepping stones crossing a quiet stream",
    credit: "Photo by Anne Laure P on Unsplash",
    creditUrl: "https://unsplash.com/photos/c2Lz0XJ15_s",
  },
  grammar: [],
  review: true,
  story: {
    title: "The shop by the station",
    lines: [
      { text: "駅の前に小さい店があります。", en: "There is a small shop in front of the station." },
      { text: "その店のコーヒーはおいしいです。", en: "The coffee at that shop is delicious." },
      { text: "私は今日もコーヒーを買います。", en: "Today I'm buying coffee again." },
      { text: "店の人は元気です。", en: "The shopkeeper is cheerful." },
    ],
  },
  vocab: [
    { word: "体", kana: "からだ", meaning: "body", sTag: "200" },
    { word: "頭", kana: "あたま", meaning: "head", sTag: "100" },
    { word: "手", kana: "て", meaning: "hand", sTag: "400", emoji: "✋" },
    { word: "足", kana: "あし", meaning: "foot, leg", sTag: "100", emoji: "🦶" },
    { word: "目", kana: "め", meaning: "eye", sTag: "700", emoji: "👀" },
    { word: "耳", kana: "みみ", meaning: "ear", sTag: "600", emoji: "👂" },
    { word: "口", kana: "くち", meaning: "mouth", sTag: "300", emoji: "👄" },
    { word: "病気", kana: "びょうき", meaning: "illness", sTag: "600", emoji: "🤒" },
    { word: "薬", kana: "くすり", meaning: "medicine", sTag: "300", emoji: "💊" },
  ],
  cloze: [
    {
      sentence: "駅の前に交番＿＿＿あります。",
      answer: "が",
      distractors: ["を", "へ", "と"],
      en: "There is a police box in front of the station.",
      why:
        "What exists takes が with あります; the place already took に. を never pairs with あります.",
    },
    {
      sentence: "お国は＿＿＿ですか。",
      answer: "どちら",
      distractors: ["どの", "どなた", "なんで"],
      en: "Which country are you from? (polite)",
      why:
        "どちら is the polite “which/where” - the standard way to ask someone's country. どなた asks who.",
    },
    {
      sentence: "朝、薬＿＿＿飲みます。",
      answer: "を",
      distractors: ["の", "に", "へ"],
      en: "I take medicine in the morning.",
      why:
        "薬を飲みます - medicine is what gets taken, so を. Japanese “drinks” medicine rather than “taking” it.",
    },
    {
      sentence: "日本の旅行は＿＿＿ですか。",
      answer: "どう",
      distractors: ["どの", "どなた", "いくつ"],
      en: "How is your trip in Japan?",
      why:
        "どうですか asks how something is going - the all-purpose impression question.",
    },
  ],
  scramble: [
    { pieces: ["薬は", "箱の", "中に", "あります"], en: "The medicine is in the box." },
    { pieces: ["こちらは", "どなた", "ですか"], en: "Who is this? (polite)" },
  ],
};
