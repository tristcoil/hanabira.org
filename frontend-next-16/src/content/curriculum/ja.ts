/**
 * Japanese beginner learning path - curriculum manifest.
 *
 * The path is a *sequence over existing tools*: every step links to a route
 * that already exists. Grammar steps carry the exact lesson titles from the
 * static DB (slug = encodeURIComponent(title)). See
 * docs/BEGINNER_LEARNING_PATH_PLAN.md for the full design.
 */

import type { StudyLang } from "@/lib/studyLang";

export type Step =
  | { kind: "kana"; unitId: string; label: string }
  | { kind: "session"; unitId: string; label: string }
  | { kind: "lesson"; title: string; label?: string }
  | { kind: "tool"; href: string; label: string }
  | { kind: "reader"; slug: string; label: string; lang?: "ja" }
  | { kind: "video"; videoId: string; lang: StudyLang; label: string; tasks: string[] };

export interface Unit {
  id: string;
  title: string;
  minutes: number;
  steps: Step[];
}

export interface Stage {
  id: string;
  title: string;
  goal: string;
  units: Unit[];
}

const grammarHref = (title: string) =>
  `/japanese/grammarpoint/${encodeURIComponent(title)}`;

const kanaHref = (unitId: string) => `/learn/kana/${unitId}`;

const readerHref = (slug: string, lang: "ja" = "ja") =>
  `/japanese/reading/${slug}`;

