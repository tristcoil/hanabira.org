"use client";

// Which language a grammar quiz is in - the handful of things the shared quiz
// components read. Defaults to Japanese, so any component rendered without a
// provider behaves exactly as before.

import { createContext, useContext } from "react";
import { encodeTitle } from "./logic";

export interface QuizLang {
  /** Study-first lobby: level tabs, disclosed controls and a quiet progress line. */
  compactLobby?: boolean;
  /** Passed to /grammar-graph and /sentence-analysis links; null hides the
      analysis tools (they don't support the language). */
  analysisLanguage: "japanese" | null;
  /** Label on the romanization hint button. */
  romanizationLabel: string;
  /** Library page for a grammar point title. */
  lessonHref: (title: string) => string;
  /** Which flag and label the full-sentence hint button shows. */
  flag: "ja";
  fullSentenceLabel: string;
  /** After a wrong answer, show the point's rule and why the choice does not fit
      (GrammarQuizConfig.explainOnMiss). Unset keeps the silent miss. */
  explainOnMiss?: boolean;
}

export const JA_QUIZ_LANG: QuizLang = {
  analysisLanguage: "japanese",
  romanizationLabel: "Romaji",
  lessonHref: (title) => `/japanese/grammarpoint/${encodeTitle(title)}`,
  flag: "ja",
  fullSentenceLabel: "Full JP",
};

const QuizLangContext = createContext<QuizLang>(JA_QUIZ_LANG);

export const QuizLangProvider = QuizLangContext.Provider;
export const useQuizLang = () => useContext(QuizLangContext);
