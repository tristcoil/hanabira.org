/**
 * Guided-lesson unit content - the authored payload behind a `session` step
 * in the curriculum manifest (see docs/GUIDED_PATH_PRODUCTION_PLAN.md §3.3).
 *
 * Authoring rules:
 * - `vocab` rows are copied verbatim from the tanos N5 list (word + sTag must
 *   match the DB exactly - audio resolves to /d-api/v1/audio/v_<word>.mp3 and
 *   SRS/familiarity writes key on the word). `meaning` may be a simplified
 *   gloss; `kana` is the standard beginner reading.
 * - `grammar` entries are exact grammar-details titles from the static DB.
 * - Cloze distractors must be *clearly wrong* in the sentence - never a
 *   particle that would also be grammatical in context.
 * - Scramble pieces must have exactly one natural order.
 */

export interface LessonVocab {
  word: string;
  /** The reading shown under the word (kana). */
  kana: string;
  meaning: string;
  /** tanos batch tag ("100"…"700") - needed for flashcard/SRS writes. */
  sTag: string;
  /** Small visual for the teach card; omit when no natural fit. */
  emoji?: string;
}

export interface LessonCloze {
  /** Sentence containing ＿＿＿ exactly once. */
  sentence: string;
  answer: string;
  distractors: [string, string, string];
  en: string;
  /**
   * One-line rule shown after answering - the reason this choice is right,
   * not a restatement of the sentence. Beginner stages author this; other
   * units fall back to the unit's grammar explanation.
   */
  why?: string;
}

export interface LessonScrambleItem {
  /** Correct order; 3–5 pieces. */
  pieces: string[];
  en: string;
}

/** Quick-kanji style entry: one dominant reading anchored by an example word.
 *  Rows come verbatim from the e-api kanji collection (JLPT_N5 part_1) -
 *  `entry` may carry okurigana (読む); audio = /audio/japanese/kanji/k_<entry>.mp3. */
export interface LessonKanji {
  entry: string;
  reading: string;
  exampleWord: string;
  exampleReading: string;
  meaning: string;
}

/**
 * A grammar point authored inline, for patterns the static grammar DB does
 * not carry. Renders as a teach card
 * and feeds the translation drills exactly like a DB-backed point - it just
 * has no "Full lesson →" reference page to link to.
 */
export interface InlineGrammar {
  /** Native pattern, e.g. "ている". */
  title: string;
  /** One-line meaning shown as the card body. */
  meaning: string;
  /** How it attaches, e.g. "Verb て-form + いる". */
  formation?: string;
  examples: { text: string; en: string }[];
  /** A tool that drills the pattern, linked from the card (e.g. the clock wheel). */
  practice?: { href: string; label: string };
  /** The pattern as spoken on the card; null = nothing to speak. Unset = derived from the title. */
  speak?: string | null;
}

export interface LessonUnitContent {
  /** Curriculum unit id, e.g. "1.1". */
  id: string;
  title: string;
  /** Can-do line shown on the teach screen: "you will be able to …". */
  canDo: string;
  image?: { src: string; alt: string; credit: string; creditUrl: string; license?: string };
  /** Exact grammar-details titles taught in this unit. */
  grammar: string[];
  /** Points authored here because the static DB has no entry for them. */
  inlineGrammar?: InlineGrammar[];
  /**
   * Short, on-level examples for a DB grammar point, keyed by its exact title.
   * Where every DB example is over the unit's sentence budget, these are
   * what the learner sees first. The DB's own examples stay
   * available behind "Longer examples".
   */
  beginnerExamples?: Record<string, { text: string; en: string }[]>;
  vocab: LessonVocab[];
  cloze: LessonCloze[];
  scramble: LessonScrambleItem[];
  /** Kanji units: entries drilled instead of (or alongside) vocab. */
  kanji?: LessonKanji[];
  /**
   * Micro-story shown on the wrap screen after passing - "you can already
   * read this". The first real-text payoff, moved from stage 2+ readers to
   * the stage-1 checkpoints (docs/BEGINNER_RETENTION_ANALYSIS.md P1-6).
   * Lines use only vocabulary taught by this unit and stay inside the
   * unit's sentence budget; the validator enforces both, plus audio.
   */
  story?: { title: string; lines: { text: string; en: string }[] };
  /** Checkpoint unit: drills also pull vocab + cloze from all earlier units. */
  review?: boolean;
  /** Stage exam: drill runs in exam mode (no feedback, no match warm-up, bigger review pull). */
  exam?: boolean;
}
