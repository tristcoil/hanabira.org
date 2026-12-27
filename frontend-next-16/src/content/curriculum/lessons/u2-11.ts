import type { LessonUnitContent } from "./types";

/** Unit 2.11 - Indefinite places & times: どこか, どこでも, どれでも, いつか, いつでも. */
export const UNIT_2_11: LessonUnitContent = {
  id: "2.11",
  title: "Somewhere, anywhere, anytime",
  canDo: "Talk about somewhere, anywhere, and anytime.",
  image: {
    src: "/img/learn/unit-2-11-anywhere.jpg",
    alt: "Open road leading toward Mount Fuji",
    credit: "Photo by PJH on Unsplash",
    creditUrl: "https://unsplash.com/photos/s5Tm07BwA-s",
  },
  grammar: [
    "どこか～ (dokoka～)",
    "どこでも～ (dokodemo～)",
    "どれでも～ (dore demo～)",
    "いつか～ (itsuka～)",
    "いつでも～ (itsudemo～)",
  ],
  vocab: [
    { word: "喫茶店", kana: "きっさてん", meaning: "café, coffee shop", sTag: "200", emoji: "☕" },
    { word: "食堂", kana: "しょくどう", meaning: "dining hall, cafeteria", sTag: "300" },
    { word: "映画館", kana: "えいがかん", meaning: "cinema", sTag: "100", emoji: "🎬" },
    { word: "プール", kana: "プール", meaning: "swimming pool", sTag: "600", emoji: "🏊" },
    { word: "八百屋", kana: "やおや", meaning: "greengrocer", sTag: "700" },
    { word: "病院", kana: "びょういん", meaning: "hospital", sTag: "600" },
    { word: "郵便局", kana: "ゆうびんきょく", meaning: "post office", sTag: "700" },
    { word: "大使館", kana: "たいしかん", meaning: "embassy", sTag: "400" },
  ],
  cloze: [
    {
      sentence: "明日＿＿＿行きますか。",
      answer: "どこか",
      distractors: ["どこにも", "だれも", "どこでも"],
      en: "Are you going somewhere tomorrow?",
      why:
        "どこか = somewhere (unspecified). どこにも needs a negative verb - “nowhere”.",
    },
    {
      sentence: "この食堂は＿＿＿安いです。",
      answer: "いつでも",
      distractors: ["いつか", "どこにも", "なにも"],
      en: "This dining hall is cheap at any time.",
      why:
        "いつでも = at any time, always - with a positive statement. いつか is “someday”, one unknown future time.",
    },
    {
      sentence: "＿＿＿外国に行きます。",
      answer: "いつか",
      distractors: ["どこにも", "ぜんぜん", "まだ"],
      en: "Someday I will go abroad.",
      why:
        "いつか = someday, one unknown time in the future. どこにも and ぜんぜん need a negative verb.",
    },
  ],
  scramble: [
    { pieces: ["駅の", "近くに", "郵便局があります"], en: "There is a post office near the station." },
    { pieces: ["この", "喫茶店は", "いつでも静かです"], en: "This café is quiet at any time." },
  ],
};