const videoHref = (videoId: string, lang: StudyLang) =>
  `/text-parser?type=youtube&url=${encodeURIComponent(
    `https://www.youtube.com/watch?v=${videoId}`
  )}&lang=${lang}`;

/** Resolve any step to a navigable href (path param added by the dashboard) */
export function stepHref(step: Step): string {
  switch (step.kind) {
    case "kana":
      return kanaHref(step.unitId);
    case "session":
      return `/learn/lesson/${step.unitId}`;
    case "lesson":
      return grammarHref(step.title);
    case "tool":
      return step.href;
    case "reader":
      return readerHref(step.slug, step.lang);
    case "video":
      return videoHref(step.videoId, step.lang);
  }
}

export function stepLabel(step: Step): string {
  if (step.kind === "lesson") return step.label ?? step.title;
  return step.label;
}

export const JA_CURRICULUM: Stage[] = [
  {
    id: "s0",
    title: "Stage 0 · Read Japanese in 2 weeks",
    goal: "Read every hiragana and katakana with sound.",
    units: [
      { id: "0.1", title: "Hiragana: vowels, K & S", minutes: 15, steps: [{ kind: "kana", unitId: "0.1", label: "Learn & quiz: あ–そ" }] },
      { id: "0.2", title: "Hiragana: T, N & H", minutes: 15, steps: [{ kind: "kana", unitId: "0.2", label: "Learn & quiz: た–ほ" }] },
      { id: "0.3", title: "Hiragana: M–ん", minutes: 15, steps: [{ kind: "kana", unitId: "0.3", label: "Learn & quiz: ま–ん" }] },
      { id: "0.4", title: "Hiragana: dakuten marks", minutes: 15, steps: [{ kind: "kana", unitId: "0.4", label: "Learn & quiz: が–ぽ" }] },
      { id: "0.5", title: "Hiragana: combinations", minutes: 15, steps: [{ kind: "kana", unitId: "0.5", label: "Learn & quiz: きゃ–ぴょ" }] },
      { id: "0.6", title: "Katakana: vowels, K & S", minutes: 15, steps: [{ kind: "kana", unitId: "0.6", label: "Learn & quiz: ア–ソ" }] },
      { id: "0.7", title: "Katakana: T, N & H", minutes: 15, steps: [{ kind: "kana", unitId: "0.7", label: "Learn & quiz: タ–ホ" }] },
      { id: "0.8", title: "Katakana: M–ン & dakuten", minutes: 20, steps: [{ kind: "kana", unitId: "0.8", label: "Learn & quiz: マ–ポ" }] },
      { id: "0.9", title: "Katakana: combinations", minutes: 15, steps: [{ kind: "kana", unitId: "0.9", label: "Learn & quiz: キャ–ピョ" }] },
      { id: "0.10", title: "Mixed kana review", minutes: 15, steps: [{ kind: "kana", unitId: "0.10", label: "Final kana quiz" }] },
    ],
  },
  {
    id: "s1",
    title: "Stage 1 · First words, first sentences",
    goal: "Interactive lessons: ~110 core words and 22 essential grammar points.",
    units: [
      { id: "1.1", title: "Who are you? - は & も", minutes: 12, steps: [{ kind: "session", unitId: "1.1", label: "Lesson: introduce yourself" }] },
      { id: "1.2", title: "This & whose - の & どんな", minutes: 12, steps: [{ kind: "session", unitId: "1.2", label: "Lesson: everyday objects" }] },
      { id: "1.3", title: "Eat, drink, choose - を & か", minutes: 12, steps: [{ kind: "session", unitId: "1.3", label: "Lesson: food & drink" }] },
      { id: "1.4", title: "Where & when - に & で", minutes: 12, steps: [{ kind: "session", unitId: "1.4", label: "Lesson: places & time" }] },
      { id: "1.5", title: "Together & from…to - と & から/まで", minutes: 12, steps: [{ kind: "session", unitId: "1.5", label: "Lesson: family" }] },
      { id: "1.6", title: "Checkpoint - numbers & counting", minutes: 15, steps: [{ kind: "session", unitId: "1.6", label: "Checkpoint: review units 1–5" }] },
      { id: "1.7", title: "Describing things - adjectives", minutes: 12, steps: [{ kind: "session", unitId: "1.7", label: "Lesson: adjectives" }] },
      { id: "1.8", title: "Wanting - ほしい & たい", minutes: 12, steps: [{ kind: "session", unitId: "1.8", label: "Lesson: shopping" }] },
      { id: "1.9", title: "Let's! - inviting", minutes: 12, steps: [{ kind: "session", unitId: "1.9", label: "Lesson: going out" }] },
      { id: "1.10", title: "Connect it - the て-form", minutes: 15, steps: [{ kind: "session", unitId: "1.10", label: "Lesson: daily verbs" }] },
      { id: "1.11", title: "Right now & can-do - ています & できます", minutes: 12, steps: [{ kind: "session", unitId: "1.11", label: "Lesson: what's happening" }] },
      { id: "1.12", title: "Stage review - becoming", minutes: 15, steps: [{ kind: "session", unitId: "1.12", label: "Stage exam: everything so far" }] },
      {
        id: "1.13",
        title: "First real reading",
        minutes: 20,
        steps: [
          { kind: "reader", slug: "jlpt_n5_reading_01", label: "Story: My Day (with audio & furigana)" },
          { kind: "reader", slug: "jlpt_n5_reading_02", label: "Story: My Family" },
        ],
      },
    ],
  },
  {
    id: "s2",
    title: "Stage 2 · N5 complete",
    goal: "Every N5 grammar point in interactive lessons, first kanji, unassisted reading.",
    units: [
      { id: "2.1", title: "Pointing politely - こちら & どちら", minutes: 12, steps: [{ kind: "session", unitId: "2.1", label: "Lesson: polite pointing" }] },
      { id: "2.2", title: "Asking questions - what, where, who", minutes: 12, steps: [{ kind: "session", unitId: "2.2", label: "Lesson: question words" }] },
      { id: "2.3", title: "How is it? - asking politely", minutes: 12, steps: [{ kind: "session", unitId: "2.3", label: "Lesson: how-questions" }] },
      { id: "2.4", title: "There is… - existence & lists", minutes: 12, steps: [{ kind: "session", unitId: "2.4", label: "Lesson: あります & lists" }] },
      { id: "2.5", title: "Going, coming, returning", minutes: 12, steps: [{ kind: "session", unitId: "2.5", label: "Lesson: motion verbs" }] },
      { id: "2.6", title: "Checkpoint 1", minutes: 15, steps: [{ kind: "session", unitId: "2.6", label: "Checkpoint: review 2.1–2.5" }] },
      { id: "2.6k", title: "Kanji I - school & people", minutes: 12, steps: [{ kind: "session", unitId: "2.6k", label: "Lesson: your first 12 kanji" }] },
      { id: "2.7", title: "Always, sometimes, never - frequency", minutes: 12, steps: [{ kind: "session", unitId: "2.7", label: "Lesson: frequency words" }] },
      { id: "2.8", title: "Already & not yet - もう & まだ", minutes: 12, steps: [{ kind: "session", unitId: "2.8", label: "Lesson: もう & まだ" }] },
      { id: "2.9", title: "Roughly & degrees - くらい & もっと", minutes: 12, steps: [{ kind: "session", unitId: "2.9", label: "Lesson: degrees" }] },
      { id: "2.10", title: "Somebody, anybody, nobody", minutes: 12, steps: [{ kind: "session", unitId: "2.10", label: "Lesson: indefinite people & things" }] },
      { id: "2.11", title: "Somewhere, anywhere, anytime", minutes: 12, steps: [{ kind: "session", unitId: "2.11", label: "Lesson: indefinite places & times" }] },
      { id: "2.12", title: "Checkpoint 2 - nowhere & review", minutes: 15, steps: [{ kind: "session", unitId: "2.12", label: "Checkpoint: negatives & review" }] },
      { id: "2.12k", title: "Kanji II - time & places", minutes: 12, steps: [{ kind: "session", unitId: "2.12k", label: "Lesson: station-sign kanji" }] },
      {
        id: "2.R1",
        title: "Reading week 1",
        minutes: 20,
        steps: [
          { kind: "reader", slug: "jlpt_n5_reading_03", label: "Story: My School" },
          { kind: "reader", slug: "jlpt_n5_reading_04", label: "Story: At the Restaurant" },
        ],
      },
      { id: "2.13", title: "And then, so - connecting", minutes: 12, steps: [{ kind: "session", unitId: "2.13", label: "Lesson: connectors" }] },
      { id: "2.14", title: "But - contrast", minutes: 12, steps: [{ kind: "session", unitId: "2.14", label: "Lesson: but & however" }] },
      { id: "2.15", title: "Well then - changing topic", minutes: 12, steps: [{ kind: "session", unitId: "2.15", label: "Lesson: topic changers" }] },
      { id: "2.16", title: "Comparing - より & いちばん", minutes: 12, steps: [{ kind: "session", unitId: "2.16", label: "Lesson: comparisons" }] },
      { id: "2.17", title: "Making it so - adverbs & change", minutes: 12, steps: [{ kind: "session", unitId: "2.17", label: "Lesson: adjective adverbs" }] },
      { id: "2.18", title: "Checkpoint 3 - becoming", minutes: 15, steps: [{ kind: "session", unitId: "2.18", label: "Checkpoint: になります & review" }] },
      { id: "2.18k", title: "Kanji III - nature & actions", minutes: 12, steps: [{ kind: "session", unitId: "2.18k", label: "Lesson: weather & verb kanji" }] },
      {
        id: "2.C1",
        title: "Conjugation bootcamp",
        minutes: 20,
        steps: [
          { kind: "tool", href: "/japanese/conjugation-practice", label: "Drill ます / て / ない forms" },
        ],
      },
      { id: "2.19", title: "Before & after", minutes: 12, steps: [{ kind: "session", unitId: "2.19", label: "Lesson: 前に & あとで" }] },
      { id: "2.20", title: "When & this-and-that", minutes: 12, steps: [{ kind: "session", unitId: "2.20", label: "Lesson: とき & たり" }] },
      { id: "2.21", title: "Doing as a thing - こと & の", minutes: 12, steps: [{ kind: "session", unitId: "2.21", label: "Lesson: nominalizers" }] },
      { id: "2.22", title: "Giving & receiving", minutes: 12, steps: [{ kind: "session", unitId: "2.22", label: "Lesson: あげます & もらいます" }] },
      {
        id: "2.R2",
        title: "Reading week 2",
        minutes: 20,
        steps: [
          { kind: "reader", slug: "jlpt_n5_reading_05", label: "Story: My Weekend" },
          { kind: "reader", slug: "jlpt_n5_reading_06", label: "Story: The Four Seasons" },
        ],
      },
      {
        id: "2.K1",
        title: "Go deeper: the kanji toolkit (optional)",
        minutes: 25,
        steps: [
          { kind: "tool", href: "/japanese/quick_kanji", label: "Quick Kanji N5 - one reading per kanji" },
          { kind: "tool", href: "/japanese/flashcards", label: "Learn the N5 kanji in your flashcards - a mnemonic for each" },
        ],
      },
      { id: "2.23", title: "N5 Stage Exam", minutes: 20, steps: [{ kind: "session", unitId: "2.23", label: "Exam: everything N5" }] },
    ],
  },
  {
    id: "s3",
    title: "Stage 3 · Your first real video",
    goal: "Watch real Japanese with interactive subtitles - the Hanabira way.",
    units: [
      {
        id: "3.0",
        title: "Warm up your ears",
        minutes: 15,
        steps: [
          { kind: "tool", href: "/japanese/conversations", label: "Practice branching dialogues with audio" },
          { kind: "reader", slug: "jlpt_n5_reading_02", label: "Re-read a story, listening to the audio" },
        ],
      },
      {
        id: "3.1",
        title: "Guided immersion: watch & tap",
        minutes: 15,
        steps: [
          {
            kind: "video",
            videoId: "J7BXhKSqH6o",
            lang: "ja",
            label: "Free demo video - first 2 minutes",
            tasks: [
              "Watch 0:00–2:00 with Japanese + English subtitles",
              "Pause on any line and read it in the transcript",
              "Tap 5 words you don't know",
            ],
          },
        ],
      },
      {
        id: "3.2",
        title: "Guided immersion: mine words",
        minutes: 20,
        steps: [
          {
            kind: "video",
            videoId: "J7BXhKSqH6o",
            lang: "ja",
            label: "Free demo video - mine your first words",
            tasks: [
              "Use the transcript search to find a word you learned in Stage 1",
              "Save 3 words to your flashcards",
              "Replay one line until you can shadow it",
            ],
          },
        ],
      },
      {
        id: "3.3",
        title: "Graduation: the open library",
        minutes: 10,
        steps: [
          { kind: "tool", href: "/immersion-landing", label: "See everything immersion can do" },
          { kind: "tool", href: "/podcasts", label: "Browse the video library" },
        ],
      },
    ],
  },
  {
    id: "s4",
    title: "Stage 4 · Early N4",
    goal: "The 39 highest-value N4 grammar points - keep immersing while you level up.",
    units: [
      { id: "4.1", title: "Been there - experience & advice", minutes: 12, steps: [{ kind: "session", unitId: "4.1", label: "Lesson: たことがある & ほうがいい" }] },
      { id: "4.2", title: "Try it, finish it - てみる & てしまう", minutes: 12, steps: [{ kind: "session", unitId: "4.2", label: "Lesson: てみる・てしまう・ておく" }] },
      { id: "4.3", title: "Plans & intentions", minutes: 12, steps: [{ kind: "session", unitId: "4.3", label: "Lesson: つもり & と思う" }] },
      { id: "4.4", title: "Easy, hard, too much", minutes: 12, steps: [{ kind: "session", unitId: "4.4", label: "Lesson: やすい・にくい・すぎる" }] },
      { id: "4.5", title: "Because & although - ので & のに", minutes: 12, steps: [{ kind: "session", unitId: "4.5", label: "Lesson: ので・のに・んです" }] },
      { id: "4.6", title: "Maybe & probably", minutes: 12, steps: [{ kind: "session", unitId: "4.6", label: "Lesson: かもしれない & でしょう" }] },
      { id: "4.7", title: "Checkpoint 1", minutes: 15, steps: [{ kind: "session", unitId: "4.7", label: "Checkpoint: review 4.1–4.6" }] },
      { id: "4.8", title: "Must & may - obligation", minutes: 12, steps: [{ kind: "session", unitId: "4.8", label: "Lesson: なければならない & てもいい" }] },
      { id: "4.9", title: "Don't have to - and commands", minutes: 12, steps: [{ kind: "session", unitId: "4.9", label: "Lesson: なくてもいい & なさい" }] },
      { id: "4.10", title: "Becoming able - potential", minutes: 12, steps: [{ kind: "session", unitId: "4.10", label: "Lesson: られる & ようになる" }] },
      { id: "4.11", title: "While & during", minutes: 12, steps: [{ kind: "session", unitId: "4.11", label: "Lesson: ながら & 間に" }] },
      { id: "4.12", title: "Favors - てくれる & てもらう", minutes: 12, steps: [{ kind: "session", unitId: "4.12", label: "Lesson: favors" }] },
      { id: "4.13", title: "Polite requests & suggestions", minutes: 12, steps: [{ kind: "session", unitId: "4.13", label: "Lesson: ていただけませんか" }] },
      { id: "4.14", title: "Seems & they say", minutes: 12, steps: [{ kind: "session", unitId: "4.14", label: "Lesson: そうだ・みたいだ・という" }] },
      { id: "4.15", title: "N4 Exam", minutes: 20, steps: [{ kind: "session", unitId: "4.15", label: "Exam: early N4" }] },
    ],
  },
];

export function allUnits(): Unit[] {
  return JA_CURRICULUM.flatMap((s) => s.units);
}


export function nextUnitAfter(unitId: string): Unit | undefined {
  const units = allUnits();
  const idx = units.findIndex((u) => u.id === unitId);
  return idx >= 0 ? units[idx + 1] : undefined;
}
