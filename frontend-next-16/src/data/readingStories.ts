// Single source of truth for the Japanese graded-reading story catalog.
// Used by the story page (metadata/JSON-LD), the sitemap, the reading index
// (server-side fallback + reading-time estimates), and next-story
// recommendations. The e-api /e-api/v1/readings endpoint serves the same
// stories from MongoDB; this static copy exists so metadata, sitemaps, and
// build output never depend on the backend being up. Keep both in sync when
// adding stories.

export interface ReadingStoryMeta {
  key: string;
  title: string;
  titleJp: string;
  titleRomaji: string;
  p_tag: string;
  s_tag: string;
  description: string;
  sentences: number;
}

// Ordered easiest → hardest; array order drives "next story" recommendations.
export const readingStories: ReadingStoryMeta[] = [
  // JLPT N5 (Beginner)
  {
    key: "jlpt_n5_reading_01",
    title: "My Day",
    titleJp: "私の一日",
    titleRomaji: "Watashi no Ichinichi",
    p_tag: "jlpt_n5",
    s_tag: "daily_life",
    description: "A simple story about a student's daily routine, perfect for beginners learning basic Japanese. Features です/ます form and basic vocabulary.",
    sentences: 12,
  },
  {
    key: "jlpt_n5_reading_02",
    title: "My Family",
    titleJp: "私の家族",
    titleRomaji: "Watashi no Kazoku",
    p_tag: "jlpt_n5",
    s_tag: "family",
    description: "A beginner-friendly story introducing family members and simple descriptions. Perfect for learning family vocabulary and basic grammar.",
    sentences: 13,
  },
  {
    key: "jlpt_n5_reading_03",
    title: "My School",
    titleJp: "私の学校",
    titleRomaji: "Watashi no Gakkou",
    p_tag: "jlpt_n5",
    s_tag: "school",
    description: "A beginner story about a student's school, classes, and club activities. Introduces school vocabulary and the particles に, と, and adjective connections.",
    sentences: 12,
  },
  {
    key: "jlpt_n5_reading_04",
    title: "At the Restaurant",
    titleJp: "レストランで",
    titleRomaji: "Resutoran de",
    p_tag: "jlpt_n5",
    s_tag: "food",
    description: "A beginner story about a family dinner at a restaurant. Practices past-tense verbs, past i-adjectives (〜かったです), and ordering food vocabulary.",
    sentences: 12,
  },
  {
    key: "jlpt_n5_reading_05",
    title: "My Weekend",
    titleJp: "私の週末",
    titleRomaji: "Watashi no Shuumatsu",
    p_tag: "jlpt_n5",
    s_tag: "daily_life",
    description: "A beginner story describing a relaxing weekend. Introduces 〜ながら (while doing), 〜前に (before), and everyday leisure vocabulary.",
    sentences: 12,
  },
  {
    key: "jlpt_n5_reading_06",
    title: "The Four Seasons",
    titleJp: "季節と天気",
    titleRomaji: "Kisetsu to Tenki",
    p_tag: "jlpt_n5",
    s_tag: "nature",
    description: "A beginner story about Japan's four seasons and their weather. Practices 〜があります, 一番 (the most), and weather and nature vocabulary.",
    sentences: 12,
  },
  {
    key: "jlpt_n5_reading_07",
    title: "Going Shopping",
    titleJp: "買い物",
    titleRomaji: "Kaimono",
    p_tag: "jlpt_n5",
    s_tag: "daily_life",
    description: "A beginner story about a shopping trip to the supermarket. Practices 〜がほしい (want), だから (so), counters, and shopping vocabulary.",
    sentences: 12,
  },
  {
    key: "jlpt_n5_reading_08",
    title: "My Hobby",
    titleJp: "私のしゅみ",
    titleRomaji: "Watashi no Shumi",
    p_tag: "jlpt_n5",
    s_tag: "hobbies",
    description: "A beginner story about photography as a hobby. Practices 〜ことです, 〜ています (state), 〜たいです (want to), and hobby vocabulary.",
    sentences: 12,
  },
  // JLPT N4 (Elementary)
  {
    key: "jlpt_n4_reading_01",
    title: "Weekend Shopping",
    titleJp: "週末の買い物",
    titleRomaji: "Shuumatsu no Kaimono",
    p_tag: "jlpt_n4",
    s_tag: "daily_life",
    description: "An elementary-level story about a weekend shopping trip with family. Features て-form, past tense, and everyday vocabulary.",
    sentences: 14,
  },
  {
    key: "jlpt_n4_reading_02",
    title: "A New Friend",
    titleJp: "新しい友達",
    titleRomaji: "Atarashii Tomodachi",
    p_tag: "jlpt_n4",
    s_tag: "school",
    description: "An elementary-level story about making a new friend at school. Features たい form, ことにする, and conversational patterns.",
    sentences: 14,
  },
  {
    key: "jlpt_n4_reading_03",
    title: "A Trip to Kyoto",
    titleJp: "京都旅行",
    titleRomaji: "Kyouto Ryokou",
    p_tag: "jlpt_n4",
    s_tag: "travel",
    description: "An elementary story about a family trip to Kyoto. Practices 〜たり〜たり, 〜ことができる (ability), 〜ので (reason), and 〜つもり (intention).",
    sentences: 14,
  },
  {
    key: "jlpt_n4_reading_04",
    title: "My Part-time Job",
    titleJp: "私のアルバイト",
    titleRomaji: "Watashi no Arubaito",
    p_tag: "jlpt_n4",
    s_tag: "work",
    description: "An elementary story about a student's convenience-store job. Practices 〜なければなりません (must), 〜てもいい (may), 〜ようになる (change), and 〜方 (way of doing).",
    sentences: 14,
  },
  {
    key: "jlpt_n4_reading_05",
    title: "Learning to Cook",
    titleJp: "料理を習う",
    titleRomaji: "Ryouri wo Narau",
    p_tag: "jlpt_n4",
    s_tag: "hobbies",
    description: "An elementary story about learning to cook. Practices 〜てもらう (receive a favor), 〜すぎる (too much), 〜なら (if), 〜やすい, and 〜てあげる.",
    sentences: 14,
  },
  {
    key: "jlpt_n4_reading_06",
    title: "Catching a Cold",
    titleJp: "かぜをひいたとき",
    titleRomaji: "Kaze wo Hiita Toki",
    p_tag: "jlpt_n4",
    s_tag: "health",
    description: "An elementary story about being sick with a cold. Practices 〜そうです (looks/seems), 〜たほうがいい (should), 〜てくれる (favor for me), and 〜ようにする.",
    sentences: 14,
  },
  {
    key: "jlpt_n4_reading_07",
    title: "Moving to a New Town",
    titleJp: "引っ越し",
    titleRomaji: "Hikkoshi",
    p_tag: "jlpt_n4",
    s_tag: "daily_life",
    description: "An elementary story about moving to a new town. Practices comparison (〜より〜のほうが), 〜ので, 〜たら, and 〜てくれる.",
    sentences: 14,
  },
  {
    key: "jlpt_n4_reading_08",
    title: "A Birthday Present",
    titleJp: "誕生日のプレゼント",
    titleRomaji: "Tanjoubi no Purezento",
    p_tag: "jlpt_n4",
    s_tag: "family",
    description: "An elementary story about choosing a birthday present for mom. Practices giving and receiving (あげる/くれる/もらう), 〜つもり, 〜ことにする, and 〜てから.",
    sentences: 14,
  },
  // JLPT N3 (Intermediate)
  {
    key: "jlpt_n3_reading_01",
    title: "The Lost Cat",
    titleJp: "迷子の猫",
    titleRomaji: "Maigo no Neko",
    p_tag: "jlpt_n3",
    s_tag: "daily_life",
    description: "A story about finding a lost cat in the neighborhood. Features intermediate grammar patterns like 途中で, てみると, and たくなる.",
    sentences: 12,
  },
  {
    key: "jlpt_n3_reading_02",
    title: "A Rainy Day Off",
    titleJp: "雨の休みの日",
    titleRomaji: "Ame no Yasumi no Hi",
    p_tag: "jlpt_n3",
    s_tag: "daily_life",
    description: "A relaxing story about spending a rainy day at home. Features intermediate vocabulary and grammar like のに, ておく, and かもしれない.",
    sentences: 12,
  },
  {
    key: "jlpt_n3_reading_03",
    title: "The Dream of Studying Abroad",
    titleJp: "留学の夢",
    titleRomaji: "Ryuugaku no Yume",
    p_tag: "jlpt_n3",
    s_tag: "study",
    description: "An intermediate story about working toward a study-abroad dream. Practices 〜ようになる, 〜ば〜ほど, 〜について, 〜たびに, and the passive.",
    sentences: 12,
  },
  {
    key: "jlpt_n3_reading_04",
    title: "A Job Interview",
    titleJp: "就職の面接",
    titleRomaji: "Shuushoku no Mensetsu",
    p_tag: "jlpt_n3",
    s_tag: "work",
    description: "An intermediate story about preparing for a first job interview. Practices 〜ておく, 〜てしまう, 〜はず, 〜おかげで, and 〜について.",
    sentences: 12,
  },
  {
    key: "jlpt_n3_reading_05",
    title: "A Volunteering Experience",
    titleJp: "ボランティアの経験",
    titleRomaji: "Borantia no Keiken",
    p_tag: "jlpt_n3",
    s_tag: "society",
    description: "An intermediate story about a beach-cleanup volunteer day. Practices 〜によって, 〜そうだ (hearsay), 〜うちに, 〜を通して, and the 〜さ noun form.",
    sentences: 12,
  },
  {
    key: "jlpt_n3_reading_06",
    title: "A Misunderstanding with a Friend",
    titleJp: "友達とのすれ違い",
    titleRomaji: "Tomodachi to no Surechigai",
    p_tag: "jlpt_n3",
    s_tag: "relationships",
    description: "An intermediate story about a fight with a close friend and making up. Practices 〜てしまう, 〜のに, 〜につれて, 〜てくる, and 〜すぎる.",
    sentences: 12,
  },
  {
    key: "jlpt_n3_reading_07",
    title: "Living Alone for the First Time",
    titleJp: "初めての一人暮らし",
    titleRomaji: "Hajimete no Hitorigurashi",
    p_tag: "jlpt_n3",
    s_tag: "daily_life",
    description: "An intermediate story about starting to live alone. Practices 〜をきっかけに, 〜ばかり, 〜てみる, 〜なければならない, and 〜でしょう.",
    sentences: 12,
  },
  {
    key: "jlpt_n3_reading_08",
    title: "The Importance of Sleep",
    titleJp: "睡眠の大切さ",
    titleRomaji: "Suimin no Taisetsu sa",
    p_tag: "jlpt_n3",
    s_tag: "health",
    description: "An intermediate story about fixing poor sleep habits. Practices 〜によると, 〜と言われている, 〜だけでなく, 〜ないようにする, and 〜せいで.",
    sentences: 12,
  },
  // JLPT N2 (Upper-Intermediate)
  {
    key: "jlpt_n2_reading_01",
    title: "The Samurai's Descendant",
    titleJp: "侍の末裔",
    titleRomaji: "Samurai no Matsuei",
    p_tag: "jlpt_n2",
    s_tag: "story",
    description: "A modern-day student discovers they are descended from a samurai and seeks to learn more about their ancestor's history and the way of the bushido.",
    sentences: 10,
  },
  {
    key: "jlpt_n2_reading_02",
    title: "The Zen Garden Mystery",
    titleJp: "庭の禅の謎",
    titleRomaji: "Niwa no Zen no Nazo",
    p_tag: "jlpt_n2",
    s_tag: "mystery",
    description: "A mystery unfolds in a peaceful Zen garden, where a student of Zen Buddhism uncovers a historical puzzle left in the garden's stones.",
    sentences: 10,
  },
  {
    key: "jlpt_n2_reading_03",
    title: "The Haiku Challenge",
    titleJp: "俳句チャレンジ",
    titleRomaji: "Haiku Charenji",
    p_tag: "jlpt_n2",
    s_tag: "poetry",
    description: "A character takes on the challenge to write a haiku every day, with each poem reflecting an aspect of their daily life and inner thoughts.",
    sentences: 10,
  },
  {
    key: "jlpt_n2_reading_04",
    title: "A Samurai's Dilemma in Modern Japan",
    titleJp: "現代日本における侍のジレンマ",
    titleRomaji: "Gendai Nihon ni okeru Samurai no Jirenma",
    p_tag: "jlpt_n2",
    s_tag: "fantasy",
    description: "A samurai mysteriously wakes up in present-day Japan and must navigate the complexities of modern life while adhering to the bushido code.",
    sentences: 10,
  },
  {
    key: "jlpt_n2_reading_05",
    title: "The Ninja's Day Off",
    titleJp: "忍者の休日",
    titleRomaji: "Ninja no Kyūjitsu",
    p_tag: "jlpt_n2",
    s_tag: "comedy",
    description: "A comedic tale of a ninja who, on his day off, decides to tour modern Japan while trying to remain incognito.",
    sentences: 10,
  },
  {
    key: "jlpt_n2_reading_06",
    title: "Under the Cherry Blossoms",
    titleJp: "桜の下で",
    titleRomaji: "Sakura no Shita de",
    p_tag: "jlpt_n2",
    s_tag: "romance",
    description: "A romance that blooms during hanami (cherry blossom viewing) between two individuals from very different backgrounds.",
    sentences: 10,
  },
  {
    key: "jlpt_n2_reading_07",
    title: "The Samurai's Garden",
    titleJp: "侍の庭",
    titleRomaji: "Samurai no Niwa",
    p_tag: "jlpt_n2",
    s_tag: "story",
    description: "A tale of a retired samurai who dedicates his life to creating the perfect garden, sharing life lessons with a young neighbor.",
    sentences: 10,
  },
  {
    key: "jlpt_n2_reading_08",
    title: "The Time-Traveling Kimono",
    titleJp: "時を超える着物",
    titleRomaji: "Toki wo Koeru Kimono",
    p_tag: "jlpt_n2",
    s_tag: "fantasy",
    description: "A story about a vintage kimono that transports the wearer to different periods in Japanese history.",
    sentences: 10,
  },
  {
    key: "jlpt_n2_reading_09",
    title: "The Haiku-Speaking Parrot",
    titleJp: "俳句を話すオウム",
    titleRomaji: "Haiku wo Hanasu Ōmu",
    p_tag: "jlpt_n2",
    s_tag: "mystery",
    description: "A tale of a parrot that only speaks in haikus, leading its owner to unravel a mystery guided by cryptic poems.",
    sentences: 10,
  },
  {
    key: "jlpt_n2_reading_10",
    title: "A Samurai's Dilemma",
    titleJp: "侍のジレンマ",
    titleRomaji: "Samurai no Jirenma",
    p_tag: "jlpt_n2",
    s_tag: "historical",
    description: "A samurai is torn between duty and personal desires during the Edo period, exploring themes of honor and moral conflicts.",
    sentences: 10,
  },
  {
    key: "reading_0",
    title: "Zephyria: First Contact",
    titleJp: "ゼフィリア：最初の接触",
    titleRomaji: "Zephiria: Saisho no Sesshoku",
    p_tag: "jlpt_n2",
    s_tag: "sci-fi",
    description: "In 2137, humanity dispatches Starship Aeolis to investigate an exoplanet showing signs of advanced alien life.",
    sentences: 6,
  },
  {
    key: "reading_1",
    title: "The Space Explorer",
    titleJp: "宇宙探検家",
    titleRomaji: "Uchū Tankenka",
    p_tag: "jlpt_n2",
    s_tag: "sci-fi",
    description: "A thrilling science fiction adventure set in deep space, featuring advanced vocabulary for JLPT N2 learners.",
    sentences: 6,
  },
];

