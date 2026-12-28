import type { LessonUnitContent } from "./types";

/** Unit 2.17 - Adverbs & change: く/に + Verb, ～くします, ～にします. */
export const UNIT_2_17: LessonUnitContent = {
  id: "2.17",
  title: "Making it so - adverbs & change",
  canDo: "Turn adjectives into adverbs - and make things the way you want.",
  image: {
    src: "/img/learn/unit-2-17-change.jpg",
    alt: "Maple leaves turning from green to red",
    credit: "Photo by Xianyu hao on Unsplash",
    creditUrl: "https://unsplash.com/photos/YKVLhmbz81w",
  },
  grammar: [
    "い-Adjective く + Verb (i-Adjective + ku + Verb)",
    "い-Adjective く します (i-Adjective ku shimasu)",
    "い-Adjective て (i-Adjective + te~)",
    "な-Adjective に + Verb",
    "な-Adjective に します (na-Adjective ni shimasu)",
    "Noun に します (Noun ni shimasu)",
  ],
  vocab: [
    { word: "シャツ", kana: "シャツ", meaning: "shirt", sTag: "300", emoji: "👕" },
    { word: "ズボン", kana: "ズボン", meaning: "trousers, pants", sTag: "400", emoji: "👖" },
    { word: "セーター", kana: "セーター", meaning: "sweater", sTag: "400" },
    { word: "コート", kana: "コート", meaning: "coat", sTag: "300", emoji: "🧥" },
    { word: "ネクタイ", kana: "ネクタイ", meaning: "necktie", sTag: "500", emoji: "👔" },
    { word: "着る", kana: "きる", meaning: "to wear, to put on (upper body)", sTag: "200" },
    { word: "脱ぐ", kana: "ぬぐ", meaning: "to take off (clothes)", sTag: "500" },
    { word: "ポケット", kana: "ポケット", meaning: "pocket", sTag: "600" },
    { word: "ボタン", kana: "ボタン", meaning: "button", sTag: "600" },
  ],
  cloze: [
    {
      sentence: "机の上を＿＿＿します。",
      answer: "きれいに",
      distractors: ["きれいく", "きれいで", "きれいの"],
      en: "I'll tidy the top of the desk.",
      why:
        "な-adjectives turn into adverbs with に: きれいにします = make it clean. きれいく mixes in the い-adjective rule.",
    },
    {
      sentence: "私はコーヒー＿＿＿します。",
      answer: "に",
      distractors: ["を", "が", "や"],
      en: "I'll have coffee.",
      why:
        "Noun + にします = “I'll have/decide on …” - the ordering phrase: コーヒーにします.",
    },
    {
      sentence: "今日は＿＿＿寝ます。",
      answer: "遅く",
      distractors: ["遅い", "遅いく", "遅くて"],
      en: "Today I'll go to bed late.",
      why:
        "い-adjectives make adverbs by swapping い for く: 遅い → 遅く寝ます.",
    },
  ],
  scramble: [
    { pieces: ["寒いですから、", "コートを", "着ます"], en: "It's cold, so I'll wear a coat." },
    { pieces: ["部屋を", "暖かく", "します"], en: "I'll make the room warm." },
  ],
};
