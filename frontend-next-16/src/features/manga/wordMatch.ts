// Which bubble a word came from.
//
// A volume's word list stores dictionary forms (守る), but a page says 守らなあかん.
// Mining from the list used to look for the dictionary form verbatim and fall
// back to the page's FIRST bubble when it was not found - so almost every verb
// and adjective was carded with the wrong sentence and the wrong panel (on the
// sample, 守る came out as the caption 「京都・祇園」). This module finds the
// bubble by the surfaces the analysis actually saw, then by the unchanging stem,
// and otherwise admits it does not know.

const TRAILING_HIRAGANA = /[ぁ-ゖ]+$/;
const HAS_KANJI = /[々〆㐀-䶿一-鿿]/;
const HIRAGANA = /[ぁ-ゖ]/;

/**
 * The part of a dictionary form that stays put when it conjugates:
 * 守る → 守, 増える → 増, 美しい → 美, 勉強する → 勉強. Kana-only words have no
 * reliable stem and return "".
 */
export function conjugationStem(word: string): string {
  if (!HAS_KANJI.test(word)) return "";
  const stem = word.replace(TRAILING_HIRAGANA, "");
  return stem && stem !== word ? stem : "";
}

/** True when `text` holds `stem` followed by okurigana (守ら, 増え), not another kanji (守備). */
function hasStemWithOkurigana(text: string, stem: string): boolean {
  let from = 0;
  for (;;) {
    const at = text.indexOf(stem, from);
    if (at < 0) return false;
    const next = text.charAt(at + stem.length);
    if (next && HIRAGANA.test(next)) return true;
    from = at + 1;
  }
}

/**
 * The first block that contains `word`: by a surface the analysis recorded
 * (longest first), then the word itself, then its conjugation stem. Null when
 * none does - the caller should then card the word without a sentence, never
 * with an unrelated one.
 */
export function findBlockForWord<T extends { text: string }>(
  blocks: T[],
  word: string,
  surfaces: string[] = []
): T | null {
  const forms = Array.from(new Set([...surfaces, word].filter(Boolean))).sort((a, b) => b.length - a.length);
  for (const form of forms) {
    const hit = blocks.find((b) => b.text.includes(form));
    if (hit) return hit;
  }
  const stem = conjugationStem(word);
  if (stem) {
    const hit = blocks.find((b) => hasStemWithOkurigana(b.text, stem));
    if (hit) return hit;
  }
  return null;
}
