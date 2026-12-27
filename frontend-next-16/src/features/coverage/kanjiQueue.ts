/**
 * Queue kanji into the learner's kanji flashcards - the one kanji review
 * queue (f-api modules/kanji_queue.py).
 *
 * A queued kanji is a new flashcard served ahead of every other new card in
 * the next learn session. Kanji already studied are left alone; kanji outside
 * the N5-N3 decks come back "not_in_deck".
 */
import { fetchTokensCached, makeAuthenticatedRequest, pickBestToken } from "@/utils/api";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";

export type KanjiQueueStatus = "queued" | "studying" | "known" | "not_in_deck";

export interface KanjiQueueResult {
  character: string;
  status: KanjiQueueStatus;
}

export const FLASHCARDS_HREF = "/japanese/flashcards";

/**
 * Queue `characters` (any text; only its kanji count). Resolves to null when
 * nobody is signed in - the caller sends the visitor to log in.
 */
export async function queueKanji(
  characters: string | string[],
  word?: string,
): Promise<{ results: KanjiQueueResult[]; queued: number } | null> {
  let token = "";
  try {
    token = pickBestToken(await fetchTokensCached());
  } catch {
    /* anonymous */
  }
  if (!token) return null;
  const data = await makeAuthenticatedRequest("POST", "/f-api/v1/kanji-queue", token, {
    characters: Array.isArray(characters) ? characters.join("") : characters,
    ...(word ? { word } : {}),
  });
  const results: KanjiQueueResult[] = Array.isArray(data?.results) ? data.results : [];
  const queued = typeof data?.queued === "number" ? data.queued : 0;
  // The kanji plane (badges, coverage, this page's own status) must see it.
  if (queued > 0) notifyWordStatusWritten();
  return { results, queued };
}
