// Question generation for the JLPT vocab quiz - the 語彙 half of 文字・語彙.
// Character questions (漢字読み, 表記) live in the kanji quiz; this page drills
// word knowledge: monolingual definitions, paraphrase and listening.

import { QuizChoice, QuizFeedback, QuizQuestion } from "@/components/quiz/types";
import { MasteryEntry, firstTry, isMasteredEntry } from "@/components/quiz/useQuizStore";
import { VocabItem, kanjiChars } from "./vocabData";

export type VocabQuizMode = "definition" | "reverse" | "listening" | "cloze" | "synonym" | "typed";
export type SessionMode = VocabQuizMode | "mixed" | "match" | "exam";

export const MODE_LABELS: Record<VocabQuizMode, string> = {
  definition: "定義",
  // Word → its definition. Not 言い換え: on the JLPT that is sentence paraphrase.
  reverse: "意味選び",
  listening: "聴解",
  cloze: "文脈規定",
  synonym: "類義語",
  typed: "書き取り",
};

export interface GenContext {
  /** The selected 100-word batch - also the distractor pool. */
  batchItems: VocabItem[];
}

const shuffle = <T,>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/**
 * Smart Mix target selection: SRS-due words first, then most-missed weak
 * words, then unseen ones, then the rest. Mirrors the kanji quiz heuristic
 * with an extra due-priority tier from the f-api review queue.
 */
export function pickWeakest(
  pool: VocabItem[],
  mastery: Record<string, MasteryEntry>,
  n: number,
  dueWords?: Set<string>
): VocabItem[] {
  const scored = pool.map((it) => {
    const m = mastery[`word:${it.word}`];
    const ft = firstTry(m);
    return {
      it,
      attempts: ft.seen,
      correct: ft.correct,
      wrong: ft.wrong,
      mastered: isMasteredEntry(m),
      due: dueWords?.has(it.word) ?? false,
    };
  });
  const due = scored.filter((s) => s.due);
  const weak = scored
    .filter((s) => !s.due && s.attempts > 0 && !s.mastered)
    .sort((a, b) => b.wrong - a.wrong || a.correct - b.correct);
  const fresh = shuffle(scored.filter((s) => !s.due && s.attempts === 0));
  const picked: VocabItem[] = [];
  const seen = new Set<string>();
  for (const s of [...due, ...weak, ...fresh, ...shuffle(scored)]) {
    if (picked.length >= n) break;
    if (seen.has(s.it.word)) continue;
    seen.add(s.it.word);
    picked.push(s.it);
  }
  return picked;
}

/**
 * Leech selection: words the learner keeps missing - SRS leeches from the
 * f-api review queue plus local cards with 3+ wrong answers, most-wrong first.
 */
export function pickLeeches(
  pool: VocabItem[],
  mastery: Record<string, MasteryEntry>,
  n: number,
  srsLeeches?: Set<string>
): VocabItem[] {
  return pool
    .map((it) => {
      const m = mastery[`word:${it.word}`];
      return { it, wrong: firstTry(m).wrong, mastered: isMasteredEntry(m), srs: srsLeeches?.has(it.word) ?? false };
    })
    // A word mastered since its misses has stopped being a leech.
    .filter((s) => s.srs || (s.wrong >= 3 && !s.mastered))
    .sort((a, b) => Number(b.srs) - Number(a.srs) || b.wrong - a.wrong)
    .slice(0, n)
    .map((s) => s.it);
}

// ---------------------------------------------------------------------------
// Distractor ranking - same-batch words scored by confusability with the
// answer: shared kanji > shared reading start > same ending (word class) >
// overlapping English gloss.
// ---------------------------------------------------------------------------

const englishTokens = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((t) => t.length > 3)
  );

