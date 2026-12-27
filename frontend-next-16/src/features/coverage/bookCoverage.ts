/**
 * Book coverage for the epub reader: BookScan (v2) + known words → Coverage.
 *
 * Auth is passive (fetchTokensCached + pickBestToken) so this never triggers
 * token churn. Anonymous users degrade to the shared local familiarity
 * fallback (parser wordStatuses + quick_vocab flips); returns null when the
 * scan has no word list, the known-words fetch fails, or an anonymous user
 * has no local statuses - callers render nothing / "-" in that case.
 */
import { fetchTokensCached, pickBestToken } from "@/utils/api";
import type { BookScan } from "@/features/epub/db";
import { localKnownWords } from "@/features/familiarity/localFamiliarity";
import { getKnownWords, type KnownWords } from "./knownWords";
import { computeCoverage, type Coverage } from "./coverage";

/** True when the scan carries the v2 word list needed for coverage. */
export function scanHasWords(scan: BookScan | null | undefined): boolean {
  return !!(scan && scan.scanVersion === 2 && scan.words && scan.totalTokens);
}

export async function getBookCoverage(
  scan: BookScan | null | undefined
): Promise<Coverage | null> {
  if (!scan || !scanHasWords(scan)) return null;
  let token = "";
  try {
    token = pickBestToken(await fetchTokensCached());
  } catch {
    /* anonymous - fall through to local statuses */
  }
  let kw: KnownWords | null;
  if (token) {
    try {
      kw = await getKnownWords(token);
    } catch {
      return null;
    }
  } else {
    kw = localKnownWords();
  }
  if (!kw) return null;
  return computeCoverage(scan.words!, scan.totalTokens!, kw);
}
