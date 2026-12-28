// The reading aid for the guided lessons: furigana over Japanese kanji.

import type { QuizFeedback, QuizQuestion } from "@/components/quiz/types";
import type { LessonVocab } from "@/content/curriculum/lessons/types";
import { rubyText, sentenceAudio, wordRuby } from "./furigana";
import type { LessonLang } from "./langs";

/** The clip for an authored sentence, piece or pattern, when one was generated. */
export function sentenceClip(text: string, _lang: LessonLang): string | undefined {
  return sentenceAudio(text);
}

type PromptReading = Pick<QuizQuestion["prompt"], "ruby">;

/** The reading aid on a sentence prompt. */
export function promptReading(text: string, _lang: LessonLang, _mode: "cloze" | "plain"): PromptReading {
  return { ruby: rubyText(text) };
}

/** The reading aid on a feedback title (the completed sentence). */
export function feedbackReading(text: string, _lang: LessonLang): Pick<QuizFeedback, "titleRuby"> {
  return { titleRuby: rubyText(text) };
}

/** How a vocabulary word shows its reading in a prompt: furigana over kanji, else the kana under it. */
export function wordPromptReading(v: LessonVocab, _lang: LessonLang): Pick<QuizQuestion["prompt"], "sub" | "ruby"> {
  const ruby = wordRuby(v.word, v.kana);
  return ruby ? { ruby } : { sub: v.kana };
}

/** Furigana over an answer choice (shown while the toggle is on). */
export const wordChoiceRuby = (v: LessonVocab, _lang: LessonLang): string | undefined => wordRuby(v.word, v.kana);

/** The reading on a vocabulary feedback card. */
export function wordFeedbackReading(v: LessonVocab, _lang: LessonLang): Pick<QuizFeedback, "titleSub" | "titleRuby"> {
  const titleRuby = wordRuby(v.word, v.kana);
  return titleRuby ? { titleRuby } : { titleSub: v.kana };
}
