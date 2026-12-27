/**
 * Muted grammar-deck captions (Knowledge Everywhere T-GRAMMARLIST, T-LESSONS).
 * Pure, so the grammar list, lesson pages and their tests share one wording.
 */
import type { GrammarPointStatus } from "@/features/knowledge/grammarStatus";

export interface DeckCounts {
  /** Cards in the deck. */
  cards: number;
  known: number;
  due: number;
}

/** A card is any state but 2 ("practiced": quiz answers, no card). */
export function isCarded(p: GrammarPointStatus | undefined | null): p is GrammarPointStatus {
  return !!p && p.s >= 1 && p.s !== 2;
}

/** Deck counts of `titles` from the points the status read returned. */
export function deckCountsOf(
  titles: readonly string[],
  get: (title: string) => GrammarPointStatus | undefined
): DeckCounts {
  const out: DeckCounts = { cards: 0, known: 0, due: 0 };
  for (const t of new Set(titles)) {
    const p = get(t);
    if (!isCarded(p)) continue;
    out.cards += 1;
    if (p.s >= 4) out.known += 1;
    if (p.due) out.due += 1;
  }
  return out;
}

/**
 * The caption's leading part: "34 in review" (a level) or "9 of 14 in your
 * reviews" (a lesson, when `total` is given). Null when nothing is carded,
 * so the caller renders nothing rather than a discouraging 0.
 */
export function deckCaptionLead(c: DeckCounts, total?: number): string | null {
  if (c.cards <= 0) return null;
  return total === undefined ? `${c.cards} in review` : `${c.cards} of ${total} in your reviews`;
}

/** " · 12 known" (empty when none). */
export function knownPart(c: DeckCounts): string {
  return c.known > 0 ? ` · ${c.known} known` : "";
}

/** "3 due" (empty when none) - rendered as a link into the grammar review. */
export function duePart(c: DeckCounts): string {
  return c.due > 0 ? `${c.due} due` : "";
}

/** The whole caption as plain text, e.g. "34 in review · 12 known · 3 due". */
export function deckCaptionText(c: DeckCounts, total?: number): string | null {
  const lead = deckCaptionLead(c, total);
  if (!lead) return null;
  const due = duePart(c);
  return `${lead}${knownPart(c)}${due ? ` · ${due}` : ""}`;
}

/** Where a "due" caption links: the Japanese grammar review. */
export const JA_GRAMMAR_REVIEW_HREF = "/japanese/flashcards?lang=ja&open=grammar";

/** "N3", "n3" or "JLPT_N3" -> "JLPT_N3"; anything else -> null. */
export function jlptTabFromParam(level: string | null | undefined): string | null {
  const m = /^(?:JLPT_)?N([1-5])$/i.exec((level ?? "").trim());
  return m ? `JLPT_N${m[1]}` : null;
}

/** "In your reviews · stage 2 · due today" / "Not in your deck yet". */
export function grammarDeckLine(p: GrammarPointStatus | undefined | null): string {
  if (!isCarded(p)) return "Not in your deck yet";
  return [
    "In your reviews",
    typeof p.stage === "number" ? `stage ${p.stage}` : "",
    p.due ? "due today" : "",
    p.leech ? "leech" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** How a grammar chip reads a point: known recedes, learning/due keeps the accent with a dot. */
export type GrammarChipTone = "known" | "learning" | "plain";

export function grammarChipTone(p: GrammarPointStatus | undefined | null): GrammarChipTone {
  if (!isCarded(p)) return "plain";
  if (p.due || p.leech || p.s === 3) return "learning";
  return p.s >= 4 ? "known" : "plain";
}

/** Learning and due points first, then the rest in their order (stable). */
export function learningFirst<T>(items: readonly T[], tone: (item: T) => GrammarChipTone): T[] {
  return items
    .map((item, i) => ({ item, i, rank: tone(item) === "learning" ? 0 : 1 }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map((x) => x.item);
}
