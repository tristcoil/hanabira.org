// Single source of truth for the /content course tree.
// Hub counts, quick-access chips, selection grids, lesson breadcrumbs,
// prev/next navigation and SRS-clone tags are all derived from here.
//
// Item counts were verified against the live e-api collections and the
// markdown kanji lists on 2026-07-11. When content is added or removed in
// e-api / public/markdown_kanji, update the numbers here - every page in the
// /content tree reads them from this file only.

export type LevelTint = "green" | "blue" | "purple" | "orange" | "red" | "yellow";

export type CloneTarget = {
  collection: "grammars" | "words" | "kanji";
  p_tag: string;
  s_tag: string;
};

export type Lesson = {
  slug: string; // route segment (e-api s_tag, or markdown slug for kanji)
  title: string;
  href: string;
  itemCount: number;
  /** e.g. "Points 1–25 of 136" - omitted where ranges don't apply */
  rangeLabel?: string;
  clone?: CloneTarget;
};

export type Series = {
  id: string;
  group: "Grammar" | "Vocabulary" | "Kanji";
  /** Decorative cover glyph; defaults to the Japanese group glyph (文法/語彙/漢字). */
  glyph?: string;
  /** Selection-page visual. */
  coverStyle?: "photo" | "glyph";
  /** Collection label in headers; defaults to "JLPT Essentials". */
  collection?: string;
  /** route param used by the selection page, e.g. "JLPT_N5" */
  param: string;
  title: string;
  level: string; // "Beginner" … "Expert"
  levelShort: string; // "N5", "N5–N3", "All levels"
  tint: LevelTint;
  href: string;
  description: string;
  itemLabel: "grammar points" | "words" | "kanji";
  /** minutes of study per item, for the ≈ time estimate */
  minutesPerItem: number;
  lessons: Lesson[];
};

const GRAMMAR_TOTALS: Record<string, number> = {
  JLPT_N5: 136,
  JLPT_N4: 124,
  JLPT_N3: 132,
  JLPT_N2: 191,
  JLPT_N1: 245,
};

function grammarLessons(pTag: string, lessonCount: number): Lesson[] {
  const total = GRAMMAR_TOTALS[pTag];
  return Array.from({ length: lessonCount }, (_, i) => {
    const start = i * 25 + 1;
    const end = Math.min((i + 1) * 25, total);
    const sTag = String((i + 1) * 25);
    return {
      slug: sTag,
      title: `Grammar Points ${start}–${end}`,
      href: `/japanese/grammar_dashboard/${pTag}/${sTag}`,
      itemCount: end - start + 1,
      rangeLabel: `Points ${start}–${end} of ${total}`,
      clone: { collection: "grammars" as const, p_tag: pTag, s_tag: sTag },
    };
  });
}

function wordLessons(
  pTag: string,
  routePTag: string,
  entries: { slug: string; title: string; itemCount: number }[]
): Lesson[] {
  return entries.map((e) => ({
    slug: e.slug,
    title: e.title,
    href: `/japanese/vocabulary_dashboard/${routePTag}/${e.slug}`,
    itemCount: e.itemCount,
    clone: { collection: "words" as const, p_tag: pTag, s_tag: e.slug },
  }));
}

const GRAMMAR_LEVELS: {
  param: string;
  level: string;
  tint: LevelTint;
  lessonCount: number;
}[] = [
  { param: "JLPT_N5", level: "Beginner", tint: "green", lessonCount: 6 },
  { param: "JLPT_N4", level: "Elementary", tint: "blue", lessonCount: 5 },
  { param: "JLPT_N3", level: "Intermediate", tint: "purple", lessonCount: 6 },
  { param: "JLPT_N2", level: "Advanced", tint: "orange", lessonCount: 8 },
  { param: "JLPT_N1", level: "Expert", tint: "red", lessonCount: 10 },
];

