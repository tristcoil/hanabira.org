/**
 * Where a word was met: per-source rows of GET /f-api/v1/lexeme-encounters/<word>
 * (the encounters log - words and counts only, never text). Feeds the
 * dossier's "Met 37x in 4 sources" line, loaded only when tapped.
 */
import { makeAuthenticatedRequest } from "@/utils/api";
import { placeHref } from "@/features/coverage/itemCoverage";
import { API_LANG, type StudyLang } from "@/lib/studyLang";

export interface LexemeEncounterRow {
  source: string;
  /** Empty when the server predates content ids on this endpoint. */
  contentId: string;
  contentTitle: string;
  count: number;
  lastAt: string | null;
}

export async function getLexemeEncounters(
  word: string,
  idToken: string,
  lang: StudyLang = "ja"
): Promise<LexemeEncounterRow[]> {
  const res = await makeAuthenticatedRequest(
    "GET",
    `/f-api/v1/lexeme-encounters/${encodeURIComponent(word)}?lang=${API_LANG[lang]}`,
    idToken
  );
  const rows: unknown[] = Array.isArray(res?.rows) ? res.rows : [];
  return rows.map((raw) => {
    const r = (raw ?? {}) as Record<string, unknown>;
    return {
      source: typeof r.source === "string" ? r.source : "",
      contentId: typeof r.contentId === "string" ? r.contentId : "",
      contentTitle: typeof r.contentTitle === "string" ? r.contentTitle : "",
      count: Number(r.count) || 0,
      lastAt: typeof r.lastAt === "string" ? r.lastAt : null,
    };
  });
}

/** Sources whose ids carry no prefix but have one reader (manga sends the volume id). */
const SOURCE_FALLBACK: Record<string, string> = { manga: "/manga-reader" };

/** Where to reopen the place a word was met; null when it cannot be linked. */
export function encounterHref(
  row: Pick<LexemeEncounterRow, "source" | "contentId">,
  lang: StudyLang = "ja"
): string | null {
  const id = row.contentId;
  if (!id) return null;
  // Routed by content id (PLACE_ROUTES in itemCoverage); pasted or generated
  // text (text:, custom:, text-zh:) has no page to reopen.
  const place = placeHref(id, lang);
  if (place !== undefined) return place;
  return id.includes(":") ? null : SOURCE_FALLBACK[row.source] ?? null;
}

/** The most-met places first (ties: most recent). */
export function topEncounters(rows: readonly LexemeEncounterRow[], n = 3): LexemeEncounterRow[] {
  return [...rows]
    .sort((a, b) => b.count - a.count || (b.lastAt ?? "").localeCompare(a.lastAt ?? ""))
    .slice(0, n);
}
