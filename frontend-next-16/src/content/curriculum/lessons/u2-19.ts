import type { LessonUnitContent } from "./types";

/** Unit 2.19 - Before & after: 前に, あとで, てから with the daily routine. */
export const UNIT_2_19: LessonUnitContent = {
  id: "2.19",
  title: "Before & after",
  canDo: "Say what you do before and after - order your whole day.",
  image: {
    src: "/img/learn/unit-2-19-beforeafter.jpg",
    alt: "First light over rooftops",
    credit: "Photo by Takashi Miyazaki on Unsplash",
    creditUrl: "https://unsplash.com/photos/5hU6jeKtFOc",
  },
  grammar: [
    "Noun の 前に (Noun no mae ni)",
    "Verb る 前に (ru mae ni)",
    "Noun の あとで (Noun no atode)",
    "Verb た あとで (ta ato de)",
    "Verb てから～ (〜te kara)",
  ],
  vocab: [
    { word: "お風呂", kana: "おふろ", meaning: "bath", sTag: "200", emoji: "🛁" },
    { word: "シャワー", kana: "シャワー", meaning: "shower", sTag: "300", emoji: "🚿" },
    { word: "あびる", kana: "あびる", meaning: "to take (a shower)", sTag: "100" },
    { word: "歯", kana: "は", meaning: "tooth", sTag: "500", emoji: "🦷" },
    { word: "磨く", kana: "みがく", meaning: "to brush (teeth), to polish", sTag: "600", emoji: "🪥" },
    { word: "洗濯", kana: "せんたく", meaning: "laundry", sTag: "400", emoji: "🧺" },
    { word: "掃除", kana: "そうじ", meaning: "to clean, to sweep (〜する)", sTag: "400", emoji: "🧹" },
    { word: "仕事", kana: "しごと", meaning: "job, work", sTag: "300", emoji: "💼" },
    { word: "早い", kana: "はやい", meaning: "early", sTag: "500" },
    { word: "夕方", kana: "ゆうがた", meaning: "late afternoon, early evening", sTag: "700", emoji: "🌆" },
  ],
  cloze: [
    {
      sentence: "寝る＿＿＿、歯を磨きます。",
      answer: "前に",
      distractors: ["あとで", "てから", "たあとで"],
      en: "Before going to bed, I brush my teeth.",
      why:
        "Verb dictionary form + 前に = before doing: 寝る前に. あとで would need the た-form first.",
    },
    {
      sentence: "仕事の＿＿＿、お風呂に入ります。",
      answer: "あとで",
      distractors: ["てから", "たあとで", "まで"],
      en: "After work, I take a bath.",
      why:
        "Noun + の + あとで = after: 仕事のあとで. てから and たあとで attach to verbs, not to の.",
    },
    {
      sentence: "洗濯をし＿＿＿、掃除をします。",
      answer: "たあとで",
      distractors: ["る前に", "前に", "るあとで"],
      en: "After doing the laundry, I clean.",
      why:
        "た-form + あとで = after doing: 洗濯をしたあとで. The た is what makes it “already done”.",
    },
  ],
  scramble: [
    { pieces: ["シャワーを", "あびてから", "寝ます"], en: "After taking a shower, I go to bed." },
    { pieces: ["ご飯を", "食べたあとで", "テレビを見ます"], en: "After eating, I watch TV." },
  ],
};
