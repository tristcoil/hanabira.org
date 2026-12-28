/**
 * How a Japanese learner wants readings shown on the guided path: furigana
 * (kana above the kanji, the default) or romaji (Latin letters under the
 * sentence). Chosen once in the /start wizard; stored in this browser.
 */

import { useEffect, useState } from "react";

export type ReadingPref = "furigana" | "romaji";

const KEY = "learn-reading-pref";

export function getReadingPref(): ReadingPref {
  if (typeof window === "undefined") return "furigana";
  try {
    return window.localStorage.getItem(KEY) === "romaji" ? "romaji" : "furigana";
  } catch {
    return "furigana";
  }
}

export function setReadingPref(pref: ReadingPref): void {
  try {
    window.localStorage.setItem(KEY, pref);
  } catch {
    // storage unavailable - the default (furigana) applies
  }
}

/** The stored choice, read after mount so server and first client render agree. */
export function useReadingPref(): ReadingPref {
  const [pref, setPref] = useState<ReadingPref>("furigana");
  useEffect(() => setPref(getReadingPref()), []);
  return pref;
}

// ---------------------------------------------------------------------------
// kana -> romaji (Hepburn)
// ---------------------------------------------------------------------------

const BASE: Record<string, string> = {
  あ: "a", い: "i", う: "u", え: "e", お: "o",
  か: "ka", き: "ki", く: "ku", け: "ke", こ: "ko",
  さ: "sa", し: "shi", す: "su", せ: "se", そ: "so",
  た: "ta", ち: "chi", つ: "tsu", て: "te", と: "to",
  な: "na", に: "ni", ぬ: "nu", ね: "ne", の: "no",
  は: "ha", ひ: "hi", ふ: "fu", へ: "he", ほ: "ho",
  ま: "ma", み: "mi", む: "mu", め: "me", も: "mo",
  や: "ya", ゆ: "yu", よ: "yo",
  ら: "ra", り: "ri", る: "ru", れ: "re", ろ: "ro",
  わ: "wa", を: "o", ん: "n",
  が: "ga", ぎ: "gi", ぐ: "gu", げ: "ge", ご: "go",
  ざ: "za", じ: "ji", ず: "zu", ぜ: "ze", ぞ: "zo",
  だ: "da", ぢ: "ji", づ: "zu", で: "de", ど: "do",
  ば: "ba", び: "bi", ぶ: "bu", べ: "be", ぼ: "bo",
  ぱ: "pa", ぴ: "pi", ぷ: "pu", ぺ: "pe", ぽ: "po",
  ゔ: "vu",
};
/** Left in the kana text where a kanji word stood (see kanaFromRuby). */
const KANJI_MARK = "\u200b";
const SMALL_Y: Record<string, string> = { ゃ: "a", ゅ: "u", ょ: "o" };
const SMALL_VOWEL: Record<string, string> = { ぁ: "a", ぃ: "i", ぅ: "u", ぇ: "e", ぉ: "o" };
const MACRON: Record<string, string> = { a: "ā", i: "ī", u: "ū", e: "ē", o: "ō" };

const toHiragana = (s: string) =>
  s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

/** Words whose は is part of the word, not the topic particle. */
const WA_AFTER = ["さん", "これ", "それ", "あれ", "ここ", "そこ", "あそこ", "どれ", "だれ", "なに", "です", "ます", "ない", "から", "まで", "ちゃん", "くん"];

/**
 * Hepburn romaji for kana text. は is read "wa" when it follows a kanji, a
 * katakana word or a common word ending (さんは, これは) - the topic particle -
 * and を is always "o". Best effort: it works from readings, not from a parse.
 */
export function kanaToRomaji(input: string): string {
  const text = toHiragana(input);
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === "っ") {
      const rest = kanaToRomaji(text.slice(i + 1));
      out += rest.startsWith("ch") ? "t" : rest[0] && /[a-z]/.test(rest[0]) ? rest[0] : "";
      continue;
    }
    if (ch === "ー") {
      const last = out[out.length - 1];
      if (last && MACRON[last]) out = out.slice(0, -1) + MACRON[last];
      continue;
    }
    if (ch === KANJI_MARK) continue;
    if (ch === "は") {
      const before = input[i - 1];
      const afterKanjiOrKatakana = before !== undefined && !/[ぁ-ゟ]/.test(before);
      const afterWord = WA_AFTER.some((w) => text.slice(0, i).endsWith(w));
      if (i > 0 && (afterKanjiOrKatakana || afterWord)) {
        out += "wa";
        continue;
      }
    }
    if (ch === "へ" && i > 0 && !/[ぁ-ゟ]/.test(input[i - 1] ?? "ぁ")) {
      out += "e";
      continue;
    }
    const base = BASE[ch];
    if (base === undefined) {
      out += /[぀-ゟ]/.test(ch) ? "" : ch === "・" ? " " : ch === "、" ? "," : ch === "。" ? "." : ch === "？" ? "?" : ch === "！" ? "!" : ch;
      continue;
    }
    // ん before a vowel or y is written n'
    if (ch === "ん" && next && /[あいうえおやゆよ]/.test(next)) {
      out += "n'";
      continue;
    }
    if (next && SMALL_Y[next] && base.endsWith("i")) {
      const stem = base === "shi" || base === "chi" || base === "ji" ? base.slice(0, -1) : base.slice(0, -1) + "y";
      out += stem + SMALL_Y[next];
      i++;
      continue;
    }
    if (next && SMALL_VOWEL[next] && /^(f|v|w|ts|t|d|sh|ch|j)/.test(base) && base !== "wa") {
      const cons = base.replace(/[aiueo]+$/, "");
      out += (base === "fu" ? "f" : base === "tsu" ? "ts" : cons) + SMALL_VOWEL[next];
      i++;
      continue;
    }
    out += base;
  }
  return out;
}

/** Plain kana for a bracket-ruby string: 日本人[にほんじん]は → にほんじんは. */
export const kanaFromRuby = (ruby: string): string => ruby.replace(/[一-龯々]+\[([^\]]+)\]/g, `$1${KANJI_MARK}`);
