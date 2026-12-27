import type { LessonUnitContent } from "./types";

/** Unit 4.12 - Favors: てくれる, てもらう, てあげる with help & neighbors. */
export const UNIT_4_12: LessonUnitContent = {
  id: "4.12",
  title: "Favors - てくれる & てもらう",
  canDo: "Say who did a favor for whom - and acknowledge kindness properly.",
  image: {
    src: "/img/learn/unit-4-12-favors.jpg",
    alt: "Two teacups set out on a tray",
    credit: "Photo by Sergey N on Unsplash",
    creditUrl: "https://unsplash.com/photos/DJ5qKbxrEHQ",
  },
  grammar: [
    "Verb て くれる (Verb-te kureru)",
    "Verb て もらう (Verb-te morau)",
    "Verb てあげる (Verb te ageru)",
  ],
  vocab: [
    { word: "宿題", kana: "しゅくだい", meaning: "homework", sTag: "300", emoji: "📓" },
    { word: "教える", kana: "おしえる", meaning: "to teach, to tell", sTag: "200" },
    { word: "作文", kana: "さくぶん", meaning: "essay, composition", sTag: "300" },
    { word: "手伝う", kana: "てつだう", meaning: "to help", sTag: "500", emoji: "🤝" },
    { word: "世話", kana: "せわ", meaning: "to look after (〜する)", sTag: "400" },
    { word: "親切", kana: "しんせつ", meaning: "kind, kindness", sTag: "400" },
    { word: "優しい", kana: "やさしい", meaning: "kind, gentle", sTag: "600" },
    { word: "迎える", kana: "むかえる", meaning: "to go to meet, to welcome", sTag: "600" },
    { word: "届ける", kana: "とどける", meaning: "to deliver", sTag: "500", emoji: "📦" },
    { word: "お礼", kana: "おれい", meaning: "thanks, gratitude", sTag: "200", emoji: "🙏" },
    { word: "近所", kana: "きんじょ", meaning: "neighborhood", sTag: "200", emoji: "🏘️" },
    { word: "訪ねる", kana: "たずねる", meaning: "to visit", sTag: "400" },
  ],
  cloze: [
    {
      sentence: "友達が私の宿題を手伝って＿＿＿。",
      answer: "くれました",
      distractors: ["もらいました", "あげました", "ください"],
      en: "My friend helped me with my homework.",
      why:
        "てくれる = someone did it *for me*: 手伝ってくれました - the friend is the subject.",
    },
    {
      sentence: "私は先生に作文を直して＿＿＿。",
      answer: "もらいました",
      distractors: ["くれました", "あげました", "くれます"],
      en: "I had my teacher correct my essay.",
      why:
        "てもらう = I received the favor: 直してもらいました - I'm the subject, the helper takes に.",
    },
    {
      sentence: "妹はまだ漢字が読めません。私は妹に本を読んで＿＿＿。",
      answer: "あげました",
      distractors: ["くれました", "もらいました", "ください"],
      en: "My little sister can't read kanji yet. I read a book to her.",
      why:
        "てあげる = I did it for someone else: 読んであげました - the favor flows away from me.",
    },
  ],
  scramble: [
    { pieces: ["近所の人が", "ごみを", "出してくれました"], en: "My neighbor took the trash out for me." },
    { pieces: ["おばあさんに", "道を教えて", "あげました"], en: "I told an old woman the way." },
  ],
};
