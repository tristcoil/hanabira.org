import { SENTENCE_FURIGANA } from "@/content/curriculum/lessons/furigana";
import { SENTENCE_AUDIO } from "@/content/curriculum/lessons/sentence-audio";

// Furigana lookup for guided-lesson sentences.
//
// The path teaches 38 kanji but drills sentences containing ~259, so a learner
// fresh out of the kana course cannot read the sentence they are being tested
// on. Readings are pre-generated (see the map's header) rather than fetched, so
// the drill never waits on the network.
//
// The renderer lives in components/quiz/Furi - keeping it separate keeps this
// 44 KB map out of the quiz pages that don't use the guided path.

/**
 * Readings fetched at runtime for sentences the pre-built map has never seen -
 * the grammar reference DB's own examples (see liveFurigana.ts). Consulted
 * after the hand-checked map, so authored sentences never change.
 */
const LIVE_FURIGANA = new Map<string, string>();
export const rememberRuby = (text: string, ruby: string): void => {
  LIVE_FURIGANA.set(text, ruby);
};
export const hasRuby = (text: string): boolean => text in SENTENCE_FURIGANA || LIVE_FURIGANA.has(text);

/** Audio clip for an authored sentence, when one was generated. */
export const sentenceAudio = (text: string): string | undefined =>
  SENTENCE_AUDIO[text.trim()];

/**
 * Annotated form of an authored sentence, or undefined when we have none.
 * Cloze prompts carry a ＿＿＿ blank, so they are looked up piece by piece.
 */
export function rubyText(text: string): string | undefined {
  const direct = SENTENCE_FURIGANA[text] ?? LIVE_FURIGANA.get(text);
  if (direct) return direct;
  if (text.includes("＿＿＿")) {
    const parts = text.split("＿＿＿");
    if (parts.some((p) => SENTENCE_FURIGANA[p])) {
      return parts.map((p) => SENTENCE_FURIGANA[p] ?? p).join("＿＿＿");
    }
  }
  return undefined;
}

const KANJI = /[一-龯々]/;
const KANJI_RUN = /[一-龯々]+|[^一-龯々]+/g;

/**
 * Bracket ruby for a single vocabulary word from its kana reading, with the
 * okurigana left bare: 食べる / たべる → 食[た]べる, 見に行く / みにいく →
 * 見[み]に行[い]く. Undefined when the word has no kanji or will not split, so
 * the caller keeps showing the plain kana line.
 */
export function wordRuby(word: string, kana: string): string | undefined {
  if (!kana || !KANJI.test(word)) return undefined;
  const runs = word.match(KANJI_RUN) ?? [];
  if (runs.length > 1) {
    let rest = kana;
    let out = "";
    let ok = true;
    for (let i = 0; i < runs.length && ok; i++) {
      const run = runs[i];
      if (!KANJI.test(run)) {
        if (rest.startsWith(run)) {
          out += run;
          rest = rest.slice(run.length);
        } else ok = false;
        continue;
      }
      const next = runs[i + 1];
      if (next === undefined) {
        if (rest) out += `${run}[${rest}]`;
        else ok = false;
        rest = "";
      } else {
        const at = rest.indexOf(next, 1);
        if (at <= 0) ok = false;
        else {
          out += `${run}[${rest.slice(0, at)}]`;
          rest = rest.slice(at);
        }
      }
    }
    if (ok && !rest) return out;
  }
  // Whole-word peel: shared kana at either end is okurigana / a prefix.
  let w = word;
  let r = kana;
  let suffix = "";
  let prefix = "";
  while (w && r && w.at(-1) === r.at(-1) && !KANJI.test(w.at(-1)!)) {
    suffix = w.at(-1)! + suffix;
    w = w.slice(0, -1);
    r = r.slice(0, -1);
  }
  while (w && r && w[0] === r[0] && !KANJI.test(w[0])) {
    prefix += w[0];
    w = w.slice(1);
    r = r.slice(1);
  }
  if (!w || !r || w === r || !KANJI.test(w)) return undefined;
  return `${prefix}${w}[${r}]${suffix}`;
}