function confusability(target: VocabItem, candidate: VocabItem): number {
  let score = 0;
  const targetKanji = new Set(kanjiChars(target.word));
  for (const ch of kanjiChars(candidate.word)) {
    if (targetKanji.has(ch)) score += 3;
  }
  if (candidate.kana[0] === target.kana[0]) score += 2;
  if (candidate.word.slice(-1) === target.word.slice(-1)) score += 1;
  const tTokens = englishTokens(target.english);
  for (const tok of englishTokens(candidate.english)) {
    if (tTokens.has(tok)) score += 2;
  }
  return score;
}

export type WordClass = "verb" | "iadj" | "other";

/**
 * Coarse part of speech from the Tanos gloss and spelling. Tanos has no POS
 * field; "to …" glosses (after tags like "(humble)") are verbs, い-final
 * words are mostly i-adjectives. Only used to *prefer* distractors.
 */
export function wordClass(it: VocabItem): WordClass {
  if (/^(\([^)]*\)\s*)*to\s/i.test(it.english.trim())) return "verb";
  if (it.word.endsWith("い") && it.kana.endsWith("い")) return "iadj";
  return "other";
}

/** Candidates of the target's word class when there are at least `n`, else all - grammar alone must not give the answer away. */
const sameClassFirst = (target: VocabItem, candidates: VocabItem[], n: number) => {
  const cls = wordClass(target);
  const same = candidates.filter((it) => wordClass(it) === cls);
  return same.length >= n ? same : candidates;
};

/**
 * Pick `n` distractor items for `target`: same word class when the pool
 * allows, ranked by confusability, then sampled from the top so rounds
 * don't repeat identical choice sets.
 */
export function distractorItems(
  target: VocabItem,
  pool: VocabItem[],
  n: number,
  needDefinition: boolean
): VocabItem[] {
  const candidates = pool.filter(
    (it) =>
      it.word !== target.word &&
      it.english !== target.english &&
      // a choice word visible inside the prompt definition is an elimination cue
      !target.definitionJp?.includes(it.word) &&
      // …as is a choice definition that mentions the prompt word (reverse mode)
      (!needDefinition || (!!it.definitionJp && !it.definitionJp.includes(target.word)))
  );
  const ranked = sameClassFirst(target, candidates, n)
    .map((it) => ({ it, score: confusability(target, it) }))
    .sort((a, b) => b.score - a.score)
    .map((r) => r.it);
  return shuffle(ranked.slice(0, Math.max(n * 2, 8))).slice(0, n);
}

// ---------------------------------------------------------------------------
// Generators
// ---------------------------------------------------------------------------

const toChoices = (
  labels: string[],
  correctLabel: string,
  lang: "ja" | "en",
  /** Batch items by label: a wrong pick is explained with its meaning. */
  items?: VocabItem[],
  /** Labels are definitions, not words (意味選び): gloss names the word instead. */
  definitions = false
): { choices: QuizChoice[]; correctId: string } => {
  const byLabel = new Map((items ?? []).map((it) => [definitions ? it.definitionJp ?? "" : it.word, it]));
  const choices = shuffle(labels).map((label, i) => {
    const it = byLabel.get(label);
    return {
      id: `c${i}`,
      label,
      lang,
      gloss: it ? (definitions ? `the definition of ${it.word}` : it.english) : undefined,
    };
  });
  const correctId = choices.find((c) => c.label === correctLabel)!.id;
  return { choices, correctId };
};

export const feedbackFor = (item: VocabItem): QuizFeedback => ({
  title: item.word,
  titleSub: item.word === item.kana ? undefined : item.readings.join("・") || item.kana,
  meaning: item.english,
  example: item.exampleJp ? { jp: item.exampleJp, en: item.exampleEn, highlight: item.word } : undefined,
  audioSrc: item.audioSrc,
  kanjiLinks: kanjiChars(item.word),
  wordWebHref: `/word-relations?word=${encodeURIComponent(item.word)}&language=Japanese`,
});

