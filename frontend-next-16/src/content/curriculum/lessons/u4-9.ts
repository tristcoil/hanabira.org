import type { LessonUnitContent } from "./types";

/** Unit 4.9 - Don't have to & commands: なくてもいい, ないといけない, なさい with housework. */
export const UNIT_4_9: LessonUnitContent = {
  id: "4.9",
  title: "Don't have to - and commands",
  canDo: "Say what you don't have to do - and give firm commands.",
  image: {
    src: "/img/learn/unit-4-9-donthaveto.jpg",
    alt: "Broom resting against a temple wall",
    credit: "Photo by Ray Wyman Jr on Unsplash",
    creditUrl: "https://unsplash.com/photos/WGMIlXUyQdc",
  },
  grammar: [
    "～なくてもいい (〜nakutemo ii)",
    "～ないといけない (〜nai to ikenai)",
    "Verb なさい (〜nasai)",
  ],
  vocab: [
    { word: "ごみ", kana: "ごみ", meaning: "trash, rubbish", sTag: "300", emoji: "🗑️" },
    { word: "汚れる", kana: "よごれる", meaning: "to get dirty", sTag: "700" },
    { word: "押し入れ", kana: "おしいれ", meaning: "closet", sTag: "100" },
    { word: "引き出し", kana: "ひきだし", meaning: "drawer", sTag: "600", emoji: "🗄️" },
    { word: "飾る", kana: "かざる", meaning: "to decorate", sTag: "200" },
    { word: "乾く", kana: "かわく", meaning: "to get dry", sTag: "200" },
    { word: "布団", kana: "ふとん", meaning: "futon, Japanese bedding", sTag: "600", emoji: "🛏️" },
    { word: "棚", kana: "たな", meaning: "shelf", sTag: "400" },
    { word: "習慣", kana: "しゅうかん", meaning: "habit, custom", sTag: "300" },
  ],
  cloze: [
    {
      sentence: "今日は休みですから、会社に行か＿＿＿です。",
      answer: "なくてもいい",
      distractors: ["ないといけない", "なければならない", "てもいい"],
      en: "Today is a day off, so you don't have to go to the office.",
      why:
        "なくてもいい = don't have to: 行かなくてもいいです. ないといけない would say the opposite - must go.",
    },
    {
      sentence: "明日までにごみを出さ＿＿＿。",
      answer: "ないといけません",
      distractors: ["なくてはいいです", "てもいいです", "ませんでした"],
      en: "I have to take out the trash by tomorrow.",
      why:
        "ないといけません = have to (colloquial obligation): 出さないといけません.",
    },
    {
      sentence: "もう九時ですよ。早く起き＿＿＿。",
      answer: "なさい",
      distractors: ["ないで", "ながら", "ました"],
      en: "It's already nine o'clock! Get up right now.",
      why:
        "なさい is the parental command: stem + なさい = 起きなさい. ないで would forbid getting up.",
    },
  ],
  scramble: [
    { pieces: ["部屋を", "片付け", "なさい"], en: "Tidy up your room." },
    { pieces: ["薬を", "飲まないと", "いけません"], en: "I have to take my medicine." },
  ],
};
