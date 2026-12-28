/**
 * BunPro-style cloze generation for grammar cards.
 *
 * Grammar titles look like "Verb ながら (〜nagara)", "A は B ほど～ありません
 * (A wa B hodo ～ arimasen)", "～かもしれない (〜kamoshirenai)". We strip the
 * romaji parentheses and ASCII placeholders (Verb/Noun/A/B/文…), split on the
 * remaining tilde/punctuation boundaries, and get the Japanese pattern
 * part(s). The longest part found in an example sentence becomes the gap.
 */

import { GrammarCardData } from "./types";

export interface GrammarCloze {
  exampleIndex: number;
  pre: string;
  gap: string;
  post: string;
}

/** Extract candidate pattern strings from a grammar title, longest first. */
export function extractPatternParts(title: string): string[] {
  const cleaned = title
    // drop romaji/parenthesized readings: （...） and (...)
    .replace(/[（(][^）)]*[）)]/g, "")
    // Placeholder runs (Verb, Noun, A, B, i-Adjective, 文, +, digits…)
    // become explicit break points so parts never concatenate across them
    .replace(/(?:[A-Za-z0-9+\-]|文)+/g, "～")
    // whitespace inside a pattern ("て いる ところ") is layout, not meaning
    .replace(/\s+/g, "");

  const parts = cleaned
    .split(/[～〜。、．，…・「」]+/)
    .map((p) => p.trim())
    // single characters (し, で, に…) appear inside ordinary words far too
    // often to blank reliably - those cards fall back to non-cloze review
    .filter((p) => p.length >= 2 && /[぀-ヿ㐀-鿿]/.test(p));

  return Array.from(new Set(parts)).sort((a, b) => b.length - a.length);
}

/**
 * Pick the example sentence for this review (rotates with review_count, like
 * BunPro cycles sentences) and blank the grammar pattern inside it.
 * Falls back to any example containing the pattern; null when none match.
 */
export function grammarCloze(
  card: GrammarCardData & { review_count?: number }
): GrammarCloze | null {
  const examples = card.examples ?? [];
  if (examples.length === 0) return null;
  const parts = extractPatternParts(card.title || "");
  if (parts.length === 0) return null;

  const preferred = (card.review_count ?? 0) % examples.length;
  for (let offset = 0; offset < examples.length; offset++) {
    const exampleIndex = (preferred + offset) % examples.length;
    const jp = examples[exampleIndex]?.jp;
    if (!jp) continue;
    for (const part of parts) {
      const at = jp.indexOf(part);
      if (at >= 0) {
        return {
          exampleIndex,
          pre: jp.slice(0, at),
          gap: part,
          post: jp.slice(at + part.length),
        };
      }
    }
  }
  return null;
}

/**
 * Reduce d-api furigana ruby-HTML to plain kana: ruby bases are replaced by
 * their <rt> readings, all other tags stripped. Used to accept the kana
 * reading of a gap that contains kanji (e.g. 中 → ちゅう).
 */
export function kanaFromRubyHtml(html: string): string {
  return html
    .replace(/<ruby>.*?<rt>(.*?)<\/rt>.*?<\/ruby>/g, "$1")
    .replace(/<[^>]+>/g, "");
}