function genDefinition(target: VocabItem, ctx: GenContext): QuizQuestion | null {
  if (!target.definitionJp) return null;
  const distractors = distractorItems(target, ctx.batchItems, 3, false);
  if (distractors.length < 3) return null;
  const { choices, correctId } = toChoices(
    [target.word, ...distractors.map((d) => d.word)],
    target.word,
    "ja",
    ctx.batchItems
  );
  return {
    id: "",
    itemKey: `word:${target.word}`,
    modeLabel: MODE_LABELS.definition,
    prompt: {
      main: target.definitionJp,
      mainLang: "ja",
      hint: target.definitionEn,
    },
    choices,
    correctId,
    feedback: feedbackFor(target),
  };
}

function genReverse(target: VocabItem, ctx: GenContext): QuizQuestion | null {
  if (!target.definitionJp) return null;
  const distractors = distractorItems(target, ctx.batchItems, 3, true);
  if (distractors.length < 3) return null;
  const { choices, correctId } = toChoices(
    [target.definitionJp, ...distractors.map((d) => d.definitionJp!)],
    target.definitionJp,
    "ja",
    ctx.batchItems,
    true
  );
  return {
    id: "",
    itemKey: `word:${target.word}`,
    modeLabel: MODE_LABELS.reverse,
    prompt: {
      main: target.word,
      mainLang: "ja",
      sub: target.kana,
      hint: target.english,
    },
    choices,
    correctId,
    feedback: feedbackFor(target),
  };
}

function genListening(target: VocabItem, ctx: GenContext): QuizQuestion | null {
  if (!target.audioSrc) return null;
  const distractors = distractorItems(target, ctx.batchItems, 3, false);
  if (distractors.length < 3) return null;
  const { choices, correctId } = toChoices(
    [target.word, ...distractors.map((d) => d.word)],
    target.word,
    "ja",
    ctx.batchItems
  );
  return {
    id: "",
    itemKey: `word:${target.word}`,
    modeLabel: MODE_LABELS.listening,
    prompt: {
      main: target.word, // never rendered - audio prompt replaces it
      mainLang: "ja",
      audioSrc: target.audioSrc,
      hint: target.english,
    },
    choices,
    correctId,
    feedback: feedbackFor(target),
  };
}

/**
 * 書き取り - production: see the meaning, type the word. Any batch word with
 * the same gloss is accepted too (two spellings of "to meet" are both right).
 */
function genTyped(target: VocabItem, ctx: GenContext): QuizQuestion | null {
  if (target.readings.length === 0 || !target.english) return null;
  const accept = new Set<string>([target.word, ...target.readings]);
  for (const it of ctx.batchItems) {
    if (it.english === target.english) [it.word, ...it.readings].forEach((a) => accept.add(a));
  }
  const first = target.readings[0];
  return {
    id: "",
    itemKey: `word:${target.word}`,
    modeLabel: MODE_LABELS.typed,
    prompt: {
      main: target.english,
      mainLang: "en",
      sub: "Type the Japanese word",
      hint: `${first[0]}${"・".repeat(Math.max(first.length - 1, 0))} (${first.length} kana)`,
    },
    choices: [{ id: "c0", label: target.word === first ? first : `${target.word} (${first})`, lang: "ja" }],
    correctId: "c0",
    typed: { accept: [...accept] },
    feedback: feedbackFor(target),
  };
}

// ---------------------------------------------------------------------------
// 文脈規定 cloze - the generated example sentence with the word blanked out.
// ---------------------------------------------------------------------------

/** Family terms: any of them fits "＿＿は東京で働いています". */
const KIN = new Set(
  "兄 姉 弟 妹 父 母 祖父 祖母 兄弟 姉妹 両親 家族 息子 娘 夫 妻 主人 家内 子供 子ども お兄さん お姉さん 弟さん 妹さん お父さん お母さん おじいさん おばあさん おじさん おばさん".split(" ")
);

