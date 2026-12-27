import type { LessonUnitContent } from "./types";

/** Unit 4.11 - While & during: ながら, ている間に, の間に in the kitchen. */
export const UNIT_4_11: LessonUnitContent = {
  id: "4.11",
  title: "While & during",
  canDo: "Do two things at once - and say what happened while something else was going on.",
  image: {
    src: "/img/learn/unit-4-11-while.jpg",
    alt: "Steam rising from a simmering pot",
    credit: "Photo by Leongsan on Unsplash",
    creditUrl: "https://unsplash.com/photos/iBOBZtaGIlg",
  },
  grammar: [
    "Verb ながら (〜nagara)",
    "Verb ている間に (te iru aida ni)",
    "Noun の 間に (〜no aida ni)",
  ],
  vocab: [
    { word: "焼く", kana: "やく", meaning: "to grill, to bake", sTag: "600", emoji: "🍳" },
    { word: "沸く", kana: "わく", meaning: "to come to a boil", sTag: "700" },
    { word: "ごちそう", kana: "ごちそう", meaning: "a feast", sTag: "300", emoji: "🍱" },
    { word: "湯", kana: "ゆ", meaning: "hot water", sTag: "600", emoji: "♨️" },
    { word: "味", kana: "あじ", meaning: "flavor, taste", sTag: "100" },
    { word: "味噌", kana: "みそ", meaning: "miso (bean paste)", sTag: "600" },
    { word: "米", kana: "こめ", meaning: "(uncooked) rice", sTag: "300", emoji: "🌾" },
    { word: "漬ける", kana: "つける", meaning: "to pickle, to soak", sTag: "500" },
    { word: "うまい", kana: "うまい", meaning: "tasty, delicious (casual)", sTag: "100", emoji: "😋" },
  ],
  cloze: [
    {
      sentence: "音楽を聞き＿＿＿、部屋を片付けます。",
      answer: "ながら",
      distractors: ["間に", "てから", "あとで"],
      en: "I tidy the room while listening to music.",
      why:
        "Stem + ながら = while doing both yourself: 聞きながら. 間に is for something happening during another's span.",
    },
    {
      sentence: "お湯を沸かしている＿＿＿、野菜を切ります。",
      answer: "間に",
      distractors: ["ながら", "前に", "たあとで"],
      en: "While I'm boiling the water, I cut the vegetables.",
      why:
        "ている + 間に = during the time something is running: 沸かしている間に - you act inside that window.",
    },
    {
      sentence: "夏休み＿＿＿、家族と旅行しました。",
      answer: "の間に",
      distractors: ["ながら", "の前で", "を間に"],
      en: "During the summer vacation, I traveled with my family.",
      why:
        "Noun + の間に = during: 夏休みの間に. ながら only works between two of your own actions.",
    },
  ],
  scramble: [
    { pieces: ["米を", "洗いながら", "お湯を沸かします"], en: "While washing the rice, I boil the water." },
    { pieces: ["私が寝ている間に", "母が", "帰りました"], en: "While I was sleeping, my mother came home." },
  ],
};
