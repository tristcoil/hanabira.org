import type { LessonUnitContent } from "./types";

/** Unit 2.15 - Changing topic: じゃ/それじゃ/では openers + softener ～が. */
export const UNIT_2_15: LessonUnitContent = {
  id: "2.15",
  title: "Well then - changing topic",
  canDo: "Change the topic smoothly with well-then openers.",
  image: {
    src: "/img/learn/unit-2-15-wellthen.jpg",
    alt: "Noren curtain at a teahouse threshold",
    credit: "Photo by Takashi Sakamoto on Unsplash",
    creditUrl: "https://unsplash.com/photos/rxbAIooPigQ",
  },
  grammar: [
    "A。じゃ、～B。(A. Ja, ~B.)",
    "A。それじゃ、～B。(A. Soreja,~B.)",
    "A。それでは、～B。(A. Soredewa,~B.)",
    "A。 では、～B。 (A. Dewa, ~B)",
    "～が (〜ga)",
  ],
  beginnerExamples: {
    "A。じゃ、～B。(A. Ja, ~B.)": [
      { text: "雨です。じゃ、帰ります。", en: "It's raining. Well then, I'll go home." },
      { text: "寒いです。じゃ、休みます。", en: "It's cold. Well then, I'll rest." },
    ],
    "A。それじゃ、～B。(A. Soreja,~B.)": [
      { text: "雨です。それじゃ、帰ります。", en: "It's raining. In that case, I'll go home." },
      { text: "時間です。それじゃ、行きます。", en: "It's time. In that case, I'm off." },
    ],
    "A。それでは、～B。(A. Soredewa,~B.)": [
      { text: "五時です。それでは、帰ります。", en: "It's five o'clock. Well then, I'll head home." },
      { text: "雨です。それでは、休みます。", en: "It's raining. Well then, I'll rest." },
    ],
  },
  vocab: [
    { word: "言葉", kana: "ことば", meaning: "word, language", sTag: "300" },
    { word: "意味", kana: "いみ", meaning: "meaning", sTag: "100" },
    { word: "質問", kana: "しつもん", meaning: "question", sTag: "300", emoji: "❓" },
    { word: "答える", kana: "こたえる", meaning: "to answer", sTag: "300" },
    { word: "話", kana: "はなし", meaning: "talk, story", sTag: "500" },
    { word: "声", kana: "こえ", meaning: "voice", sTag: "300", emoji: "🗣️" },
    { word: "英語", kana: "えいご", meaning: "English (language)", sTag: "100" },
    { word: "漢字", kana: "かんじ", meaning: "kanji, Chinese character", sTag: "200" },
  ],
  cloze: [
    {
      sentence: "もう五時です。＿＿＿、帰ります。",
      answer: "じゃ",
      distractors: ["でも", "そして", "けれど"],
      en: "It's already five o'clock. Well then, I'll go home.",
      why:
        "じゃ marks a decision drawn from the situation: “well then, I'll head home”.",
    },
    {
      sentence: "＿＿＿、次の質問です。",
      answer: "では",
      distractors: ["でも", "だから", "けど"],
      en: "Well then, here is the next question.",
      why:
        "では is the formal “well then” that moves to the next topic - the presenter's word.",
    },
    {
      sentence: "質問があります＿＿＿、今いいですか。",
      answer: "が",
      distractors: ["を", "に", "や"],
      en: "I have a question - is now okay?",
      why:
        "This が is a soft connector that introduces a request - not “but”, just polite lead-in.",
    },
  ],
  scramble: [
    { pieces: ["先生の", "質問に", "答えます"], en: "I answer the teacher's question." },
    { pieces: ["では、", "次の", "話を", "読みます"], en: "Well then, I'll read the next story." },
  ],
};
