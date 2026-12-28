// Personal Mix-ups: the learner's own wrong picks, from two sources - the
// local quiz store (instant, works logged out) and /f-api/v1/my-confusions
// (cross-device history). Logged-in slips land in BOTH, so the sources are
// merged by max per pair, never summed.

import { findMixupPair } from "./pairs";

export interface ConfusionCount {
  /** What the answer was */
  word: string;
  /** What the learner picked instead */
  picked: string;
  count: number;
}

export interface MyMixupGroup {
  slug: string;
  title: string;
  /** Wrong picks inside this group, all directions */
  count: number;
}

export interface MyMixups {
  /** Curated groups the learner has actually tripped on, most-tripped first */
  groups: MyMixupGroup[];
  /** Repeated slips no curated group covers yet (authoring input, shown quietly) */
  others: ConfusionCount[];
}

/** Local "answer→picked" counters + server rows → one list, max per pair. */
export function mergeConfusions(local: Record<string, number>, server: ConfusionCount[]): ConfusionCount[] {
  const byKey = new Map<string, ConfusionCount>();
  const add = (c: ConfusionCount) => {
    if (!c.word || !c.picked || c.word === c.picked || !(c.count > 0)) return;
    const key = `${c.word}→${c.picked}`;
    const prev = byKey.get(key);
    if (!prev || c.count > prev.count) byKey.set(key, { word: c.word, picked: c.picked, count: c.count });
  };
  for (const [key, count] of Object.entries(local || {})) {
    const [word, picked] = key.split("→");
    add({ word, picked, count });
  }
  for (const c of server || []) add(c);
  return [...byKey.values()];
}

/**
 * A single slip between curated look-alikes already means something (the
 * learner picked THE look-alike); an unknown pair needs a repeat before it
 * counts as a mix-up rather than a mis-tap.
 */
export function summarizeMine(confusions: ConfusionCount[], maxOthers = 6): MyMixups {
  const groups = new Map<string, MyMixupGroup>();
  const others: ConfusionCount[] = [];
  for (const c of confusions) {
    const ref = findMixupPair(c.word, c.picked);
    if (ref) {
      const g = groups.get(ref.slug) ?? { slug: ref.slug, title: ref.title, count: 0 };
      g.count += c.count;
      groups.set(ref.slug, g);
    } else if (c.count >= 2) {
      others.push(c);
    }
  }
  return {
    groups: [...groups.values()].sort((a, b) => b.count - a.count),
    others: others.sort((a, b) => b.count - a.count).slice(0, maxOthers),
  };
}
