/**
 * Everything the guided lesson engine needs per language (audio, grammar
 * links, how scramble pieces join, the reading-aid copy), as a Record over
 * StudyLang.
 */
import type { StudyLang } from "@/lib/studyLang";
import type { LessonKanji } from "@/content/curriculum/lessons/types";

export type LessonLang = StudyLang;

interface LessonLangSpec {
  /**
   * Vocabulary audio. Every corpus ships with the frontend, so lesson audio is
   * served statically rather than proxied through the dictionary service - one
   * less thing that has to be up for a beginner to hear a word, and the
   * curriculum validator checks every one of these files exists.
   */
  vocabAudio: (word: string) => string;
  /** Glyph-entry audio: quick-kanji has per-entry clips (k_読む.mp3). */
  glyphAudio: (k: LessonKanji) => string;
  grammarHref: (title: string) => string;
  /** Scramble pieces join into the voiced sentence (Japanese is unspaced). */
  joiner: "" | " ";
  /**
   * The reading-aid toggle: its chip text, the chip's own lang, its tooltip,
   * where the learner's choice is kept, and whether it starts on at a unit.
   */
  reading: { label: string; lang?: string; showTitle: string; storageKey: string; defaultOn: (unitId: string) => boolean };
  /** Heading of the glyph section on the teach screen. */
  glyphSection: string;
  /** Where a learner practises writing the glyphs, when we have a canvas for them. */
  drawingHref?: string;
  /**
   * Which drill answers become server evidence (source "lesson", off the quiz
   * leaderboard). `words`: word: items in this language. `glyphs`: kanji:
   * items, which the evidence plane files as Japanese kanji.
   */
  quizEvidence: { words: boolean; glyphs: boolean };
  /** The glyph tiles are kanji with a knowledge plane (useKnownKanji, kanji queue). */
  kanjiPlane?: boolean;
}

const enc = encodeURIComponent;

export const LESSON_LANGS: Record<LessonLang, LessonLangSpec> = {
  ja: {
    vocabAudio: (word) => `/audio/vocab/v_${enc(word)}.mp3`,
    glyphAudio: (k) => `/audio/japanese/kanji/k_${enc(k.entry)}.mp3`,
    grammarHref: (title) => `/japanese/grammarpoint/${enc(title)}`,
    joiner: "",
    reading: {
      label: "ふりがな",
      lang: "ja",
      showTitle: "Show readings above kanji",
      storageKey: "learn-furigana",
      defaultOn: () => true,
    },
    glyphSection: "New kanji",
    drawingHref: "/japanese/drawing",
    quizEvidence: { words: true, glyphs: true },
    kanjiPlane: true,
  },
};
