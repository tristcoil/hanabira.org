/**
 * Pitch accent for any Japanese word, batched (one POST /d-api/v1/pitch/batch
 * per tick, cached for the session).
 *
 * The server answers only when it is sure: pass the reading whenever you have
 * the dictionary form's reading, or a word with several readings (日本, 端)
 * resolves to null rather than a guess.
 */
import type { PitchAccentData } from "@/components/PitchAccent";
import { createBatchLookup } from "@/features/dictionary/batchLookup";

type PitchQuery = { word: string; reading?: string };

const lookup = createBatchLookup<PitchQuery, PitchAccentData>({
  endpoint: "/d-api/v1/pitch/batch",
  body: (items) => ({ items }),
  key: (q) => `${q.word}\u0000${q.reading ?? ""}`,
});

export function getPitch(word: string, reading?: string): Promise<PitchAccentData | null> {
  return lookup.get({ word, reading });
}

/** Pitch for one word; null while loading or when unknown. */
export function usePitch(word: string | null | undefined, reading?: string | null): PitchAccentData | null {
  return lookup.useLookup(word ? { word, reading: reading ?? undefined } : null);
}
