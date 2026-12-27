/**
 * The "Usage history" fold's data. "What you used AI for": the per-endpoint
 * counts of /llm-api/v1/user-usage-breakdown turned into feature names a
 * learner recognises, with each share taken over the period's own total (the
 * server's `percentage` divides by the all-time total, so it is ignored), and
 * endpoint paths never reach the screen. "AI uses per day": every request of
 * /llm-api/v1/user-usage-history, so the two add up to the same total for the
 * same period. Pure; pinned by usageBreakdown.test.ts.
 */

const OTHER = "Other AI tools";

/** Endpoint (without "/v1/") -> the feature a learner knows it as. */
const FEATURE_NAMES: Record<string, string> = {
  grammar: "Grammar explanations",
  "word-in-context": "Words in context",
  "vocab-notes": "Vocabulary notes",
  translate: "Translations",
  "translate-to-english": "Translations",
  "translate-to-czech": "Translations",
  "translate-side-by-side": "Translations",
  summary: "Summaries",
  "summary-in-english": "Summaries",
  "key-phrases": "Key phrases",
  "difficulty-level": "Difficulty checks",
  "vocabulary-list": "Vocabulary lists",
  "comprehension-questions": "Comprehension questions",
  "cultural-notes": "Cultural notes",
  "speaking-style": "Speaking style",
  sentiment: "Tone checks",
  "verb-conjugation": "Conjugation",
  "flashcard-verb-conjugation": "Conjugation",
  "word-similarity": "Similar words",
  synonyms: "Synonyms",
  "flashcard-synonyms": "Synonyms",
  antonyms: "Opposites",
  hypernyms: "Related words",
  hyponyms: "Related words",
  collocations: "Collocations",
  "flashcard-collocations": "Collocations",
  "part-of-speech": "Parts of speech",
  idioms: "Idioms",
  "idioms-hierarchy": "Idioms",
  "pronounciation-similarity": "Similar-sounding words",
  "deepl-translate": "DeepL translations",
  "constrained-conversation": "Conversation practice",
  "kanji-mnemonic": "Kanji mnemonics",
  "example-sentences": "Example sentences",
  "generate-example": "Example sentences",
  "parse-tree": "Sentence structure",
  morphology: "Sentence structure",
  "kanji-reading-vocab": "Words by kanji reading",
  "manga-ocr": "Manga page text recognition",
  "manga-ocr-gate": "Manga page text recognition",
  "book-ocr": "Book page text recognition",
  "light-novel-ocr": "Novel page text recognition",
  "subtitle/translate": "Subtitle translation",
  "subtitle/segment": "Smart subtitle splitting",
};

/** The feature an endpoint belongs to; unknown endpoints are "Other AI tools". */
export function featureName(path: string): string {
  const key = path.split("?")[0].replace(/^\/+/, "").replace(/^(llm-api\/)?v1\//, "").replace(/\/+$/, "");
  return FEATURE_NAMES[key] ?? OTHER;
}

export interface FeatureShare {
  label: string;
  count: number;
  /** count / the period's total, 0..1 */
  share: number;
  /** rounded percentage for display */
  percent: number;
}

export interface UsageBreakdown {
  rows: FeatureShare[];
  /** every use in the period, all features */
  total: number;
}

/** Shape guard for the response: the endpoint list, or null when it is not there. */
export function parseBreakdown(raw: unknown): { path: string; count: number }[] | null {
  const list = (raw as { endpoints?: unknown } | null)?.endpoints;
  if (!Array.isArray(list)) return null;
  const out: { path: string; count: number }[] = [];
  for (const item of list) {
    const row = item as { fullPath?: unknown; endpoint?: unknown; count?: unknown } | null;
    const path = typeof row?.fullPath === "string" ? row.fullPath : typeof row?.endpoint === "string" ? row.endpoint : null;
    const count = typeof row?.count === "number" && Number.isFinite(row.count) ? row.count : null;
    if (path !== null && count !== null && count > 0) out.push({ path, count });
  }
  return out;
}

/** /llm-api/v1/user-usage-history -> uses per UTC day (every request, saved answers included). */
export function parseHistory(raw: unknown): Map<string, number> | null {
  const list = (raw as { dailyData?: unknown } | null)?.dailyData;
  if (!Array.isArray(list)) return null;
  const byDay = new Map<string, number>();
  for (const item of list) {
    const row = item as { date?: unknown; total?: unknown } | null;
    if (typeof row?.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) continue;
    if (typeof row.total !== "number" || !Number.isFinite(row.total) || row.total < 0) continue;
    byDay.set(row.date, row.total);
  }
  return byDay;
}

/** One point per UTC day for the last `days` days, today last; days without use are 0. */
export function dailyUses(byDay: ReadonlyMap<string, number>, days: number, now: number = Date.now()): { date: string; uses: number }[] {
  const today = new Date(now);
  const base = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(base - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10);
    return { date, uses: byDay.get(date) ?? 0 };
  });
}

/** Groups by feature, ranks, and folds everything past `maxRows` into "Other AI tools". */
export function summarizeBreakdown(endpoints: readonly { path: string; count: number }[], maxRows = 6): UsageBreakdown {
  const byFeature = new Map<string, number>();
  for (const { path, count } of endpoints) {
    const label = featureName(path);
    byFeature.set(label, (byFeature.get(label) ?? 0) + count);
  }
  const total = Array.from(byFeature.values()).reduce((sum, n) => sum + n, 0);
  const ranked = Array.from(byFeature, ([label, count]) => ({ label, count }))
    .filter((r) => r.label !== OTHER)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const shown = ranked.slice(0, maxRows);
  const other = (byFeature.get(OTHER) ?? 0) + ranked.slice(maxRows).reduce((sum, r) => sum + r.count, 0);
  if (other > 0) shown.push({ label: OTHER, count: other });
  return {
    total,
    rows: shown.map((r) => {
      const share = total > 0 ? r.count / total : 0;
      return { ...r, share, percent: Math.round(share * 100) };
    }),
  };
}
