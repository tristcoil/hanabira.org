/**
 * Curriculum registry: the Japanese guided path (`Stage`/`Unit`/`Step` from
 * ja.ts), served by the lesson player, the /learn dashboard and the progress
 * engine.
 */

import type { StudyLang } from "@/lib/studyLang";
import { JA_CURRICULUM, type Stage, type Unit } from "./ja";

export type PathLang = StudyLang;

export const CURRICULUM: Record<PathLang, Stage[]> = {
  ja: JA_CURRICULUM,
};

export const PATH_LANG_KEY = "hanabira-path-lang";

export const langOfUnit = (_unitId: string): PathLang => "ja";

export const isPathLang = (value: string | null | undefined): value is PathLang => value === "ja";

export function getPathLang(): PathLang {
  if (typeof window === "undefined") return "ja";
  try {
    const stored = window.localStorage.getItem(PATH_LANG_KEY);
    return isPathLang(stored) ? stored : "ja";
  } catch {
    return "ja";
  }
}

export function setPathLang(lang: PathLang): void {
  try {
    window.localStorage.setItem(PATH_LANG_KEY, lang);
  } catch {}
}

export const allUnitsFor = (lang: PathLang): Unit[] =>
  CURRICULUM[lang].flatMap((s) => s.units);

export function findUnitFor(unitId: string): { stage: Stage; unit: Unit } | undefined {
  for (const stage of CURRICULUM[langOfUnit(unitId)]) {
    const unit = stage.units.find((u) => u.id === unitId);
    if (unit) return { stage, unit };
  }
  return undefined;
}

export function nextUnitAfterFor(unitId: string): Unit | undefined {
  const units = allUnitsFor(langOfUnit(unitId));
  const idx = units.findIndex((u) => u.id === unitId);
  return idx >= 0 ? units[idx + 1] : undefined;
}
