"use client";

/**
 * The dashboard's study language. The Community Edition is Japanese-only,
 * so this is always "ja"; panels keep reading it through this hook so their
 * Record<StudyLang, ...> tables stay the one place a language is described.
 */

import type { StudyLang } from "@/lib/studyLang";

export interface StudyLangState {
  lang: StudyLang;
}

const STATE: StudyLangState = { lang: "ja" };

export function useStudyLang(): StudyLangState {
  return STATE;
}
