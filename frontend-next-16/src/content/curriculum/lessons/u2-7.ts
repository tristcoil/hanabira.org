import type { LessonUnitContent } from "./types";

/** Unit 2.7 - Frequency adverbs: いつも, ときどき, よく, たいてい, ぜんぜん, あまり. */
export const UNIT_2_7: LessonUnitContent = {
  id: "2.7",
  title: "Always, sometimes, never - frequency",
  canDo: "Say how often you do things - always, sometimes, never.",
  image: {
    src: "/img/learn/unit-2-7-frequency.jpg",
    alt: "Temple bell in morning light",
    credit: "Photo by Kouji Tsuru on Unsplash",
    creditUrl: "https://unsplash.com/photos/W5_Vv_z6OGE",
  },
  grammar: [
    "いつも～ (itsumo～)",
    "ときどき～ (tokidoki～)",
    "よく～ (yoku ~)",
    "たいてい～ (taitei～)",
    "ぜんぜん～ (zenzen～)",
    "あまり～ありません (amari ~ arimasen)",
    "あまり～ないです (amari ~ nai desu)",
  ],
  vocab: [
    { word: "毎日", kana: "まいにち", meaning: "every day", sTag: "600" },
    { word: "毎朝", kana: "まいあさ", meaning: "every morning", sTag: "600" },
    { word: "毎晩", kana: "まいばん", meaning: "every night", sTag: "600" },
    { word: "毎週", kana: "まいしゅう", meaning: "every week", sTag: "600" },
    { word: "年", kana: "とし", meaning: "year", sTag: "500" },
    { word: "夜", kana: "よる", meaning: "night", sTag: "700", emoji: "🌙" },
    { word: "昼", kana: "ひる", meaning: "noon, daytime", sTag: "600" },
    { word: "晩", kana: "ばん", meaning: "evening", sTag: "600" },
    { word: "今朝", kana: "けさ", meaning: "this morning", sTag: "300" },
    { word: "今晩", kana: "こんばん", meaning: "this evening, tonight", sTag: "300" },
  ],
  cloze: [
    {
      sentence: "私は毎朝七時に起きます。＿＿＿七時です。",
      answer: "いつも",
      distractors: ["ときどき", "ぜんぜん", "あまり"],
      en: "I get up at seven every morning. It's always seven.",
      why:
        "Every morning means always: いつも. ときどき (sometimes) would contradict 毎朝, and ぜんぜん / あまり need a negative.",
    },
    {
      sentence: "＿＿＿映画を見ます。毎日は見ません。",
      answer: "ときどき",
      distractors: ["いつも", "ぜんぜん", "あまり"],
      en: "I sometimes watch movies. Not every day.",
      why:
        "ときどき = sometimes. いつも would contradict 毎日は見ません, and ぜんぜん / あまり need a negative verb.",
    },
    {
      sentence: "魚はぜんぜん＿＿＿。",
      answer: "食べません",
      distractors: ["食べます", "食べましょう", "食べたいです"],
      en: "I don't eat fish at all.",
      why:
        "ぜんぜん goes with a negative verb: ぜんぜん食べません = don't eat at all. ません is the negative of ます.",
    },
  ],
  scramble: [
    { pieces: ["毎朝、", "コーヒーを", "飲みます"], en: "Every morning, I drink coffee." },
    { pieces: ["夜は", "いつも本を", "読みます"], en: "At night I always read books." },
  ],
};
