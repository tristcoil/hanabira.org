import type { LessonUnitContent } from "./types";

/** Unit 4.7 - Checkpoint: feelings vocabulary plus review of units 4.1–4.6. */
export const UNIT_4_7: LessonUnitContent = {
  id: "4.7",
  title: "Checkpoint 1",
  canDo: "Talk about feelings, and review everything from Stage 4 so far.",
  image: {
    src: "/img/learn/unit-4-7-checkpoint.jpg",
    alt: "Single maple leaf on still water",
    credit: "Photo by Sharosh Rajasekher on Unsplash",
    creditUrl: "https://unsplash.com/photos/OpqWb-qzSCQ",
  },
  grammar: [],
  review: true,
  story: {
    title: "The temple trip",
    lines: [
      { text: "私は日本のお寺に行ったことがあります。", en: "I have been to a Japanese temple." },
      { text: "古いお寺はとても静かでした。", en: "The old temple was very quiet." },
      { text: "旅館に泊まって、景色を見ました。", en: "I stayed at a ryokan and looked at the scenery." },
      { text: "お土産を買いすぎてしまいました。", en: "I ended up buying too many souvenirs." },
      { text: "来年も行くつもりです。", en: "I intend to go again next year." },
    ],
  },
  vocab: [
    { word: "悲しい", kana: "かなしい", meaning: "sad", sTag: "200", emoji: "😢" },
    { word: "寂しい", kana: "さびしい", meaning: "lonely", sTag: "300" },
    { word: "恥ずかしい", kana: "はずかしい", meaning: "embarrassed", sTag: "500", emoji: "😳" },
    { word: "怖い", kana: "こわい", meaning: "frightening, scary", sTag: "300", emoji: "😨" },
    { word: "安心", kana: "あんしん", meaning: "relief, peace of mind", sTag: "100", emoji: "😌" },
    { word: "心配", kana: "しんぱい", meaning: "to worry (〜する)", sTag: "400" },
    { word: "気分", kana: "きぶん", meaning: "mood", sTag: "200" },
    { word: "気持ち", kana: "きもち", meaning: "feeling", sTag: "200" },
    { word: "残念", kana: "ざんねん", meaning: "disappointing, a shame", sTag: "300" },
    { word: "驚く", kana: "おどろく", meaning: "to be surprised", sTag: "100", emoji: "😲" },
  ],
  cloze: [
    {
      sentence: "地震を経験し＿＿＿ことがあります。",
      answer: "た",
      distractors: ["る", "て", "ます"],
      en: "I have experienced an earthquake.",
      why:
        "Experience needs the た-form: 経験したことがあります. Dictionary form + ことがある would mean “sometimes happens”.",
    },
    {
      sentence: "今朝、学校に遅れ＿＿＿。",
      answer: "てしまいました",
      distractors: ["るしまいました", "たしまいました", "てしまうました"],
      en: "This morning, I ended up being late for school.",
      why:
        "てしまいました = it happened and can't be undone: 遅れてしまいました, with the speaker's regret built in.",
    },
    {
      sentence: "病気だった＿＿＿、会社を休みました。",
      answer: "ので",
      distractors: ["のに", "なので", "ながら"],
      en: "Because I was sick, I took the day off work.",
      why:
        "ので after a noun's past: 病気だったので = because I was sick. のに (“even though”) would make no sense here.",
    },
    {
      sentence: "バスが来ない＿＿＿から、急ぎましょう。",
      answer: "かもしれません",
      distractors: ["かもしれるません", "かもしりません", "しれかもません"],
      en: "The bus might not come, so let's hurry.",
      why:
        "かもしれません + から = “because it might…”: 来ないかもしれませんから - uncertainty used as the reason.",
    },
  ],
  scramble: [
    {
      pieces: ["来年、", "日本へ", "行こうと", "思っています"],
      en: "I'm thinking of going to Japan next year.",
    },
    {
      pieces: ["この本は", "易しくて", "読みやすいです"],
      en: "This book is simple and easy to read.",
    },
  ],
};
