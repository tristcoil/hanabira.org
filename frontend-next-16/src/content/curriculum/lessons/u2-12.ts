import type { LessonUnitContent } from "./types";

/** Unit 2.12 - Checkpoint: the どこにも/どこへも/どこも "nowhere" family + review of 2.7–2.11. */
export const UNIT_2_12: LessonUnitContent = {
  id: "2.12",
  title: "Checkpoint - nowhere & review",
  canDo: "Say you're going nowhere - and review everything since the last checkpoint.",
  image: {
    src: "/img/learn/unit-2-12-nowhere.jpg",
    alt: "Empty tatami room in soft fog light",
    credit: "Photo by Masaaki Komori on Unsplash",
    creditUrl: "https://unsplash.com/photos/cmHbQ8RSlZM",
  },
  grammar: [
    "どこにも + Verb + ないです (doko ni mo + Verb + nai desu)",
    "どこにも + Verb + ません (doko ni mo + Verb + masen)",
    "どこへも Verb ないです (doko e mo + Verb + nai desu)",
    "どこへも Verb ません (doko e mo + Verb + masen)",
    "どこも Verb ないです (dokomo + Verb + naidesu)",
    "どこも Verb ません (dokomo + Verb + masen)",
  ],
  review: true,
  story: {
    title: "Every morning",
    lines: [
      { text: "私は毎朝七時に起きます。", en: "I get up at seven every morning." },
      { text: "朝ご飯を食べて、新聞を読みます。", en: "I eat breakfast and read the newspaper." },
      { text: "ときどき喫茶店に行きます。", en: "Sometimes I go to a coffee shop." },
      { text: "朝の町は静かです。", en: "The town is quiet in the morning." },
    ],
  },
  vocab: [
    { word: "休む", kana: "やすむ", meaning: "to rest", sTag: "700" },
    { word: "夏休み", kana: "なつやすみ", meaning: "summer vacation", sTag: "500" },
    { word: "誕生日", kana: "たんじょうび", meaning: "birthday", sTag: "400", emoji: "🎂" },
    { word: "朝御飯", kana: "あさごはん", meaning: "breakfast", sTag: "100" },
    { word: "昼御飯", kana: "ひるごはん", meaning: "lunch", sTag: "600" },
    { word: "晩御飯", kana: "ばんごはん", meaning: "dinner", sTag: "600" },
    { word: "夕飯", kana: "ゆうはん", meaning: "supper, evening meal", sTag: "700" },
  ],
  cloze: [
    {
      sentence: "明日は＿＿＿行きません。",
      answer: "どこにも",
      distractors: ["どこか", "なにか", "だれか"],
      en: "I'm not going anywhere tomorrow.",
      why:
        "どこにも + negative = nowhere: どこにも行きません. どこか would need a question or positive.",
    },
    {
      sentence: "晩ご飯の後はあまりテレビを＿＿＿。",
      answer: "見ません",
      distractors: ["見ます", "見ましょう", "見たいです"],
      en: "I don't watch TV much after dinner.",
      why:
        "あまり goes with a negative verb: あまり見ません = don't watch much.",
    },
    {
      sentence: "夏休みは＿＿＿始まりましたか。",
      answer: "もう",
      distractors: ["まだ", "なにも", "ぜんぜん"],
      en: "Has summer vacation already started?",
      why:
        "もう + past question = “already?”: もう始まりましたか. まだ would ask about something not yet happening.",
    },
    {
      sentence: "休みは一週間＿＿＿あります。",
      answer: "くらい",
      distractors: ["もっと", "まで", "だれも"],
      en: "I have about one week of vacation.",
      why:
        "くらい turns the exact amount into an estimate: 一週間くらい = about a week.",
    },
  ],
  scramble: [
    { pieces: ["休みの日は", "どこにも", "行きません"], en: "On my days off, I don't go anywhere." },
    { pieces: ["夕飯の", "後に", "休みます"], en: "I rest after dinner." },
  ],
};
