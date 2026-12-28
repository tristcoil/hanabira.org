// 回す: one quick question from whichever wheel the home wheel lands on.
// Every answer comes from the engine its own wheel uses - conjugate() for
// verbs, the hand-checked counter readings, the sound-family and Mix-ups
// registries - so a spin can never disagree with the tool it points into.
// The sound, Mix-ups and grammar pools are trimmed on the server (pools.ts);
// verbs and counters are small enough to come straight from their modules.

import { VERBS } from "@/app/japanese/conjugation-practice/conjugation";
import { ALL_COUNTERS, AUDIO_DIR, clipId, distractors, rule } from "@/features/counters/counters";
import type { MixupFamily, MixupLevel } from "@/data/mixups/types";
import type { SoundFit } from "@/features/sound-families/types";
import { clipTexts } from "@/features/verb-wheel/clips";
import { TE_ENDINGS, TE_FAMILY, TE_GROUPS, VOWELS, clipFor, groupSound, teFamilyForm, type TeFamily } from "@/features/verb-wheel/wheel";
import type { WheelId } from "./registry";

export type Rand = () => number;

/** A sound-family member, trimmed for the client. */
export interface SoundSpin {
  /** family id (URL segment) */
  id: string;
  /** the sound part as text; null when fonts may lack it (drawn from strokes on its page) */
  glyph: string | null;
  sounds: string[];
  k: string;
  meaning: string;
  on: string[];
  fit: SoundFit;
  word?: { w: string; kana: string; en: string; audio: string };
}

/** A Mix-ups group, trimmed for the client. Members' first senses are distinct. */
export interface MixSpin {
  slug: string;
  family: MixupFamily;
  level: MixupLevel;
  tell: string;
  members: { text: string; reading?: string; meaning: string; audio?: string }[];
}

export interface GrammarSpin {
  slug: string;
  a: string;
  b: string;
  /** The grammar point titles of a and b (grammar-status keys), when the pool carries them. */
  aTitle?: string;
  bTitle?: string;
  exampleA: { jp: string; en: string };
  exampleB: { jp: string; en: string };
  difference: string;
}

export interface SpinPools {
  sounds: SoundSpin[];
  mixups: MixSpin[];
  grammar: GrammarSpin[];
}

export interface SpinQuestion {
  wheel: WheelId;
  /** where a first answer is remembered: the wheels' arcs, the quiz store (済 seals), or nowhere */
  store: "dial" | "quiz" | "none";
  key: string;
  /** "glyph" is set large in Mincho, "word" mid-size, "sentence" as running text */
  prompt: { text: string; lang: "ja" | "en"; size: "glyph" | "word" | "sentence" };
  /** a quiet line under the prompt: what a counter counts, what a kanji means */
  note?: string;
  ask: string;
  /** shown only on request */
  hint?: string;
  choices: string[];
  answer: number;
  explain: string;
  /** the answer at work, shown with the explanation */
  example?: string;
  audio?: string;
  /** the look-alike a wrong pick confused it with is logged against this */
  target?: string;
  /** "kanji" when the target is a character (a kanji look-alike group): its evidence plane */
  targetSubject?: "kanji";
  /** a grammar-pair question: the grammar point it tests (first answers log practice for it) */
  grammarTitle?: string;
  href: string;
  open: string;
}

export const pickOne = <T,>(xs: readonly T[], r: Rand): T => xs[Math.min(xs.length - 1, Math.floor(r() * xs.length))];

export function shuffle<T>(xs: readonly T[], r: Rand): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Weak items come up more often - the same 1.4 - progress weighting as the sprints. */
function weighted<T>(xs: readonly T[], weight: (x: T) => number, r: Rand): T {
  const ws = xs.map((x) => Math.max(0.05, weight(x)));
  let left = r() * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < xs.length; i++) {
    left -= ws[i];
    if (left <= 0) return xs[i];
  }
  return xs[xs.length - 1];
}

/** The answer plus up to three wrong ones, in random order. */
function withChoices(right: string, wrong: string[], r: Rand): { choices: string[]; answer: number } {
  const others = [...new Set(wrong.filter((w) => w && w !== right))].slice(0, 3);
  const choices = shuffle([right, ...others], r);
  return { choices, answer: choices.indexOf(right) };
}