function genCloze(target: VocabItem, ctx: GenContext): QuizQuestion | null {
  const sentence = target.exampleJp;
  if (!sentence) return null;
  // The word must stand alone, once: blanking 上 inside 上着 leaves "＿着".
  const at = sentence.indexOf(target.word);
  const kanjiRe = /[\u3400-\u9fff々]/;
  if (
    at < 0 ||
    sentence.indexOf(target.word, at + 1) >= 0 ||
    kanjiRe.test(sentence[at - 1] ?? "") ||
    kanjiRe.test(sentence[at + target.word.length] ?? "")
  )
    return null;
  // Choices visible inside the sentence would be elimination cues (and a
  // second blank candidate) - exclude them. So are words that could also fill
  // the blank: shared glosses (工業 / 産業) and family terms (姉 / 兄 / 妹).
  const pool = ctx.batchItems.filter(
    (it) =>
      !sentence.includes(it.word) &&
      glossOverlap(it, target) === 0 &&
      !(KIN.has(it.word) && KIN.has(target.word))
  );
  const distractors = distractorItems(target, pool, 3, false);
  if (distractors.length < 3) return null;
  const { choices, correctId } = toChoices(
    [target.word, ...distractors.map((d) => d.word)],
    target.word,
    "ja",
    ctx.batchItems
  );
  return {
    id: "",
    itemKey: `word:${target.word}`,
    modeLabel: MODE_LABELS.cloze,
    prompt: {
      main: sentence.replace(target.word, "＿＿＿"),
      mainLang: "ja",
      hint: target.exampleEn,
    },
    choices,
    correctId,
    // feedbackFor already shows this sentence (word highlighted + translation).
    feedback: feedbackFor(target),
  };
}

// ---------------------------------------------------------------------------
// 類義語 synonym - pick the closest-meaning same-level word. Pairs are
// derived from English gloss token overlap; word-family pairs (青/青い) are
// excluded, and distractors share no gloss token with either side.
// ---------------------------------------------------------------------------

const GLOSS_STOPWORDS = new Set([
  "something",
  "someone",
  "thing",
  "things",
  "person",
  "with",
  "from",
  "into",
  "over",
  "that",
  "this",
  "one's",
  "being",
  "make",
  "take",
  // Relational/positional qualifiers: sharing one of these does NOT make two
  // words synonyms (兄 "older brother" vs 姉 "older sister"、あの "that over
  // there" vs あそこ "over there").
  "older",
  "younger",
  "brother",
  "sister",
  "father",
  "mother",
  "there",
  "here",
  "front",
  "behind",
  "before",
  "after",
  "humble",
  "honorific",
  "polite",
  // Numbers and ordinals: 五日 "five days" and 五つ "five" are not synonyms.
  "first",
  "second",
  "third",
  "four",
  "five",
  "seven",
  "eight",
  "nine",
  "counter",
  // Temporal anchors shared by different calendar words.
  "today",
  "tomorrow",
  "yesterday",
  "morning",
  "evening",
  "night",
  "month",
  "week",
  "year",
  "many",
  "much",
]);

