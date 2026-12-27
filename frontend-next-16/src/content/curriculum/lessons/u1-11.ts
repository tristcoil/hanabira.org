import type { LessonUnitContent } from "./types";

/** Unit 1.11 - Right now and can-do: ています and ができます. */
export const UNIT_1_11: LessonUnitContent = {
  id: "1.11",
  title: "Right now & can-do - ています & できます",
  canDo: "Say what's happening now and what you can do.",
  image: {
    src: "/img/learn/unit-1-11-dailylife.jpg",
    alt: "Rain on a quiet Japanese street",
    credit: "Photo by Steve Mullins on Unsplash",
    creditUrl: "https://unsplash.com/photos/JU2PyA3VNbE",
  },
  grammar: ["Verb て います (Verb te imasu)", "Noun が できます (Noun ga dekimasu)"],
  vocab: [
    { word: "働く", kana: "はたらく", meaning: "to work", sTag: "500", emoji: "💼" },
    { word: "作る", kana: "つくる", meaning: "to make", sTag: "400" },
    { word: "使う", kana: "つかう", meaning: "to use", sTag: "400" },
    { word: "洗う", kana: "あらう", meaning: "to wash", sTag: "100", emoji: "🧼" },
    { word: "歌う", kana: "うたう", meaning: "to sing", sTag: "100", emoji: "🎤" },
    { word: "撮る", kana: "とる", meaning: "to take (a photo)", sTag: "500", emoji: "📷" },
    { word: "走る", kana: "はしる", meaning: "to run", sTag: "500", emoji: "🏃" },
    { word: "料理", kana: "りょうり", meaning: "cooking; dish", sTag: "700", emoji: "🍳" },
  ],
  cloze: [
    {
      sentence: "父は会社で＿＿＿います。",
      answer: "働いて",
      distractors: ["働きて", "働って", "働いた"],
      en: "My father works at a company.",
      why:
        "て-form + います = an action in progress, or an ongoing state such as having a job: 働く → 働いて + います.",
    },
    {
      sentence: "私は料理＿＿＿できます。",
      answer: "が",
      distractors: ["を", "で", "と"],
      en: "I can cook.",
      why:
        "できます takes が, like ほしい - the thing you can do is the subject.",
    },
    {
      sentence: "今、写真を＿＿＿います。",
      answer: "撮って",
      distractors: ["撮りて", "撮て", "撮った"],
      en: "I am taking a photo now.",
      why:
        "撮る is an u-verb ending in る, so る → って: 撮って. Plus います for an action in progress.",
    },
  ],
  scramble: [
    { pieces: ["母は", "服を", "洗って", "います"], en: "My mother is washing clothes." },
    { pieces: ["私は", "料理が", "できます"], en: "I can cook." },
  ],
};
