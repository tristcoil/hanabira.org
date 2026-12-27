// Grammar quiz content: per-level exercise data + manifest.
// Content lives in n5.json / n4.json / n3.json; non-default levels are loaded
// on demand via dynamic import so they don't inflate the page bundle.

import n3Raw from "./n3.json";

export interface WordType {
  id: string;
  content: string;
  fromWordBank?: boolean;
  fromBlankIndex?: number;
}

export interface TextSentenceItem {
  id: string;
  type: "text";
  content: string | null;
}

export interface BlankSentenceItem {
  id: string;
  type: "blank";
  content: WordType | null;
  correctWordId: string;
  isCorrect: boolean;
}

export type SentenceItem = TextSentenceItem | BlankSentenceItem;

export interface SentenceExercise {
  id: string;
  hints: {
    english: string;
    romaji: string;
    full: string;
  };
  sentence: SentenceItem[];
  wordBank: WordType[];
  audioSrc: string;
}

// Identifiers of the matching entry in the static grammar library (e-api),
// used for SRS flashcards and "Learn this point" links.
export interface GrammarSrsRef {
  title: string;
  p_tag: string;
  s_tag: string;
}

export interface GrammarPointPayload {
  id: string;
  grammarPointJP: string;
  grammarPointEn: string;
  exercises: SentenceExercise[];
  srs?: GrammarSrsRef;
  // Library short_explanation, surfaced in the exercise completion banner.
  explanation?: string;
}

export interface QuizLevel {
  id: string;
  ready: boolean;
}

// N3 is native-checked. N5/N4 (20 + 19 points, authored 2026-08-01) went
// through a two-pass model correctness review - every sentence was checked
// for grammaticality and every distractor verified to NOT fit its blank
// (form-mutation or context-contradiction); a native pass is still welcome.
export const QUIZ_LEVELS: QuizLevel[] = [
  { id: "N5", ready: true },
  { id: "N4", ready: true },
  { id: "N3", ready: true },
  { id: "N2", ready: false },
  { id: "N1", ready: false },
];

const loaders: Record<string, () => Promise<{ default: GrammarPointPayload[] }>> = {
  N5: () => import("./n5.json") as Promise<{ default: GrammarPointPayload[] }>,
  N4: () => import("./n4.json") as Promise<{ default: GrammarPointPayload[] }>,
};

// Grammar point / exercise ids in the JSON files are only unique within one
// level (both N4 and N3 define "gp3"), so namespace them with the level here.
export const namespaceLevel = (level: string, raw: GrammarPointPayload[]): GrammarPointPayload[] =>
  raw.map((gp) => ({
    ...gp,
    id: `${level}-${gp.id}`,
    exercises: gp.exercises.map((ex) => ({ ...ex, id: `${level}-${ex.id}` })),
  }));

// The default level ships with the page bundle so its grammar points
// server-render (SEO, no loading flash); other levels stay code-split.
export const DEFAULT_LEVEL_DATA: Record<string, GrammarPointPayload[]> = {
  N3: namespaceLevel("N3", n3Raw as unknown as GrammarPointPayload[]),
};

export async function loadLevelData(level: string): Promise<GrammarPointPayload[]> {
  if (DEFAULT_LEVEL_DATA[level]) return DEFAULT_LEVEL_DATA[level];
  const loader = loaders[level];
  if (!loader) return [];
  return namespaceLevel(level, (await loader()).default);
}
