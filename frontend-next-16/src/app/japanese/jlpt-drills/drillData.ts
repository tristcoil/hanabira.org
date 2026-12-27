// Data layer for the JLPT exam drills - grammar points per level (e-api) plus
// the bundled hand-made classification data used for distractor selection.
// See docs/JLPT_DRILLS_PRODUCTION_PLAN.md §2, §5.

import categoriesRaw from "@/data/jlpt/grammar_semantic_categories.json";
import similarRaw from "@/data/jlpt/similar_grammar_japanese.json";

export type DrillLevel = "N5" | "N4" | "N3" | "N2" | "N1";

export const DRILL_LEVELS: DrillLevel[] = ["N5", "N4", "N3", "N2", "N1"];

export interface GrammarExample {
  jp: string;
  romaji?: string;
  en?: string;
  grammar_audio?: string;
}

export interface GrammarPoint {
  title: string;
  short_explanation?: string;
  long_explanation?: string;
  formation?: string;
  examples: GrammarExample[];
  p_tag?: string;
  s_tag?: string;
}

// ---------------------------------------------------------------------------
// Grammar points per level, from the static e-api library.
// ---------------------------------------------------------------------------

const grammarCache = new Map<DrillLevel, Promise<GrammarPoint[]>>();

export function fetchGrammarLevel(level: DrillLevel): Promise<GrammarPoint[]> {
  const cached = grammarCache.get(level);
  if (cached) return cached;
  const promise = fetch(`/e-api/v1/grammars?p_tag=JLPT_${level}`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
    .then((res) => {
      const points = (res.grammars || []) as GrammarPoint[];
      const seen = new Set<string>();
      return points.filter((p) => {
        if (!p.title || seen.has(p.title) || !Array.isArray(p.examples)) return false;
        seen.add(p.title);
        return true;
      });
    });
  grammarCache.set(level, promise);
  promise.catch(() => grammarCache.delete(level));
  return promise;
}

// ---------------------------------------------------------------------------
// Semantic categories (806 titles → ordered category list, primary first) -
// hand-classified, drives same-category distractor selection.
// ---------------------------------------------------------------------------

const CATEGORY_MAP: Record<string, string[]> =
  (categoriesRaw as { categories: Record<string, string[]> }).categories;

export function categoriesFor(title: string): string[] {
  return CATEGORY_MAP[title] || [];
}

export function primaryCategory(title: string): string | null {
  return CATEGORY_MAP[title]?.[0] ?? null;
}

// ---------------------------------------------------------------------------
// Similar-grammar groups - vetted commonly-confused sets. Highest-quality
// distractors when a target belongs to a group.
// ---------------------------------------------------------------------------

interface SimilarEntry {
  title: string;
  similar: string[];
}

const similarGroups: string[][] = (similarRaw as SimilarEntry[]).map((e) => [
  e.title,
  ...e.similar,
]);

/** Other members of every vetted confusion group `title` appears in. */
export function similarTitlesFor(title: string): string[] {
  const out = new Set<string>();
  for (const group of similarGroups) {
    if (!group.includes(title)) continue;
    for (const t of group) if (t !== title) out.add(t);
  }
  return [...out];
}
