// Server-side access to the sound-family registry. The JSON is ~340 KB, so
// import this from server components only and hand clients one family plus
// the small index.

import raw from "@/data/soundFamilies.json";
import kanjiData from "@/data/kanjiDataComplete.json";
import joyoSupplement from "@/data/kanjiJoyoSupplement.json";
import type { SoundFamily, SoundFit } from "./types";

export const FAMILIES = raw as SoundFamily[];
const BY_ID = new Map(FAMILIES.map((f) => [f.id, f]));

export const getFamily = (id: string): SoundFamily | undefined => BY_ID.get(id);
export const DEFAULT_FAMILY_ID = "青";

export interface FamilyIndexEntry {
  id: string;
  glyph: string;
  sounds: string[];
  /** member kanji in dial order */
  members: string;
  keeps: number;
  strokes?: SoundFamily["strokes"];
}

export const FAMILY_INDEX: FamilyIndexEntry[] = FAMILIES.map((f) => ({
  id: f.id,
  glyph: f.glyph,
  sounds: f.sounds,
  members: f.members.map((m) => m.k).join(""),
  keeps: f.members.filter((m) => m.fit === "keeps").length,
  ...(f.strokes ? { strokes: f.strokes } : {}),
}));

/** Kanji that have a /kanji/[character] page. */
const KANJI_PAGES = new Set([...(kanjiData as { literal: string }[]), ...(joyoSupplement as { literal: string }[])].map((k) => k.literal));
export const kanjiWithPages = (f: SoundFamily): string[] =>
  [f.head?.k, ...f.members.map((m) => m.k)].filter((k): k is string => !!k && KANJI_PAGES.has(k));

export interface KanjiSoundFamily {
  id: string;
  glyph: string;
  sounds: string[];
  strokes?: SoundFamily["strokes"];
  size: number;
  /** null when the kanji is the family's sound component itself */
  fit: SoundFit | null;
}

const BY_KANJI = new Map<string, KanjiSoundFamily>();
for (const f of FAMILIES) {
  const base = { id: f.id, glyph: f.glyph, sounds: f.sounds, size: f.members.length, ...(f.strokes ? { strokes: f.strokes } : {}) };
  for (const m of f.members) if (!BY_KANJI.has(m.k)) BY_KANJI.set(m.k, { ...base, fit: m.fit });
  if (f.head) BY_KANJI.set(f.head.k, { ...base, fit: null });
}

/** The family a kanji belongs to (or heads), for the kanji detail page. */
export const soundFamilyOf = (k: string): KanjiSoundFamily | undefined => BY_KANJI.get(k);

export const familyHref = (id: string, k?: string) =>
  `/kanji/sound-families/${encodeURIComponent(id)}${k ? `?k=${encodeURIComponent(k)}` : ""}`;
