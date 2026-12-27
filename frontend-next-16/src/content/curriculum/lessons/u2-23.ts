import type { LessonUnitContent } from "./types";

/** Unit 2.23 - N5 Stage Exam: no new grammar; drills pull from the whole stage. */
export const UNIT_2_23: LessonUnitContent = {
  id: "2.23",
  title: "N5 Stage Exam",
  canDo: "Prove it - everything from the whole N5 path, in one exam.",
  image: {
    src: "/img/learn/unit-2-23-exam.jpg",
    alt: "Summit view above a sea of clouds",
    credit: "Photo by Kenneth Li on Unsplash",
    creditUrl: "https://unsplash.com/photos/sq15NflsDTc",
  },
  grammar: [],
  story: {
    title: "A day off",
    lines: [
      { text: "休みの日は、九時ごろ起きます。", en: "On my days off, I get up around nine." },
      { text: "部屋を掃除して、洗濯をします。", en: "I clean my room and do the laundry." },
      { text: "それから、公園を散歩します。", en: "After that, I take a walk in the park." },
      { text: "夜は友達とレストランで晩ご飯を食べます。", en: "In the evening I eat dinner with friends at a restaurant." },
      { text: "休みの日は楽しいです。", en: "Days off are fun." },
    ],
  },
  vocab: [
    { word: "アパート", kana: "アパート", meaning: "apartment", sTag: "100", emoji: "🏢" },
    { word: "ホテル", kana: "ホテル", meaning: "hotel", sTag: "600", emoji: "🏨" },
    { word: "レストラン", kana: "レストラン", meaning: "restaurant", sTag: "700", emoji: "🍽️" },
    { word: "エレベーター", kana: "エレベーター", meaning: "elevator", sTag: "100", emoji: "🛗" },
    { word: "ポスト", kana: "ポスト", meaning: "postbox", sTag: "600", emoji: "📮" },
    { word: "タクシー", kana: "タクシー", meaning: "taxi", sTag: "400", emoji: "🚕" },
    { word: "電話", kana: "でんわ", meaning: "telephone", sTag: "500", emoji: "📞" },
    { word: "カメラ", kana: "カメラ", meaning: "camera", sTag: "200", emoji: "📷" },
  ],
  cloze: [
    {
      sentence: "ホテルの前＿＿＿友達を待ちます。",
      answer: "で",
      distractors: ["を", "へ", "と"],
      en: "I wait for my friend in front of the hotel.",
      why:
        "Waiting is an action, so its place takes で: 前で待ちます. に is for existing, not acting.",
    },
    {
      sentence: "今日は暇です。＿＿＿、買い物に行きます。",
      answer: "だから",
      distractors: ["でも", "しかし", "が"],
      en: "I'm free today. So, I'm going shopping.",
      why:
        "だから = so: free today, so shopping. でも would set up a contrast that isn't there.",
    },
    {
      sentence: "私は＿＿＿レストランで晩ご飯を食べます。",
      answer: "ときどき",
      distractors: ["ぜんぜん", "あまり", "だれも"],
      en: "I sometimes eat dinner at a restaurant.",
      why:
        "ときどき = sometimes, with a positive verb. ぜんぜん, あまり and だれも all need a negative verb.",
    },
    {
      sentence: "姉はもうすぐ先生＿＿＿なります。",
      answer: "に",
      distractors: ["を", "が", "で"],
      en: "My older sister will become a teacher soon.",
      why:
        "Noun + になります = becomes: 先生になります. The に marks the result of the change.",
    },
  ],
  scramble: [
    { pieces: ["ホテルは", "アパートより", "高いです"], en: "Hotels are more expensive than apartments." },
    { pieces: ["私は", "ギターを", "弾くことができます"], en: "I can play the guitar." },
  ],
  review: true,
  exam: true,
};
