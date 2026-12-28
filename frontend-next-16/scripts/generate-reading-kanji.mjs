// Regenerates src/data/readingKanji.ts - the per-story unique-kanji map used
// by the reading list ("N new kanji" badges) and /comprehensible (kanji %).
// Source of truth: the story JSONs seeded into e-api's MongoDB, mirrored in
// the repo at prod/backend/express/reading/*.json (same keep-in-sync contract
// as src/data/readingStories.ts). Run after adding or editing any story:
//
//   cd prod/frontend-next-16 && node scripts/generate-reading-kanji.mjs
//
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const READING_DIR = path.resolve(here, "../../backend/express/reading");
const OUT = path.resolve(here, "../src/data/readingKanji.ts");

const KANJI_RE = /[㐀-䶿一-鿿]/g;

const entries = [];
for (const file of readdirSync(READING_DIR).sort()) {
  if (!file.endsWith(".json")) continue;
  const doc = JSON.parse(readFileSync(path.join(READING_DIR, file), "utf8"));
  const key = String(doc.key || "").toLowerCase();
  if (!key) continue;
  // Story body only - the kanji the learner will actually read.
  const body = JSON.stringify(doc.japaneseText ?? "");
  const kanji = Array.from(new Set(body.match(KANJI_RE) ?? [])).join("");
  entries.push([key, kanji]);
}

const lines = entries.map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`);
const out = `// GENERATED FILE - do not edit by hand.
// Unique kanji per graded-reading story (story body only), keyed by story key.
// Regenerate with: node scripts/generate-reading-kanji.mjs
// (reads prod/backend/express/reading/*.json - same sync contract as readingStories.ts)

export const READING_KANJI: Record<string, string> = {
${lines.join("\n")}
};
`;
writeFileSync(OUT, out);
console.log(`wrote ${entries.length} stories to ${OUT}`);