export function getStoryMeta(slug: string): ReadingStoryMeta | undefined {
  return readingStories.find((s) => s.key === slug);
}

// The story that follows `slug` in catalog order (same level first, then the
// next level up). Undefined for the last story.
export function getNextStory(slug: string): ReadingStoryMeta | undefined {
  const index = readingStories.findIndex((s) => s.key === slug);
  if (index === -1) return undefined;
  return readingStories[index + 1];
}

export function formatJlptLevel(p_tag: string): string {
  const level = p_tag.toLowerCase();
  if (level.includes("n5")) return "JLPT N5";
  if (level.includes("n4")) return "JLPT N4";
  if (level.includes("n3")) return "JLPT N3";
  if (level.includes("n2")) return "JLPT N2";
  if (level.includes("n1")) return "JLPT N1";
  return "JLPT";
}

export function getDifficulty(p_tag: string): string {
  const level = p_tag.toLowerCase();
  if (level.includes("n5") || level.includes("n4")) return "Beginner";
  if (level.includes("n3")) return "Intermediate";
  if (level.includes("n2") || level.includes("n1")) return "Advanced";
  return "Intermediate";
}

// Approximate seconds a learner spends per sentence at each level; used for
// the reading-time badges on the index cards.
const SECONDS_PER_SENTENCE: Record<string, number> = {
  jlpt_n5: 18,
  jlpt_n4: 24,
  jlpt_n3: 32,
  jlpt_n2: 45,
  jlpt_n1: 55,
};

export function estimatedMinutes(story: ReadingStoryMeta): number {
  const secs = SECONDS_PER_SENTENCE[story.p_tag?.toLowerCase()] ?? 30;
  return Math.max(1, Math.round((story.sentences * secs) / 60));
}
