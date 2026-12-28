// The Pattern Wheels: four tools that work the same way - the centre of each
// wheel is what its items share, the ring is how they differ (本 and いっぽん,
// 青 and 晴, て and 飲んで, 大 犬 太 and the dot). The home wheel
// (/japanese/wheels) spins between them; every tool keeps its own URL, so
// search traffic and links from the kanji and lesson pages keep working.

export type WheelId = "verbs" | "counting" | "sounds" | "mixups";

export interface WheelMeta {
  id: WheelId;
  glyph: string;
  /** one word under the glyph, on the rail and the home wheel */
  label: string;
  name: string;
  title: string;
  href: string;
  lead: string;
  example: { from: string; to: string; audio?: string };
  meta: string;
  open: string;
  /** written out in full so Tailwind sees every class */
  tint: { sector: string; selected: string; sub: string; ink: string; hex: string };
}

export const HOME_HREF = "/japanese/wheels";
/** the wheel a learner last opened, so the home wheel can face it */
export const LAST_WHEEL_KEY = "hb:wheels:last";

export const WHEELS: WheelMeta[] = [
  {
    id: "verbs",
    glyph: "動",
    label: "verbs",
    name: "Verbs",
    title: "The verb wheel",
    href: "/japanese/verb-wheel",
    lead: "The last kana decides every form. う・つ・る become って, む・ぶ・ぬ become んで: nine endings, five sounds.",
    example: { from: "飲む", to: "飲んで", audio: "/audio/japanese/verbs/のんで.mp3" },
    meta: "て・た・たら・たり · vowel rows · look up any of 2,700 verbs",
    open: "Open the verb wheel",
    tint: {
      sector: "fill-blue-50 dark:fill-[#5e81ac]/20",
      selected: "fill-blue-100 dark:fill-[#5e81ac]/45",
      sub: "fill-blue-700 dark:fill-[#88c0d0]",
      ink: "text-blue-700 dark:text-[#88c0d0]",
      hex: "#60a5fa",
    },
  },
  {
    id: "counting",
    glyph: "数",
    label: "counting",
    name: "Counting",
    title: "Counting and time",
    href: "/japanese/counters",
    lead: "1, 6, 8 and 10 shrink to a small っ and 3 often voices: いっぽん, さんぼん. Every counter turns on the same wheel, so the same slices change.",
    example: { from: "3本", to: "さんぼん", audio: "/audio/japanese/counters/hon-3.mp3" },
    meta: "18 counters · the clock · dates · any number",
    open: "Open the counting wheel",
    tint: {
      sector: "fill-green-50 dark:fill-[#a3be8c]/20",
      selected: "fill-green-100 dark:fill-[#a3be8c]/45",
      sub: "fill-green-700 dark:fill-[#a3be8c]",
      ink: "text-green-700 dark:text-[#a3be8c]",
      hex: "#4ade80",
    },
  },
  {
    id: "sounds",
    glyph: "声",
    label: "sounds",
    name: "Kanji sounds",
    title: "Kanji sound families",
    href: "/kanji/sound-families",
    lead: "Learn the sound part once and read the whole family: 晴 清 静 精 請 all read セイ because they carry 青.",
    example: { from: "晴天", to: "せいてん", audio: "/audio/tanos/JLPT_N1/v_晴天.mp3" },
    meta: "126 families · 522 jōyō kanji · which keep the sound, which drifted",
    open: "Open the sound wheel",
    tint: {
      sector: "fill-purple-50 dark:fill-[#b48ead]/20",
      selected: "fill-purple-100 dark:fill-[#b48ead]/45",
      sub: "fill-purple-700 dark:fill-[#b48ead]",
      ink: "text-purple-700 dark:text-[#b48ead]",
      hex: "#c084fc",
    },
  },
  {
    id: "mixups",
    glyph: "似",
    label: "mix-ups",
    name: "Mix-ups",
    title: "Mix-ups",
    href: "/japanese/mix-ups",
    lead: "What looks or sounds alike, and the one thing that tells it apart: 大 犬 太, 雨 飴, ようになる and ようにする.",
    example: { from: "大 犬 太", to: "watch the dot" },
    meta: "303 groups by JLPT level · 28 grammar pairs",
    open: "Open the mix-ups wheel",
    tint: {
      sector: "fill-orange-50 dark:fill-[#d08770]/20",
      selected: "fill-orange-100 dark:fill-[#d08770]/45",
      sub: "fill-orange-700 dark:fill-[#d08770]",
      ink: "text-orange-700 dark:text-[#d08770]",
      hex: "#fb923c",
    },
  },
];

export const wheelIndex = (id: WheelId) => WHEELS.findIndex((w) => w.id === id);
