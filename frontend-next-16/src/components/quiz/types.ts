// Shared quiz engine types - consumed by kanji-quiz and (later) vocab-quiz.
// See docs/KANJI_QUIZ_PRODUCTION_PLAN.md §5 and docs/VOCAB_QUIZ_PRODUCTION_PLAN.md §5.

import type { StudyLang } from "@/lib/studyLang";

/** A quiz string's language: a study language, or English. */
export type QuizLang = StudyLang | "en";

export interface QuizChoice {
  id: string;
  label: string;
  lang: QuizLang;
  /** Japanese choices: bracket-ruby form of `label`, readings above the kanji
   *  while the reading toggle is on (guided lessons). */
  ruby?: string;
  /** What this choice means, shown when a learner picks it wrongly ("医者 - doctor"). */
  gloss?: string;
}

export interface QuizExample {
  word: string;
  reading: string;
  english: string;
  audioSrc?: string;
}

/** Micro-lesson card shown after every answer. */
export interface QuizFeedback {
  title: string;
  /**
   * The study language of the title and examples. Needed when the prompt is
   * English (meaning -> word), where the prompt's language says nothing about
   * the feedback's.
   */
  lang?: StudyLang;
  /** Bracket-ruby form of `title` (guided lessons) - see features/lesson-engine/furigana. */
  titleRuby?: string;
  titleSub?: string;
  meaning?: string;
  /** An example sentence using the answer; `highlight` is set off inside `jp`. */
  example?: { jp: string; en?: string; highlight?: string };
  /** Short rule/explanation panel - "why this answer". */
  note?: string;
  /** Set the note's Japanese in Mincho a size up - tells that name look-alikes (未/末) are unreadable in small sans. */
  glyphNote?: boolean;
  onReadings?: string[];
  kunReadings?: string[];
  /** Autoplayed on a correct answer (word modes). */
  audioSrc?: string;
  examples?: QuizExample[];
  /** Kanji characters rendered as chips linking to /kanji/<char>. */
  kanjiLinks?: string[];
  /** Single kanji offering an on-demand stroke-order + radicals panel. */
  strokeChar?: string;
  /** Link to the word-relations map for this word (conjugations, synonyms, look-alikes). */
  wordWebHref?: string;
  /** Generic "learn more" link (e.g. the grammar point page). */
  link?: { href: string; label: string };
  /** What was heard or read, line by line, with the speaker. */
  transcript?: { who?: string; text: string }[];
  /** A photo of what the answer means, shown beside the title (Mix-ups). */
  image?: { src: string; alt: string };
  /**
   * Choice id → a known Mix-up (look-alike pair) with the right answer.
   * Shown only when the learner picked that choice (features/mixups/pairs.ts).
   */
  mixups?: Record<string, { href: string; title: string }>;
}

export interface QuizQuestion {
  /** Unique per question instance (re-queued copies get a new id). */
  id: string;
  /** Content-addressed mastery/SRS key, e.g. "kanji:政" or "word:政治". */
  itemKey: string;
  /** Short mode chip label shown above the prompt, e.g. "漢字読み". */
  modeLabel: string;
  prompt: {
    main: string;
    mainLang: QuizLang;
    /** Bracket-ruby form of `main` (guided lessons) - readings shown above kanji. */
    ruby?: string;
    sub?: string;
    /** Revealed on demand; revealing resets the combo. */
    hint?: string;
    /** Listening questions: auto-played when the question appears, with a replay button. */
    audioSrc?: string;
    /**
     * Offered as a play button beside the prompt. Set only where hearing the
     * prompt cannot give the answer away - never on a cloze (the clip is of
     * the completed sentence) or a meaning→word question.
     */
    playable?: string;
    /** A single glyph or short word as the hero - rendered at text-8xl. */
    big?: boolean;
    /** A part of `main` shown underlined (下線の言葉). */
    underline?: string;
    /** A photo the question is about ("Which word fits the picture?"), above `main`. */
    image?: { src: string; alt: string };
  };
  choices: QuizChoice[];
  correctId: string;
  /** Render choices as large glyphs in a 2×2 grid instead of a list. */
  glyphChoices?: boolean;
  /** Glyph choices per row (default 2): 3 for three or six pictures. */
  choiceColumns?: 2 | 3;
  /**
   * Tap-the-stroke (Mix-ups): the kanji is drawn from KanjiVG `paths` and the
   * answer is a tap on one of its strokes, reported as choice id "s<index>".
   * Any stroke in `correct` is right. `choices` stays empty.
   */
  strokePick?: { paths: string[]; correct: number[] };
  /**
   * Typed production: the learner types the answer in kana (romaji converts)
   * instead of picking. Any of `accept` is right; `choices` holds the one
   * canonical answer as `correctId` so results screens can show it.
   */
  typed?: { accept: string[] };
  feedback: QuizFeedback;
  /** Set on re-queued copies of missed questions. */
  isRequeue?: boolean;
}

export interface SessionResult {
  question: QuizQuestion;
  firstTryCorrect: boolean;
  /** What the learner chose or typed on a miss (shown as "You: …" on results). */
  picked?: string;
}

/** How a session ended, beside its results. */
export interface SessionEndInfo {
  /** The exam clock ran out; unanswered questions were counted wrong. */
  timedOut?: boolean;
  /** The learner left before the last question. */
  endedEarly?: boolean;
}
