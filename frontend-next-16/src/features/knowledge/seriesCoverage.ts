/**
 * "18/51 known" for a content series before you study it (Knowledge
 * Everywhere T-SERIES). Pure: the caller passes the learner's word knowledge
 * (useWordKnowledge("ja")), the series' headwords (e-api words projection,
 * keyed `${p_tag}|${s_tag}`) and the grammar status.
 *
 *  - word series: each lesson's headwords against the known-words union
 *  - grammar-nX series: the learner's grammar cards for that level
 *
 * Only word and grammar catalog series have a knowledge reading; others
 * (kanji) return null and keep their "N/M done" progress.
 */
import { COURSE_CATALOG, type Lesson, type Series } from "@/data/courseCatalog";
import type { KnownWords } from "@/features/coverage/knownWords";
import { lookupKnowledge } from "@/features/coverage/tokenKnowledge";
import type { GrammarStatus } from "@/features/knowledge/grammarStatus";

export interface KnowledgeCount {
  known: number;
  /** In the learner's reviews but not known yet (learning tier / grammar cards below known). */
  learning: number;
  total: number;
}

export interface SeriesKnowledge {
  kind: "words" | "grammar";
  series: KnowledgeCount;
  /** Grammar series: cards in the learner's deck at this level. */
  cards?: number;
  /** Per lesson, by lesson href. */
  lessons: Record<string, KnowledgeCount>;
}

/** Headwords of a word deck, keyed by headwordKey(p_tag, s_tag). */
export type Headwords = Record<string, readonly string[]>;

export const headwordKey = (pTag: string, sTag: string) => `${pTag}|${sTag}`;

const JAPANESE_SERIES = new Set(COURSE_CATALOG.map((s) => s.id));

/** Which knowledge reading a series has, if any. */
export function seriesKind(series: Series): SeriesKnowledge["kind"] | null {
  if (!JAPANESE_SERIES.has(series.id)) return null;
  if (series.group === "Grammar") return "grammar";
  if (series.group === "Vocabulary") return "words";
  return null;
}

/** The p_tags whose headwords a catalog's word series need. */
export function headwordTags(catalog: readonly Series[]): string[] {
  const tags = new Set<string>();
  for (const series of catalog) {
    if (seriesKind(series) !== "words") continue;
    for (const lesson of series.lessons) {
      if (lesson.clone?.collection === "words") tags.add(lesson.clone.p_tag);
    }
  }
  return Array.from(tags);
}

const ZERO: KnowledgeCount = { known: 0, learning: 0, total: 0 };

function add(a: KnowledgeCount, b: KnowledgeCount): KnowledgeCount {
  return { known: a.known + b.known, learning: a.learning + b.learning, total: a.total + b.total };
}

/** A word list against the known-words union. */
export function wordsKnowledge(words: readonly string[], kw: KnownWords): KnowledgeCount {
  const count: KnowledgeCount = { known: 0, learning: 0, total: 0 };
  for (const word of new Set(words)) {
    count.total += 1;
    const tier = lookupKnowledge([word], kw);
    if (tier === "known") count.known += 1;
    else if (tier === "learning") count.learning += 1;
  }
  return count;
}

function wordSeriesCoverage(series: Series, kw: KnownWords, headwords: Headwords): SeriesKnowledge | null {
  const lessons: Record<string, KnowledgeCount> = {};
  let total = ZERO;
  for (const lesson of series.lessons) {
    const clone = lesson.clone;
    if (clone?.collection !== "words") continue;
    const words = headwords[headwordKey(clone.p_tag, clone.s_tag)];
    if (!words || words.length === 0) continue;
    lessons[lesson.href] = wordsKnowledge(words, kw);
    total = add(total, lessons[lesson.href]);
  }
  return total.total > 0 ? { kind: "words", series: total, lessons } : null;
}

function grammarSeriesCoverage(series: Series, status: GrammarStatus): SeriesKnowledge {
  const bySTag = new Map<string, KnowledgeCount>();
  for (const p of Object.values(status.points)) {
    // 2 = quiz practice without a card: not in the deck
    if (p.p_tag !== series.param || p.s === 2 || !p.s_tag) continue;
    const row = bySTag.get(p.s_tag) ?? { known: 0, learning: 0, total: 0 };
    if (p.s >= 4) row.known += 1;
    else row.learning += 1;
    bySTag.set(p.s_tag, row);
  }
  const lessons: Record<string, KnowledgeCount> = {};
  for (const lesson of series.lessons) {
    const row = bySTag.get(lesson.slug);
    lessons[lesson.href] = { known: row?.known ?? 0, learning: row?.learning ?? 0, total: lesson.itemCount };
  }
  const level = status.counts.byLevel[series.levelShort];
  const total = series.lessons.reduce((n, l: Lesson) => n + l.itemCount, 0);
  const known = level?.known ?? 0;
  const cards = level?.cards ?? 0;
  return {
    kind: "grammar",
    series: { known, learning: Math.max(0, cards - known), total: level?.total || total },
    cards,
    lessons,
  };
}

/**
 * The series' knowledge, or null when it has no reading yet (not a
 * Japanese word/grammar series, or its data has not arrived).
 */
export function seriesCoverage(
  series: Series,
  kw: KnownWords | null,
  headwords: Headwords,
  grammar: GrammarStatus | null
): SeriesKnowledge | null {
  const kind = seriesKind(series);
  if (kind === "words") return kw ? wordSeriesCoverage(series, kw, headwords) : null;
  if (kind === "grammar") return grammar ? grammarSeriesCoverage(series, grammar) : null;
  return null;
}

/** Sum of the lessons of a series that clone from `pTag` (e.g. one flashcard deck). */
export function tagKnowledge(series: Series, knowledge: SeriesKnowledge | null, pTag: string): KnowledgeCount | null {
  if (!knowledge) return null;
  let total = ZERO;
  for (const lesson of series.lessons) {
    const row = knowledge.lessons[lesson.href];
    if (row && lesson.clone?.p_tag === pTag) total = add(total, row);
  }
  return total.total > 0 ? total : null;
}

/** True when the count is worth a caption (something known or in review). */
export const hasKnowledge = (k: KnowledgeCount | null | undefined): k is KnowledgeCount =>
  !!k && k.total > 0 && k.known + k.learning > 0;

/** "18/51 known". */
export const knownFraction = (k: KnowledgeCount) => `${k.known}/${k.total} known`;

/** The grammar series line: "34 in your deck · 12 known". */
export function grammarDeckCaption(k: SeriesKnowledge): string {
  const cards = k.cards ?? 0;
  return cards > 0 ? `${cards} in your deck · ${k.series.known} known` : knownFraction(k.series);
}

/** Widths (0-100) of the known and learning segments of a 2px hairline. */
export function hairline(k: KnowledgeCount): { known: number; learning: number } {
  if (k.total <= 0) return { known: 0, learning: 0 };
  const known = Math.min(100, (k.known / k.total) * 100);
  return { known, learning: Math.min(100 - known, (k.learning / k.total) * 100) };
}
