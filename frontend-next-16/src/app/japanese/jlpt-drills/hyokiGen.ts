// 表記 (orthography) question generation - shown the word in kana (plus its
// meaning, since homophones exist), pick the correct written form.
// Distractors come from two principled families, mirroring the real test:
//   1. real homophones from the level pool (意外/以外) - always preferred;
//   2. forged spellings: one kanji swapped for a visually confusable one
//      (kanji-quiz similarity ranking), rejected if the result is a real word.
// See docs/JLPT_DRILLS_PRODUCTION_PLAN.md §4 D2.

import { QuizChoice, QuizQuestion } from "@/components/quiz/types";
import {
  KanjiDataset,
  KanjiInfo,
  WordInfo,
  kanjiChars,
} from "../kanji-quiz/kanjiData";
import { confusablesFor } from "../kanji-quiz/confusables";

export const HYOKI_MODE_LABEL = "表記";

export interface HyokiContext {
  words: WordInfo[];
  /** Every real spelling in the level pool - forged strings must not collide. */
  wordSet: Set<string>;
  /** kana → all pool words read that way (homophone families). */
  kanaIndex: Map<string, WordInfo[]>;
  kanjiByLiteral: Map<string, KanjiInfo>;
  allKanji: KanjiInfo[];
}

export function buildHyokiContext(
  words: WordInfo[],
  dataset: KanjiDataset
): HyokiContext {
  const kanaIndex = new Map<string, WordInfo[]>();
  const wordSet = new Set<string>();
  for (const w of words) {
    wordSet.add(w.word);
    const list = kanaIndex.get(w.kana);
    if (list) list.push(w);
    else kanaIndex.set(w.kana, [w]);
  }
  return {
    words,
    wordSet,
    kanaIndex,
    kanjiByLiteral: new Map(dataset.all.map((k) => [k.literal, k])),
    allKanji: dataset.all,
  };
}

const glossTokens = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/\(.*?\)/g, " ")
      .split(/[^a-z']+/)
      .filter((t) => t.length > 3)
  );

const glossesOverlap = (a: string, b: string): boolean => {
  const ta = glossTokens(a);
  for (const t of glossTokens(b)) if (ta.has(t)) return true;
  return false;
};

/** Same-kana different-word distractors whose meaning is clearly distinct. */
function homophoneDistractors(target: WordInfo, ctx: HyokiContext): string[] {
  return (ctx.kanaIndex.get(target.kana) || [])
    .filter(
      (w) => w.word !== target.word && !glossesOverlap(w.english, target.english)
    )
    .map((w) => w.word);
}

/**
 * Forged spellings: swap one kanji for a visually confusable one. The forge
 * must not be a real pool word (a real word either belongs to the homophone
 * family or has a different reading - both handled elsewhere).
 */
function forgedSpellings(target: WordInfo, ctx: HyokiContext, n: number): string[] {
  const out: string[] = [];
  const positions = [...target.word]
    .map((ch, i) => ({ ch, i }))
    .filter(({ ch }) => ctx.kanjiByLiteral.has(ch));
  for (const { ch, i } of positions) {
    const info = ctx.kanjiByLiteral.get(ch)!;
    for (const cand of confusablesFor(info, ctx.allKanji, 4)) {
      const forged =
        target.word.slice(0, i) + cand.literal + target.word.slice(i + 1);
      if (ctx.wordSet.has(forged) || out.includes(forged)) continue;
      out.push(forged);
      if (out.length >= n) return out;
    }
  }
  return out;
}

const shuffle = <T,>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export function genHyoki(target: WordInfo, ctx: HyokiContext): QuizQuestion | null {
  // Homophones first (capped at 2 so a forged look-alike always appears),
  // then forged spellings.
  const homophones = shuffle(homophoneDistractors(target, ctx)).slice(0, 2);
  const forged = forgedSpellings(target, ctx, 3 - homophones.length);
  const distractors = [...homophones, ...forged];
  if (distractors.length < 3) return null;

  const labels = [target.word, ...distractors.slice(0, 3)];
  const choices: QuizChoice[] = shuffle(labels).map((label, i) => ({
    id: `c${i}`,
    label,
    lang: "ja",
  }));
  return {
    id: "",
    itemKey: `word:${target.word}`,
    modeLabel: HYOKI_MODE_LABEL,
    prompt: {
      main: target.kana,
      mainLang: "ja",
      sub: target.english,
    },
    choices,
    correctId: choices.find((c) => c.label === target.word)!.id,
    glyphChoices: labels.every((l) => l.length <= 3),
    feedback: {
      title: target.word,
      titleSub: target.kana,
      meaning: target.english,
      audioSrc: target.audioSrc,
      kanjiLinks: kanjiChars(target.word),
      wordWebHref: `/word-relations?word=${encodeURIComponent(target.word)}&language=Japanese`,
    },
  };
}

/** Targets that can produce a question (used for availability counts). */
export function hyokiTargets(ctx: HyokiContext): WordInfo[] {
  return ctx.words.filter(
    (w) =>
      homophoneDistractors(w, ctx).length +
        Math.min(3, forgedSpellings(w, ctx, 3).length) >=
      3
  );
}

/** At most this share of a round comes from the learner's weak words (as in the vocab quiz). */
export const WEAK_SEED_FRACTION = 0.3;

/**
 * The round's candidate order: up to ceil(count * WEAK_SEED_FRACTION) of the
 * learner's weak words that are in `pool` come first (in weak-list order,
 * the weakest first), then the rest of the pool shuffled. A weak word that
 * cannot produce a question is skipped by the generator like any other.
 */
export function weakSeededOrder(pool: WordInfo[], count: number, weak: readonly string[] = []): WordInfo[] {
  if (weak.length === 0) return shuffle(pool);
  const byWord = new Map(pool.map((w) => [w.word, w]));
  const maxSeed = Math.ceil(count * WEAK_SEED_FRACTION);
  const seeded: WordInfo[] = [];
  for (const word of weak) {
    if (seeded.length >= maxSeed) break;
    const w = byWord.get(word);
    if (w && !seeded.includes(w)) seeded.push(w);
  }
  const seededSet = new Set(seeded);
  return [...seeded, ...shuffle(pool.filter((w) => !seededSet.has(w)))];
}

export function generateHyokiSession(
  ctx: HyokiContext,
  count: number,
  targets?: WordInfo[],
  /** The learner's weak words (GET /f-api/v1/weak-words), weakest first. */
  weak?: readonly string[]
): QuizQuestion[] {
  const from = weakSeededOrder(targets?.length ? targets : ctx.words, count, weak);
  const questions: QuizQuestion[] = [];
  const used = new Set<string>();
  for (const w of from) {
    if (questions.length >= count) break;
    if (used.has(w.word)) continue;
    const q = genHyoki(w, ctx);
    if (q) {
      q.id = `q${questions.length}-${w.word}-hyoki`;
      questions.push(q);
      used.add(w.word);
    }
  }
  return questions;
}
