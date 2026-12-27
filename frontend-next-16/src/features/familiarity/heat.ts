/**
 * Familiarity heat ramp - the flip-count tint quick_vocab cards use, shared
 * so immersion surfaces (parser/epub/YouTube tokens) can render the identical
 * visual language. Pure functions, no dependencies; moved verbatim from
 * app/japanese/quick_vocab/page.tsx.
 */

type RGB = readonly [number, number, number];

// Selectable palettes for the familiarity heat. Muted "dusty" pastels so any
// single card reads as gentle depth, not decoration. Users pick one (+ strength)
// in the appearance panel.
export const HEAT_PALETTES: Record<string, ReadonlyArray<RGB>> = {
  // cool → warm → lavender: the full journey
  spectrum: [
    [163, 184, 217], [156, 199, 207], [160, 199, 192], [201, 200, 160],
    [220, 180, 147], [211, 160, 173], [182, 163, 212],
  ],
  // heat-map feel: cool blue slowly warming to a dusty ember
  warm: [
    [168, 196, 214], [201, 200, 160], [224, 186, 150], [219, 166, 138], [206, 146, 146],
  ],
  // calm blues → teal → periwinkle → violet
  cool: [
    [168, 192, 222], [150, 198, 206], [162, 186, 214], [176, 168, 214], [190, 164, 208],
  ],
  // single dusty periwinkle - only the opacity grows (no hue shift)
  mono: [
    [150, 170, 205], [150, 170, 205],
  ],
};
export const HEAT_ORDER = ["spectrum", "warm", "cool", "mono"] as const;
// Strength → opacity multiplier on the base ramp ("off" disables the overlay).
export const HEAT_STRENGTHS: Record<string, number> = { off: 0, subtle: 0.55, normal: 1, vivid: 1.6 };
export const HEAT_STRENGTH_ORDER: Array<[string, string]> = [
  ["off", "Off"], ["subtle", "Low"], ["normal", "Med"], ["vivid", "High"],
];
export const HEAT_MAX_FLIPS = 2000;

/** rgba() overlay for a 0→1 heat position under the chosen palette+strength. */
function tintAtT(t: number, palette: string, strength: string): string | null {
  const scale = HEAT_STRENGTHS[strength] ?? 1;
  // !(t > 0) also rejects NaN from corrupt inputs (e.g. a non-numeric
  // flipCount restored from a damaged blob) - never throw during render.
  if (!(t > 0) || scale <= 0) return null;
  const stops = HEAT_PALETTES[palette] || HEAT_PALETTES.spectrum;
  const span = stops.length - 1;
  const pos = Math.min(1, t) * span;
  const i = Math.min(span - 1, Math.floor(pos));
  const f = pos - i;
  const a = stops[i];
  const b = stops[i + 1];
  const r = Math.round(a[0] + (b[0] - a[0]) * f);
  const g = Math.round(a[1] + (b[1] - a[1]) * f);
  const bl = Math.round(a[2] + (b[2] - a[2]) * f);
  const opacity = +((0.05 + Math.min(1, t) * 0.16) * scale).toFixed(3);
  return `rgba(${r}, ${g}, ${bl}, ${opacity})`;
}

/** rgba() overlay colour for a word's flip count under the chosen palette+strength, or null. */
export function familiarityTint(flipCount: number, palette: string, strength: string): string | null {
  if (!Number.isFinite(flipCount) || flipCount <= 1) return null;
  // Log position 0→1 across the 1..HEAT_MAX_FLIPS journey (Math.log(1)=0).
  return tintAtT(Math.log(flipCount) / Math.log(HEAT_MAX_FLIPS), palette, strength);
}

/** rgba() overlay for a server 1-9 heat bucket (known-words `heat` map) -
 *  the bucket is round(9·t) of the same curve, so t = bucket/9. */
export function tintFromBucket(bucket: number, palette: string, strength: string): string | null {
  if (!Number.isFinite(bucket) || bucket < 1) return null;
  return tintAtT(Math.min(9, bucket) / 9, palette, strength);
}

/** CSS gradient preview for a palette id (used by the appearance swatches). */
export function heatGradientCss(palette: string): string {
  const stops = HEAT_PALETTES[palette] || HEAT_PALETTES.spectrum;
  return `linear-gradient(90deg, ${stops.map(([r, g, b]) => `rgb(${r}, ${g}, ${b})`).join(", ")})`;
}

/** flipCount → 1-9 bucket on the same log curve - mirrors _heat_bucket in
 *  flask modules/known_words.py so client and server heat agree. */
export function heatBucket(flipCount: number): number {
  return Math.max(1, Math.min(9, Math.round((9 * Math.log(flipCount)) / Math.log(HEAT_MAX_FLIPS))));
}
