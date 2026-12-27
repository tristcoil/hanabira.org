/**
 * Per-token knowledge lookup for interactive reading text.
 *
 * Maps one segmented token (ichiran SegToken) onto the user's KnownWords tiers so reading surfaces can tint new
 * words and show a knowledge chip in the lookup card. Matching tries the
 * dictionary/base form first, then the surface form - the same keys the
 * coverage engine and status writers use.
 */
import type { KnownWords } from "@/features/coverage/knownWords";
import type { SegToken } from "@/utils/readingSegmentation";
import { LEX_STATE_META, TIER_META, type WordTier } from "@/features/knowledge/stateStyles";

export type WordKnowledge = WordTier;

/** Tier of the first candidate found in any set; "new" when none match. */
export function lookupKnowledge(
  candidates: (string | undefined)[],
  kw: KnownWords | null | undefined
): WordKnowledge | null {
  if (!kw) return null;
  const words = candidates.filter(Boolean) as string[];
  if (words.length === 0) return null;
  if (words.some((w) => kw.known.has(w))) return "known";
  if (words.some((w) => kw.learning.has(w))) return "learning";
  if (words.some((w) => kw.seen.has(w))) return "seen";
  return "new";
}

// Ichiran POS tags for function words - particles, auxiliaries, copulas,
// conjunctions and bare prefixes/suffixes (お, ご, さん) are grammar, not
// vocabulary, so they are never tinted as "new". "name" marks the character
// and place names the Classics Library glosses.
const JP_FUNCTION_POS = /\b(prt|aux-v|aux-adj|aux|cop|conj|pref|suf|name)\b/i;

/** Content word carrying dictionary info - the only tokens worth tinting. */
export function isJpContentToken(token: SegToken): boolean {
  if (!token.gloss?.length) return false;
  return token.gloss.some((g) => !JP_FUNCTION_POS.test(g.pos));
}

export function segTokenKnowledge(
  token: SegToken,
  kw: KnownWords | null | undefined
): WordKnowledge | null {
  if (!token.gloss?.length && !token.kana) return null;
  return lookupKnowledge([token.dict, token.text, token.kana], kw);
}

/** Soft tint for words the user has never met - one color, one meaning.
 *  The reader picks which color that is; dark values stay on the Nord
 *  palette. "underline" is the quietest option: no fill, just a dotted line. */
export type HighlightColor = "yellow" | "blue" | "green" | "purple" | "underline";

export const DEFAULT_HIGHLIGHT_COLOR: HighlightColor = "yellow";

export const HIGHLIGHT_TINTS: Record<HighlightColor, { label: string; className: string }> = {
  yellow: {
    label: "Yellow highlight",
    className: "bg-yellow-100/80 dark:bg-[#ebcb8b]/20",
  },
  blue: {
    label: "Blue highlight",
    className: "bg-blue-100/70 dark:bg-[#5e81ac]/30",
  },
  green: {
    label: "Green highlight",
    className: "bg-green-100/70 dark:bg-[#a3be8c]/25",
  },
  purple: {
    label: "Purple highlight",
    className: "bg-purple-100/70 dark:bg-[#b48ead]/25",
  },
  underline: {
    label: "Dotted underline",
    className:
      "underline decoration-dotted decoration-2 decoration-yellow-500/70 dark:decoration-[#ebcb8b]/70 underline-offset-4",
  },
};

/** Chip tint for a new word, matching the reader's chosen new-word colour. */
const NEW_CHIP_TINTS: Record<HighlightColor, string> = {
  yellow: TIER_META.learning.chip,
  blue: TIER_META.seen.chip,
  green: TIER_META.known.chip,
  purple: LEX_STATE_META[2].chip,
  underline: TIER_META.learning.chip,
};

/** Lookup-card chips: the tier palette (stateStyles TIER_META); "new" takes
 *  the default new-word colour - knowledgeChip() follows a reader's pick. */
export const KNOWLEDGE_CHIP: Record<WordKnowledge, { label: string; tint: string }> = {
  new: { label: "New word", tint: NEW_CHIP_TINTS[DEFAULT_HIGHLIGHT_COLOR] },
  seen: { label: TIER_META.seen.label, tint: TIER_META.seen.chip },
  learning: { label: TIER_META.learning.label, tint: TIER_META.learning.chip },
  known: { label: TIER_META.known.label, tint: TIER_META.known.chip },
};

/** The chip for a tier, with the new-word chip in the reader's highlight colour. */
export function knowledgeChip(
  k: WordKnowledge,
  highlight: HighlightColor = DEFAULT_HIGHLIGHT_COLOR
): { label: string; tint: string } {
  return k === "new" ? { label: KNOWLEDGE_CHIP.new.label, tint: NEW_CHIP_TINTS[highlight] } : KNOWLEDGE_CHIP[k];
}
