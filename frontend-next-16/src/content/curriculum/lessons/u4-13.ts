import type { LessonUnitContent } from "./types";

/** Unit 4.13 - Polite requests & suggestions: ていただけませんか, てくれませんか, たらどうですか at the office. */
export const UNIT_4_13: LessonUnitContent = {
  id: "4.13",
  title: "Polite requests & suggestions",
  canDo: "Ask for help politely - and make gentle suggestions.",
  image: {
    src: "/img/learn/unit-4-13-requests.jpg",
    alt: "Bowing figures silhouetted in an office lobby",
    credit: "Photo by Gavin on Unsplash",
    creditUrl: "https://unsplash.com/photos/qmkIylJ4M5E",
  },
  grammar: [
    "Verb て いただけませんか (Verb te itadakemasen ka)",
    "Verb てくれませんか (〜te kuremasen ka)",
    "～たら どうですか (〜tara doudesuka)",
  ],
  vocab: [
    { word: "受ける", kana: "うける", meaning: "to take (a test, a call)", sTag: "100" },
    { word: "事務所", kana: "じむしょ", meaning: "office", sTag: "300", emoji: "🏢" },
    { word: "会場", kana: "かいじょう", meaning: "venue, meeting place", sTag: "200" },
    { word: "説明", kana: "せつめい", meaning: "explanation", sTag: "400" },
    { word: "連絡", kana: "れんらく", meaning: "contact, getting in touch", sTag: "700", emoji: "📞" },
    { word: "ファックス", kana: "ファックス", meaning: "fax", sTag: "600", emoji: "📠" },
    { word: "返事", kana: "へんじ", meaning: "reply", sTag: "600", emoji: "💬" },
    { word: "用事", kana: "ようじ", meaning: "errand, things to do", sTag: "700" },
    { word: "送る", kana: "おくる", meaning: "to send", sTag: "100", emoji: "📮" },
  ],
  cloze: [
    {
      sentence: "すみません、駅までの道を＿＿＿いただけませんか。",
      answer: "教えて",
      distractors: ["教える", "教えた", "教えます"],
      en: "Excuse me, could you please tell me the way to the station?",
      why:
        "ていただけませんか = a very polite request: 教えていただけませんか, built on the て-form.",
    },
    {
      sentence: "ちょっと窓を＿＿＿くれませんか。",
      answer: "開けて",
      distractors: ["開ける", "開けない", "開けます"],
      en: "Could you open the window for me?",
      why:
        "てくれませんか = casual-polite “could you…for me?”: 開けてくれませんか.",
    },
    {
      sentence: "疲れているんですね。少し＿＿＿どうですか。",
      answer: "休んだら",
      distractors: ["休むたら", "休みたら", "休んで"],
      en: "You look tired. How about resting a little?",
      why:
        "たらどうですか = “how about doing…?”: 休んだらどうですか - advice built on the たら form.",
    },
  ],
  scramble: [
    { pieces: ["事務所に", "連絡して", "いただけませんか"], en: "Could you please contact the office?" },
    { pieces: ["返事を", "送ったら", "どうですか"], en: "How about sending a reply?" },
  ],
};