export const COURSE_CATALOG: Series[] = [
  ...GRAMMAR_LEVELS.map(({ param, level, tint, lessonCount }): Series => {
    const n = param.replace("JLPT_", "");
    return {
      id: `grammar-${n.toLowerCase()}`,
      group: "Grammar",
      param,
      title: `JLPT ${n} Grammar`,
      level,
      levelShort: n,
      tint,
      href: `/japanese/grammar_selection/${param}`,
      description: `All ${GRAMMAR_TOTALS[param]} JLPT ${n} grammar points with formation, explanations and voiced example sentences.`,
      itemLabel: "grammar points",
      minutesPerItem: 2,
      lessons: grammarLessons(param, lessonCount),
    };
  }),
  {
    id: "vocabulary-n3",
    group: "Vocabulary",
    param: "JLPT_N3",
    title: "JLPT N3 Vocabulary",
    level: "Intermediate",
    levelShort: "N3",
    tint: "purple",
    href: "/japanese/vocabulary_selection/JLPT_N3",
    description:
      "N3 adjectives and verbs with voiced example sentences, furigana and romaji.",
    itemLabel: "words",
    minutesPerItem: 1,
    lessons: wordLessons("JLPT_N3", "JLPT_N3", [
      { slug: "i-adjective", title: "い-Adjectives", itemCount: 29 },
      { slug: "na-adjective", title: "な-Adjectives", itemCount: 58 },
      { slug: "verbs-1", title: "Verbs · Part 1", itemCount: 51 },
      { slug: "verbs-2", title: "Verbs · Part 2", itemCount: 51 },
      { slug: "verbs-3", title: "Verbs · Part 3", itemCount: 51 },
      { slug: "verbs-4", title: "Verbs · Part 4", itemCount: 51 },
      { slug: "verbs-5", title: "Verbs · Part 5", itemCount: 50 },
    ]),
  },
  {
    id: "essential-verbs",
    group: "Vocabulary",
    param: "essential_verbs",
    title: "Essential Japanese Verbs",
    level: "All levels",
    levelShort: "All levels",
    tint: "yellow",
    href: "/japanese/vocabulary_selection/essential_verbs",
    description:
      "700 must-know verbs - the essential 400 plus 300 する-verbs - each with voiced example sentences.",
    itemLabel: "words",
    minutesPerItem: 1,
    lessons: [
      ...wordLessons(
        "essential_600_verbs",
        "essential_600_verbs",
        Array.from({ length: 8 }, (_, i) => ({
          slug: `verbs-${i + 1}`,
          title: `Essential Verbs · Part ${i + 1}`,
          itemCount: i === 7 ? 50 : 51,
        }))
      ),
      ...wordLessons(
        "suru_essential_600_verbs",
        "suru_essential_600_verbs",
        Array.from({ length: 6 }, (_, i) => ({
          slug: `verbs-${i + 1}`,
          title: `する Verbs · Part ${i + 1}`,
          itemCount: i === 5 ? 40 : 51,
        }))
      ),
    ],
  },
  {
    id: "kanji-essentials",
    group: "Kanji",
    param: "kanji",
    title: "Essential JLPT Kanji",
    level: "N5–N3",
    levelShort: "N5–N3",
    tint: "blue",
    href: "/japanese/kanji",
    description:
      "Single-reading JLPT kanji - the easiest first wins for each level, with example words and translations.",
    itemLabel: "kanji",
    minutesPerItem: 1.5,
    lessons: ([
      { slug: "n5kanji1", title: "N5 Kanji · Part 1/1", itemCount: 38, clone: { collection: "kanji", p_tag: "JLPT_N5", s_tag: "part_1" } },
      { slug: "n4kanji1", title: "N4 Kanji · Part 1/3", itemCount: 42, clone: { collection: "kanji", p_tag: "JLPT_N4", s_tag: "part_1" } },
      { slug: "n4kanji2", title: "N4 Kanji · Part 2/3", itemCount: 48, clone: { collection: "kanji", p_tag: "JLPT_N4", s_tag: "part_2" } },
      { slug: "n4kanji3", title: "N4 Kanji · Part 3/3", itemCount: 41, clone: { collection: "kanji", p_tag: "JLPT_N4", s_tag: "part_3" } },
      { slug: "n3kanji1", title: "N3 Kanji · Part 1/6", itemCount: 37, clone: { collection: "kanji", p_tag: "JLPT_N3", s_tag: "part_1" } },
      { slug: "n3kanji2", title: "N3 Kanji · Part 2/6", itemCount: 30, clone: { collection: "kanji", p_tag: "JLPT_N3", s_tag: "part_2" } },
      { slug: "n3kanji3", title: "N3 Kanji · Part 3/6", itemCount: 31, clone: { collection: "kanji", p_tag: "JLPT_N3", s_tag: "part_3" } },
      { slug: "n3kanji4", title: "N3 Kanji · Part 4/6", itemCount: 28, clone: { collection: "kanji", p_tag: "JLPT_N3", s_tag: "part_4" } },
      { slug: "n3kanji5", title: "N3 Kanji · Part 5/6", itemCount: 25, clone: { collection: "kanji", p_tag: "JLPT_N3", s_tag: "part_5" } },
      { slug: "n3kanji6", title: "N3 Kanji · Part 6/6", itemCount: 26, clone: { collection: "kanji", p_tag: "JLPT_N3", s_tag: "part_6" } },
    ] as Omit<Lesson, "href">[]).map((l) => ({
      ...l,
      href: `/japanese/kanji/${l.slug}`,
    })),
  },
];

// ---- lookups ----

export const seriesById = (id: string): Series | undefined =>
  COURSE_CATALOG.find((s) => s.id === id);

export const grammarSeriesByParam = (param: string): Series | undefined =>
  COURSE_CATALOG.find((s) => s.group === "Grammar" && s.param === param);

export const vocabularySeriesByParam = (param: string): Series | undefined =>
  COURSE_CATALOG.find((s) => s.group === "Vocabulary" && s.param === param);

export const kanjiSeries = (): Series => seriesById("kanji-essentials")!;

/** Vocabulary lesson pages carry the e-api p_tag in the URL, which for the
 *  essential-verbs series differs from the selection param. */
export const vocabularySeriesByRoutePTag = (pTag: string): Series | undefined => {
  if (pTag === "essential_600_verbs" || pTag === "suru_essential_600_verbs")
    return seriesById("essential-verbs");
  return vocabularySeriesByParam(pTag);
};

export const findLesson = (
  series: Series,
  slug: string,
  routePTag?: string
): { lesson: Lesson; index: number } | undefined => {
  const idx = series.lessons.findIndex((l) =>
    routePTag ? l.slug === slug && l.href.includes(`/${routePTag}/`) : l.slug === slug
  );
  return idx === -1 ? undefined : { lesson: series.lessons[idx], index: idx };
};

export const totalItems = (series: Series): number =>
  series.lessons.reduce((sum, l) => sum + l.itemCount, 0);

export const estimatedMinutes = (series: Series, lesson: Lesson): number =>
  Math.round(lesson.itemCount * series.minutesPerItem);

export const TOTAL_LESSONS = COURSE_CATALOG.reduce(
  (sum, s) => sum + s.lessons.length,
  0
);
export const TOTAL_SERIES = COURSE_CATALOG.length;
