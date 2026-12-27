/**
 * First-try tally of one practice section on a grammar point page (quiz or
 * cloze). Pure, so the "finished once" rule is tested.
 */
export interface PracticeTally {
  total: number;
  answered: number;
  correct: number;
  /** Set once, on the answer that completes the section. */
  finished: boolean;
}

export function newTally(total: number): PracticeTally {
  return { total, answered: 0, correct: 0, finished: false };
}

/**
 * Count one first-try answer. `justFinished` is true exactly once: on the
 * answer that completes the section (later calls never re-fire it).
 */
export function tallyAnswer(t: PracticeTally, correct: boolean): { next: PracticeTally; justFinished: boolean } {
  if (t.finished || t.answered >= t.total) return { next: t, justFinished: false };
  const answered = t.answered + 1;
  const finished = answered >= t.total;
  return {
    next: { ...t, answered, correct: t.correct + (correct ? 1 : 0), finished },
    justFinished: finished,
  };
}

/** First-try ratio 0-1 (0 for an empty section). */
export function tallyRatio(t: PracticeTally): number {
  return t.total > 0 ? t.correct / t.total : 0;
}
