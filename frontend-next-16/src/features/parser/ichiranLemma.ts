/**
 * Lemma (dictionary form) extraction from an ichiran token's wordInfo, shared
 * by the render-time extractWords in IchiranCurrentSubtitle and
 * IchiranSubtitlesView so conjugated tokens can be matched against
 * dictionary-form word statuses (e.g. 行き → 行く).
 *
 * ichiran conj readings are "使う 【つかう】" - the lemma is the part before
 * the 【…】 kana suffix (kana-only words carry no suffix and pass through).
 * A via chain (e.g. passive → base) points at the true base verb, so via
 * readings win over the direct conj reading when present.
 */

function lemmaFromReading(reading: unknown): string | undefined {
  if (typeof reading !== "string" || !reading) return undefined;
  const base = reading.split("【")[0].trim();
  return base || undefined;
}

export function extractIchiranLemma(wordInfo: any): string | undefined {
  if (!wordInfo || typeof wordInfo !== "object") return undefined;
  const sources = [
    wordInfo.conj?.[0],
    wordInfo.components?.[0]?.conj?.[0],
    wordInfo.alternative?.[0]?.conj?.[0],
  ];
  for (const conjItem of sources) {
    if (!conjItem) continue;
    const lemma =
      lemmaFromReading(conjItem.via?.[0]?.reading) ??
      lemmaFromReading(conjItem.reading);
    if (lemma) return lemma;
  }
  // Compounds whose main component is unconjugated (e.g. 満足してる →
  // components[0] = the noun 満足): use that component's own reading, same
  // fallback analyzeWord uses for its lemma display.
  return lemmaFromReading(wordInfo.components?.[0]?.reading);
}
