import type { LessonUnitContent } from "./types";

/** Unit 4.2 - てみる (try), てしまう (finish/oops), ておく (in advance) with preparation & chores. */
export const UNIT_4_2: LessonUnitContent = {
  id: "4.2",
  title: "Try it, finish it - てみる & てしまう",
  canDo: "Try things, finish them (or slip up), and prepare in advance - てみる・てしまう・ておく.",
  image: {
    src: "/img/learn/unit-4-2-tryit.jpg",
    alt: "Neatly prepared bento boxes",
    credit: "Photo by Henry Lim on Unsplash",
    creditUrl: "https://unsplash.com/photos/lE_WxCJo7cA",
  },
  grammar: [
    "Verb てみる (〜te miru)",
    "Verb てしまう (〜te shimau)",
    "Verb ておく (〜te oku)",
  ],
  vocab: [
    { word: "準備", kana: "じゅんび", meaning: "to prepare (〜する)", sTag: "300" },
    { word: "用意", kana: "ようい", meaning: "preparation", sTag: "700" },
    { word: "予約", kana: "よやく", meaning: "reservation", sTag: "700", emoji: "📅" },
    { word: "片付ける", kana: "かたづける", meaning: "to tidy up", sTag: "200" },
    { word: "捨てる", kana: "すてる", meaning: "to throw away", sTag: "400", emoji: "🗑️" },
    { word: "直す", kana: "なおす", meaning: "to fix, to repair", sTag: "500", emoji: "🔧" },
    { word: "運ぶ", kana: "はこぶ", meaning: "to carry, to transport", sTag: "500" },
    { word: "沸かす", kana: "わかす", meaning: "to boil (water)", sTag: "700", emoji: "🫖" },
    { word: "忘れ物", kana: "わすれもの", meaning: "forgotten item", sTag: "700" },
  ],
  cloze: [
    {
      sentence: "日本の料理を作っ＿＿＿。",
      answer: "てみました",
      distractors: ["るみました", "たみました", "てみるました"],
      en: "I tried making Japanese food.",
      why:
        "てみる = try and see: 作ってみました. It always builds on the て-form.",
    },
    {
      sentence: "古い手紙を捨て＿＿＿。",
      answer: "てしまいました",
      distractors: ["るしまいました", "たしまいました", "てしまうました"],
      en: "I accidentally threw away the old letter.",
      why:
        "てしまう = done completely - often with regret: 捨ててしまいました, “ended up throwing it away”.",
    },
    {
      sentence: "旅行の前に、ホテルを予約し＿＿＿。",
      answer: "ておきます",
      distractors: ["たおきます", "るおきます", "ておくます"],
      en: "I'll book the hotel in advance before the trip.",
      why:
        "ておく = do in advance for later: 予約しておきます. The て-form carries the preparation meaning.",
    },
  ],
  scramble: [
    {
      pieces: ["晩ご飯の前に", "部屋を片付けて", "おきます"],
      en: "I'll tidy up my room before dinner.",
    },
    {
      pieces: ["新しい", "喫茶店に", "行ってみました"],
      en: "I tried going to the new coffee shop.",
    },
  ],
};
