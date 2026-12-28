"use client";

import GrammarQuizApp, { type GrammarQuizConfig } from "@/components/grammar-quiz/GrammarQuizApp";
import { JA_QUIZ_LANG } from "@/components/grammar-quiz/langContext";
import { QUIZ_LEVELS, DEFAULT_LEVEL_DATA, loadLevelData } from "@/data/grammar-quiz";

const JA_CONFIG: GrammarQuizConfig = {
  quizId: "grammar-quiz-jp",
  levels: QUIZ_LEVELS,
  levelLabel: (id) => `JLPT ${id}`,
  defaultLevelData: DEFAULT_LEVEL_DATA,
  loadLevelData,
  title: "JLPT Grammar Quiz",
  subtitle: "Practice grammar patterns - tap, drag, type, or arrange",
  about: (
    <p>
      N3 sentences have been corrected by a native speaker; N5 and N4 are carefully
      reviewed and use everyday textbook Japanese. Fill the blanks by tapping or
      dragging words, type them for a harder challenge, or rebuild whole sentences in
      arrange mode - add listening mode to train your ears first. Completing a grammar
      point while signed in records the result in your grammar SRS deck, and your progress
      syncs across devices. N2 and N1 practice lives in JLPT Drills for now.
    </p>
  ),
  footer:
    "Tap, drag, type, or arrange to complete sentences • Results feed your grammar SRS",
  srsReviewHref: "/japanese/flashcards?lang=ja&open=grammar",
  srsDueCount: { pTagPrefix: "JLPT_" },
  // Hand-authored exercises for this level are still in native review - route
  // to the live JLPT drills generator instead of dead-ending on "Soon".
  unreadyLevel: {
    href: (id) => `/japanese/jlpt-drills?level=${id}&drill=grammar`,
    label: "in Drills →",
    title: (id) => `Hand-made ${id} exercises are in review - practice ${id} grammar in JLPT Drills meanwhile`,
  },
  quizLang: JA_QUIZ_LANG,
  furigana: true,
};

export default function JapaneseGrammarQuizPage() {
  return <GrammarQuizApp config={JA_CONFIG} />;
}
