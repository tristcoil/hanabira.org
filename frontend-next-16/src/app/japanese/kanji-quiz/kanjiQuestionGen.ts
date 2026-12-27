// Question generators for the kanji quiz - the four v1 modes from
// docs/KANJI_QUIZ_PRODUCTION_PLAN.md §4, all built client-side from the
// bundled kanjidic data and the Tanos word pool.

import { QuizChoice, QuizFeedback, QuizQuestion } from "@/components/quiz/types";
import { MatchPair } from "@/components/quiz/MatchRound";
import { confusablesFor, meaningsOverlap } from "./confusables";
import {
  JlptLevel,
  KanjiInfo,
  WordInfo,
  cleanKun,
  kanjiChars,
  kataToHira,
} from "./kanjiData";
import { readingDistractors } from "./kanaMutate";
import { alignReading } from "./readingAlign";

export type KanjiQuizMode = "reading" | "typed" | "orthography" | "meaning" | "glyph";
export type SessionMode = KanjiQuizMode | "mixed";

export const MODE_LABELS: Record<KanjiQuizMode, string> = {
  reading: "漢字読み",
  typed: "読み入力",
  orthography: "表記",
  meaning: "意味",
  glyph: "漢字選び",
};

export interface GenContext {
  level: JlptLevel;
  /** Selected part - the drill scope. */
  partKanji: KanjiInfo[];
  /** Whole level - meaning-distractor pool. */
  levelKanji: KanjiInfo[];
  /** All kanjidic entries - visual-confusable pool. */
  allKanji: KanjiInfo[];
  kanjiByLiteral: Map<string, KanjiInfo>;
  wordIndex: Map<string, WordInfo[]>;
  levelWords: WordInfo[];
  wordSet: Set<string>;
}

const shuffle = <T,>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

