import type { LessonUnitContent } from "./types";

/** Unit 2.2 - Question words: なに/なん, どこ, だれ, どうやって around town. */
export const UNIT_2_2: LessonUnitContent = {
  id: "2.2",
  title: "Asking questions - what, where, who",
  canDo: "Ask what, where, and who - and how to get somewhere.",
  image: {
    src: "/img/learn/unit-2-2-questions.jpg",
    alt: "Narrow Kyoto alley curving out of sight",
    credit: "Photo by Diego Retamal on Unsplash",
    creditUrl: "https://unsplash.com/photos/Dmko4LCIuFs",
  },
  grammar: [
    "なに～ (nani~)",
    "なん～ (nan~)",
    "なんで～ (nande～)",
    "どうやって～ (douyatte～)",
    "いくつ～ (ikutsu~)",
    "どこ～ (doko～)",
    "だれ～ (dare～)",
  ],
  vocab: [
    { word: "道", kana: "みち", meaning: "road, street", sTag: "600", emoji: "🛣️" },
    { word: "地図", kana: "ちず", meaning: "map", sTag: "400", emoji: "🗺️" },
    { word: "交番", kana: "こうばん", meaning: "police box", sTag: "300", emoji: "🚓" },
    { word: "建物", kana: "たてもの", meaning: "building", sTag: "400", emoji: "🏢" },
    { word: "町", kana: "まち", meaning: "town", sTag: "600" },
    { word: "所", kana: "ところ", meaning: "place", sTag: "500", emoji: "📍" },
    { word: "角", kana: "かど", meaning: "corner", sTag: "200" },
    { word: "橋", kana: "はし", meaning: "bridge", sTag: "500", emoji: "🌉" },
  ],
  cloze: [
    {
      sentence: "＿＿＿この町へ行きますか。",
      answer: "どうやって",
      distractors: ["だれ", "いくら", "どこ"],
      en: "How do you get to this town?",
      why:
        "どうやって asks for the method - how you get there. だれ asks who, どこ asks where; neither fits a “how” answer.",
    },
    {
      sentence: "あの建物は＿＿＿ですか。",
      answer: "なん",
      distractors: ["だれ", "どの", "なんで"],
      en: "What is that building?",
      why:
        "Before です, “what” is なん: なんですか. だれ would ask who the building is.",
    },
    {
      sentence: "交番は＿＿＿ですか。",
      answer: "どこ",
      distractors: ["だれ", "なんで", "どうやって"],
      en: "Where is the police box?",
      why:
        "どこ asks for a place. どうやって would ask how, not where.",
    },
  ],
  scramble: [
    { pieces: ["この道は", "駅へ", "行きますか"], en: "Does this road go to the station?" },
    {
      pieces: ["あの", "橋の", "名前は", "なんですか"],
      en: "What is the name of that bridge?",
    },
  ],
};
