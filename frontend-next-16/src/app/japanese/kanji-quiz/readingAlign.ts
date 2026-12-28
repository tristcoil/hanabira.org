// Splits a word's reading across its kanji (外国人 → 外 がい · 国 こく · 人 じん)
// from kanjidic readings, allowing rendaku (ほん → ぼん/ぽん), sokuon (がく →
// がっ) and 々. A word that will not split - 今日, 大人, 二十歳 - has a
// special reading, so it does not test (or credit) any single kanji.

import { KanjiInfo, kataToHira } from "./kanjiData";

const VOICED: Record<string, string[]> = {
  か: ["が"], き: ["ぎ"], く: ["ぐ"], け: ["げ"], こ: ["ご"],
  さ: ["ざ"], し: ["じ"], す: ["ず"], せ: ["ぜ"], そ: ["ぞ"],
  た: ["だ"], ち: ["ぢ", "じ"], つ: ["づ", "ず"], て: ["で"], と: ["ど"],
  は: ["ば", "ぱ"], ひ: ["び", "ぴ"], ふ: ["ぶ", "ぷ"], へ: ["べ", "ぺ"], ほ: ["ぼ", "ぽ"],
};

const variantCache = new Map<string, string[]>();

/** Every surface form a kanji's readings can take inside a word, longest first. */
function variants(k: KanjiInfo): string[] {
  const hit = variantCache.get(k.literal);
  if (hit) return hit;
  const base = new Set<string>();
  for (const r of k.onReadings) base.add(kataToHira(r));
  for (const r of k.kunReadings) {
    const clean = r.replace(/-/g, "");
    const stem = clean.split(".")[0];
    if (stem) base.add(stem);
    base.add(clean.replace(".", ""));
  }
  const out = new Set<string>();
  for (const r of base) {
    if (!r) continue;
    const forms = [r];
    if (r.length >= 2 && "つちくき".includes(r[r.length - 1])) forms.push(r.slice(0, -1) + "っ");
    for (const f of forms) {
      out.add(f);
      for (const v of VOICED[f[0]] ?? []) out.add(v + f.slice(1));
    }
  }
  const list = [...out].sort((a, b) => b.length - a.length);
  variantCache.set(k.literal, list);
  return list;
}

export interface ReadingSegment {
  ch: string;
  reading: string;
}

const alignCache = new Map<string, ReadingSegment[] | null>();
const isKanji = (ch: string) => /[㐀-鿿々]/.test(ch);

/** Per-kanji readings for `word` read as `kana`, or null when it will not split. */
export function alignReading(
  word: string,
  kana: string,
  byLiteral: Map<string, KanjiInfo>
): ReadingSegment[] | null {
  const key = `${word}|${kana}`;
  if (alignCache.has(key)) return alignCache.get(key)!;
  const chars = [...word];
  const go = (i: number, pos: number, prev: string | null): ReadingSegment[] | null => {
    if (i === chars.length) return pos === kana.length ? [] : null;
    const ch = chars[i];
    if (!isKanji(ch)) {
      const h = kataToHira(ch);
      return kana.startsWith(h, pos) ? go(i + 1, pos + h.length, null) : null;
    }
    const literal = ch === "々" ? prev : ch;
    const info = literal ? byLiteral.get(literal) : undefined;
    if (!info || !literal) return null;
    for (const r of variants(info)) {
      if (!kana.startsWith(r, pos)) continue;
      const rest = go(i + 1, pos + r.length, literal);
      if (rest) return [{ ch, reading: r }, ...rest];
    }
    return null;
  };
  const result = go(0, 0, null);
  alignCache.set(key, result);
  return result;
}
