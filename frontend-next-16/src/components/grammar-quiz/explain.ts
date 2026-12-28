// Explain-on-miss (W2-06): which wrong answer, if any, an exercise is showing
// right now, so the card can show the point's rule and why the choice does
// not fit. Pure; used only when QuizLang.explainOnMiss is on - the Japanese
// quiz leaves it off and keeps its silent miss.

import type { SentenceItem } from "@/data/grammar-quiz";
import type { InputMode } from "./logic";

export interface Miss {
  blankId: string;
  /** The word the learner placed or typed. */
  chosen: string;
}

/**
 * The first blank that currently holds a wrong answer: a misplaced word in
 * word-bank mode, a checked wrong typed answer in typing mode. Arrange mode
 * gives its own feedback, and empty typed blanks are not a choice.
 */
export function currentMiss(
  sentence: readonly SentenceItem[],
  inputMode: InputMode,
  wrongChecks: Record<string, boolean>,
  typedAnswers: Record<string, string>,
): Miss | null {
  for (const item of sentence) {
    if (item.type !== "blank" || item.isCorrect) continue;
    switch (inputMode) {
      case "bank":
        if (item.content) return { blankId: item.id, chosen: item.content.content };
        break;
      case "typing": {
        const typed = (typedAnswers[item.id] || "").trim();
        if (wrongChecks[item.id] && typed) return { blankId: item.id, chosen: typed };
        break;
      }
      case "arrange":
        return null;
    }
  }
  return null;
}
