/**
 * What a guided lesson tells the rest of Hanabira (Knowledge Everywhere,
 * T-PATH).
 *
 * Exposure: a passed lesson (or a passed stage test-out) bumps each word's
 * flip count in its language's flip store - the "seen" tier, which coverage
 * keeps out of "% known" - and pushes the blob now, so the words light up in
 * the reader and the Words tab within a couple of seconds instead of after
 * the 15s debounce. Self-reported skips (placement, the /start wizard) write
 * nothing: a self-report is not evidence.
 *
 * Evidence: first-try drill answers go to the activity log with source
 * "lesson", which keeps them off the quiz leaderboard counters.
 */
import type { LessonVocab } from "@/content/curriculum/lessons/types";
import type { CardData, VocabStore } from "@/app/japanese/quick_vocab/vocabStore";
import { jpVocabStore } from "@/app/japanese/quick_vocab/vocabStore";
import { flushBlobPush } from "@/features/familiarity/blobSync";
import { quizItemEvidence } from "@/components/quiz/quizEvidence";
import type { StudyLang } from "@/lib/studyLang";
import { LESSON_LANGS } from "./langs";

/** Flips one lesson pass is worth - enough for the flip "seen" tier. */
export const EXPOSURE_FLIPS = 2;

/** Each path's flip store. */
const VOCAB_STORES: Record<StudyLang, VocabStore> = { ja: jpVocabStore, };

/**
 * The flip-store patch for one lesson word. The level and batch tag are
 * written only when the card has none: a word the learner already flips in
 * Quick Vocab keeps the deck it came from.
 */
/** A word to record: its batch tag, and optionally a level of its own. */
export type ExposureWord = Pick<LessonVocab, "word" | "sTag"> & { level?: string };

export function exposurePatch(
  card: CardData | undefined,
  v: Omit<ExposureWord, "word">,
  fallbackLevel: string | undefined,
  now: number
): Partial<CardData> {
  const level = card?.jlptLevel ?? v.level ?? fallbackLevel;
  const sTag = card?.sTag ?? v.sTag;
  return {
    flipCount: (card?.flipCount || 0) + EXPOSURE_FLIPS,
    ...(level ? { jlptLevel: level } : {}),
    ...(sTag ? { sTag } : {}),
    lastFlipDate: new Date(now).toISOString(),
    lastModified: now,
  };
}

/**
 * Record a lesson's (or a stage's) words as met, then push the blob and tell
 * every knowledge cache. `fallbackLevel` tags rows that carry no level of
 * their own (the unit's JLPT level). Signed out, the flips stay on
 * this device until the next sign-in sync pushes them.
 */
export function recordUnitExposure(
  vocab: readonly ExposureWord[],
  lang: StudyLang,
  fallbackLevel?: string
): Promise<boolean> {
  const store = VOCAB_STORES[lang];
  const now = Date.now();
  const seen = new Set<string>();
  for (const v of vocab) {
    if (!v.word || seen.has(v.word)) continue;
    seen.add(v.word);
    store.updateCard(v.word, exposurePatch(store.getCard(v.word), v, fallbackLevel, now));
  }
  if (seen.size === 0) return Promise.resolve(false);
  return flushBlobPush(lang);
}

/** Whether a drill item's answer is evidence for this path (LessonLangSpec.quizEvidence). */
export function lessonEvidenceAllowed(itemKey: string, lang: StudyLang): boolean {
  const gate = LESSON_LANGS[lang].quizEvidence;
  if (itemKey.startsWith("word:")) return gate.words;
  if (itemKey.startsWith("kanji:")) return gate.glyphs;
  return false;
}

/** Log one lesson answer (first try only) with source "lesson". */
export function logLessonAnswer(
  itemKey: string,
  correct: boolean,
  opts: { lang: StudyLang; firstTry: boolean; level?: string }
): void {
  if (!opts.firstTry || !lessonEvidenceAllowed(itemKey, opts.lang)) return;
  quizItemEvidence(itemKey, correct, {
    firstTry: true,
    lang: opts.lang,
    level: opts.level,
    source: "lesson",
  });
}
