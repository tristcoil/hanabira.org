/**
 * The study language. Hanabira Community Edition teaches Japanese only; the
 * type stays so code that is keyed by language (`Record<StudyLang, ...>`,
 * `?lang=` parameters, stored preferences) keeps one place to look.
 */

export type StudyLang = "ja";

export const STUDY_LANGS: readonly StudyLang[] = ["ja"];

/** How the f-api spells the language in `?lang=` (legacy "jp"). */
export const API_LANG: Record<StudyLang, "jp"> = { ja: "jp" };

export const LANG_NAME: Record<StudyLang, string> = {
  ja: "Japanese",
};

/** The value for an element's `lang` attribute. */
export function htmlLang(_lang: StudyLang = "ja"): string {
  return "ja";
}

/** Parses an incoming language value; unknown values are rejected, never defaulted. */
export function parseStudyLang(value: string | null | undefined): StudyLang | null {
  switch (value) {
    case "ja":
    case "jp":
    case "japanese":
      return "ja";
    default:
      return null;
  }
}

export function assertNever(value: never): never {
  throw new Error(`Unhandled study language: ${String(value)}`);
}
