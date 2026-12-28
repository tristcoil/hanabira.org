// Guided-path hook (/learn): the Mix-ups a unit makes possible. A trap opens
// the moment a learner has met BOTH sides of a curated pair - so a unit gets
// a "watch out" for every pair it completes (未 in an earlier unit, 末 now).
// Derived at runtime from what the units already teach; no lesson content is
// added, so the curriculum invariants are untouched.

import pairsJson from "@/data/mixups/pairs.json";
import { allUnitsFor } from "@/content/curriculum/registry";
import { getLessonContent } from "@/content/curriculum/lessons";
import type { MixupPairRef } from "./pairs";

const PAIRS = pairsJson as Record<string, MixupPairRef>;
const KANJI_RE = /[一-龯㐀-䶿々]/;

/** Words and kanji a unit puts in front of the learner. */
export function taughtBy(unitId: string): Set<string> {
  const c = getLessonContent(unitId);
  const out = new Set<string>();
  if (!c) return out;
  for (const v of c.vocab ?? []) {
    out.add(v.word);
    for (const ch of v.word) if (KANJI_RE.test(ch)) out.add(ch);
  }
  for (const k of c.kanji ?? []) {
    out.add(k.entry);
    for (const ch of k.entry) if (KANJI_RE.test(ch)) out.add(ch);
  }
  return out;
}

let cache: Map<string, MixupPairRef[]> | null = null;

function build(): Map<string, MixupPairRef[]> {
  const byUnit = new Map<string, MixupPairRef[]>();
  const known = new Set<string>();
  // Each group is flagged once - where its first pair opens (日/目 in one unit,
  // not again when 白 arrives later).
  const flagged = new Set<string>();
  for (const unit of allUnitsFor("ja")) {
    const now = taughtBy(unit.id);
    const seen = new Set([...known, ...now]);
    const opened = new Map<string, MixupPairRef>();
    for (const [key, ref] of Object.entries(PAIRS)) {
      const [a, b] = key.split("|");
      // Both sides known by the end of this unit, and at least one is new here.
      if (flagged.has(ref.slug)) continue;
      if (seen.has(a) && seen.has(b) && (now.has(a) || now.has(b)) && !(known.has(a) && known.has(b))) {
        opened.set(ref.slug, ref);
      }
    }
    if (opened.size) byUnit.set(unit.id, [...opened.values()]);
    for (const slug of opened.keys()) flagged.add(slug);
    for (const x of now) known.add(x);
  }
  return byUnit;
}

/** Curated Mix-ups whose second side this unit introduces. */
export function watchOutsFor(unitId: string): MixupPairRef[] {
  if (!cache) cache = build();
  return cache.get(unitId) ?? [];
}
