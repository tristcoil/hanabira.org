import type { LessonUnitContent } from "./types";

/** Unit 4.1 - Experience (たことがある) & advice (た/ないほうがいい) with travel-memory vocabulary. */
export const UNIT_4_1: LessonUnitContent = {
  id: "4.1",
  title: "Been there - experience & advice",
  canDo: "Share past experiences with たことがある - and give advice with ほうがいい.",
  image: {
    src: "/img/learn/unit-4-1-experience.jpg",
    alt: "Old ryokan corridor in warm light",
    credit: "Photo by Shino Nakamura on Unsplash",
    creditUrl: "https://unsplash.com/photos/pJo37y5bb7I",
  },
  grammar: [
    "Verb た ことがある (Verb ta koto ga aru)",
    "Verb たほうがいい (〜ta hou ga ii)",
    "Verb ないほうがいい (Verb nai hou ga ii)",
  ],
  vocab: [
    { word: "経験", kana: "けいけん", meaning: "to experience (〜する)", sTag: "200" },
    { word: "旅館", kana: "りょかん", meaning: "Japanese inn", sTag: "700", emoji: "🏮" },
    { word: "神社", kana: "じんじゃ", meaning: "Shinto shrine", sTag: "400", emoji: "⛩️" },
    { word: "寺", kana: "てら", meaning: "temple", sTag: "500" },
    { word: "お祭り", kana: "おまつり", meaning: "festival", sTag: "100", emoji: "🎆" },
    { word: "お土産", kana: "おみやげ", meaning: "souvenir", sTag: "100", emoji: "🎁" },
    { word: "景色", kana: "けしき", meaning: "scenery, landscape", sTag: "200", emoji: "🏞️" },
    { word: "泊まる", kana: "とまる", meaning: "to stay (overnight)", sTag: "500", emoji: "🛏️" },
    { word: "昔", kana: "むかし", meaning: "long ago, olden days", sTag: "600" },
  ],
  cloze: [
    {
      sentence: "日本のお寺に行っ＿＿＿ことがあります。",
      answer: "た",
      distractors: ["る", "て", "ます"],
      en: "I have been to a Japanese temple.",
      why:
        "Experience = た-form + ことがあります: 行ったことがある = have been. The dictionary form would mean something else entirely.",
    },
    {
      sentence: "旅館に泊まっ＿＿＿か。",
      answer: "たことがあります",
      distractors: ["ることがあります", "たことができます", "てことがあります"],
      en: "Have you ever stayed at a Japanese inn?",
      why:
        "“Have you ever…?” = たことがありますか. The た-form marks it as lived experience, not plan.",
    },
    {
      sentence: "病気ですから、お風呂に入ら＿＿＿ほうがいいですよ。",
      answer: "ない",
      distractors: ["た", "る", "なくて"],
      en: "You're sick, so you'd better not take a bath.",
      why:
        "Advice *against* = ない + ほうがいい: 入らないほうがいい. The advice-for version uses the た-form instead.",
    },
  ],
  scramble: [
    {
      pieces: ["日本の", "お祭りを", "見たことが", "あります"],
      en: "I have seen a Japanese festival.",
    },
    {
      pieces: ["お土産を", "買ったほうが", "いいですよ"],
      en: "You should buy souvenirs.",
    },
  ],
};
