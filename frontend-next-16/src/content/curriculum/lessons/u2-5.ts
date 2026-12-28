import type { LessonUnitContent } from "./types";

/** Unit 2.5 - Motion verbs: 行きます/来ます/帰ります/戻ります and Verb に 行きます. */
export const UNIT_2_5: LessonUnitContent = {
  id: "2.5",
  title: "Going, coming, returning",
  canDo: "Say where you go, come, and return - and what you go to do.",
  image: {
    src: "/img/learn/unit-2-5-gocome.jpg",
    alt: "Shinkansen waiting at the platform",
    credit: "Photo by Data Lore on Unsplash",
    creditUrl: "https://unsplash.com/photos/AK4CmRvIIDM",
  },
  grammar: [
    "Noun に 行きます (Noun ni ikimasu)",
    "Noun に 来ます (Noun ni kimasu)",
    "Noun に 帰ります (Noun ni kaerimasu)",
    "Noun に 戻ります (Noun ni modorimasu)",
    "Verb に 行きます (Verb ni ikimasu)",
    "Verb に 来ます (Verb ni kimasu)",
  ],
  vocab: [
    { word: "見る", kana: "みる", meaning: "to see, to watch", sTag: "600", emoji: "👀" },
    { word: "乗る", kana: "のる", meaning: "to get on, to ride", sTag: "500" },
    { word: "旅行", kana: "りょこう", meaning: "trip, travel", sTag: "700", emoji: "🧳" },
    { word: "飛行機", kana: "ひこうき", meaning: "airplane", sTag: "600", emoji: "✈️" },
    { word: "電車", kana: "でんしゃ", meaning: "train", sTag: "500", emoji: "🚃" },
    { word: "地下鉄", kana: "ちかてつ", meaning: "subway", sTag: "400", emoji: "🚇" },
    { word: "バス", kana: "バス", meaning: "bus", sTag: "500", emoji: "🚌" },
    { word: "外国", kana: "がいこく", meaning: "foreign country", sTag: "200" },
    { word: "国", kana: "くに", meaning: "country", sTag: "300" },
    { word: "荷物", kana: "にもつ", meaning: "luggage", sTag: "500" },
    { word: "来る", kana: "くる", meaning: "to come", sTag: "300" },
    { word: "帰る", kana: "かえる", meaning: "to return, go home", sTag: "200" },
  ],
  cloze: [
    {
      sentence: "明日、外国＿＿＿行きます。",
      answer: "に",
      distractors: ["を", "と", "で"],
      en: "Tomorrow I will go to a foreign country.",
      why:
        "The destination of 行きます takes に (or へ). を marks what you act on, not where you go.",
    },
    {
      sentence: "友達が日本＿＿＿来ます。",
      answer: "に",
      distractors: ["を", "で", "と"],
      en: "My friend is coming to Japan.",
      why:
        "来ます also takes に for the place someone comes to - same rule as 行きます.",
    },
    {
      sentence: "町へ映画を見＿＿＿行きます。",
      answer: "に",
      distractors: ["を", "が", "で"],
      en: "I'm going to town to see a movie.",
      why:
        "Purpose of movement = verb stem + に行きます: 見に行きます, “go in order to see”.",
    },
  ],
  scramble: [
    { pieces: ["外国の", "友達が", "来ます"], en: "A friend from abroad is coming." },
    { pieces: ["兄は", "電車で", "帰ります"], en: "My older brother goes home by train." },
  ],
};
