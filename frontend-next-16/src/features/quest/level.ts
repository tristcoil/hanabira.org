/**
 * Hanabira level - lightweight identity derived from known words (W5.4).
 * No XP economy: the level IS the known-word count, so the reward loop
 * stays anchored to the meaning loop.
 *
 *   levelFor(n) = min(60, floor(sqrt(n / 6)))
 *
 *   L10 ≈   600 words (≈ N5 vocab)
 *   L25 ≈ 3,750 words (≈ N3)
 *   L40 ≈ 9,600 words (≈ N1)
 *   L60 ≈ 21,600 words (cap)
 */
export function levelFor(knownWords: number): number {
  return Math.min(60, Math.floor(Math.sqrt(Math.max(0, knownWords) / 6)));
}

/**
 * Level bands - what makes the number sayable (A4). Nobody repeats "level
 * 27"; people repeat "I'm in 蕾". Five bands of twelve, in the brand's own
 * vocabulary: a seed becomes a sprout, a bud, a bloom, a fruit. Render as
 * `蕾 tsubomi` - the glyph is the name, the romaji is how to say it, the
 * English gloss is for tooltips only.
 */
export interface LevelBand {
  jp: string;
  romaji: string;
  en: string;
  from: number;
  to: number;
}

export const LEVEL_BANDS: readonly LevelBand[] = [
  { jp: "種", romaji: "tane", en: "seed", from: 0, to: 11 },
  { jp: "芽", romaji: "me", en: "sprout", from: 12, to: 23 },
  { jp: "蕾", romaji: "tsubomi", en: "bud", from: 24, to: 35 },
  { jp: "花", romaji: "hana", en: "bloom", from: 36, to: 47 },
  { jp: "実", romaji: "mi", en: "fruit", from: 48, to: 60 },
];

export function bandFor(level: number): LevelBand {
  const l = Math.max(0, Math.min(60, Math.floor(level)));
  return LEVEL_BANDS.find((b) => l >= b.from && l <= b.to) ?? LEVEL_BANDS[0];
}

const LEVEL_KEY = "hanabiraLevel";

/**
 * Persist the highest level this device has celebrated; returns the level
 * when it increased (caller shows the level-up moment), null otherwise. The
 * first-ever call stores silently: you do not celebrate a level you already
 * had before you opened this device.
 *
 * Takes the level itself, not a word count - since A5 the level is server
 * truth (hooks/useLevel.ts), and this is only the "have I shown this yet"
 * marker. Seed it from the server's peakLevel so devices agree.
 */
export function registerLevel(level: number): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LEVEL_KEY);
    if (raw === null) {
      window.localStorage.setItem(LEVEL_KEY, String(level));
      return null;
    }
    const stored = parseInt(raw, 10) || 0;
    if (level > stored) {
      window.localStorage.setItem(LEVEL_KEY, String(level));
      return level;
    }
    if (level < stored) {
      // A marker above the server's peak can only have come from the old
      // client-side level, which counted imported words. Re-base silently so
      // the next real level-up on the proven bar is celebrated rather than
      // swallowed for months.
      window.localStorage.setItem(LEVEL_KEY, String(level));
    }
  } catch {}
  return null;
}