/** Seeded generator for tests and reproducible rounds (mulberry32). */
export function seeded(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Progress = (key: string) => number | undefined;
const none: Progress = () => undefined;

// ---- 動 verbs --------------------------------------------------------------

let verbClips: Set<string> | null = null;
const hasVerbClip = (kana: string) => (verbClips ??= new Set(clipTexts())).has(kana);

export function verbQuestion(r: Rand, progress: Progress = none): SpinQuestion {
  const family: TeFamily = r() < 0.7 ? "te" : "ta";
  const slot = weighted(TE_ENDINGS, (e) => 1.4 - (progress(`te:${family}:${e.ending}`) ?? 0), r);
  const verbs = VERBS.filter((v) => v.type === "godan" && v.kana.endsWith(slot.ending) && !v.except);
  const verb = pickOne(verbs, r);
  const form = teFamilyForm(verb, family);
  const stem = verb.kanji.slice(0, -1);
  const group = TE_GROUPS[slot.group];
  const { choices, answer } = withChoices(
    form.kanji,
    shuffle(TE_GROUPS.filter((g) => g !== group).map((g) => stem + groupSound(g, family)), r),
    r
  );
  const sound = groupSound(group, family);
  const pattern =
    group.endings.length > 1 ? `${group.endings.join("・")} all become ${sound}` : `${group.endings[0]} becomes ${sound}`;
  return {
    wheel: "verbs",
    store: "dial",
    key: `te:${family}:${slot.ending}`,
    prompt: { text: verb.kanji, lang: "ja", size: "glyph" },
    note: verb.meaning,
    ask: family === "te" ? "Its て-form?" : "Its past, the た-form?",
    choices,
    answer,
    explain: `${pattern}: ${verb.kanji} → ${form.kanji}.${slot.ending === "く" ? " The one exception is 行く → 行って." : ""}`,
    example: `${form.kanji} ${form.kana}`,
    audio: hasVerbClip(form.kana) ? clipFor(form.kana) : undefined,
    href: "/japanese/verb-wheel",
    open: "Open the verb wheel",
  };
}

// ---- 数 counting -----------------------------------------------------------

const COUNT_POOL = ALL_COUNTERS.flatMap((c) => c.cells.filter((x) => distractors(c, x).length > 0).map((x) => ({ c, x })));

/** Every slice the verb wheel tests (te/ta/tara/tari by ending, then the
 *  vowel rows) and every counter slice that has a wrong answer to offer -
 *  the denominators of the home wheel's arcs. */
export const VERB_KEYS = [
  ...TE_FAMILY.flatMap((f) => TE_ENDINGS.map((e) => `te:${f.id}:${e.ending}`)),
  ...VOWELS.filter((v) => v.v !== "u").map((v) => `row:${v.v}`),
];
export const COUNT_KEYS = COUNT_POOL.map(({ c, x }) => `counter:${c.id}:${x.n}`);

export function countQuestion(r: Rand, progress: Progress = none): SpinQuestion {
  const { c, x } = weighted(COUNT_POOL, ({ c, x }) => 1.4 - (progress(`counter:${c.id}:${x.n}`) ?? 0), r);
  const { choices, answer } = withChoices(x.kana, shuffle(distractors(c, x), r), r);
  return {
    wheel: "counting",
    store: "dial",
    key: `counter:${c.id}:${x.n}`,
    prompt: { text: `${x.n}${c.glyph}`, lang: "ja", size: "glyph" },
    note: `${c.glyph} counts ${c.gloss}`,
    ask: "How is it read?",
    choices,
    answer,
    explain: rule(c, x),
    audio: `${AUDIO_DIR}/${clipId(c.id, x.n)}.mp3`,
    href: `/japanese/counters/${c.id}?n=${x.n}`,
    open: `Open ${c.glyph} on the counting wheel`,
  };
}

// ---- 声 kanji sounds -------------------------------------------------------

export function soundQuestion(pool: SoundSpin[], r: Rand, progress: Progress = none): SpinQuestion {
  const m = weighted(pool, (s) => 1.4 - (progress(`sound:${s.id}:${s.k}`) ?? 0), r);
  const right = m.on[0];
  const own = new Set(m.on);
  // The family's own sound is the best trap for a member that drifted away
  // from it; then readings from the same family, then from anywhere.
  const family = pool.filter((s) => s.id === m.id).map((s) => s.on[0]);
  const anywhere = shuffle(
    pool.map((s) => s.on[0]),
    r
  );
  const wrong = [...m.sounds, ...shuffle(family, r), ...anywhere].filter((s) => !own.has(s));
  const { choices, answer } = withChoices(right, [...new Set(wrong)], r);
  const part = m.glyph ? `${m.glyph} (${m.sounds.join("/")})` : `a part read ${m.sounds.join("/")}`;
  const explain =
    m.fit === "keeps"
      ? `${m.k} keeps the family sound: it carries ${part}.`
      : m.fit === "shifted"
        ? `${m.k} carries ${part}, but its main reading moved on to ${right}. The family sound survives as a second reading.`
        : `${m.k} carries ${part}, but its sound drifted to ${right}. Worth knowing, so the pattern never misleads you.`;
  return {
    wheel: "sounds",
    store: "dial",
    key: `sound:${m.id}:${m.k}`,
    prompt: { text: m.k, lang: "ja", size: "glyph" },
    note: m.meaning,
    ask: "Its on'yomi?",
    hint: m.glyph ? `Look for ${m.glyph} inside it.` : undefined,
    choices,
    answer,
    explain,
    example: m.word ? `${m.word.w} ${m.word.kana} · ${m.word.en}` : undefined,
    audio: m.word?.audio,
    href: `/kanji/sound-families/${encodeURIComponent(m.id)}?k=${encodeURIComponent(m.k)}`,
    open: "Open its family on the sound wheel",
  };
}

// ---- 似 mix-ups and grammar pairs -------------------------------------------

export function grammarQuestion(pool: GrammarSpin[], r: Rand): SpinQuestion {
  const g = pickOne(pool, r);
  const useA = r() < 0.5;
  const ex = useA ? g.exampleA : g.exampleB;
  const right = useA ? g.a : g.b;
  const { choices, answer } = withChoices(right, [useA ? g.b : g.a], r);
  return {
    wheel: "mixups",
    store: "none",
    key: `grammar:${g.slug}`,
    prompt: { text: ex.en, lang: "en", size: "sentence" },
    ask: "Which pattern says this?",
    choices,
    answer,
    explain: g.difference,
    example: ex.jp,
    href: `/japanese/grammar-compare/${g.slug}`,
    open: "Compare the two side by side",
    ...((useA ? g.aTitle : g.bTitle) ? { grammarTitle: useA ? g.aTitle : g.bTitle } : {}),
  };
}

export function mixupQuestion(pools: SpinPools, level: MixupLevel, r: Rand, toldApart: (slug: string) => boolean = () => false): SpinQuestion {
  if (pools.grammar.length && (r() < 0.25 || !pools.mixups.length)) return grammarQuestion(pools.grammar, r);
  const atLevel = pools.mixups.filter((g) => g.level === level);
  const group = weighted(atLevel.length ? atLevel : pools.mixups, (g) => (toldApart(g.slug) ? 0.5 : 1.4), r);
  const target = pickOne(group.members, r);
  const base = {
    wheel: "mixups" as const,
    store: "quiz" as const,
    key: `mixup:${group.slug}`,
    explain: group.tell,
    audio: target.audio,
    href: `/japanese/mix-ups/${group.slug}`,
    open: "See the difference",
  };
  if (group.family === "dokei") {
    // one spelling, several readings: the meaning picks the reading
    const { choices, answer } = withChoices(
      target.reading!,
      group.members.filter((m) => m !== target).map((m) => m.reading!),
      r
    );
    return { ...base, prompt: { text: target.text, lang: "ja", size: "glyph" }, note: `meaning "${target.meaning}"`, ask: "Read as?", choices, answer };
  }
  const { choices, answer } = withChoices(
    target.text,
    group.members.filter((m) => m !== target).map((m) => m.text),
    r
  );
  return {
    ...base,
    prompt: { text: target.meaning, lang: "en", size: "word" },
    ask: "Which one is it?",
    choices,
    answer,
    target: target.text,
    ...(group.family === "kanji" ? { targetSubject: "kanji" as const } : {}),
    example: target.reading ? `${target.text} ${target.reading}` : undefined,
  };
}

/** A different wheel from last time, so a run of spins visits them all. */
export function nextWheel(r: Rand, last: WheelId | null): WheelId {
  const ids: WheelId[] = ["verbs", "counting", "sounds", "mixups"];
  return pickOne(
    ids.filter((w) => w !== last),
    r
  );
}
