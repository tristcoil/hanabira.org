// 文法形式の判断 (grammar form selection) question generation.
// Every question is correct by construction: the pattern must occur verbatim
// exactly once in its own example sentence, and distractors are drawn from
// hand-vetted confusion groups, then the same semantic category - never at
// random. Generators return null when any guard fails.
// See docs/JLPT_DRILLS_PRODUCTION_PLAN.md §4 D3.

import { QuizChoice, QuizQuestion } from "@/components/quiz/types";
import {
  DrillLevel,
  GrammarExample,
  GrammarPoint,
  categoriesFor,
  primaryCategory,
  similarTitlesFor,
} from "./drillData";

export const GRAMMAR_MODE_LABEL = "文法形式";

// Ubiquitous fragments extraction can produce from composite templates
// (e.g. "お + Verb + する"); blanking them makes degenerate questions even
// when they occur exactly once.
const FRAGMENT_STOPLIST = new Set([
  "する", "した", "して", "します", "しない",
  "なる", "なった", "なって",
  "ある", "いる", "です", "ます", "ました", "ません", "ない",
  // Polite auxiliaries: blanking these tests politeness, not the grammar
  // point the question is about (ドアを開けて＿＿＿ answer ください).
  "ありません", "ください", "なりません", "いけません", "ございます",
]);

// Freely-substitutable sentence-initial conjunctions. Within one family the
// members are interchangeable in almost any A。＿＿＿、B。 sentence, so none
// may serve as a distractor for another (the flagship multi-correct bug).
const SUBSTITUTABLE_FAMILIES: string[][] = [
  // Contrast
  ["しかし", "でも", "けど", "けれど", "けれども", "だが", "ですが", "だけど", "ところが", "それでも", "それなのに"],
  // Cause / consequence / "well then"
  ["だから", "ですから", "それで", "そのため", "したがって", "そこで", "それじゃ", "それでは", "じゃあ", "では", "というわけで"],
  // Addition
  ["そして", "それから", "さらに", "その上", "それに", "しかも", "おまけに", "また"],
  // Restatement
  ["つまり", "すなわち", "要するに", "言い換えれば"],
  // Volitional concessive pair (話そうが / 話そうと both fit)
  ["うが", "うと", "うが〜まいが", "うと〜まいと"],
  // Invitations (一緒に見ましょう / 見ませんか both complete the blank)
  ["ましょう", "ませんか", "ましょうか"],
];
const FAMILY_OF = new Map<string, number>();
SUBSTITUTABLE_FAMILIES.forEach((fam, i) =>
  fam.forEach((p) => FAMILY_OF.set(p, i))
);

const sameSubstitutableFamily = (a: string, b: string): boolean => {
  const fa = FAMILY_OF.get(a);
  return fa !== undefined && fa === FAMILY_OF.get(b);
};

// Japanese runs - 〜/～ template slots and latin placeholders split runs, so
// each candidate is a contiguous literal chunk of the pattern.
const JA_RUN_RE = /[ぁ-んァ-ヶ一-龯々ー]+/g;

/**
 * Literal pattern candidates from a grammar title like
 * "A その上 B (A sono ue B)" → ["その上"], longest first.
 */
export function extractPatterns(title: string): string[] {
  const stripped = title
    .replace(/[（(][^）)]*[）)]/g, " ")
    .replace(/[A-Za-z0-9０-９]+/g, " ");
  const out: string[] = [];
  for (const run of stripped.match(JA_RUN_RE) || []) {
    if (run.length >= 2 && !FRAGMENT_STOPLIST.has(run) && !out.includes(run)) {
      out.push(run);
    }
  }
  return out.sort((a, b) => b.length - a.length);
}

const countOccurrences = (s: string, sub: string): number => {
  let n = 0;
  let i = s.indexOf(sub);
  while (i !== -1) {
    n++;
    i = s.indexOf(sub, i + sub.length);
  }
  return n;
};

export interface UsableExample {
  example: GrammarExample;
  /** The (single) pattern candidate occurring exactly once in `example.jp`. */
  pattern: string;
}

export interface GrammarTarget {
  point: GrammarPoint;
  level: DrillLevel;
  patterns: string[];
  /** Longest pattern - the choice label when this entry serves as a distractor. */
  display: string;
  category: string | null;
  usable: UsableExample[];
}

/**
 * Index a level's grammar points for generation. Entries without usable
 * examples stay in the index - they still serve as distractors.
 */
export function buildGrammarIndex(
  points: GrammarPoint[],
  level: DrillLevel
): GrammarTarget[] {
  const out: GrammarTarget[] = [];
  for (const point of points) {
    const patterns = extractPatterns(point.title);
    if (patterns.length === 0) continue;
    const usable: UsableExample[] = [];
    for (const example of point.examples || []) {
      if (!example?.jp) continue;
      const pattern = patterns.find((p) => {
        if (countOccurrences(example.jp, p) !== 1) return false;
        // Never blank mid-morpheme: an う-initial pattern right after an
        // お-row kana splits a volitional (話そ|うとした → 話そ＿＿＿).
        if (p.startsWith("う")) {
          const at = example.jp.indexOf(p);
          const before = example.jp[at - 1];
          if (before && "おこそとのほもよろごぞどぼぽょ".includes(before)) return false;
        }
        return true;
      });
      if (pattern) usable.push({ example, pattern });
    }
    out.push({
      point,
      level,
      patterns,
      display: patterns[0],
      category: primaryCategory(point.title),
      usable,
    });
  }
  return out;
}

export const drillableTargets = (index: GrammarTarget[]): GrammarTarget[] =>
  index.filter((t) => t.usable.length > 0);

