/**
 * Sentence-bank i+1 client (comprehension engine §1).
 *
 * fetchBestSentences wraps POST /f-api/v1/best-sentences - sentences from
 * the tokenized bank matched against the caller's known-word set. Results
 * are cached in memory for the session (keyed by account/mode/word/limit) and
 * single-flighted, so repeated card reveals of the same word cost one
 * request. Failures resolve to [] and are not cached, so a transient error
 * doesn't blank the feature for the whole session.
 */
import { makeAuthenticatedRequest } from "@/utils/api";
import { tokenSubject } from "@/features/today/tokenSubject";

export interface BankSentence {
  original: string;
  english: string | null;
  audio: string | null;
  key: string | null;
  unknownCount: number;
  /** mode "kanji" only: the studied kanji this sentence uses. */
  yourKanji?: string[];
}

interface BestSentencesResponse {
  sentences: BankSentence[];
  generatedAt: string;
}

export interface BestSentencesOptions {
  /** Target word - required for mode "i1" (the default). */
  word?: string;
  /** "i1" = word + minimal other unknowns; "i0" = fully known sentences;
   *  "kanji" = built mostly from the kanji the learner has studied (known or
   *  learning); "grammar" = sentences showing the grammar point `title`,
   *  fewest unknown words first. */
  mode?: "i1" | "i0" | "kanji" | "grammar";
  /** Grammar point title - required for mode "grammar". */
  title?: string;
  /** Max sentences to return (server caps at 20). */
  limit?: number;
}

const cache = new Map<string, Promise<BankSentence[]>>();

export function fetchBestSentences(
  idToken: string,
  { word, mode = "i1", title, limit = 5 }: BestSentencesOptions
): Promise<BankSentence[]> {
  // Account-scoped: the picks depend on the learner's known words.
  const key = `${tokenSubject(idToken)}:${mode}:${word ?? ""}:${title ?? ""}:${limit}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const promise = makeAuthenticatedRequest(
    "POST",
    "/f-api/v1/best-sentences",
    idToken,
    { word: word ?? null, mode, limit, ...(title ? { title } : {}) }
  )
    .then((data: BestSentencesResponse) =>
      Array.isArray(data?.sentences) ? data.sentences : []
    )
    .catch(() => {
      cache.delete(key);
      return [] as BankSentence[];
    });
  cache.set(key, promise);
  return promise;
}
