import type { LessonUnitContent } from "./types";

/** Unit 2.10 - Indefinite people & things: だれか, だれでも, だれも, なにか, なんでも, なにも. */
export const UNIT_2_10: LessonUnitContent = {
  id: "2.10",
  title: "Somebody, anybody, nobody",
  canDo: "Talk about somebody, anybody, and nobody.",
  image: {
    src: "/img/learn/unit-2-10-somebody.jpg",
    alt: "Lantern-lit street with soft silhouettes",
    credit: "Photo by Joris Beugels on Unsplash",
    creditUrl: "https://unsplash.com/photos/5HcW-tLNl3s",
  },
  grammar: [
    "だれか〜 (dareka〜)",
    "だれでも～ (dare demo～)",
    "だれも～ないです (dare mo ~ nai desu)",
    "だれも～ません (daremo ~masen)",
    "なにか～ (nanika～)",
    "なんでも～ (nandemo～)",
    "なにも～ないです (nani mo~nai desu)",
    "なにも～ません (nanimo~masen)",
  ],
  vocab: [
    { word: "男", kana: "おとこ", meaning: "man, male (a man = 男の人)", sTag: "200" },
    { word: "女", kana: "おんな", meaning: "woman, female (a woman = 女の人)", sTag: "200" },
    { word: "男の子", kana: "おとこのこ", meaning: "boy", sTag: "200" },
    { word: "女の子", kana: "おんなのこ", meaning: "girl", sTag: "200" },
    { word: "大人", kana: "おとな", meaning: "adult", sTag: "200" },
    { word: "外国人", kana: "がいこくじん", meaning: "foreigner", sTag: "200" },
    { word: "警官", kana: "けいかん", meaning: "police officer", sTag: "300", emoji: "👮" },
    { word: "生徒", kana: "せいと", meaning: "pupil, student", sTag: "400" },
    { word: "皆さん", kana: "みなさん", meaning: "everyone", sTag: "600" },
  ],
  cloze: [
    {
      sentence: "部屋に＿＿＿いますか。",
      answer: "だれか",
      distractors: ["だれも", "なにも", "だれでも"],
      en: "Is there somebody in the room?",
      why:
        "だれか = somebody (unknown who) - right for a yes/no question. だれも needs a negative verb.",
    },
    {
      sentence: "公園に＿＿＿いません。",
      answer: "だれも",
      distractors: ["だれか", "だれでも", "なにか"],
      en: "There is nobody in the park.",
      why:
        "だれも + negative = nobody: だれもいません. だれか would ask if somebody is there.",
    },
    {
      sentence: "朝は＿＿＿食べません。",
      answer: "なにも",
      distractors: ["なにか", "なんでも", "だれか"],
      en: "I don't eat anything in the morning.",
      why:
        "なにも + negative = nothing at all. なにか (“something”) belongs in questions and positives.",
    },
  ],
  scramble: [
    { pieces: ["あの", "女の子は", "生徒です"], en: "That girl is a pupil." },
    { pieces: ["弟は", "なんでも", "食べます"], en: "My little brother eats anything." },
  ],
};
