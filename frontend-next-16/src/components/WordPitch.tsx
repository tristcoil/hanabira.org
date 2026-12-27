"use client";

import type { ReactNode } from "react";
import PitchAccent from "@/components/PitchAccent";
import { usePitch } from "@/features/pitch/pitchClient";

/**
 * A word's reading with its pitch accent drawn on it, fetched in a batch.
 * Renders `fallback` (usually the plain reading) while loading or when the
 * pitch is unknown, so it can replace an existing reading element in place.
 *
 * `word` must be the dictionary form: pitch data describes the lemma, and
 * drawing it on a conjugated form would be wrong.
 */
export default function WordPitch({
  word,
  reading,
  fallback = null,
  className,
  lineClass,
  showNumber,
}: {
  word: string;
  reading?: string | null;
  fallback?: ReactNode;
  className?: string;
  lineClass?: string;
  showNumber?: boolean;
}) {
  const pitch = usePitch(word, cleanReading(word, reading));
  if (!pitch) return <>{fallback}</>;
  return <PitchAccent pitch={pitch} className={className} lineClass={lineClass} showNumber={showNumber} />;
}

/**
 * Word-list readings carry markup: "あんない・する", "さんぽする" (suru-nouns),
 * "あたたか(い)", "きゅう / く". Reduce to one kana reading, or undefined when
 * it lists alternatives - the server then answers only if the word has a
 * single reading.
 */
export function cleanReading(word: string, reading?: string | null): string | undefined {
  if (!reading) return undefined;
  let r = reading.trim().replace(/[()（）]/g, "");
  if (/[\s/、,]/.test(r)) return undefined;
  if (!word.endsWith("する")) r = r.replace(/・?する$/, "");
  r = r.replace(/・/g, "");
  return /^[ぁ-ゖァ-ヺー]+$/.test(r) ? r : undefined;
}
