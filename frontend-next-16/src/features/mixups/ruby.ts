// Bracket-ruby helpers for Mix-ups sentences ("箸[はし]で食[た]べます") -
// the same notation the quiz engine's <Furi> renders. Pure: used by the build
// validator (scripts/confusables/build-mixups.mts) and the question builder.

const RUN_RE = /([一-龯㐀-䶿々]+)\[([^\]]+)\]/g;
const KANJI_RE = /[一-龯㐀-䶿々]/;

export interface RubyRun {
  kanji: string;
  reading: string;
  /** Offset of the run in the ruby string */
  index: number;
}

export const stripRuby = (jp: string): string => jp.replace(/\[[^\]]*\]/g, "");

/** Every annotated kanji run, in order. */
export const rubyRuns = (jp: string): RubyRun[] =>
  [...jp.matchAll(RUN_RE)].map((m) => ({ kanji: m[1], reading: m[2], index: m.index ?? 0 }));

/** Kanji that appear outside any annotation (the build rejects these). */
export function bareKanji(jp: string): string[] {
  return [...jp.replace(RUN_RE, "")].filter((ch) => KANJI_RE.test(ch));
}

/** The sentence read aloud in kana (each run replaced by its reading). */
export const kanaOf = (jp: string): string => jp.replace(RUN_RE, (_, _k, r) => r);

/**
 * Where a word sits in an annotated sentence. `surface` is the form used in
 * that sentence (defaults to the dictionary form): 起こる → "起こりました".
 * Returns the annotated span ("起[お]こりました") and its kana ("おこりました"),
 * or null when the word's shape is unsupported (kanji on both sides of kana)
 * or the surface doesn't start with the word's stem.
 */
export function surfaceSpan(
  text: string,
  reading: string,
  surface: string = text
): { ruby: string; kana: string } | null {
  // Kana-only words (おばさん, ビール) carry no annotation - the span is the surface itself.
  if (!KANJI_RE.test(text)) {
    return surface.startsWith(text.slice(0, Math.max(1, text.length - 1))) ? { ruby: surface, kana: surface } : null;
  }
  const m = text.match(/^([ぁ-ゖー]*)([一-龯㐀-䶿々]+)([ぁ-ゖー]*)$/);
  if (!m) return null;
  const [, pre, run, tail] = m;
  if (!reading.startsWith(pre) || !reading.endsWith(tail)) return null;
  const core = reading.slice(pre.length, reading.length - tail.length);
  const stem = pre + run;
  if (!core || !surface.startsWith(stem)) return null;
  const rest = surface.slice(stem.length);
  return { ruby: `${pre}${run}[${core}]${rest}`, kana: `${pre}${core}${rest}` };
}

/**
 * The sentence with the target's span replaced by 「replacement」 (question
 * prompts), keeping every other reading annotated. Null when the span is not
 * in the sentence.
 */
export function replaceSpan(jp: string, span: { ruby: string }, replacement: string): string | null {
  return jp.includes(span.ruby) ? jp.replace(span.ruby, `「${replacement}」`) : null;
}
