/**
 * The "close the gap" add path, in every study language (Knowledge
 * Everywhere P8). Extracted from CloseTheGapPanel so the subtitle library
 * (and anything else that hands the learner "the few words that unlock
 * this") adds them the same way.
 *
 *  - ja: new cards in the words deck under p_tag "coverage_gap", s_tag = the
 *    item id (the deck the gap's "Study them now" link opens).
 *
 * Every successful add ends in notifyWordStatusWritten(), so every chip and
 * cache re-reads (the ja path used to skip it).
 */
import { makeAuthenticatedRequest } from "@/utils/api";
import type { StudyLang } from "@/lib/studyLang";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";

export interface GapAddOptions {
  lang: StudyLang;
  /** The content id the words came from (stored as the cards' s_tag). */
  itemId: string;
  /** Human title of the item; kept for callers' copy. */
  itemTitle?: string;
  idToken: string;
}

export interface GapAddResult {
  added: string[];
  failed: string[];
  /** Signed out: nothing was posted. */
  login: boolean;
}

/** s_tag is capped server-side; keep ids short and stable. */
const sTagOf = (itemId: string) => itemId.slice(0, 64);

async function addAsGapCards(words: string[], opts: GapAddOptions): Promise<GapAddResult> {
  const result: GapAddResult = { added: [], failed: [], login: false };
  for (const word of words) {
    try {
      await makeAuthenticatedRequest("POST", "/f-api/v1/flashcard", opts.idToken, {
        collectionName: "words",
        vocabulary_original: word,
        p_tag: "coverage_gap",
        s_tag: sTagOf(opts.itemId),
        // "unknown" = a new card to learn, not a card being rated.
        difficulty: "unknown",
      });
      result.added.push(word);
    } catch {
      /* one bad word must not abort the batch */
      result.failed.push(word);
    }
  }
  if (result.added.length > 0) notifyWordStatusWritten();
  return result;
}

const ADD_PATH: Record<StudyLang, (words: string[], opts: GapAddOptions) => Promise<GapAddResult>> = {
  ja: addAsGapCards,
};

/** Add the gap words to the learner's reviews in their study language. */
export async function addGapWords(words: string[], opts: GapAddOptions): Promise<GapAddResult> {
  const unique = Array.from(new Set(words.map((w) => w.trim()).filter(Boolean)));
  if (!opts.idToken) return { added: [], failed: [], login: true };
  if (unique.length === 0) return { added: [], failed: [], login: false };
  return ADD_PATH[opts.lang](unique, opts);
}
