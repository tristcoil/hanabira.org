// Grammar cards for a lesson: the points live in the static grammar DB behind e-api.

import type { GrammarDetail } from "./questionGen";
import type { LessonLang } from "./langs";
import { prefetchRuby } from "./liveFurigana";

const ENDPOINT = "/e-api/v1/grammar-details";

async function fetchDbPoint(title: string): Promise<GrammarDetail | null> {
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    if (!res.ok) return null;
    const d = await res.json();
    const g = d?.grammar;
    return g ? (g as GrammarDetail) : null;
  } catch {
    return null;
  }
}

/** Grammar cards for these exact titles, in order; a point that fails to load is null. */
export async function loadGrammarDetails(titles: string[], _lang: LessonLang): Promise<(GrammarDetail | null)[]> {
  const points = await Promise.all(titles.map((t) => fetchDbPoint(t)));
  // The DB's examples are not in the furigana map: read them before the
  // cards render, so the toggle has something to show on every sentence.
  await prefetchRuby(points.flatMap((p) => p?.examples.map((e) => e.jp) ?? []));
  return points;
}
