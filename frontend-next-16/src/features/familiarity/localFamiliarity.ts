/**
 * The single anonymous fallback for word familiarity.
 *
 * Merges the text parser's persisted statuses with the quick_vocab flip
 * store into the same KnownWords shape - and the same tiers - the server
 * union returns: parser known / vocab isKnown → known, parser seen →
 * learning, flipCount ≥ SEEN_FLIPS → seen (+ 1-9 heat on the card-tint
 * curve) - the server's tier rule for a signed-out learner (a declared
 * "seen" counts as learning; an "unknown" mark beats the flip blob's isKnown
 * and is reported in flagged). Reads localStorage "wordStatuses" +
 * "vocabularyData".
 * Replaces the four per-page localKnownWords() copies (bookCoverage,
 * ReadingSignals, local-subtitles, custom-text). Returns null when all
 * sources are empty/unreadable - callers hide their chip in that case.
 */
import type { KnownWords, KnownWordsLang } from "@/features/coverage/knownWords";
import { SEEN_FLIPS } from "./constants";
import { heatBucket } from "./heat";
import { readLocalCopy } from "@/app/japanese/quick_vocab/localCopy";

const SOURCES: Record<KnownWordsLang, { statuses: string; vocab: string }> = {
  jp: { statuses: "wordStatuses", vocab: "vocabularyData" },
};

export function localKnownWords(lang: KnownWordsLang = "jp"): KnownWords | null {
  if (typeof window === "undefined") return null;
  const keys = SOURCES[lang] ?? SOURCES.jp;
  const known = new Set<string>();
  const learning = new Set<string>();
  const seen = new Set<string>();
  const declaredUnknown = new Set<string>();
  const heat: Record<string, number> = {};
  try {
    const statuses = JSON.parse(
      window.localStorage.getItem(keys.statuses) || "{}"
    ) as Record<string, string | { status?: string } | null>;
    for (const [word, entry] of Object.entries(statuses)) {
      // Plain strings, or objects with a status field - accept both shapes.
      const status = typeof entry === "string" ? entry : entry?.status;
      if (status === "known") known.add(word);
      else if (status === "seen") learning.add(word);
      // Explicit demotion - beats the blob's (possibly stale) isKnown, same
      // hard-override rule the server union applies (known_words.py).
      else if (status === "unknown") declaredUnknown.add(word);
    }
  } catch {
    /* unreadable parser statuses - quick_vocab data may still exist */
  }
  try {
    // Full blob, or the compact mirror the store keeps when the full copy no
    // longer fits localStorage (the rest then lives in IndexedDB).
    const vocab = (readLocalCopy(keys.vocab) ?? {}) as Record<
      string,
      { isKnown?: boolean; flipCount?: number } | null
    >;
    for (const [word, card] of Object.entries(vocab)) {
      if (!card || typeof card !== "object") continue;
      if (card.isKnown && !declaredUnknown.has(word)) known.add(word);
      const flips = card.flipCount || 0;
      if (flips >= SEEN_FLIPS) {
        // Heat stays for every flipped word regardless of tier - it is an
        // exposure signal, matching the server (and the card tint).
        heat[word] = heatBucket(flips);
        if (!card.isKnown && !declaredUnknown.has(word)) seen.add(word);
      }
    }
  } catch {
    /* unreadable flip blob */
  }
  // Same tier precedence as the server union: known > learning > seen.
  for (const word of known) {
    learning.delete(word);
    seen.delete(word);
  }
  for (const word of learning) seen.delete(word);
  if (known.size === 0 && learning.size === 0 && seen.size === 0) return null;
  // No JLPT coverage offline: it is computed server-side against the live
  // Tanos lists, and null is what makes the milestone widgets render nothing
  // rather than 0%.
  return { known, learning, seen, heat, flagged: declaredUnknown, jlptCoverage: null, generatedAt: Date.now() };
}
