// Tanos word lists carry editorial markup in the reading field: alternatives
// (きゅう / く, まいげつ/まいつき, じゅう とお), a ・する suffix on suru-nouns
// (案内 → あんない・する), optional okurigana in brackets (あたたか(い)) and,
// for a few kana-only rows, part-of-speech notes (（感）). Quizzes need clean
// kana: one primary reading to show, every alternative to accept.

const KANA_ONLY = /^[ぁ-ゖァ-ヺー]+$/;
/** Markup in the headword itself (お・金持ち, いい/よい) - not a clean spelling. */
const WORD_MARKUP = /[・/／、()（）\s]/;

/**
 * Clean reading alternatives for a Tanos row, primary first; null when the
 * row has no usable reading or its headword is itself marked up.
 */
export function parseTanosReading(word: string, kana: string): string[] | null {
  if (!word || !kana || WORD_MARKUP.test(word)) return null;
  const readings = kana
    .replace(/・する$/, "")
    .replace(/[(（]([ぁ-ゖ]+)[)）]/g, "$1")
    .split(/\s*[/／、]\s*|\s+/)
    .map((r) => r.trim())
    .filter((r) => KANA_ONLY.test(r));
  return readings.length > 0 ? Array.from(new Set(readings)) : null;
}
