// Pure logic + persistence for the grammar quiz. Everything here except the
// localStorage helpers is side-effect free and unit-tested (logic.test.ts).

import type { GrammarPointPayload, SentenceExercise } from "@/data/grammar-quiz";


export type InputMode = "bank" | "typing" | "arrange";

export interface ExerciseResult {
  firstTry: number;
  blanks: number;
}

export const COMPLETED_KEY = "jlptCompleted";
export const BOOKMARKS_KEY = "jlptBookmarks";
export const ACCURACY_KEY = "jlptAccuracy";
export const INPUT_MODE_KEY = "jlptInputMode";
export const LISTENING_MODE_KEY = "jlptListeningMode";
export const FURIGANA_CACHE_KEY = "grammarQuizFuriganaCache_v1";

// Build a grammar-point URL slug the same way the grammar list pages do.
export const encodeTitle = (title: string) => encodeURIComponent(title.replace(/\//g, "-"));

export const normalizeAnswer = (s: string) => s.normalize("NFKC").replace(/\s+/g, "").trim();

// Ids used to be un-namespaced ("gp3", "ex3c"); only N3 was ever live, so
// legacy ids migrate to the N3 namespace.
export const migrateQuizId = (id: string) => (/^N\d-/.test(id) ? id : `N3-${id}`);

// Storage namespace per quiz language. Japanese keeps the original,
// un-prefixed keys so existing progress is untouched.
const nsKey = (key: string, ns?: string) => (ns ? `${ns}.${key}` : key);

export const shuffleArray = <T,>(array: T[]): T[] => {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
};

export function mergeCompleted(
  local: Record<string, string[]>,
  remote: Record<string, string[]> | undefined
): Record<string, string[]> {
  const out: Record<string, string[]> = { ...local };
  for (const [gpId, exIds] of Object.entries(remote || {})) {
    out[gpId] = Array.from(new Set([...(out[gpId] || []), ...(exIds || [])]));
  }
  return out;
}

export function mergeAccuracy(
  local: Record<string, ExerciseResult>,
  remote: Record<string, ExerciseResult> | undefined
): Record<string, ExerciseResult> {
  const out = { ...(remote || {}), ...local };
  for (const [exId, remoteResult] of Object.entries(remote || {})) {
    const localResult = local[exId];
    if (localResult && remoteResult.firstTry > localResult.firstTry) {
      out[exId] = remoteResult;
    }
  }
  return out;
}

// SRS rating for a result: perfect first try = easy, at least half = medium.
export function srsDifficulty(result: ExerciseResult): "easy" | "medium" | "hard" {
  if (result.firstTry >= result.blanks) return "easy";
  return result.firstTry * 2 >= result.blanks ? "medium" : "hard";
}

// Aggregate first-try accuracy across a grammar point's attempted exercises.
export function aggregateGpResult(
  gp: GrammarPointPayload,
  accuracy: Record<string, ExerciseResult>
): ExerciseResult | null {
  let firstTry = 0;
  let blanks = 0;
  gp.exercises.forEach((ex) => {
    const r = accuracy[ex.id];
    if (r) {
      firstTry += r.firstTry;
      blanks += r.blanks;
    }
  });
  return blanks > 0 ? { firstTry, blanks } : null;
}

export function gpAccuracyPercent(
  gp: GrammarPointPayload,
  accuracy: Record<string, ExerciseResult>
): number | null {
  const agg = aggregateGpResult(gp, accuracy);
  return agg ? Math.round((agg.firstTry / agg.blanks) * 100) : null;
}

export interface WeakExercise {
  gp: GrammarPointPayload;
  exercise: SentenceExercise;
  ratio: number;
}

// Exercises the user attempted but didn't get fully right on the first try,
// weakest first. Drives the "practice weak points" session.
export function selectWeakExercises(
  grammarData: Record<string, GrammarPointPayload[]>,
  accuracy: Record<string, ExerciseResult>,
  limit = 10
): WeakExercise[] {
  const weak: WeakExercise[] = [];
  for (const gps of Object.values(grammarData)) {
    for (const gp of gps) {
      for (const exercise of gp.exercises) {
        const r = accuracy[exercise.id];
        if (r && r.blanks > 0 && r.firstTry < r.blanks) {
          weak.push({ gp, exercise, ratio: r.firstTry / r.blanks });
        }
      }
    }
  }
  weak.sort((a, b) => a.ratio - b.ratio);
  return weak.slice(0, limit);
}

// Segments for the arrange (sentence-ordering) mode: sentence text pieces and
// the blanks' correct words, in order. Pure-punctuation pieces merge into the
// previous segment so they don't become trivial chips.
export interface ArrangeSegment {
  id: string;
  text: string;
}

const PUNCTUATION_ONLY = /^[、。，．！？!?…]+$/;

export function buildArrangeSegments(exercise: SentenceExercise): ArrangeSegment[] {
  const segments: ArrangeSegment[] = [];
  for (const item of exercise.sentence) {
    const text =
      item.type === "text"
        ? item.content || ""
        : exercise.wordBank.find((w) => w.id === item.correctWordId)?.content || "";
    if (!text) continue;
    if (PUNCTUATION_ONLY.test(text) && segments.length > 0) {
      segments[segments.length - 1] = {
        ...segments[segments.length - 1],
        text: segments[segments.length - 1].text + text,
      };
    } else {
      segments.push({ id: item.id, text });
    }
  }
  return segments;
}

// Order check compares texts (not ids) so identical interchangeable chips
// placed in either order still count as correct.
export function isArrangementCorrect(
  segments: ArrangeSegment[],
  placedIds: string[]
): boolean {
  if (placedIds.length !== segments.length) return false;
  const byId = new Map(segments.map((s) => [s.id, s.text]));
  return segments.every((seg, i) => byId.get(placedIds[i]) === seg.text);
}

// -------------------------
// localStorage persistence (browser only)
// -------------------------

export function loadCompleted(ns?: string): Record<string, string[]> {
  try {
    const raw = JSON.parse(localStorage.getItem(nsKey(COMPLETED_KEY, ns)) || "{}") as Record<string, string[]>;
    const migrated: Record<string, string[]> = {};
    for (const [gpId, exIds] of Object.entries(raw)) {
      migrated[migrateQuizId(gpId)] = (exIds || []).map(migrateQuizId);
    }
    return migrated;
  } catch {
    return {};
  }
}
export function saveCompleted(data: Record<string, string[]>, ns?: string) {
  localStorage.setItem(nsKey(COMPLETED_KEY, ns), JSON.stringify(data));
}

export function loadBookmarks(ns?: string): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(nsKey(BOOKMARKS_KEY, ns)) || "[]") as string[];
    return raw.map(migrateQuizId);
  } catch {
    return [];
  }
}
export function saveBookmarks(data: string[], ns?: string) {
  localStorage.setItem(nsKey(BOOKMARKS_KEY, ns), JSON.stringify(data));
}

export function loadAccuracy(ns?: string): Record<string, ExerciseResult> {
  try {
    return JSON.parse(localStorage.getItem(nsKey(ACCURACY_KEY, ns)) || "{}");
  } catch {
    return {};
  }
}
export function saveAccuracy(data: Record<string, ExerciseResult>, ns?: string) {
  localStorage.setItem(nsKey(ACCURACY_KEY, ns), JSON.stringify(data));
}

/** Namespaced localStorage key - exported for the page's mode/listening prefs. */
export const quizStorageKey = nsKey;
