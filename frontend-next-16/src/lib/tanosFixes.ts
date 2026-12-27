// Quiz-side corrections to the Tanos word lists. The corpus itself stays as
// shipped - flashcards, SRS and the curriculum join on its exact headwords -
// so these apply only where the quizzes read it (kanji-quiz/kanjiData,
// vocab-quiz/vocabData). Every entry was checked against the rows in
// prod/backend/express/seeding_scripts/json_data/wordsTanos_N*.json.

import { parseTanosReading } from "./tanosReading";

/** Readings by headword, standard reading first. Colloquial-only rows (言う【ゆう】) are dropped. */
const READINGS: Record<string, string[]> = {
  本当: ["ほんとう", "ほんと"],
  日本: ["にほん", "にっぽん"],
  言う: ["いう"],
  行く: ["いく", "ゆく"],
  頬: ["ほお", "ほほ"],
  数: ["かず", "すう"],
  文字: ["もじ", "もんじ"],
  一日: ["いちにち", "ついたち"],
  賛成: ["さんせい"], // corrupted reading in the N3 list
};

/** Misspelled headwords: shown corrected; the original stays the corpus key. */
const SPELLING: Record<string, string> = {
  明い: "明るい",
  落す: "落とす",
};

/** Glosses that belong to another reading or sense, keyed "word|reading" or "word". */
const GLOSSES: Record<string, string> = {
  "空|から": "empty",
  "角|すみ": "corner (inside)",
  "後|うしろ": "behind, back",
  "後|ご": "after, later",
  "後|のち": "later, afterwards",
  "唯|ただ": "only, merely",
  "唯|たった": "only, just",
  "為る|する": "to do",
  "為る|なる": "to become",
  "上|うわ": "upper, outer",
  一日: "one day, all day (ついたち: the 1st of the month)",
  カード: "card",
  厚い: "thick",
  涼しい: "cool, pleasantly cool",
  しかる: "to scold",
};

export interface CleanTanosRow {
  /** What learners see (spelling fixed). */
  word: string;
  /** The corpus headword - use for every f-api / SRS call. */
  corpusWord: string;
  /** Hiragana/katakana readings, primary first; [] when the headword itself is marked up. */
  readings: string[];
  english: string;
}

/**
 * One Tanos row made quiz-safe, or null when the row is garbled (a
 * part-of-speech note where the reading should be, e.g. どう【（接。副）】).
 */
export function cleanTanosRow(rawWord: string, rawKana: string, rawEnglish: string): CleanTanosRow | null {
  const corpusWord = rawWord.trim();
  if (!corpusWord) return null;
  const parsed = READINGS[corpusWord] ?? parseTanosReading(corpusWord, rawKana.trim());
  const markedUp = /[・/／、()（）\s]/.test(corpusWord);
  if (!parsed && !markedUp) return null;
  const readings = parsed ?? [];
  const english =
    GLOSSES[`${corpusWord}|${rawKana.trim()}`] ?? GLOSSES[corpusWord] ?? rawEnglish.trim();
  return { word: SPELLING[corpusWord] ?? corpusWord, corpusWord, readings, english };
}
