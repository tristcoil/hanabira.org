/**
 * Rate a grammar point's SRS card from a practice result (Knowledge
 * Everywhere P4). The rule is the grammar quiz's: a perfect first try is
 * easy, at least half is medium, less is hard (logic.ts srsDifficulty).
 * With `onlyIfDue`, practice outside the quiz (a grammar point page, a
 * drill) rates only a card that is in the deck and due now, so reading
 * about a point never reschedules it early. Every write ends in
 * invalidateGrammarStatus().
 */
import { makeAuthenticatedRequest } from "@/utils/api";
import {
  fetchGrammarStatus,
  grammarPointLang,
  invalidateGrammarStatus,
} from "@/features/knowledge/grammarStatus";

export type GrammarSrsTarget = { title: string; p_tag: string; s_tag?: string };
export type GrammarSrsRating = "easy" | "medium" | "hard";

/** The rating for a first-try ratio (0-1). */
export function difficultyForRatio(firstTryRatio: number): GrammarSrsRating {
  if (firstTryRatio >= 1) return "easy";
  return firstTryRatio >= 0.5 ? "medium" : "hard";
}

/**
 * @returns the rating written, or null when nothing was written (no token,
 *   not due under onlyIfDue, or the request failed).
 */
export async function rateGrammarSrs(
  idToken: string,
  target: GrammarSrsTarget,
  firstTryRatio: number,
  { onlyIfDue = false }: { onlyIfDue?: boolean } = {}
): Promise<GrammarSrsRating | null> {
  if (!idToken || !target.title || !target.p_tag || !Number.isFinite(firstTryRatio)) return null;
  if (onlyIfDue) {
    const status = await fetchGrammarStatus(grammarPointLang({ p_tag: target.p_tag }), { fresh: true });
    if (!status?.points[target.title]?.due) return null;
  }
  const difficulty = difficultyForRatio(firstTryRatio);
  try {
    await makeAuthenticatedRequest("POST", "/f-api/v1/flashcard", idToken, {
      collectionName: "grammars",
      title: target.title,
      p_tag: target.p_tag,
      s_tag: target.s_tag ?? "",
      difficulty,
    });
  } catch {
    return null;
  }
  invalidateGrammarStatus();
  return difficulty;
}
