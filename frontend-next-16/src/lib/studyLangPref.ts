/**
 * The site-wide study language. The Community Edition is Japanese-only, so
 * the learner's study language is always Japanese; the API stays so callers
 * (the guided path, the sidebar, the dashboard) keep one place to ask.
 *
 * The explicit choice is still stored under `hanabira-path-lang` (the guided
 * path's key), and setStudyLang() still fires STUDY_LANG_EVENT, so open
 * components re-render after /start or the path writes it.
 *
 * SSR / RSC safe: no storage access at import time, and React is imported as
 * a namespace. A named `import { useSyncExternalStore } from "react"` makes
 * Next reject this module in every Server Component that imports it; "use
 * client" would turn the constants and pure functions into client references
 * on the server.
 */

import * as React from "react";
import type { StudyLang } from "@/lib/studyLang";

/**
 * The explicit study-language key. Same value as PATH_LANG_KEY in
 * src/content/curriculum/registry.ts (asserted by studyLangPref.test.ts) -
 * kept as its own constant so the sidebar and bottom nav do not pull the
 * curriculum manifest into every page bundle.
 */
export const STUDY_LANG_KEY = "hanabira-path-lang";

/** Fired on window after setStudyLang() so open components update in the same tab. */
export const STUDY_LANG_EVENT = "hanabira:study-lang";

/** The explicit choices that may set the study language. */
export type StudyLangSource = "start" | "hub" | "menu" | "path";

/** The learner's study language. */
export function getStudyLang(): StudyLang {
  return "ja";
}

/** Records an explicit choice and tells open components. No-op on the server. */
export function setStudyLang(lang: StudyLang, source: StudyLangSource): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STUDY_LANG_KEY, lang);
  } catch {
    return; // quota or blocked storage
  }
  try {
    window.dispatchEvent(new CustomEvent(STUDY_LANG_EVENT, { detail: { lang, source } }));
  } catch {
    /* no CustomEvent (very old browsers) */
  }
}

/**
 * The language a URL is about, for UI defaults only. Pure: it never reads or
 * writes storage. Every study page is Japanese; null = a page not tied to a
 * language (dashboard, shared tools).
 */
export function pageLang(
  pathname: string | null | undefined,
  _search?: string | URLSearchParams | null,
): StudyLang | null {
  if (!pathname) return null;
  const path = pathname.split(/[?#]/)[0];
  const JAPANESE = ["/japanese", "/kanji", "/radicals", "/learn/kana", "/learn/test-out/", "/learn/lesson/"];
  return JAPANESE.some((p) => path === p || path.startsWith(p.endsWith("/") ? p : p + "/")) ? "ja" : null;
}

function subscribe(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(STUDY_LANG_EVENT, onChange);
  return () => window.removeEventListener(STUDY_LANG_EVENT, onChange);
}

const serverSnapshot = (): StudyLang | null => null;

/**
 * The study language for components: null on the server and during hydration
 * (so server HTML and the first client render agree), then "ja".
 */
export function useStudyLang(): StudyLang | null {
  return React.useSyncExternalStore<StudyLang | null>(subscribe, getStudyLang, serverSnapshot);
}
