#!/usr/bin/env tsx
/**
 * Checks that need the app and its services running
 * (npm run validate:curriculum:live - pair it with the offline validator).
 *
 *   - every destination the path links to resolves
 *   - every lesson page renders
 *   - every grammar title resolves, with an explanation and examples
 *
 * Requires: next dev on :3000, express on :8000.
 */
import { CURRICULUM, langOfUnit, type PathLang } from "../../src/content/curriculum/registry";
import { stepHref } from "../../src/content/curriculum/ja";
import { ALL_LESSONS } from "../../src/content/curriculum/lessons";

const LANGS = Object.keys(CURRICULUM) as PathLang[];
/** Japanese grammar lives in the static DB behind express. */
const DB_ENDPOINT = { ja: "/e-api/v1/grammar-details" } as const;

const BASE = process.env.BASE ?? "http://localhost:3000";
const API = process.env.API ?? "http://localhost:8000";
const problems: string[] = [];

// --- destinations
const hrefs = new Map<string, string[]>();
for (const lang of LANGS)
  for (const stage of CURRICULUM[lang])
    for (const unit of stage.units)
      for (const step of unit.steps) {
        const href = stepHref(step, unit);
        if (!href || href.startsWith("http")) continue;
        hrefs.set(href, [...(hrefs.get(href) ?? []), unit.id]);
      }
for (const [href, units] of hrefs) {
  try {
    const r = await fetch(BASE + href);
    if (!r.ok) problems.push(`link ${r.status} ${href} (${units.slice(0, 3).join(", ")})`);
  } catch {
    problems.push(`link UNREACHABLE ${href}`);
  }
}
console.log(`destinations: ${hrefs.size} checked`);

// --- lesson pages
for (const lesson of ALL_LESSONS) {
  const r = await fetch(`${BASE}/learn/lesson/${lesson.id}`);
  const html = await r.text();
  if (!r.ok) problems.push(`lesson ${lesson.id}: HTTP ${r.status}`);
  else if (html.includes("Unknown lesson")) problems.push(`lesson ${lesson.id}: "Unknown lesson"`);
}
console.log(`lesson pages: ${ALL_LESSONS.length} checked`);

// --- test-out and path infrastructure
const stageIds = LANGS.flatMap((l) =>
  CURRICULUM[l].filter((s) => s.units.some((u) => u.steps.some((st) => st.kind === "session"))).map((s) => s.id)
);
for (const route of ["/learn", "/start", ...LANGS.map((l) => `/learn/placement?lang=${l}`),
                     ...stageIds.map((s) => `/learn/test-out/${s}`)]) {
  const r = await fetch(BASE + route);
  if (!r.ok) problems.push(`route ${r.status} ${route}`);
}
console.log(`path routes: ${stageIds.length + 2 + LANGS.length} checked`);

// --- grammar titles
let titles = 0;
for (const lesson of ALL_LESSONS) {
  const lang = langOfUnit(lesson.id);
  for (const title of lesson.grammar) {
    titles++;
    try {
      const r = await fetch(API + DB_ENDPOINT[lang], {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title }),
      });
      const d = await r.json();
      const g = d.grammar ?? d;
      if (!g?.title) problems.push(`grammar ${lesson.id}: not found - ${title}`);
      else if (!g.examples?.length) problems.push(`grammar ${lesson.id}: no examples - ${title}`);
      else if (!g.short_explanation) problems.push(`grammar ${lesson.id}: no explanation - ${title}`);
    } catch {
      problems.push(`grammar ${lesson.id}: request failed - ${title}`);
    }
  }
}
console.log(`grammar titles: ${titles} checked`);

if (problems.length) {
  console.error(`\n${problems.length} problem(s):`);
  for (const p of problems) console.error("  ✗ " + p);
  process.exit(1);
}
console.log("\nevery link, page and grammar point resolves ✓");
