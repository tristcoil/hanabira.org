import type { LessonUnitContent } from "./types";

/** Unit 4.6 - かもしれない, でしょう, だろう with weather & prediction vocabulary. */
export const UNIT_4_6: LessonUnitContent = {
  id: "4.6",
  title: "Maybe & probably",
  canDo: "Guess and predict - かもしれない for maybe, でしょう and だろう for probably.",
  image: {
    src: "/img/learn/unit-4-6-maybe.jpg",
    alt: "Storm clouds building over hills",
    credit: "Photo by Marek Okon on Unsplash",
    creditUrl: "https://unsplash.com/photos/mxRY8fvSwh0",
  },
  grammar: [
    "～かもしれない (〜kamoshirenai)",
    "～でしょう (〜deshou)",
    "～だろう (〜darou)",
  ],
  vocab: [
    { word: "天気予報", kana: "てんきよほう", meaning: "weather forecast", sTag: "500", emoji: "🌤️" },
    { word: "台風", kana: "たいふう", meaning: "typhoon", sTag: "400", emoji: "🌀" },
    { word: "地震", kana: "じしん", meaning: "earthquake", sTag: "300" },
    { word: "雲", kana: "くも", meaning: "cloud", sTag: "200", emoji: "☁️" },
    { word: "空気", kana: "くうき", meaning: "air", sTag: "200" },
    { word: "星", kana: "ほし", meaning: "star", sTag: "600", emoji: "⭐" },
    { word: "光る", kana: "ひかる", meaning: "to shine, to glitter", sTag: "600", emoji: "✨" },
    { word: "鳴る", kana: "なる", meaning: "to sound, to ring", sTag: "500" },
    { word: "止む", kana: "やむ", meaning: "to stop (rain, wind)", sTag: "600" },
  ],
  cloze: [
    {
      sentence: "明日は雪＿＿＿。",
      answer: "かもしれません",
      distractors: ["かもしれるません", "かましれません", "しれかもません"],
      en: "It might snow tomorrow.",
      why:
        "かもしれません = might - low confidence. It attaches straight to the noun: 雪かもしれません.",
    },
    {
      sentence: "明日は晴れる＿＿＿。",
      answer: "でしょう",
      distractors: ["でしょうます", "だでしょう", "ですろう"],
      en: "It will probably be sunny tomorrow.",
      why:
        "でしょう = probably - a confident guess: 晴れるでしょう, straight after the dictionary form.",
    },
    {
      sentence: "明日は曇り＿＿＿と思います。",
      answer: "だろう",
      distractors: ["だろうです", "ですろう", "だっろう"],
      en: "I think it will probably be cloudy tomorrow.",
      why:
        "だろう is the plain form of でしょう - inside と思います, the plain form is what fits.",
    },
  ],
  scramble: [
    {
      pieces: ["今日の夜は", "星が", "きれいでしょう"],
      en: "The stars will probably be beautiful tonight.",
    },
    {
      pieces: ["台風が", "来るかもしれませんから、", "早く帰ります"],
      en: "A typhoon might come, so I'll go home early.",
    },
  ],
};
