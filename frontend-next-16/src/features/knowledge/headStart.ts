/**
 * Head-start client API (BEST_ON_MARKET_INSIGHTS §7).
 *
 * Bulk-declare vocabulary so an advanced learner's first hour is not thousands
 * of taps. All writes go through the existing Anki-import commit path
 * (`/f-api/v1/word-inventory/status`) with three §7 additions: a `batchId` so
 * every bulk action is listable and undoable, `skipExisting` so an assumption
 * never overwrites a status the learner set by hand (the explicit-"unknown"
 * self-healing override survives every import), and batch endpoints.
 */
import { makeAuthenticatedRequest } from "@/utils/api";
import { invalidateKnownWords } from "@/features/coverage/knownWords";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";
import { API_LANG, type StudyLang } from "@/lib/studyLang";

export interface BulkResult {
  updated: number;
  requested: number;
  skippedExisting: number;
  batchId: string | null;
}

export interface BulkBatch {
  batchId: string;
  label: string;
  words: number;
  undoable: number;
  updatedAt: string | null;
}

export interface FrequencyPreview {
  ready: boolean;
  topN?: number;
  predictedPct?: number;
  boundarySample?: string[];
  availableWords?: number;
}

export interface CalibrationWord {
  word: string;
  rank: number;
}

export const makeBatchId = (prefix: string): string =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    .replace(/[^A-Za-z0-9_-]/g, "")
    .slice(0, 64);

/**
 * Commit a bulk "known" declaration. Never overrides existing statuses.
 * `lang` picks the language's status store (Japanese by default).
 */
export async function commitBulkKnown(
  idToken: string,
  words: string[],
  batchId: string,
  label: string,
  lang: StudyLang = "ja"
): Promise<BulkResult> {
  const res = await makeAuthenticatedRequest(
    "POST",
    "/f-api/v1/word-inventory/status",
    idToken,
    {
      words,
      status: "known",
      lang: API_LANG[lang],
      source: "bulk_add",
      batchId,
      label,
      skipExisting: true,
    }
  );
  // Every coverage surface reads the known-words cache - it now lies.
  invalidateKnownWords();
  notifyWordStatusWritten();
  return {
    updated: res?.updated ?? 0,
    requested: res?.requested ?? words.length,
    skippedExisting: res?.skippedExisting ?? 0,
    batchId: res?.batchId ?? batchId,
  };
}

export async function listBatches(idToken: string): Promise<BulkBatch[]> {
  const res = await makeAuthenticatedRequest(
    "GET",
    "/f-api/v1/word-inventory/batches",
    idToken
  );
  return res?.batches ?? [];
}

/** Undo a bulk batch. `lang` must be the language it was committed in. */
export async function undoBatch(idToken: string, batchId: string, lang: StudyLang = "ja"): Promise<number> {
  const res = await makeAuthenticatedRequest(
    "POST",
    "/f-api/v1/word-inventory/batches/undo",
    idToken,
    { batchId, lang: API_LANG[lang] }
  );
  invalidateKnownWords();
  notifyWordStatusWritten();
  return res?.removed ?? 0;
}

/** Tanos vocabulary for one JLPT level, from the public static-content API. */
export async function fetchJlptWords(level: string): Promise<string[]> {
  const res = await fetch(
    `/e-api/v1/words?p_tag=${encodeURIComponent(`JLPT_${level}`)}`
  );
  if (!res.ok) throw new Error(`JLPT ${level} list unavailable (${res.status})`);
  const json = await res.json();
  const words: string[] = (json?.words ?? [])
    .map((w: { vocabulary_original?: string }) => w?.vocabulary_original)
    .filter((w: unknown): w is string => typeof w === "string" && w.length > 0);
  return words;
}

export async function fetchFrequencyPreview(topN: number): Promise<FrequencyPreview> {
  try {
    const res = await fetch(`/f-api/v1/corpus-frequency/preview?topN=${topN}`);
    if (!res.ok) return { ready: false };
    return await res.json();
  } catch {
    return { ready: false };
  }
}

export async function fetchFrequencyWords(topN: number): Promise<string[]> {
  const res = await fetch(`/f-api/v1/corpus-frequency/words?topN=${topN}`);
  if (!res.ok) throw new Error("Frequency list unavailable");
  const json = await res.json();
  if (!json?.ready) throw new Error("Corpus not built yet");
  return json.words ?? [];
}

export async function fetchCalibrationSample(): Promise<{
  sample: CalibrationWord[];
  maxRank: number;
} | null> {
  try {
    const res = await fetch("/f-api/v1/corpus-frequency/calibration-sample");
    if (!res.ok) return null;
    const json = await res.json();
    if (!json?.ready || !Array.isArray(json.sample) || json.sample.length === 0) {
      return null;
    }
    return { sample: json.sample, maxRank: json.maxRank ?? 12000 };
  } catch {
    return null;
  }
}

/** Fire-and-forget: give the growth chart a data point right after an import. */
export function refreshCoverageSnapshot(idToken: string): Promise<number | null> {
  return makeAuthenticatedRequest(
    "POST",
    "/f-api/v1/coverage-history/refresh",
    idToken,
    {}
  )
    .then((res) => (typeof res?.pct === "number" ? res.pct : null))
    .catch(() => null);
}
