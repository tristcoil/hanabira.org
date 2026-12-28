// The flip blob's localStorage copy, shared by the vocab store and the
// synchronous readers that cannot wait for IndexedDB (localFamiliarity).
//
// Normally `<storageKey>` holds the full blob, exactly as it always has - old
// app versions and a release rollback keep reading it. Only when it no longer
// fits the origin's storage (after cached videos were evicted) does the store
// replace it with `<storageKey>Lite`: {word: [flipCount, known]} with known
// 1 = true, 0 = false and omitted = never set. IndexedDB then holds the rest.

export interface LocalCardData {
  flipCount?: number;
  isKnown?: boolean;
}

export const liteKey = (storageKey: string) => `${storageKey}Lite`;

type LiteEntry = [number] | [number, 0 | 1];

export function toLite(
  data: Record<string, { flipCount?: number; isKnown?: boolean } | undefined>
): Record<string, LiteEntry> {
  const out: Record<string, LiteEntry> = {};
  for (const [word, card] of Object.entries(data)) {
    if (!card) continue;
    const flips = card.flipCount || 0;
    out[word] = card.isKnown === undefined ? [flips] : [flips, card.isKnown ? 1 : 0];
  }
  return out;
}

/** Read the local copy: the full blob when present, else the compact mirror
 *  expanded to {flipCount, isKnown}, else null. Never throws. */
export function readLocalCopy<T extends LocalCardData = LocalCardData>(
  storageKey: string
): Record<string, T> | null {
  if (typeof window === "undefined") return null;
  try {
    const full = window.localStorage.getItem(storageKey);
    if (full) return JSON.parse(full) as Record<string, T>;
    const lite = window.localStorage.getItem(liteKey(storageKey));
    if (!lite) return null;
    const out: Record<string, LocalCardData> = {};
    for (const [word, entry] of Object.entries(JSON.parse(lite) as Record<string, LiteEntry>)) {
      if (!Array.isArray(entry)) continue;
      const card: LocalCardData = {};
      if (entry[0]) card.flipCount = entry[0];
      if (entry.length > 1) card.isKnown = entry[1] === 1;
      out[word] = card;
    }
    return out as Record<string, T>;
  } catch {
    return null;
  }
}
