import type { LessonUnitContent } from "./types";

/** Unit 2.22 - Giving & receiving: あげます, もらいます, くれます with gifts & mail. */
export const UNIT_2_22: LessonUnitContent = {
  id: "2.22",
  title: "Giving & receiving",
  canDo: "Give and receive - and say who gave what to whom.",
  image: {
    src: "/img/learn/unit-2-22-giving.jpg",
    alt: "Furoshiki-wrapped gift on a wooden table",
    credit: "Photo by Yosuke Ota on Unsplash",
    creditUrl: "https://unsplash.com/photos/g3GmbZw10Cw",
  },
  grammar: [
    "～に あげます (〜 ni agemasu)",
    "～に もらいます (〜ni moraimasu)",
    "～から もらいます (〜kara moraimasu)",
    "～が 私に くれます (〜ga watashi ni kuremasu)",
    "～はたいへんです (〜wa taihen desu)",
  ],
  vocab: [
    { word: "手紙", kana: "てがみ", meaning: "letter", sTag: "400", emoji: "💌" },
    { word: "葉書", kana: "はがき", meaning: "postcard", sTag: "500" },
    { word: "切手", kana: "きって", meaning: "postage stamp", sTag: "200" },
    { word: "封筒", kana: "ふうとう", meaning: "envelope", sTag: "600", emoji: "✉️" },
    { word: "貼る", kana: "はる", meaning: "to stick, to paste", sTag: "600" },
    { word: "上げる", kana: "あげる", meaning: "to give", sTag: "100", emoji: "🎁" },
    { word: "渡す", kana: "わたす", meaning: "to hand over", sTag: "700" },
    { word: "貸す", kana: "かす", meaning: "to lend", sTag: "200" },
    { word: "借りる", kana: "かりる", meaning: "to borrow", sTag: "200" },
  ],
  cloze: [
    {
      sentence: "友達が私に切手を＿＿＿。",
      answer: "くれます",
      distractors: ["あげます", "もらいます", "あります"],
      en: "My friend gives me stamps.",
      why:
        "くれます = someone gives *to me* - the giver is the subject. あげます points away from you.",
    },
    {
      sentence: "私は先生＿＿＿手紙をもらいました。",
      answer: "から",
      distractors: ["を", "で", "まで"],
      en: "I received a letter from my teacher.",
      why:
        "もらいます marks the source with から (or に): 先生から = from the teacher.",
    },
    {
      sentence: "私は母＿＿＿花をあげます。",
      answer: "に",
      distractors: ["を", "が", "から"],
      en: "I give my mother flowers.",
      why:
        "あげます marks the receiver with に: 母に花をあげます - flowers go *to* mother.",
    },
  ],
  scramble: [
    { pieces: ["毎日の", "洗濯は", "たいへんです"], en: "Doing the laundry every day is tough." },
    { pieces: ["兄が私に", "ギターを", "くれました"], en: "My older brother gave me a guitar." },
  ],
};