/** Learner meanings: kanjidic's radical notes ("…river radical (no. 47)") dropped. */
const meaningStr = (k: KanjiInfo) => {
  const clean = k.meanings.filter((m) => !/radical|\(no\.\s*\d/i.test(m));
  return (clean.length > 0 ? clean : k.meanings).slice(0, 3).join(", ");
};

const toKata = (s: string) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

/**
 * The reading worth hinting: the on'yomi this level's words actually use
 * (木 → モク, not kanjidic's first ボク), in katakana like the 音 chips;
 * kun-only kanji fall back to their kun stem.
 */
const primaryReading = (k: KanjiInfo, ctx: GenContext): string => {
  const counts = new Map<string, number>();
  const ons = new Set(k.onReadings.map(kataToHira));
  for (const w of ctx.wordIndex.get(k.literal) || []) {
    for (const seg of alignReading(w.word, w.kana, ctx.kanjiByLiteral) || []) {
      if (seg.ch === k.literal && ons.has(seg.reading)) counts.set(seg.reading, (counts.get(seg.reading) || 0) + 1);
    }
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (best) return toKata(best);
  if (k.onReadings.length > 0) return k.onReadings[0];
  return cleanKun((k.kunReadings[0] || "").split(".")[0]);
};

/**
 * Words that genuinely test `target`: their reading splits across the kanji
 * with `target` taking one of its own readings. Special readings (今日,
 * 大人, 二十歳) would credit a kanji the learner never read.
 */
const wordsFor = (target: KanjiInfo, ctx: GenContext, used?: Set<string>): WordInfo[] =>
  (ctx.wordIndex.get(target.literal) || []).filter(
    (w) =>
      !used?.has(w.word) &&
      !!alignReading(w.word, w.kana, ctx.kanjiByLiteral)?.some((seg) => seg.ch === target.literal)
  );

/** The example sentence when the word sits in it once, not inside a longer compound (上 in 上着). */
const usableExample = (w: WordInfo): string | null => {
  const jp = w.example?.jp;
  if (!jp) return null;
  const at = jp.indexOf(w.word);
  if (at < 0 || jp.indexOf(w.word, at + 1) >= 0) return null;
  const kanjiRe = /[\u3400-\u9fff々]/;
  if (kanjiRe.test(jp[at - 1] ?? "") || kanjiRe.test(jp[at + w.word.length] ?? "")) return null;
  return jp;
};

const toChoices = (
  labels: string[],
  correctLabel: string,
  lang: "ja" | "en",
  /** What a choice means - shown when it is picked wrongly. */
  glossOf?: (label: string) => string | undefined
): { choices: QuizChoice[]; correctId: string } => {
  const shuffled = shuffle(labels);
  const choices = shuffled.map((label, i) => ({ id: `c${i}`, label, lang, gloss: glossOf?.(label) }));
  const correctId = choices.find((c) => c.label === correctLabel)!.id;
  return { choices, correctId };
};

const kanjiFeedback = (k: KanjiInfo, ctx: GenContext): QuizFeedback => {
  const examples = (ctx.wordIndex.get(k.literal) || [])
    .slice(0, 2)
    .map((w) => ({ word: w.word, reading: w.kana, english: w.english, audioSrc: w.audioSrc }));
  return {
    title: k.literal,
    meaning: meaningStr(k),
    onReadings: k.onReadings,
    kunReadings: k.kunReadings,
    examples,
    kanjiLinks: [k.literal],
    strokeChar: k.literal,
    // Hearable feedback even in kanji-only modes: the first example word.
    audioSrc: examples[0]?.audioSrc,
    // The kanji detail page carries the mnemonic section.
    link: {
      href: `/kanji/${encodeURIComponent(k.literal)}`,
      label: "Mnemonic & details →",
    },
  };
};

// English-gloss overlap for words (homophone filtering) - two spellings of
// the same kana with overlapping glosses are BOTH defensible answers.
const wordGlossTokens = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/\(.*?\)/g, " ")
      .split(/[^a-z']+/)
      .filter((t) => t.length > 3)
  );

const wordGlossesOverlap = (a: string, b: string): boolean => {
  const ta = wordGlossTokens(a);
  for (const t of wordGlossTokens(b)) if (ta.has(t)) return true;
  return false;
};

const wordFeedback = (w: WordInfo, ctx?: GenContext): QuizFeedback => {
  // How the reading splits - the "why" behind the answer (外 がい · 国 こく · 人 じん).
  const split = ctx ? alignReading(w.word, w.kana, ctx.kanjiByLiteral) : null;
  return {
    title: w.word,
    titleSub: `【${w.readings.join("・")}】`,
    meaning: w.english,
    audioSrc: w.audioSrc,
    note: split && split.length > 0 ? split.map((s) => `${s.ch} ${s.reading}`).join(" · ") : undefined,
    example: w.example?.jp?.includes(w.word) ? { jp: w.example.jp, en: w.example.en, highlight: w.word } : undefined,
    kanjiLinks: kanjiChars(w.word),
  };
};

/**
 * Sibling-on'yomi trap: when the target kanji starts/ends the word and its
 * reading matches, substitute one of the kanji's *other* on-readings -
 * e.g. 政治(せいじ) → しょうじ.
 */
function siblingReadingVariants(w: WordInfo, target: KanjiInfo): string[] {
  const onHira = target.onReadings.map(kataToHira);
  const out: string[] = [];
  if (w.word.startsWith(target.literal)) {
    const match = onHira.find((r) => r && w.kana.startsWith(r));
    if (match) {
      out.push(...onHira.filter((r) => r !== match).map((r) => r + w.kana.slice(match.length)));
    }
  }
  if (w.word.endsWith(target.literal)) {
    const match = onHira.find((r) => r && w.kana.endsWith(r));
    if (match) {
      out.push(
        ...onHira
          .filter((r) => r !== match)
          .map((r) => w.kana.slice(0, w.kana.length - match.length) + r)
      );
    }
  }
  return out;
}

// ---- Mode generators (return null when the target can't support the mode) --

function genReading(
  target: KanjiInfo,
  ctx: GenContext,
  usedWords: Set<string>
): QuizQuestion | null {
  const candidates = wordsFor(target, ctx, usedWords).filter((w) => w.kana.length >= 2);
  if (candidates.length === 0) return null;
  const w = pick(candidates);
  // Over-ask, then drop the word's other valid readings (毎年: まいねん/まいとし).
  const distractors = readingDistractors(w.kana, siblingReadingVariants(w, target), 3 + w.readings.length)
    .filter((d) => !w.readings.includes(d))
    .slice(0, 3);
  if (distractors.length < 3) return null;
  usedWords.add(w.word);
  const { choices, correctId } = toChoices([w.kana, ...distractors], w.kana, "ja");
  // JLPT 問題1 format when a sentence exists: the word underlined in context.
  const sentence = usableExample(w);
  const inContext = !!sentence && Math.random() < 0.6;
  return {
    id: "",
    itemKey: `kanji:${target.literal}`,
    modeLabel: MODE_LABELS.reading,
    prompt: inContext
      ? { main: sentence!, mainLang: "ja", underline: w.word, sub: "下線の言葉の読み方は？", hint: w.english }
      : { main: w.word, mainLang: "ja", sub: "正しい読みは？", hint: w.english },
    choices,
    correctId,
    feedback: wordFeedback(w, ctx),
  };
}

/** Production: see the word, type its reading - every listed reading counts. */
function genTyped(target: KanjiInfo, ctx: GenContext, usedWords: Set<string>): QuizQuestion | null {
  const candidates = wordsFor(target, ctx, usedWords);
  if (candidates.length === 0) return null;
  const w = pick(candidates);
  usedWords.add(w.word);
  return {
    id: "",
    itemKey: `kanji:${target.literal}`,
    modeLabel: MODE_LABELS.typed,
    prompt: { main: w.word, mainLang: "ja", sub: "読みを入力してください", hint: w.english },
    choices: [{ id: "c0", label: w.readings.join(" / "), lang: "ja" }],
    correctId: "c0",
    typed: { accept: w.readings },
    feedback: wordFeedback(w, ctx),
  };
}

function genOrthography(
  target: KanjiInfo,
  ctx: GenContext,
  usedWords: Set<string>
): QuizQuestion | null {
  const candidates = wordsFor(target, ctx, usedWords);
  if (candidates.length === 0) return null;
  const w = pick(candidates);

  const forms: string[] = [];
  // Real homophones first - authentic 同音異義語 traps. Near-synonym pairs
  // (早い/速い) are excluded: with the gloss shown, both would be defensible.
  for (const other of ctx.levelWords) {
    if (forms.length >= 3) break;
    if (
      other.word !== w.word &&
      other.kana === w.kana &&
      !wordGlossesOverlap(other.english, w.english)
    )
      forms.push(other.word);
  }
  // Then fabricate look-alike forms: swap one kanji for a visual confusable.
  const chars = [...w.word];
  for (const [i, ch] of shuffle([...chars.entries()])) {
    if (forms.length >= 3) break;
    const info = ctx.kanjiByLiteral.get(ch);
    if (!info) continue;
    for (const conf of confusablesFor(info, ctx.allKanji, 4)) {
      if (forms.length >= 3) break;
      const fake = [...chars.slice(0, i), conf.literal, ...chars.slice(i + 1)].join("");
      if (!ctx.wordSet.has(fake) && !forms.includes(fake)) forms.push(fake);
    }
  }
  if (forms.length < 3) return null;
  usedWords.add(w.word);
  // Real homophones get their meaning; look-alike fakes have none to give.
  const realGloss = new Map(ctx.levelWords.map((x) => [x.word, x.english]));
  const { choices, correctId } = toChoices([w.word, ...forms], w.word, "ja", (l) => realGloss.get(l));
  return {
    id: "",
    itemKey: `kanji:${target.literal}`,
    modeLabel: MODE_LABELS.orthography,
    prompt: { main: w.kana, mainLang: "ja", sub: w.english },
    choices,
    correctId,
    feedback: wordFeedback(w, ctx),
  };
}

function genMeaning(target: KanjiInfo, ctx: GenContext): QuizQuestion | null {
  if (target.meanings.length === 0) return null;
  const correct = meaningStr(target);
  const distractors: string[] = [];
  const kanjiOf = new Map<string, string>();
  for (const k of shuffle(ctx.levelKanji)) {
    if (distractors.length >= 3) break;
    if (k.literal === target.literal || k.meanings.length === 0) continue;
    if (meaningsOverlap(target, k)) continue;
    const label = meaningStr(k);
    if (label !== correct && !distractors.includes(label)) {
      distractors.push(label);
      kanjiOf.set(label, k.literal);
    }
  }
  if (distractors.length < 3) return null;
  const { choices, correctId } = toChoices([correct, ...distractors], correct, "en", (l) =>
    kanjiOf.has(l) ? `the meaning of ${kanjiOf.get(l)}` : undefined
  );
  return {
    id: "",
    itemKey: `kanji:${target.literal}`,
    modeLabel: MODE_LABELS.meaning,
    prompt: {
      main: target.literal,
      mainLang: "ja",
      sub: "この漢字の意味は？",
      hint: primaryReading(target, ctx),
    },
    choices,
    correctId,
    feedback: kanjiFeedback(target, ctx),
  };
}

function genGlyph(target: KanjiInfo, ctx: GenContext): QuizQuestion | null {
  if (target.meanings.length === 0) return null;
  // Same-level glyphs first (an N5 question should not show N1 kanji);
  // widen to the full kanjidic pool only when the level can't fill 3.
  let confusables = confusablesFor(target, ctx.levelKanji, 3);
  if (confusables.length < 3) confusables = confusablesFor(target, ctx.allKanji, 3);
  if (confusables.length < 3) return null;
  const meaningOf = new Map(confusables.map((k) => [k.literal, meaningStr(k)]));
  const { choices, correctId } = toChoices(
    [target.literal, ...confusables.map((k) => k.literal)],
    target.literal,
    "ja",
    (l) => meaningOf.get(l)
  );
  return {
    id: "",
    itemKey: `kanji:${target.literal}`,
    modeLabel: MODE_LABELS.glyph,
    prompt: {
      main: meaningStr(target),
      mainLang: "en",
      sub: "この意味の漢字は？",
      hint: primaryReading(target, ctx),
    },
    choices,
    correctId,
    glyphChoices: true,
    feedback: kanjiFeedback(target, ctx),
  };
}

const GENERATORS: Record<
  KanjiQuizMode,
  (t: KanjiInfo, ctx: GenContext, used: Set<string>) => QuizQuestion | null
> = {
  reading: genReading,
  typed: genTyped,
  orthography: genOrthography,
  meaning: (t, ctx) => genMeaning(t, ctx),
  glyph: (t, ctx) => genGlyph(t, ctx),
};

const MIXED_CYCLE: KanjiQuizMode[] = ["reading", "meaning", "glyph", "orthography"];

const MATCH_MODE_LABEL = "組合せ";

// Modes whose prompt is a whole word (its reading, its spelling, a match).
const WORD_MODE_LABELS = new Set<string>([
  MODE_LABELS.reading,
  MODE_LABELS.typed,
  MODE_LABELS.orthography,
  MATCH_MODE_LABEL,
]);

/**
 * The word a question actually tested, beside its kanji: 政治 for a reading
 * question on 政. Null for kanji-only modes (meaning, kanji pick) and when
 * the word is the bare character itself - that answer is kanji evidence only.
 */
export function testedWordOf(q: QuizQuestion): string | null {
  if (!WORD_MODE_LABELS.has(q.modeLabel) || !q.itemKey.startsWith("kanji:")) return null;
  const word = q.feedback.title;
  const char = q.itemKey.slice("kanji:".length);
  return word && word !== char ? word : null;
}

/**
 * Build a session of `count` questions over the selected part.
 * `targets` overrides the target pool (used for "retry misses").
 */
export function generateSession(
  ctx: GenContext,
  mode: SessionMode,
  count: number,
  targets?: KanjiInfo[]
): QuizQuestion[] {
  const usedWords = new Set<string>();
  const questions: QuizQuestion[] = [];
  // Cycle through the scope in shuffled order, reusing targets (with new
  // words/modes) when the part is smaller than the requested count.
  const pool = shuffle(targets && targets.length > 0 ? targets : ctx.partKanji);
  if (pool.length === 0) return [];
  let cycleIdx = 0;
  for (let i = 0; questions.length < count && i < count * 4; i++) {
    const target = pool[i % pool.length];
    const wanted: KanjiQuizMode[] =
      mode === "mixed"
        ? [MIXED_CYCLE[cycleIdx % MIXED_CYCLE.length], ...MIXED_CYCLE]
        : [mode]; // a Spelling session asks spelling only - kanji without a usable word are skipped
    for (const m of wanted) {
      const q = GENERATORS[m](target, ctx, usedWords);
      if (q) {
        q.id = `q${questions.length}-${target.literal}-${m}`;
        questions.push(q);
        cycleIdx++;
        break;
      }
    }
  }
  return questions;
}

// ---- Tap-tap match boards: kanji ↔ example word containing it -------------

export interface MatchBoardPair {
  key: string; // "kanji:政" - same mastery key as MCQ modes
  kanji: KanjiInfo;
  word: WordInfo;
}

/**
 * Build up to `maxBoards` boards of ~`boardSize` unambiguous pairs: within a
 * board, each word contains exactly one of the board's kanji (otherwise two
 * left items would both match it).
 */
export function generateMatchBoards(
  ctx: GenContext,
  boardSize: number,
  maxBoards: number,
  targets?: KanjiInfo[]
): MatchBoardPair[][] {
  const pool = shuffle(targets && targets.length > 0 ? targets : ctx.partKanji);
  const usedWords = new Set<string>();
  const boards: MatchBoardPair[][] = [];
  let pi = 0;
  while (boards.length < maxBoards && pi < pool.length) {
    const board: MatchBoardPair[] = [];
    for (; pi < pool.length && board.length < boardSize; pi++) {
      const k = pool[pi];
      const cands = wordsFor(k, ctx).filter(
        (w) =>
          !usedWords.has(w.word) &&
          !board.some(
            (b) => w.word.includes(b.kanji.literal) || b.word.word.includes(k.literal)
          )
      );
      if (cands.length === 0) continue;
      const w = pick(cands);
      usedWords.add(w.word);
      board.push({ key: `kanji:${k.literal}`, kanji: k, word: w });
    }
    if (board.length >= 3) boards.push(board);
  }
  return boards;
}

export const toMatchPairs = (board: MatchBoardPair[]): MatchPair[] =>
  board.map((p) => ({
    key: p.key,
    left: { label: p.kanji.literal, sub: p.kanji.meanings[0] },
    right: { label: p.word.word },
  }));

/** Stub question so match results render on the shared ResultsScreen. */
export const matchPairToResultQuestion = (p: MatchBoardPair): QuizQuestion => ({
  id: `m-${p.kanji.literal}`,
  itemKey: p.key,
  modeLabel: MATCH_MODE_LABEL,
  prompt: { main: p.kanji.literal, mainLang: "ja" },
  choices: [{ id: "c0", label: p.word.word, lang: "ja" }],
  correctId: "c0",
  feedback: { ...wordFeedback(p.word), strokeChar: p.kanji.literal },
});
