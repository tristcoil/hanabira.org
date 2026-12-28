/**
 * Quiz answers -> server evidence (docs/KNOWLEDGE_EVERYWHERE_PLAN.md, P5).
 *
 * One mapping from a content-addressed quiz item key to the evidence plane it
 * belongs to, so every quiz page logs the same way:
 *   word:<w>            the word plane, in opts.lang
 *   kanji:<c>           the kanji plane (subject "kanji"); the tested word,
 *                       when the caller passes opts.word, gets its own word
 *                       evidence
 *   grammar:, listen:   grammar practice for opts.title
 *   anything else       opts.word when given, else nothing
 *
 * Only the first try counts: a re-queued item the learner already saw the
 * answer to is not evidence, and logging it inflated per-word accuracy.
 */
import type { StudyLang } from "@/lib/studyLang";
import { vocabularyActivityLogger, type ActivityOpts } from "@/utils/vocabularyActivityLogger";

export interface QuizEvidenceOpts {
  /** First answer to this item in this round - nothing is logged otherwise. */
  firstTry: boolean;
  lang?: StudyLang;
  /** Deck / JLPT tag, e.g. "JLPT_N5". */
  level?: string;
  /** quiz_wrong: the distractor word the learner picked. */
  confusedWith?: string;
  /** The word the item tests, when the key does not name it. */
  word?: string;
  /** The answer was produced from memory (typed, drawn, conjugated). */
  production?: boolean;
  /** "game:<name>" or "lesson" keeps the answer off the leaderboard counters. */
  source?: string;
  /** grammar: / listen: items - the grammar point title. */
  title?: string;
}

export function quizItemEvidence(itemKey: string, correct: boolean, opts: QuizEvidenceOpts): void {
  if (!opts.firstTry) return;
  const colon = itemKey.indexOf(":");
  const prefix = colon > 0 ? itemKey.slice(0, colon) : "";
  const rest = colon > 0 ? itemKey.slice(colon + 1) : "";
  const mode = opts.production ? "production" : undefined;
  const level = opts.level ?? "";
  const log = (word: string, tags: ActivityOpts, confusedWith?: string) => {
    if (!word) return;
    if (correct) vocabularyActivityLogger.logQuizCorrect(word, level, mode, tags);
    else vocabularyActivityLogger.logQuizWrong(word, level, mode, confusedWith, tags);
  };
  const base: ActivityOpts = { lang: opts.lang, source: opts.source };

  switch (prefix) {
    case "word":
      log(opts.word ?? rest, base, opts.confusedWith);
      return;
    case "kanji":
      log(rest, { ...base, lang: "ja", subject: "kanji" }, opts.confusedWith);
      if (opts.word) log(opts.word, base);
      return;
    case "grammar":
    case "listen":
      if (opts.title) vocabularyActivityLogger.logGrammarPractice(opts.title, correct, base);
      return;
    default:
      if (opts.word) log(opts.word, base, opts.confusedWith);
  }
}
