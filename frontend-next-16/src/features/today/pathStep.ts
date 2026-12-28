/**
 * The guided path's next step for the Today loop (TodayHero on / and the
 * dashboard's Today card): which unit comes next and the link that opens it.
 * Reads the device's path progress; the dashboard pulls the account copy in
 * first (syncPathWithAccount), so a new device shows the real next unit.
 */

import { stepHref, type Unit } from "@/content/curriculum/ja";
import { allUnitsFor, type PathLang } from "@/content/curriculum/registry";
import { getProfile, getProgress } from "@/lib/path-progress";
import { STUDY_LANGS } from "@/lib/studyLang";

/**
 * Japanese starts with the /start wizard, so its path begins with a profile.
 */
const STARTS_WITH_PROFILE: Record<PathLang, boolean> = { ja: true, };

/** The first unit not yet completed, or undefined when the learner has not started this path. */
export function nextPathUnit(lang: PathLang, owner?: string | null): Unit | undefined {
  const progress = getProgress(lang, owner);
  const started = STARTS_WITH_PROFILE[lang] ? Boolean(getProfile(lang, owner)) : Object.keys(progress).length > 0;
  if (!started) return undefined;
  return allUnitsFor(lang).find((u) => !progress[u.id]);
}

/** Deep link to the unit's first step (with ?path=<unit> so the step knows it is part of the path). */
export function unitHref(unit: Unit): string {
  const first = unit.steps[0];
  if (!first) return "/learn";
  if (first.kind === "kana" || first.kind === "session") return stepHref(first);
  const href = stepHref(first);
  return href + (href.includes("?") ? "&" : "?") + "path=" + encodeURIComponent(unit.id);
}

/** Any guided-path progress in any language: a profile or a completed unit. */
export function hasPathProgress(owner?: string | null): boolean {
  return STUDY_LANGS.some((lang) => Boolean(getProfile(lang, owner)) || Object.keys(getProgress(lang, owner)).length > 0);
}
