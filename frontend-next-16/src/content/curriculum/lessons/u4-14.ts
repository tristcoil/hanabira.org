import type { LessonUnitContent } from "./types";

/** Unit 4.14 - Seems & they say: hearsay そうだ, みたいだ, という with news & rumors. */
export const UNIT_4_14: LessonUnitContent = {
  id: "4.14",
  title: "Seems & they say",
  canDo: "Report what you heard - and say what things seem like.",
  image: {
    src: "/img/learn/unit-4-14-seems.jpg",
    alt: "Paper lanterns blurred through evening mist",
    credit: "Photo by KIBOCK DO on Unsplash",
    creditUrl: "https://unsplash.com/photos/kReXNqP_ToU",
  },
  grammar: [
    "～そうだ (〜sou da)",
    "～みたいだ (〜mitai da)",
    "～という (〜to iu)",
  ],
  vocab: [
    { word: "降る", kana: "ふる", meaning: "to fall (rain, snow)", sTag: "600", emoji: "🌧️" },
    { word: "花見", kana: "はなみ", meaning: "cherry-blossom viewing", sTag: "500", emoji: "🌸" },
    { word: "番組", kana: "ばんぐみ", meaning: "(TV/radio) program", sTag: "500", emoji: "📺" },
    { word: "放送", kana: "ほうそう", meaning: "to broadcast (〜する)", sTag: "600" },
    { word: "新聞社", kana: "しんぶんしゃ", meaning: "newspaper company", sTag: "400", emoji: "📰" },
    { word: "伝える", kana: "つたえる", meaning: "to convey, to report", sTag: "500" },
    { word: "知らせる", kana: "しらせる", meaning: "to notify, to let know", sTag: "400" },
    { word: "聞こえる", kana: "きこえる", meaning: "to be heard, to be audible", sTag: "200" },
    { word: "政治", kana: "せいじ", meaning: "politics, government", sTag: "400" },
    { word: "火事", kana: "かじ", meaning: "fire (blaze)", sTag: "200", emoji: "🔥" },
    { word: "世界", kana: "せかい", meaning: "the world", sTag: "400", emoji: "🌏" },
  ],
  cloze: [
    {
      sentence: "ニュースによると、明日は雨が降る＿＿＿です。",
      answer: "そう",
      distractors: ["そうな", "ように", "みたいに"],
      en: "According to the news, it will rain tomorrow.",
      why:
        "によると + そうです = hearsay: “they say it will rain”. Plain form + そうです reports what you heard.",
    },
    {
      sentence: "隣の部屋には誰もいない＿＿＿です。",
      answer: "みたい",
      distractors: ["みたいな", "そうに", "ような"],
      en: "It looks like nobody is in the room next door.",
      why:
        "みたいです = looks like, judging from evidence: いないみたいです.",
    },
    {
      sentence: "「花見」＿＿＿言葉を知っていますか。",
      answer: "という",
      distractors: ["がいう", "をいう", "にいう"],
      en: "Do you know the word \"hanami\"?",
      why:
        "という connects a name to what it names: 「花見」という言葉 = the word called hanami.",
    },
  ],
  scramble: [
    { pieces: ["新聞によると", "今年の夏は", "暑いそうです"], en: "According to the newspaper, this summer will be hot." },
    { pieces: ["富士山という", "山を", "知っていますか"], en: "Do you know the mountain called Mt. Fuji?" },
  ],
};
