// Server-side: the question pools for 回す, trimmed from registries that are
// too big to ship to the browser whole (soundFamilies.json is ~340 KB, the
// Mix-ups generated facts ~11k lines). Served prerendered by
// /api/wheels/pools; import from route handlers and tests only.

import fs from "fs";
import path from "path";
import { FAMILIES } from "@/features/sound-families/data";
import type { SoundMember } from "@/features/sound-families/types";
import { MIXUP_GROUPS, MIXUP_LEVELS, levelOf, wordClipOf } from "@/features/mixups/data";
import type { MixupLevel } from "@/data/mixups/types";
import type { GrammarSpin, MixSpin, SoundSpin, SpinPools } from "./spin";

/** The levels a learner meets first; rarer kanji stay on their own wheel. */
const COMMON = ["N5", "N4", "N3"];

/** First sense, without JMdict's "(1)" numbering. */
const firstSense = (meaning: string) => meaning.split(/[,;]/)[0].replace(/^\(\d+\)\s*/, "").trim();

/** A common word where the member is read with its on'yomi (the build marks
 *  that spot as `hl`) - 晴天 for 晴, never a kun word like 晴れ or ateji like 如何. */
function exampleWord(m: SoundMember) {
  const rank = (l?: string) => (l ? COMMON.indexOf(l) : -1);
  return m.words
    .filter((w) => w.hl && rank(w.level) >= 0)
    .sort((a, b) => rank(a.level) - rank(b.level) || Number(!a.audio) - Number(!b.audio))[0];
}

export function soundPool(): SoundSpin[] {
  return FAMILIES.flatMap((f) =>
    f.members
      .filter((m) => m.level && COMMON.includes(m.level) && m.on.length > 0)
      .map((m) => {
        const w = exampleWord(m);
        return {
          id: f.id,
          glyph: f.strokes ? null : f.glyph,
          sounds: f.sounds,
          k: m.k,
          meaning: firstSense(m.meaning),
          on: m.on,
          fit: m.fit,
          ...(w ? { word: { w: w.w, kana: w.kana, en: firstSense(w.en), audio: w.audio ?? `/d-api/v1/audio/v_${encodeURIComponent(w.w)}.mp3` } } : {}),
        };
      })
  );
}

export function mixupPool(): MixSpin[] {
  return MIXUP_GROUPS.flatMap((g) => {
    const members = g.members.map((m) => ({
      text: m.text,
      ...(m.reading ? { reading: m.reading } : {}),
      meaning: firstSense(m.meaning),
      ...(wordClipOf(m) ? { audio: wordClipOf(m) } : {}),
    }));
    // A question needs one right answer: the meanings (or, for 読, the
    // readings) that tell the members apart must not repeat.
    const keys = g.family === "dokei" ? members.map((m) => m.reading ?? "") : members.map((m) => m.meaning.toLowerCase());
    if (keys.some((k) => !k) || new Set(keys).size !== keys.length) return [];
    return [{ slug: g.slug, family: g.family, level: levelOf(g), tell: g.tell, members }];
  });
}

export function grammarPool(): GrammarSpin[] {
  try {
    const file = path.join(process.cwd(), "content", "grammar_comparisons_japanese.json");
    const all = JSON.parse(fs.readFileSync(file, "utf8")) as {
      slug: string;
      a: { term: string; title?: string };
      b: { term: string; title?: string };
      difference: string;
      exampleA: { jp: string; en: string };
      exampleB: { jp: string; en: string };
    }[];
    // The point titles key grammar practice evidence (logGrammarPractice) to the right card.
    return all.map((c) => ({ slug: c.slug, a: c.a.term, b: c.b.term, aTitle: c.a.title, bTitle: c.b.title, exampleA: c.exampleA, exampleB: c.exampleB, difference: c.difference }));
  } catch {
    return [];
  }
}

export const spinPools = (): SpinPools => ({ sounds: soundPool(), mixups: mixupPool(), grammar: grammarPool() });

/** Mix-ups group slugs per level, for the "told apart" arc on the home wheel. */
export function mixupSlugsByLevel(): Record<MixupLevel, string[]> {
  return Object.fromEntries(MIXUP_LEVELS.map((l) => [l, MIXUP_GROUPS.filter((g) => levelOf(g) === l).map((g) => g.slug)])) as Record<
    MixupLevel,
    string[]
  >;
}
