import type { LessonUnitContent } from "./types";

/** Unit 1.1 - Who are you? Topic は and "also" も. */
export const UNIT_1_1: LessonUnitContent = {
  id: "1.1",
  title: "Who are you? - は & も",
  canDo: "Introduce yourself and say what you (and others) are.",
  image: {
    src: "/img/learn/unit-1-1-greetings.jpg",
    alt: "Yellow noren curtain and paper lanterns at a Japanese shop entrance in daylight",
    credit: "Photo by urusy on Unsplash",
    creditUrl: "https://unsplash.com/photos/CYvT2pcPl94",
  },
  grammar: ["Noun は～ (Noun wa〜)", "Noun も〜 (Noun mo~)"],
  vocab: [
    { word: "学生", kana: "がくせい", meaning: "student", sTag: "200", emoji: "🎓" },
    { word: "先生", kana: "せんせい", meaning: "teacher", sTag: "400", emoji: "🧑‍🏫" },
    { word: "名前", kana: "なまえ", meaning: "name", sTag: "500", emoji: "📛" },
    { word: "友達", kana: "ともだち", meaning: "friend", sTag: "500", emoji: "🤝" },
    { word: "人", kana: "ひと", meaning: "person", sTag: "600", emoji: "🚶" },
    { word: "医者", kana: "いしゃ", meaning: "doctor", sTag: "100", emoji: "🩺" },
    { word: "大学", kana: "だいがく", meaning: "university", sTag: "400", emoji: "🏛️" },
    { word: "誰", kana: "だれ", meaning: "who", sTag: "400" },
    { word: "何", kana: "なん・なに", meaning: "what", sTag: "500" },
  ],
  cloze: [
    {
      sentence: "私＿＿＿学生です。",
      answer: "は",
      distractors: ["を", "に", "で"],
      en: "I am a student.",
      why:
        "は marks the topic - what the sentence is about. 私は… then です says what I am.",
    },
    {
      sentence: "私は学生です。友達＿＿＿学生です。",
      answer: "も",
      distractors: ["を", "で", "に"],
      en: "I am a student. My friend is also a student.",
      why:
        "も takes the place of は and means “also”. 友達は = my friend is; 友達も = my friend too.",
    },
    {
      sentence: "あの人＿＿＿誰ですか。",
      answer: "は",
      distractors: ["を", "で", "も"],
      en: "Who is that person?",
      why:
        "Questions keep the same shape as statements: topic + は + question word + ですか.",
    },
  ],
  scramble: [
    { pieces: ["私は", "学生", "です"], en: "I am a student." },
    { pieces: ["田中さんは", "先生", "です"], en: "Mr. Tanaka is a teacher." },
  ],
};
