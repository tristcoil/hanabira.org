// Readiness math (D6) - pure functions over the shared quiz-store mastery
// (content-addressed keys) and the local mock-exam history. Readiness is the
// Wilson-interval lower bound of first-try accuracy: honest about small
// samples instead of a raw percentage.

import { QuizStats } from "@/components/quiz/useQuizStore";
import { SectionId, SECTION_LABELS } from "./examBuilder";
import { primaryCategory } from "./drillData";

const AXIS_OF_PREFIX: Record<string, SectionId> = {
  kanji: "moji",
  word: "moji",
  grammar: "bunpou",
  scramble: "bunpou",
  listen: "choukai",
};

const Z = 1.96; // 95%

export function wilsonLow(correct: number, attempts: number): number {
  if (attempts === 0) return 0;
  const p = correct / attempts;
  const n = attempts;
  const denom = 1 + (Z * Z) / n;
  const center = p + (Z * Z) / (2 * n);
  const margin = Z * Math.sqrt((p * (1 - p)) / n + (Z * Z) / (4 * n * n));
  return Math.max(0, (center - margin) / denom);
}

export interface AxisScore {
  id: SectionId;
  label: string;
  attempts: number;
  correct: number;
  /** Raw first-try accuracy, 0–100. */
  pct: number;
  /** Wilson lower bound, 0–100 - the number we call "readiness". */
  low: number;
}

export const MIN_AXIS_ATTEMPTS = 10;
export const MIN_TOTAL_ATTEMPTS = 20;

export function axisScores(mastery: QuizStats["mastery"]): AxisScore[] {
  const acc = new Map<SectionId, { correct: number; attempts: number }>();
  for (const [key, m] of Object.entries(mastery)) {
    const axis = AXIS_OF_PREFIX[key.slice(0, key.indexOf(":"))];
    if (!axis || !m.attempts) continue;
    const a = acc.get(axis) || { correct: 0, attempts: 0 };
    a.correct += Math.min(m.correct, m.attempts);
    a.attempts += m.attempts;
    acc.set(axis, a);
  }
  return (Object.keys(SECTION_LABELS) as SectionId[]).map((id) => {
    const a = acc.get(id) || { correct: 0, attempts: 0 };
    return {
      id,
      label: SECTION_LABELS[id],
      attempts: a.attempts,
      correct: a.correct,
      pct: a.attempts ? Math.round((a.correct / a.attempts) * 100) : 0,
      low: Math.round(wilsonLow(a.correct, a.attempts) * 100),
    };
  });
}

/** Overall readiness = mean of axes with enough data (JLPT sections weigh equally). */
export function overallReadiness(
  axes: AxisScore[]
): { pct: number; band: number } | null {
  const usable = axes.filter((a) => a.attempts >= MIN_AXIS_ATTEMPTS);
  if (usable.length === 0) return null;
  const low = usable.reduce((s, a) => s + a.low, 0) / usable.length;
  const raw = usable.reduce((s, a) => s + a.pct, 0) / usable.length;
  return { pct: Math.round(low), band: Math.max(1, Math.round(raw - low)) };
}

export interface CategoryScore {
  category: string;
  attempts: number;
  correct: number;
  pct: number;
}

export const MIN_CATEGORY_ATTEMPTS = 2;

/** Grammar mastery rolled up by hand-classified primary category, worst first. */
export function grammarCategoryScores(
  mastery: QuizStats["mastery"]
): CategoryScore[] {
  const acc = new Map<string, { correct: number; attempts: number }>();
  for (const [key, m] of Object.entries(mastery)) {
    if (!key.startsWith("grammar:") && !key.startsWith("listen:")) continue;
    const category = primaryCategory(key.slice(key.indexOf(":") + 1));
    if (!category || !m.attempts) continue;
    const a = acc.get(category) || { correct: 0, attempts: 0 };
    a.correct += Math.min(m.correct, m.attempts);
    a.attempts += m.attempts;
    acc.set(category, a);
  }
  return [...acc.entries()]
    .filter(([, a]) => a.attempts >= MIN_CATEGORY_ATTEMPTS)
    .map(([category, a]) => ({
      category,
      attempts: a.attempts,
      correct: a.correct,
      pct: Math.round((a.correct / a.attempts) * 100),
    }))
    .sort((a, b) => a.pct - b.pct);
}

export interface ExamHistoryEntry {
  date: string;
  level: string;
  full: boolean;
  overall: number;
  passed: boolean;
}

export function lastExam(historyKey: string): ExamHistoryEntry | null {
  try {
    const history = JSON.parse(localStorage.getItem(historyKey) || "[]");
    return history.length > 0 ? history[history.length - 1] : null;
  } catch {
    return null;
  }
}
