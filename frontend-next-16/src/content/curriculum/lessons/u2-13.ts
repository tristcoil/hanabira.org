import type { LessonUnitContent } from "./types";

/** Unit 2.13 - Connecting sentences: そして, それから, だから, ～から. */
export const UNIT_2_13: LessonUnitContent = {
  id: "2.13",
  title: "And then, so - connecting",
  canDo: "Connect sentences with and-then, so, and because.",
  image: {
    src: "/img/learn/unit-2-13-connectors.jpg",
    alt: "Wooden bridge arching over a garden pond",
    credit: "Photo by Umair Dingmar on Unsplash",
    creditUrl: "https://unsplash.com/photos/B2etn3jiSRw",
  },
  grammar: [
    "そして、～ (soshite、～)",
    "それから、～ (sorekara、～)",
    "だから、～ (dakara、～)",
    "～から、～ (〜kara、～)",
    "～からです (〜kara desu)",
  ],
  vocab: [
    { word: "雨", kana: "あめ", meaning: "rain", sTag: "100", emoji: "☔" },
    { word: "雪", kana: "ゆき", meaning: "snow", sTag: "700", emoji: "❄️" },
    { word: "風", kana: "かぜ", meaning: "wind", sTag: "200", emoji: "🍃" },
    { word: "空", kana: "そら", meaning: "sky", sTag: "400" },
    { word: "川", kana: "かわ", meaning: "river", sTag: "200" },
    { word: "曇り", kana: "くもり", meaning: "cloudy weather", sTag: "300", emoji: "☁️" },
    { word: "曇る", kana: "くもる", meaning: "to become cloudy", sTag: "300" },
    { word: "晴れ", kana: "はれ", meaning: "clear weather", sTag: "600", emoji: "☀️" },
    { word: "晴れる", kana: "はれる", meaning: "to be sunny, to clear up", sTag: "600" },
  ],
  cloze: [
    {
      sentence: "雨です。＿＿＿、行きません。",
      answer: "だから",
      distractors: ["でも", "そして", "けれども"],
      en: "It's raining. So, I won't go.",
      why:
        "だから opens the consequence: “it's raining - so I won't go”. でも would set up a contrast instead.",
    },
    {
      sentence: "朝ご飯を食べます。＿＿＿、学校に行きます。",
      answer: "それから",
      distractors: ["でも", "だから", "しかし"],
      en: "I eat breakfast. And then, I go to school.",
      why:
        "それから = “and after that”, plain sequence. だから would wrongly make school a consequence of breakfast.",
    },
    {
      sentence: "「この店はなんで安いですか。」「まずい＿＿＿。」",
      answer: "からです",
      distractors: ["までです", "がです", "とです"],
      en: "\"Why is this shop cheap?\" \"Because the food is bad.\"",
      why:
        "からです answers a why-question: “because the food is bad”. から carries the reason; です closes it politely.",
    },
  ],
  scramble: [
    { pieces: ["雪です。", "だから、", "出かけません"], en: "It's snowing. So, I'm not going out." },
    {
      pieces: ["空が", "きれいですから、", "写真を", "撮ります"],
      en: "The sky is beautiful, so I'll take a photo.",
    },
  ],
};