const glossTokens = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/\(.*?\)/g, " ")
      .split(/[^a-z']+/)
      .filter((t) => t.length > 3 && !GLOSS_STOPWORDS.has(t))
  );

const glossOverlap = (a: VocabItem, b: VocabItem): number => {
  const ta = glossTokens(a.english);
  let n = 0;
  for (const tok of glossTokens(b.english)) if (ta.has(tok)) n++;
  return n;
};

const isWordFamily = (a: VocabItem, b: VocabItem) =>
  a.word.includes(b.word) ||
  b.word.includes(a.word) ||
  a.kana.includes(b.kana) ||
  b.kana.includes(a.kana);

/** Gloss-overlap pairs that are not synonyms (checked by hand). */
const NOT_SYNONYMS = new Set(
  [
    ["どうしても", "ところで"],
    ["高校生", "高等学校"],
    ["隠れる", "覆う"],
    ["学問", "学習"],
    ["商売", "職業"],
  ].flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`])
);

function findSynonym(target: VocabItem, pool: VocabItem[]): VocabItem | null {
  let best: VocabItem | null = null;
  let bestScore = 0;
  for (const it of pool) {
    if (it.word === target.word || isWordFamily(it, target) || NOT_SYNONYMS.has(`${target.word}|${it.word}`)) continue;
    const score = glossOverlap(target, it);
    if (score > bestScore) {
      best = it;
      bestScore = score;
    }
  }
  // A single shared content token is far too weak to assert synonymy (it
  // produced pairs like 兄→姉) - demand at least two overlapping tokens.
  return bestScore >= 2 ? best : null;
}

export const synonymAvailable = (items: VocabItem[]): boolean =>
  items.some((it) => findSynonym(it, items) !== null);

function genSynonym(target: VocabItem, ctx: GenContext): QuizQuestion | null {
  const answer = findSynonym(target, ctx.batchItems);
  if (!answer) return null;
  // Distractors must be clearly non-synonymous with both sides.
  const candidates = ctx.batchItems.filter(
    (it) =>
      it.word !== target.word &&
      it.word !== answer.word &&
      !isWordFamily(it, target) &&
      glossOverlap(it, target) === 0 &&
      glossOverlap(it, answer) === 0
  );
  if (candidates.length < 3) return null;
  const ranked = sameClassFirst(target, candidates, 3)
    .map((it) => ({ it, score: confusability(target, it) }))
    .sort((a, b) => b.score - a.score)
    .map((r) => r.it);
  const distractors = shuffle(ranked.slice(0, 8)).slice(0, 3);
  const { choices, correctId } = toChoices(
    [answer.word, ...distractors.map((d) => d.word)],
    answer.word,
    "ja",
    ctx.batchItems
  );
  return {
    id: "",
    itemKey: `word:${target.word}`,
    modeLabel: MODE_LABELS.synonym,
    prompt: {
      main: target.word,
      mainLang: "ja",
      sub: "意味がいちばん近い言葉は？",
      hint: target.english,
    },
    choices,
    correctId,
    feedback: {
      ...feedbackFor(target),
      examples: [
        {
          word: answer.word,
          reading: answer.kana,
          english: answer.english,
          audioSrc: answer.audioSrc,
        },
      ],
    },
  };
}

const GENERATORS: Record<
  VocabQuizMode,
  (t: VocabItem, ctx: GenContext) => QuizQuestion | null
> = {
  definition: genDefinition,
  reverse: genReverse,
  listening: genListening,
  cloze: genCloze,
  synonym: genSynonym,
  typed: genTyped,
};

const MIXED_CYCLE: VocabQuizMode[] = [
  "definition",
  "cloze",
  "listening",
  "reverse",
  "synonym",
];

/**
 * Build a session of `count` questions over the selected batch.
 * `targets` overrides the target pool (used for "retry misses").
 */
export function generateSession(
  ctx: GenContext,
  mode: Exclude<SessionMode, "match" | "exam">,
  count: number,
  targets?: VocabItem[]
): QuizQuestion[] {
  const questions: QuizQuestion[] = [];
  const pool = shuffle(targets && targets.length > 0 ? targets : ctx.batchItems);
  let cycleIdx = 0;
  for (let i = 0; questions.length < count && i < count * 4; i++) {
    const target = pool[i % pool.length];
    const wanted: VocabQuizMode[] =
      mode === "mixed"
        ? [MIXED_CYCLE[cycleIdx % MIXED_CYCLE.length], ...MIXED_CYCLE]
        : [mode];
    for (const m of wanted) {
      const q = GENERATORS[m](target, ctx);
      if (q) {
        q.id = `q${questions.length}-${target.word}-${m}`;
        questions.push(q);
        cycleIdx++;
        break;
      }
    }
  }
  return questions;
}
