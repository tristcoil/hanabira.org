/**
 * Account-free difficulty: "the ~3,400 most common words cover 95% of this"
 * (POST /f-api/v1/difficulty-profile, modules/media_difficulty.py).
 *
 * Word counts go up, corpus statistics come back - no text leaves the page.
 */
import { API_LANG, type StudyLang } from "@/lib/studyLang";

export type DifficultyBand =
  | "beginner"
  | "elementary"
  | "intermediate"
  | "upper_intermediate"
  | "advanced";

export interface DifficultyProfile {
  /** Smallest frequency-ordered vocabulary covering 90/95/98% (names
   *  excused); null when the corpus cannot get there. */
  wordsFor: { "90": number | null; "95": number | null; "98": number | null };
  band: DifficultyBand;
  /** Share of tokens the corpus has never seen - mostly names. */
  rarePct: number;
  curve: { words: number; pct: number }[];
}

export const BAND_LABEL: Record<DifficultyBand, string> = {
  beginner: "Beginner",
  elementary: "Elementary",
  intermediate: "Intermediate",
  upper_intermediate: "Upper intermediate",
  advanced: "Advanced",
};

/** One tint per band, easiest = green, hardest = red - the semantic palette. */
export const BAND_TINT: Record<DifficultyBand, string> = {
  beginner: "bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]",
  elementary: "bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0]",
  intermediate: "bg-yellow-50 dark:bg-[#ebcb8b]/30 text-yellow-700 dark:text-[#ebcb8b]",
  upper_intermediate: "bg-orange-50 dark:bg-[#d08770]/30 text-orange-700 dark:text-[#d08770]",
  advanced: "bg-red-50 dark:bg-[#bf616a]/20 text-red-600 dark:text-[#bf616a]",
};

export const BAND_ORDER: DifficultyBand[] = [
  "beginner",
  "elementary",
  "intermediate",
  "upper_intermediate",
  "advanced",
];

/** "~3,400" - a vocabulary size is an estimate, so it is never shown to the word. */
export function approxWords(n: number | null): string {
  if (n === null) return "20,000+";
  const step = n >= 1000 ? 100 : 50;
  return `~${(Math.max(step, Math.round(n / step) * step)).toLocaleString()}`;
}

/** Plain-language sentence for a profile. */
export function difficultySentence(p: DifficultyProfile): string {
  const need = p.wordsFor["95"];
  if (need === null) return "Much of this is beyond everyday vocabulary";
  return `The ${approxWords(need)} most common words cover 95% of it`;
}

/** Null when the corpus is too small, the content too short, or the call fails. */
export async function fetchDifficulty(
  words: [string, number][],
  lang: StudyLang
): Promise<DifficultyProfile | null> {
  if (words.length === 0) return null;
  try {
    const res = await fetch("/f-api/v1/difficulty-profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lang: API_LANG[lang], words: words.slice(0, 20000) }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.ready ? (json as DifficultyProfile) : null;
  } catch {
    return null;
  }
}
