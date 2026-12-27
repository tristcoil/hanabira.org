// Light Mix-ups lookups for quizzes and the personal mix-ups card: which
// curated group (if any) covers "the learner picked B when the answer was A".
// Reads only the ~13 KB pair index, never the full registry.

import pairsJson from "@/data/mixups/pairs.json";
import type { QuizQuestion } from "@/components/quiz/types";

export interface MixupPairRef {
  slug: string;
  /** "未 vs 末" */
  title: string;
}

const PAIRS = pairsJson as Record<string, MixupPairRef>;
const KANJI_RE = /^[一-龯㐀-䶿々]$/;

const pairKey = (a: string, b: string) => [a, b].sort().join("|");

/**
 * The two kanji a learner confused, from what they should have picked and what
 * they did pick: single kanji as-is, or two spellings of one word that differ
 * in exactly one kanji (末っ子 / 未っ子, 以外 / 意外).
 */
export function confusedKanji(correct: string, picked: string): [string, string] | null {
  const a = [...correct];
  const b = [...picked];
  if (a.length !== b.length || correct === picked) return null;
  const diffs = a.flatMap((ch, i) => (ch !== b[i] ? [i] : []));
  if (diffs.length !== 1) return null;
  const [x, y] = [a[diffs[0]], b[diffs[0]]];
  return KANJI_RE.test(x) && KANJI_RE.test(y) ? [x, y] : null;
}

/** The curated group that covers confusing `picked` for `correct`, if any. */
export function findMixupPair(correct: string, picked: string): MixupPairRef | undefined {
  const direct = PAIRS[pairKey(correct, picked)];
  if (direct) return direct;
  const k = confusedKanji(correct, picked);
  return k ? PAIRS[pairKey(k[0], k[1])] : undefined;
}


/**
 * Attach "you mixed these up" links to a question's wrong choices whose label
 * forms a curated Mix-up with the right answer. The engine shows the link only
 * when that exact choice was picked.
 */
export function withMixupLinks(q: QuizQuestion): QuizQuestion {
  const correct = q.choices.find((c) => c.id === q.correctId)?.label;
  if (!correct) return q;
  const mixups: NonNullable<QuizQuestion["feedback"]["mixups"]> = {};
  for (const c of q.choices) {
    if (c.id === q.correctId || c.lang !== "ja") continue;
    const ref = findMixupPair(correct, c.label);
    if (ref) mixups[c.id] = { href: `/japanese/mix-ups/${ref.slug}`, title: ref.title };
  }
  return Object.keys(mixups).length ? { ...q, feedback: { ...q.feedback, mixups } } : q;
}

/**
 * What to log as `confusedWith` for a wrong pick: the picked kanji for kanji
 * items (even when the choices were whole words), otherwise the picked label.
 */
export function confusedWithFor(q: QuizQuestion, pickedId: string | undefined): string | undefined {
  if (!pickedId || pickedId === q.correctId) return undefined;
  const picked = q.choices.find((c) => c.id === pickedId);
  const correct = q.choices.find((c) => c.id === q.correctId);
  if (!picked || !correct || picked.lang !== "ja") return undefined;
  if (q.itemKey.startsWith("kanji:")) {
    const target = q.itemKey.slice("kanji:".length);
    if ([...picked.label].length === 1) return picked.label;
    const k = confusedKanji(correct.label, picked.label);
    return k && k[0] === target ? k[1] : undefined;
  }
  return picked.label;
}
