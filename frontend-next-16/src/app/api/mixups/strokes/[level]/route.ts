// Stroke paths for one level's look-alike kanji, for the hub drill's
// tap-the-stroke questions - the full strokes.json (285 KB) never ships in a
// client bundle. Prerendered per level at build time.

import strokesJson from "@/data/mixups/strokes.json";
import type { MixupLevel } from "@/data/mixups/types";
import { MIXUP_LEVELS, groupsAtLevel } from "@/features/mixups/data";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return MIXUP_LEVELS.map((level) => ({ level }));
}

const STROKES = strokesJson as Record<string, string[]>;

export async function GET(_req: Request, props: { params: Promise<{ level: string }> }) {
  const { level } = await props.params;
  const out: Record<string, string[]> = {};
  for (const g of groupsAtLevel(level as MixupLevel)) {
    if (g.family !== "kanji") continue;
    for (const m of g.members) if (STROKES[m.text]) out[m.text] = STROKES[m.text];
  }
  return Response.json(out);
}