const shuffle = <T,>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const toChoices = (
  labels: string[],
  correctLabel: string
): { choices: QuizChoice[]; correctId: string } => {
  const choices = shuffle(labels).map((label, i) => ({
    id: `c${i}`,
    label,
    lang: "ja" as const,
  }));
  return { choices, correctId: choices.find((c) => c.label === correctLabel)!.id };
};

// ---------------------------------------------------------------------------
// Distractor selection - tiered by confusability evidence:
//   0 hand-vetted similar-grammar group · 1 same primary category ·
//   2 any shared category · 3 same level.
// Within a tier, patterns of similar length to the answer come first
// (JLPT distractors are visually parallel).
// ---------------------------------------------------------------------------

// Colloquial ↔ formal register-equivalent spellings. A distractor that
// reduces to (or contains) the answer after normalization is the same
// construction in a different register - it would also fit the blank
// (e.g. っていう vs という, じゃない vs ではない).
const REGISTER_FORMS: [string, string][] = [
  ["って", "と"],
  ["じゃ", "では"],
  ["なきゃ", "なければ"],
  ["なくちゃ", "なくては"],
  ["ちゃう", "てしまう"],
  ["とく", "ておく"],
];

const normalizeRegister = (s: string): string => {
  let out = s;
  for (const [colloquial, formal] of REGISTER_FORMS) {
    out = out.split(colloquial).join(formal);
  }
  return out;
};

const registerEquivalent = (a: string, b: string): boolean => {
  const na = normalizeRegister(a);
  const nb = normalizeRegister(b);
  return na === nb || na.includes(nb) || nb.includes(na);
};

function pickDistractors(
  target: GrammarTarget,
  answer: string,
  sentence: string,
  pool: GrammarTarget[]
): string[] | null {
  const vetted = new Set(similarTitlesFor(target.point.title));
  const targetCats = new Set(categoriesFor(target.point.title));

  const tierOf = (c: GrammarTarget): number => {
    if (vetted.has(c.point.title)) return 0;
    if (c.category && c.category === target.category) return 1;
    if (categoriesFor(c.point.title).some((cat) => targetCats.has(cat))) return 2;
    return 3;
  };

  const candidates = pool
    .filter((c) => {
      const label = c.display;
      return (
        c.point.title !== target.point.title &&
        label !== answer &&
        // A label nested in the answer (or vice versa) - or equal to it in
        // another register - can also fit the blank.
        !registerEquivalent(label, answer) &&
        // Interchangeable conjunctions (しかし/でも/けれども…) would ALL be
        // correct in the blank - never distract within a family.
        !sameSubstitutableFamily(label, answer) &&
        // A choice visible inside the sentence is an elimination cue.
        !sentence.includes(label)
      );
    })
    .map((c) => ({
      label: c.display,
      tier: tierOf(c),
      lenDiff: Math.abs(c.display.length - answer.length) + Math.random(),
    }))
    .sort((a, b) => a.tier - b.tier || a.lenDiff - b.lenDiff);

  const picked: string[] = [];
  for (const c of candidates) {
    if (picked.length >= 3) break;
    if (picked.includes(c.label)) continue;
    picked.push(c.label);
  }
  return picked.length === 3 ? picked : null;
}

export const jpTitle = (title: string): string =>
  title.replace(/\s*[（(][^）)]*[）)]\s*/g, " ").trim() || title;

export const romajiOf = (title: string): string | undefined =>
  title.match(/[（(]([^）)]+)[）)]/)?.[1];

export function genGrammarForm(
  target: GrammarTarget,
  pool: GrammarTarget[]
): QuizQuestion | null {
  if (target.usable.length === 0) return null;
  // Prefer longer sentences - more context constrains the blank, so fewer
  // same-category distractors also happen to fit.
  const longEnough = target.usable.filter((u) => u.example.jp.length >= 12);
  const fromPool = longEnough.length > 0 ? longEnough : target.usable;
  const { example, pattern } = fromPool[Math.floor(Math.random() * fromPool.length)];
  const distractors = pickDistractors(target, pattern, example.jp, pool);
  if (!distractors) return null;
  const { choices, correctId } = toChoices([pattern, ...distractors], pattern);
  return {
    id: "",
    itemKey: `grammar:${target.point.title}`,
    modeLabel: GRAMMAR_MODE_LABEL,
    prompt: {
      main: example.jp.replace(pattern, "＿＿＿"),
      mainLang: "ja",
      sub: "＿＿＿に入れるのに最もよいものを選んでください。",
      hint: example.en,
    },
    choices,
    correctId,
    feedback: {
      title: jpTitle(target.point.title),
      titleSub: romajiOf(target.point.title),
      meaning: target.point.short_explanation,
      audioSrc: example.grammar_audio,
      examples: [
        {
          word: example.jp,
          reading: "",
          english: example.en || "",
          audioSrc: example.grammar_audio,
        },
      ],
      link: {
        href: `/japanese/grammarpoint/${encodeURIComponent(target.point.title)}`,
        label: "Grammar point →",
      },
    },
  };
}

/**
 * Build a session of up to `count` questions, one per grammar point.
 * `targets` overrides the target pool (used for "retry misses" and, later,
 * category-filtered drills); distractors always draw from the full `pool`.
 */
export function generateGrammarSession(
  pool: GrammarTarget[],
  count: number,
  targets?: GrammarTarget[]
): QuizQuestion[] {
  const from = shuffle(drillableTargets(targets?.length ? targets : pool));
  const questions: QuizQuestion[] = [];
  for (const t of from) {
    if (questions.length >= count) break;
    const q = genGrammarForm(t, pool);
    if (q) {
      q.id = `q${questions.length}-${t.point.title}`;
      questions.push(q);
    }
  }
  return questions;
}
