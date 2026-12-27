// Weak-verb seeding for the Conjugation Dojo (tool-integration audit §2.8, consume side).
// Fetches the user's weakest words from f-api (leeches first, then low quiz accuracy,
// then young SRS cards) and intersects them with the trainer's verb pool by dictionary
// form. Anonymous-safe: resolves [] without a session, on error, or with no matches.
// myVerbs does the same with the words the learner knows or is learning.

import { fetchTokensCached, pickBestToken, makeAuthenticatedRequest } from "@/utils/api";
import type { KnownWords } from "@/features/coverage/knownWords";
import { VERBS, Verb, audioKeyFor } from "./conjugation";

/**
 * The headword spellings a word list may file this verb under: the trainer's
 * display form, its dictionary spelling (くださる → 下さる) and the する-compound
 * stem (勉強する → 勉強) - kanji alone excluded a third of the pool. The kana
 * is optional: it is fine for a weak-word hint, but too loose to claim a verb
 * is the learner's own (あう could be 会う or 合う).
 */
function verbKeys(v: Verb, withKana: boolean): string[] {
  const keys = [v.kanji, audioKeyFor(v)];
  if (withKana) keys.push(v.kana);
  if (v.type === "suru" && v.kanji !== "する") keys.push(v.kanji.slice(0, -2));
  return keys;
}

export async function fetchWeakVerbs(): Promise<Verb[]> {
  try {
    const token = pickBestToken(await fetchTokensCached());
    if (!token) return [];
    const res = await makeAuthenticatedRequest("GET", "/f-api/v1/weak-words?limit=100", token);
    const rows: { word?: string }[] = Array.isArray(res?.words) ? res.words : [];
    const weak = new Set(rows.map((r) => r.word).filter((w): w is string => !!w));
    return VERBS.filter((v) => verbKeys(v, true).some((k) => weak.has(k)));
  } catch {
    return [];
  }
}

/**
 * The trainer's verbs the learner knows or is learning (useWordKnowledge("ja")
 * - the same union every "% known" reads). Empty until knowledge has loaded.
 */
export function myVerbs(kw: KnownWords | null): Verb[] {
  if (!kw) return [];
  return VERBS.filter((v) => verbKeys(v, false).some((k) => kw.known.has(k) || kw.learning.has(k)));
}
