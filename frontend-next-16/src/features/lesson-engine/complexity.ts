import type { LessonLang } from "./langs";

// How long a sentence a learner can take at this point in the path.
//
// The grammar reference DB writes for reference pages, not for beginners.
// Long sentences are where beginners stop reading and start guessing,
// so everything past the budget is hidden behind a disclosure rather than
// deleted - the depth stays one tap away.

/** How a sentence is measured: Japanese has no spaces, so count characters. */
const MEASURE: Record<LessonLang, { size: (part: string) => number; comma: number; extraSentence: number }> = {
  ja: { size: (part) => [...part].length, comma: 5, extraSentence: 3 },
};

export function sentenceUnits(text: string, lang: LessonLang): number {
  const body = text.trim();
  if (!body) return 0;

  // Two short sentences are far easier than one sentence with two clauses
  // embedded in it, so measure the longest sentence - with a comma (an
  // embedded clause) counting extra - and add a little for having a second.
  const parts = body
    .split(/[。.!?！？]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const m = MEASURE[lang];
  const sizeOf = (part: string) => m.size(part) + (part.match(/[、,，]/g) ?? []).length * m.comma;
  const longest = Math.max(0, ...parts.map(sizeOf));
  return longest + (parts.length - 1) * m.extraSentence;
}

/**
 * Budget for a unit, in characters. It widens as the learner does - Stage 1
 * is first contact, the last stage is preparing for real speech.
 */
const BUDGETS: Record<LessonLang, (stage: string) => number> = {
  ja: (stage) => (stage === "0" || stage === "1" ? 16 : stage === "2" ? 24 : 30),
};

export function sentenceBudget(unitId: string, lang: LessonLang): number {
  const stage = unitId.split(".")[0];
  return BUDGETS[lang](stage);
}

/** Is this sentence short enough to show a learner at `unitId` by default? */
export function withinBudget(text: string, unitId: string, lang: LessonLang): boolean {
  return sentenceUnits(text, lang) <= sentenceBudget(unitId, lang);
}

/**
 * Split examples into what a learner sees by default and what waits behind
 * "Longer examples". Order is gentlest-first in both halves.
 */
export function splitByBudget<T>(
  items: T[],
  textOf: (item: T) => string,
  unitId: string,
  lang: LessonLang
): { short: T[]; long: T[] } {
  const byLength = [...items].sort(
    (a, b) => sentenceUnits(textOf(a), lang) - sentenceUnits(textOf(b), lang)
  );
  return {
    short: byLength.filter((i) => withinBudget(textOf(i), unitId, lang)),
    long: byLength.filter((i) => !withinBudget(textOf(i), unitId, lang)),
  };
}
